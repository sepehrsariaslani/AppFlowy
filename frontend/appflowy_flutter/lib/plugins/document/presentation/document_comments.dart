import 'dart:async';

import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_comment_repository.dart';
import 'package:appflowy/plugins/document/application/discussion_text_anchor.dart';
import 'package:flutter/foundation.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/local_block_link.dart';
import 'package:appflowy/plugins/document/presentation/document_discussion_navigation.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/user/application/user_listener.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:shamsi_date/shamsi_date.dart';

enum _DiscussionFilter { all, open, resolved }

bool _isCurrentLocalDiscussionEditor(String documentId, EditorState editor) {
  final bloc = DocumentBloc.findOpen(documentId);
  return !editor.isDisposed && bloc != null && !bloc.isClosed &&
      !bloc.isClosing && bloc.isLocalMode && !bloc.state.isDeleted &&
      identical(bloc.state.editorState, editor);
}

bool _containsAttachedDiscussion(
  DocumentDiscussionPage page,
  String commentId,
  String blockId,
) => page.comments.any((comment) =>
    comment.id == commentId && comment.anchorBlockId == blockId,) &&
    page.anchorStatuses[blockId] == DocumentDiscussionAnchorStatus.attached;

bool _canRevealDiscussion(
  DocumentDiscussionPage page, String commentId, String blockId,
  DiscussionTextAnchor? textAnchor,
) => _containsAttachedDiscussion(page, commentId, blockId) &&
    (textAnchor == null ||
        (page.textAnchorStatuses[commentId] == DiscussionTextAnchorStatus.matchesSnapshot &&
         page.comments.any((comment) => comment.id == commentId && comment.textAnchor == textAnchor)));

/// The dialog may be disposed when this continuation runs. Retain the same
/// scoped repository, document ID and editor, not the dialog BuildContext.
Future<void> _highlightDiscussionAfterClose({
  required Future<dynamic> routeCompleted,
  required DocumentCommentRepository repository,
  required String documentId,
  required EditorState editor,
  required String commentId,
  required String blockId,
  DiscussionTextAnchor? textAnchor,
}) async {
  try {
    await routeCompleted;
    bool isCurrent() => _isCurrentLocalDiscussionEditor(documentId, editor);
    if (!isCurrent()) return;
    await DiscussionBlockViewport.revealAndHighlight(
      editor,
      blockId,
      isCurrent: isCurrent,
      textAnchor: textAnchor,
      confirmAccess: () async => _canRevealDiscussion(
        await repository.list(), commentId, blockId, textAnchor,
      ),
    );
  } catch (_) {
    // The dialog is already closed. Never fall back to another editor or
    // display cached comment data when authorization or navigation fails.
  }
}

/// Capture only an inline selection in one unique text block.
({String blockId, DiscussionTextAnchor anchor})? captureDiscussionText(EditorState editor) {
  if (editor.isDisposed || editor.selectionType != SelectionType.inline) return null;
  final selection = editor.selection?.normalized;
  if (selection == null || selection.isCollapsed || !selection.isSingle ||
      selection.start.path.isEmpty ||
      !listEquals(selection.start.path, selection.end.path)) {
    return null;
  }
  final node = editor.getNodeAtPath(selection.start.path);
  if (node == null || !isValidDiscussionBlockId(node.id) ||
      !identical(findDiscussionBlock(editor.document, node.id), node)) {
    return null;
  }
  final text = discussionPlainText(node.delta?.toJson());
  if (text == null) return null;
  final anchor = DiscussionTextAnchor.capture(
    blockType: node.type, text: text,
    start: selection.start.offset, end: selection.end.offset,
  );
  return anchor == null ? null : (blockId: node.id, anchor: anchor);
}

bool _liveTextMatches(EditorState? editor, String? blockId, DiscussionTextAnchor anchor) {
  if (editor == null || editor.isDisposed || blockId == null) return false;
  final node = findDiscussionBlock(editor.document, blockId);
  return node != null && anchor.matches(node.type, discussionPlainText(node.delta?.toJson()));
}

/// Owned by one DocumentPlugin, never shared across tabs or workspaces.
typedef DiscussionSidebarOpen = bool Function(
  EditorState editor,
  String? selectedBlockId,
  String? blockFilter,
  DocumentCommentRepository? repository,
  DiscussionTextAnchor? textAnchor,
);

class DiscussionSidebarController {
  Object? _owner;
  DiscussionSidebarOpen? _open;

  void attach(Object owner, DiscussionSidebarOpen open) {
    _owner = owner;
    _open = open;
  }

  void detach(Object owner) {
    if (identical(_owner, owner)) {
      _owner = null;
      _open = null;
    }
  }

  bool open({
    required EditorState editor,
    String? selectedBlockId,
    String? blockFilter,
    DocumentCommentRepository? repository,
    DiscussionTextAnchor? textAnchor,
  }) => _open?.call(editor, selectedBlockId, blockFilter, repository, textAnchor) ?? false;
}

class DocumentCommentsButton extends StatelessWidget {
  const DocumentCommentsButton({super.key, required this.documentId, this.sidebar});

