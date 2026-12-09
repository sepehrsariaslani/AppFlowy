import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart' show WorkspaceTypePB;
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';

typedef BacklinkScope = ({String workspaceId, String userId});
typedef _CachedCount = ({int count, DateTime readAt});

/// Session-only optimization. A full invalidation is required for unknown
/// notifications, scope changes, manual refresh, resume and panel closure.
class BacklinkCountCache {
  BacklinkCountCache({DateTime Function()? now})
      : _now = now ?? DateTime.now;

  final DateTime Function() _now;
  static const maxAge = Duration(seconds: 15);
  static const maxEntries = 2000;
  BacklinkScope? _scope;
  String? _target;
  int _epoch = 0;
  Map<String, _CachedCount> _counts = {};

  void invalidate([String? documentId]) {
    _epoch++;
    if (documentId == null || !_counts.containsKey(documentId)) {
      _counts.clear();
    } else {
      _counts.remove(documentId);
    }
  }

  int _begin(BacklinkScope scope, String target) {
    if (_scope != scope || _target != target) {
      invalidate();
      _scope = scope;
      _target = target;
    }
    return _epoch;
  }

  _CachedCount? _get(String id) {
    final entry = _counts[id];
    if (entry == null) return null;
    final age = _now().difference(entry.readAt);
    return age.isNegative || age >= maxAge ? null : entry;
  }

  void _publish(int epoch, Map<String, _CachedCount> entries) {
    if (epoch != _epoch) return;
    _counts = Map.fromEntries(entries.entries.take(maxEntries));
  }
}

class BacklinkReference {
  const BacklinkReference({
    required this.view,
    required this.blockCount,
  });

  final ViewPB view;
  final int blockCount;
}

class BacklinkScanResult {
  const BacklinkScanResult({
    required this.scope,
    required this.references,
    required this.scannedCount,
    required this.unavailableCount,
  });

  final BacklinkScope scope;
  final List<BacklinkReference> references;
  final int scannedCount;
  final int unavailableCount;
}

/// Finds pages that contain page mentions pointing to [targetViewId].
///
/// The scan is performed only when the user expands the backlinks panel. Reads
/// use the local document store and are bounded to four concurrent requests.
class BacklinksService {
  BacklinksService({
    DocumentService? documentService,
    Future<BacklinkScope?> Function()? readScope,
    Future<List<ViewPB>> Function()? readViews,
    Future<DocumentDataPB?> Function(String)? readDocument,
    Future<bool> Function(String)? canReadPage,
  })  : _readScope = readScope ?? currentLocalScope,
        _readViews = readViews ?? _currentViews,
        _readDocument = readDocument ??
            ((id) async => (await (documentService ?? DocumentService())
                    .getDocument(documentId: id))
                .toNullable()),
        _canReadPage = canReadPage ??
            RustPageAccessLevelRepositoryImpl().canReadPage;

  final Future<BacklinkScope?> Function() _readScope;
  final Future<List<ViewPB>> Function() _readViews;
  final Future<DocumentDataPB?> Function(String) _readDocument;
  final Future<bool> Function(String) _canReadPage;

  static Future<BacklinkScope?> currentLocalScope() async {
    final before = (await UserBackendService.getCurrentWorkspace()).toNullable();
    final user = (await UserBackendService.getCurrentUserProfile()).toNullable();
    final after = (await UserBackendService.getCurrentWorkspace()).toNullable();
    if (before == null || after == null || before.id.isEmpty ||
        before.id != after.id || user == null ||
        user.workspaceType != WorkspaceTypePB.LocalW) {
      return null;
    }
    return (workspaceId: after.id, userId: user.id.toString());
  }

  static Future<List<ViewPB>> _currentViews() async {
    final result = await ViewBackendService.getAllViews();
    if (result.isFailure) throw StateError('Could not load workspace pages');
    return result.toNullable()!.items.toList();
  }

