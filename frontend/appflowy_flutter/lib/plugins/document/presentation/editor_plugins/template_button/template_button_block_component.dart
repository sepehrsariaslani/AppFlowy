import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/mobile_block_action_buttons.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/sub_page/sub_page_block_component.dart';
import 'package:appflowy/shared/markdown_to_document.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:universal_platform/universal_platform.dart';

class TemplateButtonBlockKeys {
  const TemplateButtonBlockKeys._();

  static const String type = 'template_button';
  static const String label = 'label';
  static const String markdown = 'markdown';
  static const String action = 'action';
  static const String pageTitle = 'page_title';
}

class TemplateButtonAction {
  const TemplateButtonAction._();

  static const String insertContent = 'insert_content';
  static const String createChildPage = 'create_child_page';
}

Node templateButtonNode({
  required String label,
  String markdown = '',
  String action = TemplateButtonAction.insertContent,
  String pageTitle = '',
}) {
  return Node(
    type: TemplateButtonBlockKeys.type,
    attributes: {
      TemplateButtonBlockKeys.label: label,
      TemplateButtonBlockKeys.markdown: markdown,
      TemplateButtonBlockKeys.action: action,
      TemplateButtonBlockKeys.pageTitle: pageTitle,
    },
  );
}

class TemplateButtonBlockComponentBuilder extends BlockComponentBuilder {
  TemplateButtonBlockComponentBuilder({super.configuration});

  @override
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return TemplateButtonBlockComponentWidget(
      key: node.key,
      node: node,
      configuration: configuration,
      showActions: showActions(node),
      actionBuilder: (context, state) => actionBuilder(
        blockComponentContext,
        state,
      ),
      actionTrailingBuilder: (context, state) => actionTrailingBuilder(
        blockComponentContext,
        state,
      ),
    );
  }

  @override
  BlockComponentValidate get validate => (node) =>
      node.children.isEmpty &&
      node.attributes[TemplateButtonBlockKeys.label] is String &&
      node.attributes[TemplateButtonBlockKeys.markdown] is String;
}

class TemplateButtonBlockComponentWidget extends BlockComponentStatefulWidget {
  const TemplateButtonBlockComponentWidget({
    super.key,
    required super.node,
    super.showActions,
    super.actionBuilder,
    super.actionTrailingBuilder,
    super.configuration = const BlockComponentConfiguration(),
  });

  @override
  State<TemplateButtonBlockComponentWidget> createState() =>
      TemplateButtonBlockComponentWidgetState();
}

