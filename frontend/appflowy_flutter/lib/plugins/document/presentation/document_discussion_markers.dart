import 'dart:async';

import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_comment_repository.dart';
import 'package:appflowy/plugins/document/presentation/document_comments.dart';
import 'package:appflowy/plugins/document/presentation/document_discussion_navigation.dart';
import 'package:appflowy/user/application/user_listener.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

/// Counts open roots, never replies, resolved threads or orphaned anchors.
Map<String, int> openDiscussionCounts(DocumentDiscussionPage page) {
  final counts = <String, int>{};
  for (final comment in page.comments) {
    final id = comment.anchorBlockId;
    if (id == null || comment.id != comment.threadId || comment.resolved ||
        page.anchorStatuses[id] != DocumentDiscussionAnchorStatus.attached) {
      continue;
    }
    counts.update(id, (count) => count + 1, ifAbsent: () => 1);
  }
  return Map.unmodifiable(counts);
}

/// Only unique, live top-level nodes may receive markers. Scan the document
/// once, not once per thread, and reject ambiguous IDs across nested nodes.
Map<String, int> topLevelDiscussionCounts(DocumentDiscussionPage page, Document document) {
  final counts = openDiscussionCounts(page);
  if (counts.isEmpty) return const {};
  final result = <String, int>{};
  final duplicates = <String>{};
  final seenIds = <String>{};
  final seenNodes = <Node>{};
  final pending = <Node>[...document.root.children];
  while (pending.isNotEmpty) {
    final node = pending.removeLast();
    if (!seenNodes.add(node) || seenNodes.length > 100000) return const {};
    if (counts.containsKey(node.id)) {
      if (!seenIds.add(node.id)) duplicates.add(node.id);
      if (node.id != document.root.id && node.path.length == 1) {
        result[node.id] = counts[node.id]!;
      }
    }
    pending.addAll(node.children);
  }
  for (final id in duplicates) {
    result.remove(id);
  }
  return Map.unmodifiable(result);
}

/// One scoped reader per live editor, not one request per block. Only
/// top-level wrappers are rendered by the current page renderer.
class DocumentDiscussionMarkers {
  DocumentDiscussionMarkers({
    required this.bloc,
    required this.editor,
    required UserProfilePB profile,
    required this.isVisible,
    this.sidebar,
  }) : _accountId = profile.id.toString(),
       _repository = DocumentCommentRepository(
         documentId: bloc.documentId, expectedAccountId: profile.id.toString(),
       ),
       _userListener = UserListener(userProfile: profile),
       _viewListener = ViewListener(viewId: bloc.documentId);

  final DocumentBloc bloc;
  final EditorState editor;
  final bool Function() isVisible;
  final DiscussionSidebarController? sidebar;
  final String _accountId;
  final DocumentCommentRepository _repository;
  final UserListener _userListener;
  final ViewListener _viewListener;
  final _counts = ValueNotifier<Map<String, int>>(const {});
  StreamSubscription<String>? _changes;
  Timer? _timer;
  bool _disposed = false;
  bool _started = false;
  bool _invalidated = false;
  bool _reading = false;
  bool _queued = false;
  bool _opening = false;
  int _generation = 0;

  bool get _current => !_disposed && !_invalidated && !editor.isDisposed &&
      !bloc.isClosed && !bloc.isClosing && !bloc.state.isDeleted &&
      bloc.state.userProfilePB?.id.toString() == _accountId &&
      bloc.isLocalMode && identical(bloc.state.editorState, editor) &&
      identical(DocumentBloc.findOpen(bloc.documentId), bloc);

  void start() {
    if (_disposed || _started) return;
    _started = true;
    _userListener.start(onProfileUpdated: (_) {
      // Includes workspace-open notifications. Never reuse cached counts
      // after a scope change; the repository remains pinned to its first scope.
      _invalidateCounts();
      unawaited(refresh());
    });
    _viewListener.start(
      onViewUpdated: (_) {
        _invalidateCounts();
        unawaited(refresh());
      },
      onViewDeleted: (_) => _invalidate(),
      onViewMoveToTrash: (_) => _invalidate(),
    );
    _changes = DocumentCommentRepository.changes.listen((id) {
      if (id != bloc.documentId) return;
      _invalidateCounts();
      unawaited(refresh());
    });
    _timer = Timer.periodic(const Duration(seconds: 12), (_) {
      unawaited(refresh());
    });
    unawaited(refresh());
  }

