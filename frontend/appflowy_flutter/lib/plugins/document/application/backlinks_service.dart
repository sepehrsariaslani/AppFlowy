import 'dart:convert';

import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';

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
    required this.references,
    required this.scannedCount,
    required this.unavailableCount,
  });

  final List<BacklinkReference> references;
  final int scannedCount;
  final int unavailableCount;
}

/// Finds pages that contain page mentions pointing to [targetViewId].
///
/// The scan is performed only when the user expands the backlinks panel. Reads
/// use the local document store and are bounded to four concurrent requests.
class BacklinksService {
  BacklinksService({DocumentService? documentService})
      : _documentService = documentService ?? DocumentService();

  final DocumentService _documentService;

  Future<BacklinkScanResult> findForPage({
    required String targetViewId,
    void Function(int scanned, int total)? onProgress,
    bool Function()? shouldCancel,
  }) async {
    final viewsResult = await ViewBackendService.getAllViews();
    if (viewsResult.isFailure) {
      throw StateError('Could not load workspace pages');
    }

    final views = viewsResult.toNullable()?.items ?? const <ViewPB>[];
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
        try {
          final documentResult = await _documentService.getDocument(
            documentId: view.id,
          );
          final document = documentResult.toNullable();
          if (document == null) {
            unavailableCount++;
          } else {
            final count = _countReferencingBlocks(document, targetViewId);
            if (count > 0) blockCounts[view.id] = count;
          }
        } catch (_) {
          unavailableCount++;
        }

        scannedCount++;
        if (scannedCount == total || scannedCount % 5 == 0) {
          onProgress?.call(scannedCount, total);
        }
      }
    }

    final workerCount = total < 4 ? total : 4;
    await Future.wait(List.generate(workerCount, (_) => scanNextPages()));

    final references = candidates
        .where((view) => blockCounts.containsKey(view.id))
        .map(
          (view) => BacklinkReference(
            view: view,
            blockCount: blockCounts[view.id]!,
          ),
        )
        .toList()
      ..sort(
        (left, right) => left.view.name
            .toLowerCase()
            .compareTo(right.view.name.toLowerCase()),
      );

    return BacklinkScanResult(
      references: references,
      scannedCount: scannedCount,
      unavailableCount: unavailableCount,
    );
  }

  int _countReferencingBlocks(DocumentDataPB document, String targetViewId) {
    var count = 0;
    for (final block in document.blocks.values) {
      var referencesTarget = _containsPageMention(block.data, targetViewId);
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

  bool _containsPageMention(String encodedData, String targetViewId) {
    try {
      return _containsMention(jsonDecode(encodedData), targetViewId);
    } catch (_) {
      return false;
    }
  }

  bool _containsMention(dynamic value, String targetViewId) {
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

  dynamic _decodeJsonValue(dynamic value) {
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