class TemplateButtonBlockComponentWidgetState
    extends State<TemplateButtonBlockComponentWidget>
    with BlockComponentConfigurable {
  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  Node get node => widget.node;

  late final EditorState editorState = context.read<EditorState>();
  bool _isRunningAction = false;

  String get label =>
      node.attributes[TemplateButtonBlockKeys.label] as String? ??
      'notionTemplateButton.defaultLabel'.tr();

  String get markdown =>
      node.attributes[TemplateButtonBlockKeys.markdown] as String? ?? '';

  String get action =>
      node.attributes[TemplateButtonBlockKeys.action] as String? ??
      TemplateButtonAction.insertContent;

  String get pageTitle =>
      node.attributes[TemplateButtonBlockKeys.pageTitle] as String? ?? '';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget child = Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        border: Border.all(color: theme.dividerColor),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          FilledButton.icon(
            onPressed: editorState.editable && !_isRunningAction
                ? _runAction
                : null,
            icon: _isRunningAction
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Icon(
                    action == TemplateButtonAction.createChildPage
                        ? Icons.note_add_outlined
                        : Icons.add,
                    size: 18,
                  ),
            label: Text(label),
          ),
          if (editorState.editable)
            IconButton(
              tooltip: 'notionTemplateButton.configure'.tr(),
              onPressed: showEditingDialog,
              icon: const Icon(Icons.settings_outlined, size: 20),
            ),
        ],
      ),
    );

    if (widget.showActions && widget.actionBuilder != null) {
      child = BlockComponentActionWrapper(
        node: node,
        actionBuilder: widget.actionBuilder!,
        actionTrailingBuilder: widget.actionTrailingBuilder,
        child: child,
      );
    }

    if (UniversalPlatform.isMobile) {
      child = MobileBlockActionButtons(
        node: node,
        editorState: editorState,
        child: child,
      );
    }

    return Padding(padding: padding, child: child);
  }

  Future<void> _runAction() async {
    if (_isRunningAction || !editorState.editable) return;
    final buttonId = node.id;
    final selectedAction = action;
    setState(() => _isRunningAction = true);
    try {
      final parentViewId = context.read<DocumentBloc>().documentId;
      final canEdit = await canWriteView(parentViewId);
      if (!mounted) return;
      if (!canEdit) {
        _showActionError('notionTemplateButton.permissionDenied');
        return;
      }

      if (selectedAction == TemplateButtonAction.createChildPage) {
        await _createChildPage(parentViewId, buttonId);
      } else {
        await _insertTemplate(buttonId);
      }
    } catch (_) {
      _showActionError(
        selectedAction == TemplateButtonAction.createChildPage
            ? 'notionTemplateButton.createPageFailed'
            : 'notionTemplateButton.insertFailed',
      );
    } finally {
      if (mounted) setState(() => _isRunningAction = false);
    }
  }

  void _showActionError(String key) {
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(content: Text(key.tr())),
    );
  }

  List<Node> _markdownNodes() {
    final source = markdown.trim();
    if (source.isEmpty) return const [];

    return customMarkdownToDocument(source)
        .root
        .children
        .map((child) => child.deepCopy())
        .toList();
  }

  Future<void> _insertTemplate(String buttonId) async {
    try {
      final nodes = _markdownNodes();
      if (nodes.isEmpty) {
        await showEditingDialog();
        return;
      }

      final currentNode = _findNodeById(editorState.document.root, buttonId);
      if (currentNode == null || !editorState.editable) {
        throw StateError('Template button is no longer available.');
      }
      final insertPath = currentNode.path.next;
      final transaction = editorState.transaction
        ..insertNodes(insertPath, nodes)
        ..afterSelection = Selection.collapsed(
          Position(path: insertPath.nextNPath(nodes.length - 1)),
        );
      await editorState.apply(transaction);
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('notionTemplateButton.insertFailed'.tr())),
      );
    }
  }

  Future<void> _createChildPage(String parentViewId, String buttonId) async {
    if (pageTitle.trim().isEmpty) {
      await showEditingDialog();
      return;
    }

    ViewPB? createdView;
    Node? pageReference;
    var referenceInsertAttempted = false;
    var failureKey = 'notionTemplateButton.createPageFailed';
    try {
      final markdownNodes = _markdownNodes();
      final document = Document.blank()..insert([0], markdownNodes);
      final createResult = await ViewBackendService.createView(
        parentViewId: parentViewId,
        name: pageTitle.trim(),
        layoutType: ViewLayoutPB.Document,
        initialDataBytes:
            DocumentDataPBFromTo.fromDocument(document)?.writeToBuffer(),
      );
      createdView = createResult.fold((view) => view, (_) => null);
      if (createdView == null) throw StateError('Child page creation failed.');
      if (!mounted) throw StateError('Template editor was closed.');

      // The parent permission may have changed while the page was created.
      final canEdit = await canWriteView(parentViewId);
      if (!mounted) throw StateError('Template editor was closed.');
      if (!canEdit) {
        failureKey = 'notionTemplateButton.permissionDenied';
        throw StateError('Parent page is no longer writable.');
      }

      final currentNode = _findNodeById(editorState.document.root, buttonId);
      if (currentNode == null || !editorState.editable) {
        throw StateError('Template button is no longer available.');
      }

      pageReference = Node(
        type: SubPageBlockKeys.type,
        attributes: {SubPageBlockKeys.viewId: createdView!.id},
      );
      final transaction = editorState.transaction
        ..insertNode(currentNode.path.next, pageReference!);
      referenceInsertAttempted = true;
      await editorState.apply(transaction);
      if (_findNodeById(editorState.document.root, pageReference!.id) == null) {
        throw StateError('Child page reference was not inserted.');
      }
    } catch (_) {
      // If the editor closed during apply, the reference may already have been
      // committed. Keep the child page instead of risking deletion of a linked
      // page when its final state can no longer be inspected.
      final referenceWasInserted = pageReference != null &&
          referenceInsertAttempted &&
          (!mounted ||
              _findNodeById(editorState.document.root, pageReference!.id) !=
                  null);
      if (referenceWasInserted) return;

      var rollbackFailed = false;
      if (createdView != null) {
        try {
          rollbackFailed =
              (await ViewBackendService.deleteView(viewId: createdView!.id))
                  .isFailure;
        } catch (_) {
          rollbackFailed = true;
        }
      }
      _showActionError(
        rollbackFailed
            ? 'notionTemplateButton.createPageRollbackFailed'
            : failureKey,
      );
    }
  }

  Node? _findNodeById(Node root, String id) {
    if (root.id == id) return root;
    for (final child in root.children) {
      final found = _findNodeById(child, id);
      if (found != null) return found;
    }
    return null;
  }

  Future<void> showEditingDialog() async {
    if (!editorState.editable) return;
    final labelController = TextEditingController(text: label);
    final markdownController = TextEditingController(text: markdown);
    final pageTitleController = TextEditingController(text: pageTitle);
    var selectedAction = action;
    final draft = await showDialog<_TemplateButtonDraft>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text('notionTemplateButton.configure'.tr()),
          content: SizedBox(
            width: 440,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: labelController,
                    decoration: InputDecoration(
                      labelText: 'notionTemplateButton.buttonLabel'.tr(),
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    value: selectedAction,
                    decoration: InputDecoration(
                      labelText: 'notionTemplateButton.action'.tr(),
                      border: const OutlineInputBorder(),
                    ),
                    items: [
                      DropdownMenuItem(
                        value: TemplateButtonAction.insertContent,
                        child: Text(
                          'notionTemplateButton.insertContentAction'.tr(),
                        ),
                      ),
                      DropdownMenuItem(
                        value: TemplateButtonAction.createChildPage,
                        child: Text(
                          'notionTemplateButton.createChildPageAction'.tr(),
                        ),
                      ),
                    ],
                    onChanged: (value) {
                      if (value == null) return;
                      setDialogState(() => selectedAction = value);
                    },
                  ),
                  if (selectedAction ==
                      TemplateButtonAction.createChildPage) ...[
                    const SizedBox(height: 12),
                    TextField(
                      controller: pageTitleController,
                      decoration: InputDecoration(
                        labelText: 'notionTemplateButton.pageTitle'.tr(),
                        border: const OutlineInputBorder(),
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  TextField(
                    controller: markdownController,
                    minLines: 5,
                    maxLines: 12,
                    keyboardType: TextInputType.multiline,
                    decoration: InputDecoration(
                      labelText:
                          selectedAction == TemplateButtonAction.createChildPage
                              ? 'notionTemplateButton.pageContent'.tr()
                              : 'notionTemplateButton.templateContent'.tr(),
                      helperText: 'notionTemplateButton.markdownHint'.tr(),
                      alignLabelWithHint: true,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: Text('cancel'.tr()),
            ),
            FilledButton(
              onPressed: () {
                final trimmedLabel = labelController.text.trim();
                if (trimmedLabel.isEmpty) return;
                if (selectedAction == TemplateButtonAction.createChildPage &&
                    pageTitleController.text.trim().isEmpty) {
                  return;
                }
                Navigator.of(dialogContext).pop(
                  _TemplateButtonDraft(
                    label: trimmedLabel,
                    markdown: markdownController.text,
                    action: selectedAction,
                    pageTitle: pageTitleController.text.trim(),
                  ),
                );
              },
              child: Text('save'.tr()),
            ),
          ],
        ),
      ),
    );
    labelController.dispose();
    markdownController.dispose();
    pageTitleController.dispose();
    if (draft == null || !mounted) return;

    final transaction = editorState.transaction
      ..updateNode(node, {
        TemplateButtonBlockKeys.label: draft.label,
        TemplateButtonBlockKeys.markdown: draft.markdown,
        TemplateButtonBlockKeys.action: draft.action,
        TemplateButtonBlockKeys.pageTitle: draft.pageTitle,
      });
    await editorState.apply(transaction);
  }
}

class _TemplateButtonDraft {
  const _TemplateButtonDraft({
    required this.label,
    required this.markdown,
    required this.action,
    required this.pageTitle,
  });

  final String label;
  final String markdown;
  final String action;
  final String pageTitle;
}