  final String documentId;
  final DiscussionSidebarController? sidebar;

  @override
  Widget build(BuildContext context) {
    final title = 'documentComments.title'.tr();
    return IconButton(
      tooltip: title,
      icon: const Icon(Icons.mode_comment_outlined),
      onPressed: () {
        final state = DocumentBloc.findOpen(documentId)?.state.editorState;
        final selection = state?.selection;
        final node = state != null && !state.isDisposed &&
                selection != null && selection.isSingle &&
                selection.start.path.isNotEmpty
            ? state.getNodeAtPath(selection.start.path)
            : null;
        final blockId = node?.id;
        final selected = blockId != null && isValidDiscussionBlockId(blockId) ? blockId : null;
        final text = state == null ? null : captureDiscussionText(state);
        if (state != null && !state.isDisposed &&
            sidebar?.open(editor: state, selectedBlockId: selected,
                textAnchor: text?.blockId == selected ? text?.anchor : null,) == true) {
          return;
        }
        unawaited(showDialog<void>(
          context: context,
          builder: (_) => DocumentCommentsPanel(
            documentId: documentId,
            sourceEditor: state,
            selectedBlockId: selected,
            selectedTextAnchor: text?.blockId == selected ? text?.anchor : null,
          ),
        ),);
      },
    );
  }
}

class DocumentCommentsPanel extends StatefulWidget {
  const DocumentCommentsPanel({
    super.key,
    required this.documentId,
    this.selectedBlockId,
    this.sourceEditor,
    this.initialAnchorBlockId,
    this.repository,
    this.onClose,
    this.canRevealInPlace,
    this.selectedTextAnchor,
  });

  final String documentId;
  final String? selectedBlockId;
  final EditorState? sourceEditor;
  final String? initialAnchorBlockId;
  final DocumentCommentRepository? repository;
  final VoidCallback? onClose;
  final bool Function()? canRevealInPlace;
  final DiscussionTextAnchor? selectedTextAnchor;

  @override
  DocumentCommentsPanelState createState() => DocumentCommentsPanelState();
}

class DocumentCommentsPanelState extends State<DocumentCommentsPanel> {
  late final _repository =
      widget.repository ?? DocumentCommentRepository(
        documentId: widget.documentId,
        expectedAccountId: DocumentBloc.findOpen(widget.documentId)?.state.userProfilePB?.id.toString(),
      );
  late final _viewListener = ViewListener(viewId: widget.documentId);
  final _draft = TextEditingController();
  final _editingDraft = TextEditingController();
  final _focus = FocusNode();
  final _editFocus = FocusNode();
  Timer? _timer;
  UserListener? _userListener;
  bool _visible = true;
  bool _refreshQueued = false;
  DocumentDiscussionPage? _page;
  DocumentDiscussionComment? _replyTo;
  String? _editingCommentId;
  int? _editingBaseRevision;
  String? _pendingId;
  String? _errorKey;
  bool _loading = true;
  bool _reading = false;
  bool _saving = false;
  bool _attachSelectedBlock = false;
  bool _unavailable = false;
  bool _invalidated = false;
  int _generation = 0;
  _DiscussionFilter _discussionFilter = _DiscussionFilter.all;
  late String? _blockFilter = widget.initialAnchorBlockId;
  late String? _selectedBlockId = widget.selectedBlockId;
  late DiscussionTextAnchor? _selectedTextAnchor = widget.selectedTextAnchor;
  late bool _attachText = widget.selectedTextAnchor != null;

  bool get _embedded => widget.onClose != null;

  /// Reuse the live composer; never silently replace a draft with a new target.
  void requestTarget(String? selectedBlockId, String? blockFilter, [DiscussionTextAnchor? textAnchor]) {
    if (!mounted || _invalidated) return;
    if (_saving || _hasUnsentDiscussion) {
      setState(() => _errorKey = 'documentComments.finishDraftBeforeNavigation');
      return;
    }
    setState(() {
      _selectedBlockId = selectedBlockId;
      _selectedTextAnchor = textAnchor;
      _attachText = textAnchor != null;
      _blockFilter = blockFilter;
      _attachSelectedBlock = false;
      _discussionFilter = _DiscussionFilter.all;
      _errorKey = null;
    });
    unawaited(_refresh());
  }

  void _requestClose() {
    if (_saving || _hasUnsentDiscussion) {
      setState(() => _errorKey = 'documentComments.finishDraftBeforeClose');
      return;
    }
    if (_embedded) {
      widget.onClose!();
    } else {
      Navigator.of(context).maybePop();
    }
  }

