import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/document/application/backlinks_service.dart';
import 'package:appflowy/plugins/document/presentation/wiki_page_settings.dart';
import 'package:appflowy/plugins/document/presentation/wiki_verification_metadata.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';

class WikiIndexEntry {
  const WikiIndexEntry(this.view, this.depth);

  final ViewPB view;
  final int depth;

  WikiPageSettings? get settings => WikiPageSettings.read(view.extra);

  DateTime? get expiration {
    final metadata = WikiVerificationMetadata.readFromExtra(view.extra);
    return metadata['status'] == wikiVerificationVerifiedStatus
        ? WikiVerificationMetadata.expirationDate(metadata)
        : null;
  }

  bool isDueSoon(DateTime now) {
    final date = expiration;
    if (date == null || WikiVerificationMetadata.isExpired(date, now: now)) {
      return false;
    }
    // Calendar arithmetic, not a 7*24-hour duration across DST changes.
    final lastDay = DateTime(now.year, now.month, now.day + 7);
    return !date.isAfter(lastDay);
  }
}

enum WikiIndexFilter { all, needsReview, verified, mine, dueSoon, unassigned }

enum WikiIndexSort { hierarchy, title, expiration }

String normalizeWikiSearch(String value) => value.trim().toLowerCase()
    .replaceAll('ي', 'ی').replaceAll('ك', 'ک')
    .replaceAll('ى', 'ی').replaceAll('\u200c', '')
    .replaceAll(RegExp(r'\s+'), ' ');

/// Filter only already authorized entries; sorting never fetches extra data.
List<WikiIndexEntry> selectWikiEntries(
  WikiIndexResult result, {
  required WikiIndexFilter filter,
  required WikiIndexSort sort,
  required String query,
  DateTime? now,
}) {
  final today = now ?? DateTime.now();
  final normalized = normalizeWikiSearch(query);
  final entries = result.entries.where((entry) {
    final owner = entry.settings;
    if (normalized.isNotEmpty &&
        !normalizeWikiSearch(entry.view.name).contains(normalized) &&
        !normalizeWikiSearch(owner?.reviewOwnerName ?? '').contains(normalized)) {
      return false;
    }
    final status = wikiPageReviewState(entry.view.extra, now: today);
    return switch (filter) {
      WikiIndexFilter.all => true,
      WikiIndexFilter.needsReview => status != WikiPageReviewState.verified,
      WikiIndexFilter.verified => status == WikiPageReviewState.verified,
      WikiIndexFilter.mine => owner?.reviewOwnerId == result.scope.userId,
      WikiIndexFilter.dueSoon => entry.isDueSoon(today),
      WikiIndexFilter.unassigned => owner?.reviewOwnerId == null,
    };
  }).toList();
  int compareTitle(WikiIndexEntry a, WikiIndexEntry b) {
    final title = normalizeWikiSearch(a.view.name)
        .compareTo(normalizeWikiSearch(b.view.name));
    return title != 0 ? title : a.view.id.compareTo(b.view.id);
  }

  if (sort == WikiIndexSort.title) {
    entries.sort(compareTitle);
  } else if (sort == WikiIndexSort.expiration) {
    entries.sort((a, b) {
      final left = a.expiration;
      final right = b.expiration;
      if (left == null && right != null) return 1;
      if (left != null && right == null) return -1;
      final date = left == null || right == null ? 0 : left.compareTo(right);
      return date != 0 ? date : compareTitle(a, b);
    });
  }
  return entries;
}

class WikiIndexResult {
  const WikiIndexResult(this.scope, this.entries, this.incomplete);

  final BacklinkScope scope;
  final List<WikiIndexEntry> entries;
  final bool incomplete;
}

/// A bounded local index over existing document descendants. It does not
/// create a database, move pages or grant access.
class WikiIndexService {
  WikiIndexService({
    Future<BacklinkScope?> Function()? readScope,
    Future<List<ViewPB>> Function()? readViews,
    Future<bool> Function(String)? canReadPage,
  })  : _readScope = readScope ?? BacklinksService.currentLocalScope,
        _readViews = readViews ?? _currentViews,
        _canReadPage = canReadPage ??
            RustPageAccessLevelRepositoryImpl().canReadPage;

  static const maxPages = 100;
  static const maxDepth = 20;
  final Future<BacklinkScope?> Function() _readScope;
  final Future<List<ViewPB>> Function() _readViews;
  final Future<bool> Function(String) _canReadPage;

  static Future<List<ViewPB>> _currentViews() async {
    final views = (await ViewBackendService.getAllViews()).toNullable();
    if (views == null) throw StateError('Could not read wiki hierarchy');
    return views.items.toList();
  }

  Map<String, ViewPB> _uniqueViews(List<ViewPB> views) {
    final byId = <String, ViewPB>{};
    final duplicates = <String>{};
    for (final view in views) {
      if (view.id.isEmpty) continue;
      if (byId.containsKey(view.id)) duplicates.add(view.id);
      byId[view.id] = view;
    }
    for (final id in duplicates) {
      byId.remove(id);
    }
    return byId;
  }