  Future<bool> canOpenReference({
    required BacklinkScope scope,
    required String targetViewId,
    required String referenceViewId,
  }) async {
    try {
      if (targetViewId.isEmpty || referenceViewId.isEmpty ||
          targetViewId == referenceViewId || await _readScope() != scope) {
        return false;
      }
      bool containsDocument(List<ViewPB> views, String id) {
        final matching = views.where((view) => view.id == id).toList();
        return matching.length == 1 &&
            matching.single.layout == ViewLayoutPB.Document;
      }

      final initial = await _readViews();
      if (!containsDocument(initial, targetViewId) ||
          !containsDocument(initial, referenceViewId) ||
          await _readScope() != scope ||
          !await _canReadPage(targetViewId) ||
          !await _canReadPage(referenceViewId) ||
          await _readScope() != scope) {
        return false;
      }

      // A cached result is only a navigation hint. Read the actual source
      // again so removing the last reference cannot open an unrelated page.
      final source = await _readDocument(referenceViewId);
      if (source == null || await _readScope() != scope ||
          !await _canReadPage(referenceViewId) ||
          !await _canReadPage(targetViewId)) {
        return false;
      }
      final fresh = await _readViews();
      if (!containsDocument(fresh, targetViewId) ||
          !containsDocument(fresh, referenceViewId) ||
          await _readScope() != scope ||
          countReferencingBlocks(source, targetViewId,
              workspaceId: scope.workspaceId,) == 0) {
        return false;
      }
      return await _canReadPage(targetViewId) &&
          await _canReadPage(referenceViewId) &&
          await _readScope() == scope;
    } catch (_) {
      return false;
    }
  }

  Future<BacklinkScanResult> findForPage({
    required String targetViewId,
    void Function(int scanned, int total)? onProgress,
    bool Function()? shouldCancel,
    BacklinkScope? expectedScope,
    BacklinkCountCache? cache,
  }) async {
    final scope = await _readScope();
    if (scope == null || (expectedScope != null && scope != expectedScope)) {
      throw StateError('Local page index context changed');
    }

    final cacheEpoch = cache?._begin(scope, targetViewId);
    final nextCounts = <String, _CachedCount>{};
    var invalidated = false;
    Future<void> checkScope() async {
      if (invalidated || shouldCancel?.call() == true) {
        invalidated = true;
        throw StateError('Backlink scan context changed');
      }
      final current = await _readScope();
      if (invalidated || shouldCancel?.call() == true || current != scope) {
        invalidated = true;
        throw StateError('Backlink scan context changed');
      }
    }

    await checkScope();
    if (!await _canReadPage(targetViewId)) {
      throw StateError('Backlink target unavailable');
    }
    final views = await _readViews();
    await checkScope();
    final candidates = views
        .where(
          (view) =>
              view.id != targetViewId && view.layout == ViewLayoutPB.Document,
        )
        .toList();
    final total = candidates.length;
    onProgress?.call(0, total);

    final blockCounts = <String, int>{};
    var nextIndex = 0;
    var scannedCount = 0;
    var unavailableCount = 0;

    Future<void> scanNextPages() async {
      while (shouldCancel?.call() != true) {
        final index = nextIndex++;
        if (index >= total) return;

        final view = candidates[index];
        await checkScope();
        try {
          if (!await _canReadPage(view.id)) {
            unavailableCount++;
          } else {
            await checkScope();
            final cached = cache?._get(view.id);
            // Capture the read start, not its completion, for cache expiry.
            final readAt = cache?._now();
            final document = cached == null ? await _readDocument(view.id) : null;
            await checkScope();
            // pageId is the root block ID, not the folder view ID.
            if ((cached == null && document == null) ||
                !await _canReadPage(view.id)) {
              unavailableCount++;
            } else {
              await checkScope();
              final count = cached?.count ?? countReferencingBlocks(
                document!, targetViewId, workspaceId: scope.workspaceId,
              );
              if (readAt != null) {
                nextCounts[view.id] = cached ?? (count: count, readAt: readAt);
              }
              if (count > 0) blockCounts[view.id] = count;
            }
          }
        } catch (_) {
          unavailableCount++;
        }
        await checkScope();

        scannedCount++;
        if (scannedCount == total || scannedCount % 5 == 0) {
          onProgress?.call(scannedCount, total);
        }
      }
    }

    final workerCount = total < 4 ? total : 4;
    await Future.wait(List.generate(workerCount, (_) => scanNextPages()));

    await checkScope();
    if (!await _canReadPage(targetViewId)) {
      throw StateError('Backlink target unavailable');
    }
    // Refresh membership and names after the scan. Deleted/revoked pages
    // must not be published from the initial candidate list.
    final currentViews = await _readViews();
    await checkScope();
    final references = <BacklinkReference>[];
    final retained = <String, _CachedCount>{};
    for (final view in currentViews) {
      final entry = nextCounts[view.id];
      if (entry != null && view.layout == ViewLayoutPB.Document &&
          await _canReadPage(view.id)) {
        await checkScope();
        retained[view.id] = entry;
      }
      final count = blockCounts.remove(view.id);
      if (count == null) continue;
      if (view.layout != ViewLayoutPB.Document ||
          !await _canReadPage(view.id)) {
        unavailableCount++;
        continue;
      }
      await checkScope();
      references.add(BacklinkReference(view: view, blockCount: count));
    }
    unavailableCount += blockCounts.length;
    if (!await _canReadPage(targetViewId)) {
      throw StateError('Backlink target unavailable');
    }
    await checkScope();
    references.sort(
        (left, right) => left.view.name
            .toLowerCase()
            .compareTo(right.view.name.toLowerCase()),
      );

    if (cacheEpoch != null) cache?._publish(cacheEpoch, retained);
    return BacklinkScanResult(
      scope: scope,
      references: references,
      scannedCount: scannedCount,
      unavailableCount: unavailableCount,
    );
  }