  @override
  void initState() {
    super.initState();
    final profile = DocumentBloc.findOpen(widget.documentId)?.state.userProfilePB;
    if (profile != null) {
      _userListener = UserListener(userProfile: profile)
        ..start(onProfileUpdated: (_) => _invalidate());
    }
    _viewListener.start(
      onViewUpdated: (_) => unawaited(_refresh()),
      onViewDeleted: (_) => _invalidate(),
      onViewMoveToTrash: (_) => _invalidate(),
    );
    _timer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (!_saving) unawaited(_refresh());
    });
    unawaited(_refresh());
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final visible = !_embedded || TickerMode.of(context);
    if (visible == _visible) return;
    _visible = visible;
    _generation++;
    _page = null;
    _loading = !_invalidated;
    if (visible && !_invalidated) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(_refresh());
      });
    }
  }

  @override
  void dispose() {
    _generation++;
    unawaited(_userListener?.stop());
    _timer?.cancel();
    unawaited(_viewListener.stop());
    _draft.dispose();
    _editingDraft.dispose();
    _focus.dispose();
    _editFocus.dispose();
    super.dispose();
  }

  String _failure(Object error) => switch (
        error is DocumentCommentException
            ? error.reason
            : DocumentCommentFailure.unavailable
      ) {
        DocumentCommentFailure.forbidden => 'documentComments.forbidden',
        DocumentCommentFailure.notSupported =>
          'documentComments.cloudUnavailable',
        DocumentCommentFailure.invalid => 'documentComments.invalid',
        DocumentCommentFailure.limit => 'documentComments.limit',
        DocumentCommentFailure.conflict => 'documentComments.changed',
        DocumentCommentFailure.unavailable => 'documentComments.failed',
      };

  Future<void> _refresh() async {
    if (!mounted || _invalidated || !_visible) return;
    if (_reading || _saving) {
      _refreshQueued = true;
      return;
    }
    _refreshQueued = false;
    _reading = true;
    final generation = ++_generation;
    setState(() {
      _loading = true;
      _errorKey = null;
    });
    try {
      final page = await _repository.list();
      if (!mounted || generation != _generation) return;
      setState(() {
        _page = page;
        _loading = false;
        _unavailable = false;
      });
    } catch (error) {
      if (!mounted || generation != _generation) return;
      setState(() {
        _page = null;
        _loading = false;
        _errorKey = _failure(error);
        _unavailable = _errorKey == 'documentComments.cloudUnavailable' ||
            _errorKey == 'documentComments.forbidden';
        if (_unavailable) {
          _replyTo = null;
          _draft.clear();
          _editingCommentId = null;
          _editingBaseRevision = null;
          _editingDraft.clear();
          _pendingId = null;
        }
      });
    } finally {
      _reading = false;
      if (_refreshQueued && mounted && _visible && !_invalidated && !_saving) {
        _refreshQueued = false;
        unawaited(_refresh());
      }
    }
  }

  void _invalidate() {
    if (!mounted) return;
    _invalidated = true;
    _refreshQueued = false;
    _generation++;
    _timer?.cancel();
    setState(() {
      _page = null;
      _loading = false;
      _saving = false;
      _unavailable = true;
      _errorKey = 'documentComments.forbidden';
      _replyTo = null;
      _draft.clear();
      _editingCommentId = null;
      _editingBaseRevision = null;
      _editingDraft.clear();
      _pendingId = null;
    });
  }

  void _reply(DocumentDiscussionComment comment) {
    if (_saving || _page?.canComment != true || comment.resolved) return;
    if (_hasUnsentDiscussion) {
      setState(() => _errorKey = 'documentComments.finishDraftBeforeNavigation');
      return;
    }
    setState(() {
      _replyTo = comment;
      _attachSelectedBlock = false;
      _editingCommentId = null;
      _editingBaseRevision = null;
      _editingDraft.clear();
      _pendingId = null;
      _errorKey = null;
    });
    _focus.requestFocus();
  }

  void _edit(DocumentDiscussionComment comment) {
    if (_saving ||
        _page?.canComment != true ||
        comment.authorId != _page?.currentUserId) {
      return;
    }
    if (_hasUnsentDiscussion) {
      setState(() => _errorKey = 'documentComments.finishDraftBeforeNavigation');
      return;
    }
    setState(() {
      _editingCommentId = comment.id;
      _editingBaseRevision = comment.revision;
      _editingDraft.text = comment.body;
      _replyTo = null;
      _errorKey = null;
    });
    _editFocus.requestFocus();
  }

  void _cancelEdit() {
    setState(() {
      _editingCommentId = null;
      _editingBaseRevision = null;
      _editingDraft.clear();
      _errorKey = null;
    });
  }

  void _cancelComposer() {
    setState(() {
      _replyTo = null;
      _pendingId = null;
      _attachSelectedBlock = false;
      _attachText = false;
      _draft.clear();
      _errorKey = null;
    });
  }

  Future<void> _send() async {
    final page = _page;
    final body = _draft.text.trim();
    if (_saving || page?.canComment != true || body.isEmpty) return;
    final replyTo = _replyTo;
    final textAnchor = replyTo == null && _blockFilter == null && _attachText
        ? _selectedTextAnchor : null;
    final anchor = replyTo == null
        ? (_blockFilter ?? ((_attachSelectedBlock || textAnchor != null) ? _selectedBlockId : null))
        : null;
    if (textAnchor != null && !_liveTextMatches(widget.sourceEditor, anchor, textAnchor)) {
      setState(() => _errorKey = 'documentComments.textSelectionChanged');
      return;
    }
    final id = _pendingId ??= DocumentCommentRepository.newCommentId();
    setState(() {
      _saving = true;
      _errorKey = null;
    });
    try {
      Future<void> save() => _repository.create(
        id: id, body: body, replyTo: replyTo?.id,
        anchorBlockId: anchor, textAnchor: textAnchor,
      );
      if (textAnchor != null) {
        final editor = widget.sourceEditor;
        final bloc = DocumentBloc.findOpen(widget.documentId);
        if (editor == null || bloc == null || !_isCurrentLocalDiscussionEditor(widget.documentId, editor)) {
          throw const DocumentCommentException(DocumentCommentFailure.forbidden);
        }
        await bloc.runAfterPendingEditorWrites(() async {
          if (!mounted || _invalidated ||
              !_isCurrentLocalDiscussionEditor(widget.documentId, editor) ||
              !_liveTextMatches(editor, anchor, textAnchor)) {
            throw const DocumentCommentException(DocumentCommentFailure.conflict);
          }
          await save();
        });
      } else {
        await save();
      }
      if (!mounted || _invalidated) return;
      setState(() {
        _draft.clear();
        _replyTo = null;
        _attachSelectedBlock = false;
        _attachText = false;
        _selectedTextAnchor = null;
        _pendingId = null;
      });
    } catch (error) {
      if (!mounted || _invalidated) return;
      setState(() => _errorKey = _failure(error));
      if (_errorKey == 'documentComments.forbidden') {
        setState(() {
          _page = null;
          _draft.clear();
          _editingCommentId = null;
          _editingBaseRevision = null;
          _editingDraft.clear();
          _replyTo = null;
          _pendingId = null;
        });
      }
      return;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
    await _refresh();
  }

  Future<void> _resolve(DocumentDiscussionComment comment) async {
    if (_saving || _page?.canComment != true ||
        comment.id != comment.threadId ||
        comment.authorId != _page?.currentUserId) {
      return;
    }
    setState(() {
      _saving = true;
      _errorKey = null;
    });
    try {
      await _repository.resolve(
        comment.threadId,
        !comment.resolved,
        expectedRevision: comment.revision,
      );
    } catch (error) {
      if (!mounted || _invalidated) return;
      setState(() => _errorKey = _failure(error));
      return;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
    await _refresh();
  }

  Future<void> _saveEdit(DocumentDiscussionComment comment) async {
    final body = _editingDraft.text.trim();
    final baseRevision = _editingBaseRevision;
    if (baseRevision == null || _editingCommentId != comment.id || _saving ||
        _page?.canComment != true ||
        comment.authorId != _page?.currentUserId ||
        body.isEmpty) {
      return;
    }
    setState(() {
      _saving = true;
      _errorKey = null;
    });
    try {
      await _repository.edit(
        commentId: comment.id,
        body: body,
        expectedRevision: baseRevision,
      );
      if (!mounted || _invalidated) return;
      setState(() {
        _editingCommentId = null;
        _editingBaseRevision = null;
        _editingDraft.clear();
      });
    } catch (error) {
      if (!mounted || _invalidated) return;
      setState(() => _errorKey = _failure(error));
      if (_errorKey == 'documentComments.forbidden') {
        setState(() {
          _page = null;
          _editingCommentId = null;
          _editingBaseRevision = null;
          _editingDraft.clear();
        });
      }
      // Preserve the draft on revision conflict. The base revision remains
      // pinned; the user can copy the draft, cancel, and edit the new version.
      return;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
    await _refresh();
  }

  Future<void> _delete(DocumentDiscussionComment comment) async {
    if (_saving ||
        _page?.canComment != true ||
        comment.authorId != _page?.currentUserId) {
      return;
    }
    final page = _page!;
    final expectedSubtree = documentDiscussionDeletionRevisions(page.comments, comment.id);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('documentComments.deleteTitle'.tr()),
        content: Text('documentComments.deleteWarning'.tr()),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: Text('documentComments.cancel'.tr()),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: Text('documentComments.delete'.tr()),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted || _invalidated || _saving ||
        _page?.canComment != true) {
      return;
    }

    setState(() {
      _saving = true;
      _errorKey = null;
    });
    try {
      await _repository.delete(
        commentId: comment.id,
        expectedRevision: comment.revision,
        expectedSubtree: expectedSubtree,
      );
      if (!mounted || _invalidated) return;
      setState(() {
        _editingCommentId = null;
        _editingBaseRevision = null;
        _editingDraft.clear();
      });
    } catch (error) {
      if (!mounted || _invalidated) return;
      setState(() => _errorKey = _failure(error));
      if (_errorKey == 'documentComments.forbidden') {
        setState(() {
          _page = null;
          _editingCommentId = null;
          _editingBaseRevision = null;
          _editingDraft.clear();
        });
      }
      return;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
    await _refresh();
  }

  Future<void> _copyAnchorLink(String blockId) async {
    if (_saving || _invalidated) return;
    try {
      final page = await _repository.list();
      if (!mounted || _invalidated) return;
      if (page.anchorStatuses[blockId] != DocumentDiscussionAnchorStatus.attached) {
        setState(() => _errorKey = 'documentComments.anchorUnavailable');
        return;
      }
      await Clipboard.setData(ClipboardData(text: LocalBlockLink.build(
        workspaceId: page.workspaceId, pageId: widget.documentId, blockId: blockId,
      ),),);
      if (mounted && !_invalidated) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
          content: Text('documentComments.anchorLinkCopied'.tr()),
        ),);
      }
    } catch (error) {
      if (mounted && !_invalidated) setState(() => _errorKey = _failure(error));
    }
  }

  bool get _hasUnsentDiscussion =>
      _draft.text.isNotEmpty ||
      _editingCommentId != null ||
      _replyTo != null ||
      _pendingId != null;

  bool _isCurrentNavigation(EditorState editor) {
    if (!mounted || _invalidated || editor.isDisposed ||
        !_visible || _hasUnsentDiscussion || ModalRoute.of(context)?.isCurrent != true) {
      return false;
    }
    return _isCurrentLocalDiscussionEditor(widget.documentId, editor);
  }

  Future<void> _goToAnchor(DocumentDiscussionComment comment, {bool text = false}) async {
    final editor = widget.sourceEditor;
    final id = comment.anchorBlockId;
    final textAnchor = text ? comment.textAnchor : null;
    if (text && textAnchor == null) return;
    if (_saving || _reading || editor == null || id == null ||
        !_isCurrentNavigation(editor)) {
      return;
    }
    setState(() {
      _saving = true;
      _errorKey = null;
    });
    try {
      // Read the current scoped discussion and target, not the cached card.
      final page = await _repository.list();
      if (!_isCurrentNavigation(editor)) return;
      if (!_canRevealDiscussion(page, comment.id, id, textAnchor) ||
          (textAnchor != null && !_liveTextMatches(editor, id, textAnchor))) {
        setState(() {
          _page = page;
          _errorKey = 'documentComments.anchorUnavailable';
        });
        return;
      }

      if (_embedded && widget.canRevealInPlace?.call() == false) {
        // A narrow window presents the panel over the editor. Close only
        // after authorization and with no draft, then reveal in the page.
        final repository = _repository;
        final documentId = widget.documentId;
        widget.onClose!();
        unawaited(_highlightDiscussionAfterClose(
          routeCompleted: WidgetsBinding.instance.endOfFrame,
          repository: repository,
          documentId: documentId,
          editor: editor,
          commentId: comment.id,
          blockId: id,
          textAnchor: textAnchor,
        ),);
        return;
      }
      final result = await DiscussionBlockViewport.reveal(
        editor,
        id,
        isCurrent: () => _isCurrentNavigation(editor),
      );
      if (!_isCurrentNavigation(editor)) return;
      if (result != DiscussionBlockRevealResult.revealed) {
        setState(() => _errorKey = result == DiscussionBlockRevealResult.hidden
            ? 'documentComments.anchorHidden'
            : 'documentComments.anchorNavigationFailed',);
        return;
      }
      // Never dismiss the composer if the account, workspace or target changed
      // while the viewport was being materialized.
      final latest = await _repository.list();
      if (!_isCurrentNavigation(editor)) return;
      if (!_canRevealDiscussion(latest, comment.id, id, textAnchor) ||
          (textAnchor != null && !_liveTextMatches(editor, id, textAnchor))) {
        setState(() {
          _page = latest;
          _errorKey = 'documentComments.anchorUnavailable';
        });
        return;
      }
      if (_embedded) {
        await DiscussionBlockViewport.revealAndHighlight(
          editor, id,
          isCurrent: () => _isCurrentNavigation(editor),
          textAnchor: textAnchor,
          confirmAccess: () async => _canRevealDiscussion(
            await _repository.list(), comment.id, id, textAnchor,
          ),
        );
        return;
      }
      if (!mounted) return;
      final route = ModalRoute.of(context);
      if (route == null || !route.isCurrent) return;
      final repository = _repository;
      final documentId = widget.documentId;
      Navigator.of(context).pop();
      unawaited(_highlightDiscussionAfterClose(
        routeCompleted: route.completed,
        repository: repository,
        documentId: documentId,
        editor: editor,
        commentId: comment.id,
        blockId: id,
        textAnchor: textAnchor,
      ),);
    } catch (error) {
      if (mounted && !_invalidated) {
        final key = _failure(error);
        if (key == 'documentComments.forbidden' ||
            key == 'documentComments.cloudUnavailable') {
          _invalidate();
        } else {
          setState(() => _errorKey = key);
        }
      }
    } finally {
      if (mounted && !_invalidated) setState(() => _saving = false);
    }
  }

  Widget _anchor(DocumentDiscussionComment comment) {
    final id = comment.anchorBlockId!;
    final status = _page?.anchorStatuses[id];
    final key = switch (status) {
      DocumentDiscussionAnchorStatus.attached => 'documentComments.anchorAttached',
      DocumentDiscussionAnchorStatus.orphaned => 'documentComments.anchorOrphaned',
      _ => 'documentComments.anchorUnavailable',
    };
    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 8,
      children: [
        Text(key.tr(), style: Theme.of(context).textTheme.bodySmall),
        if (status == DocumentDiscussionAnchorStatus.attached && widget.sourceEditor != null)
          TextButton.icon(
            onPressed: _saving || _reading || _hasUnsentDiscussion
                ? null
                : () => unawaited(_goToAnchor(comment)),
            icon: const Icon(Icons.my_location, size: 16),
            label: Text('documentComments.goToAnchor'.tr()),
          ),
        if (status == DocumentDiscussionAnchorStatus.attached && _hasUnsentDiscussion)
          Text('documentComments.finishDraftBeforeNavigation'.tr(),
              style: Theme.of(context).textTheme.bodySmall,),
        if (status == DocumentDiscussionAnchorStatus.attached)
          TextButton.icon(
            onPressed: _saving ? null : () => unawaited(_copyAnchorLink(id)),
            icon: const Icon(Icons.link, size: 16),
            label: Text('documentComments.copyAnchorLink'.tr()),
          ),
      ],
    );
  }

  Widget _textQuote(DocumentDiscussionComment comment) {
    final text = comment.textAnchor!;
    final status = _page?.textAnchorStatuses[comment.id];
    final matches = status == DiscussionTextAnchorStatus.matchesSnapshot &&
        _liveTextMatches(widget.sourceEditor, comment.anchorBlockId, text);
    final label = matches ? 'documentComments.textSnapshotMatches'
        : status == DiscussionTextAnchorStatus.unavailable
            ? 'documentComments.textSnapshotUnavailable'
            : 'documentComments.textSnapshotChanged';
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 6),
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        border: BorderDirectional(start: BorderSide(color: Theme.of(context).colorScheme.outline)),
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label.tr(), style: Theme.of(context).textTheme.labelSmall),
          const SizedBox(height: 4),
          SelectableText(text.quote),
          if (matches && widget.sourceEditor != null)
            TextButton.icon(
              onPressed: _saving || _reading || _hasUnsentDiscussion
                  ? null : () => unawaited(_goToAnchor(comment, text: true)),
              icon: const Icon(Icons.format_color_text, size: 16),
              label: Text('documentComments.goToText'.tr()),
            ),
        ],
      ),
    );
  }

  String _date(DateTime date) {
    final local = date.toLocal();
    if (context.locale.languageCode == 'fa') {
      try {
        final jalali = Jalali.fromDateTime(local);
        String two(int value) => value.toString().padLeft(2, '0');
        return '${jalali.year}/${two(jalali.month)}/${two(jalali.day)}  '
            '${two(local.hour)}:${two(local.minute)}';
      } catch (_) {
        // Fall back to the device's locale formatter.
      }
    }
    return DateFormat.yMMMd().add_Hm().format(local);
  }

  Widget _comment(DocumentDiscussionComment comment) {
    final theme = Theme.of(context);
    final isReply = comment.replyTo != null;
    final isOwn = comment.authorId == _page?.currentUserId;
    final canReply = _page?.canComment == true && !comment.resolved;
    return Padding(
      padding: EdgeInsetsDirectional.only(
        start: isReply ? 28 : 0,
        bottom: 8,
      ),
      child: DecoratedBox(
        decoration: BoxDecoration(
          color: theme.colorScheme.surface,
          border: Border.all(color: theme.colorScheme.outlineVariant),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  CircleAvatar(
                    radius: 14,
                    backgroundColor: theme.colorScheme.surfaceContainerHighest,
                    foregroundColor: theme.colorScheme.onSurfaceVariant,
                    child: Text(comment.authorName.trim().isEmpty
                        ? '?'
                        : String.fromCharCodes(
                            comment.authorName.trim().runes.take(1),
                          ),),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          comment.authorName.trim().isEmpty
                              ? 'documentComments.unknownAuthor'.tr()
                              : comment.authorName,
                          style: theme.textTheme.titleSmall,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        Text(
                          comment.updatedAt == null
                              ? _date(comment.createdAt)
                              : '${_date(comment.updatedAt!)} · ${'documentComments.edited'.tr()}',
                          style: theme.textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  if (isOwn && _page?.canComment == true)
                    PopupMenuButton<String>(
                      tooltip: 'documentComments.actions'.tr(),
                      onSelected: (action) {
                        switch (action) {
                          case 'edit':
                            _edit(comment);
                            break;
                          case 'delete':
                            unawaited(_delete(comment));
                            break;
                          case 'resolve':
                            unawaited(_resolve(comment));
                            break;
                        }
                      },
                      itemBuilder: (context) => [
                        PopupMenuItem(
                          value: 'edit',
                          child: Text('documentComments.edit'.tr()),
                        ),
                        PopupMenuItem(
                          value: 'delete',
                          child: Text('documentComments.delete'.tr()),
                        ),
                        if (comment.id == comment.threadId)
                          PopupMenuItem(
                            value: 'resolve',
                            child: Text(comment.resolved
                                ? 'documentComments.reopen'.tr()
                                : 'documentComments.resolve'.tr(),),
                          ),
                      ],
                    ),
                ],
              ),
              if (comment.anchorBlockId != null) _anchor(comment),
              if (comment.textAnchor != null) _textQuote(comment),
              const SizedBox(height: 8),
              if (_editingCommentId == comment.id) ...[
                TextField(
                  controller: _editingDraft,
                  focusNode: _editFocus,
                  enabled: !_saving,
                  minLines: 2,
                  maxLines: 5,
                  maxLength: 4000,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    hintText: 'documentComments.composerHint'.tr(),
                    border: const OutlineInputBorder(),
                  ),
                ),
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: Wrap(
                    spacing: 8,
                    children: [
                      TextButton(
                        onPressed: _saving ? null : _cancelEdit,
                        child: Text('documentComments.cancel'.tr()),
                      ),
                      FilledButton(
                        onPressed: _saving || _editingDraft.text.trim().isEmpty
                            ? null
                            : () => unawaited(_saveEdit(comment)),
                        child: Text('documentComments.saveEdit'.tr()),
                      ),
                    ],
                  ),
                ),
              ] else
                SelectableText(comment.body),
              if (canReply && comment.id == comment.threadId)
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: TextButton.icon(
                    onPressed: _saving ? null : () => _reply(comment),
                    icon: const Icon(Icons.reply, size: 18),
                    label: Text('documentComments.reply'.tr()),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _discussionFilterChip({
    required String labelKey,
    required _DiscussionFilter filter,
    required int count,
  }) {
    return ChoiceChip(
      label: Text('${labelKey.tr()} ($count)'),
      selected: _discussionFilter == filter,
      onSelected: _saving
          ? null
          : (_) => setState(() => _discussionFilter = filter),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final page = _page;
    final threadRoots = page?.comments
            .where((comment) => comment.id == comment.threadId &&
                (_blockFilter == null || comment.anchorBlockId == _blockFilter),)
            .toList() ??
        const <DocumentDiscussionComment>[];
    final openCount = threadRoots.where((comment) => !comment.resolved).length;
    final resolvedCount =
        threadRoots.where((comment) => comment.resolved).length;
    final visibleThreadIds = threadRoots
        .where((comment) => switch (_discussionFilter) {
              _DiscussionFilter.all => true,
              _DiscussionFilter.open => !comment.resolved,
              _DiscussionFilter.resolved => comment.resolved,
            },)
        .map((comment) => comment.threadId)
        .toSet();
    final visibleComments = [
      for (final root in threadRoots)
        if (visibleThreadIds.contains(root.id)) ...[
          root,
          for (final reply in page!.comments)
            if (reply.threadId == root.id && reply.id != root.id) reply,
        ],
    ];
    final wide = MediaQuery.sizeOf(context).width >= 900;
    final content = Padding(
          padding: EdgeInsets.all(_embedded ? 12 : 20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text('documentComments.title'.tr(),
                        style: theme.textTheme.titleLarge,),
                  ),
                  IconButton(
                    tooltip: 'documentComments.close'.tr(),
                    onPressed: _requestClose,
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: theme.colorScheme.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Text('documentComments.localOnly'.tr(),
                    style: theme.textTheme.bodySmall,),
              ),
              const SizedBox(height: 12),
              if (page != null && _blockFilter != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    children: [
                      Text('documentComments.blockDiscussions'.tr()),
                      TextButton(
                        onPressed: _saving || _hasUnsentDiscussion ? null : () {
                          setState(() {
                            _blockFilter = null;
                            _attachSelectedBlock = false;
                            _discussionFilter = _DiscussionFilter.all;
                          });
                        },
                        child: Text('documentComments.showAllBlocks'.tr()),
                      ),
                    ],
                  ),
                ),
              if (page != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      _discussionFilterChip(
                        labelKey: 'documentComments.allDiscussions',
                        filter: _DiscussionFilter.all,
                        count: threadRoots.length,
                      ),
                      _discussionFilterChip(
                        labelKey: 'documentComments.openDiscussions',
                        filter: _DiscussionFilter.open,
                        count: openCount,
                      ),
                      _discussionFilterChip(
                        labelKey: 'documentComments.resolvedDiscussions',
                        filter: _DiscussionFilter.resolved,
                        count: resolvedCount,
                      ),
                    ],
                  ),
                ),
              if (_loading && page == null)
                const Expanded(
                  child: Center(child: CircularProgressIndicator.adaptive()),
                )
              else if (_errorKey != null && page == null)
                Expanded(
                  child: Center(
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_errorKey!.tr(), textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        if (!_unavailable)
                          TextButton.icon(
                            onPressed: _refresh,
                            icon: const Icon(Icons.refresh),
                            label: Text('documentComments.retry'.tr()),
                          ),
                      ],
                    ),
                  ),
                )
              else
                Expanded(
                  child: page == null || page.comments.isEmpty
                      ? Center(
                          child: Text('documentComments.empty'.tr(),
                              textAlign: TextAlign.center,),
                        )
                      : visibleComments.isEmpty
                          ? Center(
                              child: Text(
                                'documentComments.noMatchingDiscussions'.tr(),
                                textAlign: TextAlign.center,
                              ),
                            )
                          : ListView.builder(
                              itemCount: visibleComments.length,
                              itemBuilder: (_, index) =>
                                  _comment(visibleComments[index]),
                            ),
                ),
              if (_errorKey != null && page != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          _errorKey!.tr(),
                          style: TextStyle(color: theme.colorScheme.error),
                        ),
                      ),
                      TextButton.icon(
                        onPressed: _saving ? null : _refresh,
                        icon: const Icon(Icons.refresh),
                        label: Text('documentComments.retry'.tr()),
                      ),
                    ],
                  ),
                ),
              if (page?.canComment != true && _hasUnsentDiscussion)
                TextButton(
                  onPressed: _saving ? null : () {
                    _cancelComposer();
                    _cancelEdit();
                  },
                  child: Text('documentComments.discardDraft'.tr()),
                ),
              if (page?.canComment == true) ...[
                if (_replyTo == null && _blockFilter == null && _selectedTextAnchor != null) ...[
                  FilterChip(
                    label: Text('documentComments.attachSelectedText'.tr()),
                    selected: _attachText,
                    onSelected: _saving || _pendingId != null ? null : (value) => setState(() {
                      _attachText = value;
                      if (value) _attachSelectedBlock = false;
                    }),
                  ),
                  if (_attachText)
                    Text(_selectedTextAnchor!.quote, maxLines: 3, overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall,),
                ],
                if (_replyTo == null && _blockFilter == null && _selectedBlockId != null && !_attachText)
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: FilterChip(
                      label: Text('documentComments.attachSelectedBlock'.tr()),
                      selected: _attachSelectedBlock,
                      onSelected: _saving || _pendingId != null ? null : (value) => setState(() {
                        _attachSelectedBlock = value;
                        if (value) _attachText = false;
                      }),
                    ),
                  ),
                if (_replyTo != null)
                  Row(
                    children: [
                      Expanded(
                        child: Text('documentComments.replyingTo'.tr(
                            args: [_replyTo!.authorName],),),
                      ),
                      IconButton(
                        tooltip: 'documentComments.cancel'.tr(),
                        onPressed: _saving ? null : _cancelComposer,
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                TextField(
                  controller: _draft,
                  focusNode: _focus,
                  enabled: !_saving,
                  minLines: 2,
                  maxLines: 5,
                  maxLength: 4000,
                  onChanged: (_) => setState(() {}),
                  textInputAction: TextInputAction.newline,
                  decoration: InputDecoration(
                    hintText: 'documentComments.composerHint'.tr(),
                    border: const OutlineInputBorder(),
                  ),
                ),
                if (_replyTo == null &&
                    (_draft.text.isNotEmpty || _pendingId != null))
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: TextButton(
                      onPressed: _saving ? null : _cancelComposer,
                      child: Text('documentComments.discardDraft'.tr()),
                    ),
                  ),
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: FilledButton.icon(
                    onPressed: _saving || _draft.text.trim().isEmpty
                        ? null
                        : _send,
                    icon: _saving
                        ? const SizedBox.square(
                            dimension: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.send),
                    label: Text(_replyTo == null
                        ? 'documentComments.send'.tr()
                        : 'documentComments.reply'.tr(),),
                  ),
                ),
              ],
            ],
          ),
    );
    if (_embedded) return content;
    return Dialog(
      alignment: wide ? AlignmentDirectional.centerEnd : Alignment.center,
      insetPadding: EdgeInsets.symmetric(horizontal: wide ? 16 : 24, vertical: 24),
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: wide ? 420 : 620,
          maxHeight: MediaQuery.sizeOf(context).height * (wide ? 0.9 : 0.82),
        ),
        child: content,
      ),
    );
  }
}

/// Desktop toolbar uses the same composer as the document header.
ToolbarItem buildDiscussionTextCommentItem(DiscussionSidebarController sidebar) => ToolbarItem(
  id: 'local-discussion-text-comment',
  group: 4,
  isActive: (editor) => editor.editable && captureDiscussionText(editor) != null,
  builder: (context, editor, highlightColor, iconColor, tooltipBuilder) {
    final captured = captureDiscussionText(editor);
    if (captured == null) return const SizedBox.shrink();
    return IconButton(
      tooltip: 'documentComments.attachSelectedText'.tr(),
      constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
      padding: EdgeInsets.zero,
      icon: Icon(Icons.mode_comment_outlined, color: iconColor, size: 18),
      onPressed: () {
        final current = captureDiscussionText(editor);
        if (current == null || current.blockId != captured.blockId ||
            current.anchor != captured.anchor) {
          return;
        }
        sidebar.open(editor: editor, selectedBlockId: captured.blockId, textAnchor: captured.anchor);
      },
    );
  },
);
