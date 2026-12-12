import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_comment_repository.dart';
import 'package:appflowy/plugins/document/application/discussion_text_anchor.dart';
import 'package:appflowy/plugins/document/presentation/document_comments.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';

/// The actual available page width, not the physical screen width.
double discussionSidebarWidth(double availableWidth) {
  if (availableWidth < 720) return availableWidth;
  return (availableWidth * 0.36).clamp(320.0, 400.0).toDouble();
}

/// A page-owned panel. The editor subtree stays mounted when the panel opens,
/// closes or changes width; no overlay route or second EditorState on desktop.
class DocumentDiscussionSidebar extends StatefulWidget {
  const DocumentDiscussionSidebar({
    super.key,
    required this.controller,
    required this.bloc,
    required this.editor,
    required this.child,
  });

  final DiscussionSidebarController controller;
  final DocumentBloc bloc;
  final EditorState editor;
  final Widget child;

  @override
  State<DocumentDiscussionSidebar> createState() =>
      _DocumentDiscussionSidebarState();
}

class _DocumentDiscussionSidebarState extends State<DocumentDiscussionSidebar> {
  final _panel = GlobalKey<DocumentCommentsPanelState>();
  DocumentCommentRepository? _repository;
  String? _selectedBlockId;
  String? _blockFilter;
  DiscussionTextAnchor? _selectedTextAnchor;
  bool _narrow = false;

  bool get _current => mounted && !widget.editor.isDisposed &&
      !widget.bloc.isClosed && !widget.bloc.isClosing &&
      !widget.bloc.state.isDeleted && widget.bloc.isLocalMode &&
      widget.bloc.state.userProfilePB != null &&
      identical(widget.bloc.state.editorState, widget.editor) &&
      identical(DocumentBloc.findOpen(widget.bloc.documentId), widget.bloc);

  @override
  void initState() {
    super.initState();
    widget.controller.attach(this, _open);
  }

  @override
  void didUpdateWidget(covariant DocumentDiscussionSidebar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.controller, widget.controller)) {
      oldWidget.controller.detach(this);
      widget.controller.attach(this, _open);
    }
    if (!identical(oldWidget.editor, widget.editor) ||
        !identical(oldWidget.bloc, widget.bloc) || !_current) {
      _repository = null;
    }
  }

  bool _open(EditorState editor, String? selectedBlockId, String? blockFilter,
      DocumentCommentRepository? repository, DiscussionTextAnchor? textAnchor,) {
    // An attached but inactive/stale host must not fall through to a dialog
    // targeting another editor. Existing Cloud dialog fallback is retained.
    if (!_current || !identical(editor, widget.editor) ||
        !TickerMode.of(context) || ModalRoute.of(context)?.isCurrent == false) {
      return widget.bloc.isLocalMode;
    }
    if (_repository != null) {
      _panel.currentState?.requestTarget(selectedBlockId, blockFilter, textAnchor);
      return true;
    }
    final profile = widget.bloc.state.userProfilePB!;
    setState(() {
      _repository = repository ?? DocumentCommentRepository(
        documentId: widget.bloc.documentId,
        expectedAccountId: profile.id.toString(),
      );
      _selectedBlockId = selectedBlockId;
      _blockFilter = blockFilter;
      _selectedTextAnchor = textAnchor;
    });
    return true;
  }

  void _close() {
    if (!mounted) return;
    setState(() => _repository = null);
  }

  @override
  void dispose() {
    widget.controller.detach(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final repository = _current ? _repository : null;
      final open = repository != null;
      final available = constraints.maxWidth;
      _narrow = open && available < 720;
      final width = open ? discussionSidebarWidth(available) : 0.0;
      final covered = _narrow;
      return Stack(
        children: [
          Positioned.fill(
            child: Padding(
              padding: EdgeInsetsDirectional.only(end: covered ? 0 : width),
              child: ExcludeSemantics(
                excluding: covered,
                child: ExcludeFocus(
                  excluding: covered,
                  child: IgnorePointer(ignoring: covered, child: widget.child),
                ),
              ),
            ),
          ),
          if (open)
            PositionedDirectional(
              top: 0,
              bottom: 0,
              end: 0,
              width: width,
              child: Material(
                color: Theme.of(context).colorScheme.surface,
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    border: BorderDirectional(
                      start: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
                    ),
                  ),
                  child: DocumentCommentsPanel(
                    key: _panel,
                    documentId: widget.bloc.documentId,
                    sourceEditor: widget.editor,
                    selectedBlockId: _selectedBlockId,
                    initialAnchorBlockId: _blockFilter,
                    selectedTextAnchor: _selectedTextAnchor,
                    repository: repository,
                    onClose: _close,
                    canRevealInPlace: () => !_narrow,
                  ),
                ),
              ),
            ),
        ],
      );
    },
  );
}