  static int countReferencingBlocks(
    DocumentDataPB document,
    String targetViewId, {
    required String workspaceId,
  }) {
    var count = 0;
    for (final block in document.blocks.values) {
      var referencesTarget = _containsPageMention(block.data, targetViewId) ||
          _isSyncedReference(block, targetViewId, workspaceId);
      if (!referencesTarget && block.externalType == 'text') {
        final delta = document.meta.textMap[block.externalId];
        if (delta != null) {
          referencesTarget = _containsPageMention(delta, targetViewId);
        }
      }
      if (referencesTarget) count++;
    }
    return count;
  }

  static bool _isSyncedReference(
    BlockPB block, String targetViewId, String workspaceId,
  ) {
    if (block.ty != 'synced_block_reference') return false;
    try {
      final data = jsonDecode(block.data);
      return data is Map &&
          data['workspace_id'] == workspaceId &&
          data['source_page_id'] == targetViewId &&
          data['source_block_id'] is String &&
          (data['source_block_id'] as String).isNotEmpty;
    } catch (_) {
      return false;
    }
  }

  static bool _containsPageMention(String encodedData, String targetViewId) {
    try {
      return _containsMention(jsonDecode(encodedData), targetViewId);
    } catch (_) {
      return false;
    }
  }

  static bool _containsMention(dynamic value, String targetViewId) {
    if (value is Map) {
      final rawMention = value['mention'];
      final mention = _decodeJsonValue(rawMention);
      if (mention is Map &&
          mention['type'] == 'page' &&
          mention['page_id'] == targetViewId) {
        return true;
      }
      return value.values.any((item) => _containsMention(item, targetViewId));
    }

    if (value is Iterable) {
      return value.any((item) => _containsMention(item, targetViewId));
    }

    if (value is String) {
      final trimmed = value.trimLeft();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          return _containsMention(jsonDecode(trimmed), targetViewId);
        } catch (_) {
          return false;
        }
      }
    }

    return false;
  }

  static dynamic _decodeJsonValue(dynamic value) {
    if (value is! String) return value;
    final trimmed = value.trimLeft();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return value;
    try {
      return jsonDecode(trimmed);
    } catch (_) {
      return value;
    }
  }
}