  void _invalidateCounts() {
    if (_disposed) return;
    _generation++;
    _counts.value = const {};
  }

  void _invalidate() {
    _invalidated = true;
    _invalidateCounts();
  }

  Future<void> refresh() async {
    if (!_current || !isVisible()) {
      _invalidateCounts();
      return;
    }
    if (_reading) {
      _queued = true;
      return;
    }
    _reading = true;
    final generation = ++_generation;
    try {
      final page = await _repository.list();
      if (!_current || !isVisible() || generation != _generation) return;
      _counts.value = topLevelDiscussionCounts(page, editor.document);
    } catch (_) {
      if (!_disposed && generation == _generation) _counts.value = const {};
    } finally {
      _reading = false;
      if (_queued && !_disposed) {
        _queued = false;
        unawaited(refresh());
      }
    }
  }

  bool _matches(Node node) => _current &&
      node.path.length == 1 &&
      identical(editor.getNodeAtPath(node.path), node);

  Future<void> _open(BuildContext context, Node node) async {
    if (_opening || !_matches(node) || !isVisible() ||
        ModalRoute.of(context)?.isCurrent == false) return;
    _opening = true;
    try {
      // The count is not an access token. Fetch again before presenting.
      final page = await _repository.list();
      if (!context.mounted || !_matches(node) || !isVisible() ||
          ModalRoute.of(context)?.isCurrent == false ||
          !identical(findDiscussionBlock(editor.document, node.id), node) ||
          !openDiscussionCounts(page).containsKey(node.id)) return;
      if (sidebar?.open(
        editor: editor,
        selectedBlockId: node.id,
        blockFilter: node.id,
        repository: _repository,
      ) == true) return;
      await showDialog<void>(
        context: context,
        builder: (_) => DocumentCommentsPanel(
          documentId: bloc.documentId,
          sourceEditor: editor,
          selectedBlockId: node.id,
          initialAnchorBlockId: node.id,
          repository: _repository,
        ),
      );
    } catch (_) {
      _invalidateCounts();
    } finally {
      _opening = false;
      if (!_disposed) unawaited(refresh());
    }
  }

  Widget wrap(BuildContext context, {required Node node, required Widget child}) {
    return ValueListenableBuilder<Map<String, int>>(
      valueListenable: _counts,
      child: child,
      builder: (context, counts, content) {
        final count = counts[node.id] ?? 0;
        final show = TickerMode.of(context) && _matches(node) && count > 0;
        final label = 'documentComments.openBlockThreads'.tr(args: [count.toString()]);
        final theme = Theme.of(context);
        // Keep the actual editor child at a stable position in the widget tree
        // even when the count changes. Do not remount a block on refresh.
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (show)
              Align(
                alignment: AlignmentDirectional.centerEnd,
                child: Tooltip(
                  message: label,
                  child: Semantics(
                    label: label,
                    child: TextButton.icon(
                      onPressed: () => unawaited(_open(context, node)),
                      icon: const Icon(Icons.mode_comment_outlined, size: 16),
                      label: Text(count.toString()),
                      style: TextButton.styleFrom(
                        foregroundColor: theme.colorScheme.primary,
                        minimumSize: const Size(44, 44),
                      ),
                    ),
                  ),
                ),
              )
            else
              const SizedBox.shrink(),
            content!,
          ],
        );
      },
    );
  }

  void dispose() {
    _disposed = true;
    _generation++;
    _timer?.cancel();
    unawaited(_changes?.cancel());
    if (_started) {
      unawaited(_userListener.stop());
      unawaited(_viewListener.stop());
    }
    _counts.dispose();
  }
}