  Future<WikiIndexResult> load(
    String rootId, {
    bool Function()? shouldCancel,
    BacklinkScope? expectedScope,
  }) async {
    final scope = await _readScope();
    if (scope == null || (expectedScope != null && scope != expectedScope)) {
      throw StateError('Local page index context changed');
    }
    Future<void> check() async {
      if (shouldCancel?.call() == true || await _readScope() != scope ||
          shouldCancel?.call() == true) {
        throw StateError('Wiki context changed');
      }
    }

    await check();
    if (!await _canReadPage(rootId)) throw StateError('Wiki unavailable');
    final byId = _uniqueViews(await _readViews());
    await check();
    final root = byId[rootId];
    if (root == null || root.layout != ViewLayoutPB.Document ||
        WikiPageSettings.read(root.extra)?.enabled != true) {
      throw StateError('Wiki not enabled');
    }

    final children = <String, List<ViewPB>>{};
    for (final view in byId.values) {
      if (view.layout == ViewLayoutPB.Document && view.id != rootId) {
        children.putIfAbsent(view.parentViewId, () => []).add(view);
      }
    }
    final visited = <String>{rootId};
    final entries = <WikiIndexEntry>[];
    var incomplete = false;
    var inspected = 0;
    Future<void> visit(String parentId, int depth) async {
      final descendants = children[parentId] ?? const <ViewPB>[];
      if (descendants.isEmpty) return;
      if (depth > maxDepth) {
        incomplete = true;
        return;
      }
      for (final view in descendants) {
        if (inspected >= maxPages) {
          incomplete = true;
          return;
        }
        inspected++;
        if (!visited.add(view.id)) {
          incomplete = true;
          continue;
        }
        await check();
        if (!await _canReadPage(view.id)) {
          incomplete = true;
          continue; // Do not traverse an unreadable ancestor.
        }
        await check();
        entries.add(WikiIndexEntry(view, depth));
        await visit(view.id, depth + 1);
      }
    }

    await visit(rootId, 1);
    // Re-read the hierarchy before publishing. Drop moved, deleted or denied
    // pages (including children of a removed ancestor).
    final fresh = _uniqueViews(await _readViews());
    await check();
    final freshRoot = fresh[rootId];
    if (freshRoot == null || freshRoot.layout != ViewLayoutPB.Document ||
        WikiPageSettings.read(freshRoot.extra)?.enabled != true ||
        !await _canReadPage(rootId)) {
      throw StateError('Wiki unavailable');
    }
    final accepted = <String>{rootId};
    final result = <WikiIndexEntry>[];
    for (final entry in entries) {
      final view = fresh[entry.view.id];
      if (view == null || view.layout != ViewLayoutPB.Document ||
          view.parentViewId != entry.view.parentViewId ||
          !accepted.contains(view.parentViewId) ||
          !await _canReadPage(view.id)) {
        incomplete = true;
        continue;
      }
      await check();
      accepted.add(view.id);
      result.add(WikiIndexEntry(view, entry.depth));
    }
    if (!await _canReadPage(rootId)) throw StateError('Wiki unavailable');
    await check();
    return WikiIndexResult(scope, result, incomplete);
  }

  Future<bool> canOpen(
    String rootId, String pageId, BacklinkScope scope,
  ) async {
    try {
      if (pageId == rootId || await _readScope() != scope) return false;
      final views = _uniqueViews(await _readViews());
      final root = views[rootId];
      if (root == null || root.layout != ViewLayoutPB.Document ||
          WikiPageSettings.read(root.extra)?.enabled != true) {
        return false;
      }
      final seen = <String>{};
      var id = pageId;
      for (var depth = 0; depth <= maxDepth; depth++) {
        final view = views[id];
        if (view == null || view.layout != ViewLayoutPB.Document ||
            !seen.add(id) || await _readScope() != scope ||
            !await _canReadPage(id)) {
          return false;
        }
        if (id == rootId) {
          // A permission lookup may yield while a page moves or the wiki
          // is disabled. Compare the entire authorized ancestry again.
          final fresh = _uniqueViews(await _readViews());
          if (await _readScope() != scope) return false;
          for (final checkedId in seen) {
            final previous = views[checkedId];
            final current = fresh[checkedId];
            if (previous == null || current == null ||
                current.layout != ViewLayoutPB.Document ||
                current.parentViewId != previous.parentViewId) {
              return false;
            }
          }
          final freshRoot = fresh[rootId];
          return freshRoot != null &&
              WikiPageSettings.read(freshRoot.extra)?.enabled == true &&
              await _readScope() == scope;
        }
        id = view.parentViewId;
      }
      return false;
    } catch (_) {
      return false;
    }
  }
}
