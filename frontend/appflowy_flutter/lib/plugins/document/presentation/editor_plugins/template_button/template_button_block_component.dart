import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/mobile_block_action_buttons.dart';
import 'package:appflowy/shared/markdown_to_document.dart';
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
}

Node templateButtonNode({
  required String label,
  String markdown = '',
}) {
  return Node(
    type: TemplateButtonBlockKeys.type,
    attributes: {
      TemplateButtonBlockKeys.label: label,
      TemplateButtonBlockKeys.markdown: markdown,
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

  String get label =>
      node.attributes[TemplateButtonBlockKeys.label] as String? ??
      'notionTemplateButton.defaultLabel'.tr();

  String get markdown =>
      node.attributes[TemplateButtonBlockKeys.markdown] as String? ?? '';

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
            onPressed: editorState.editable ? _insertTemplate : null,
            icon: const Icon(Icons.add, size: 18),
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

  Future<void> _insertTemplate() async {
    if (!editorState.editable) return;
    final source = markdown.trim();
    if (source.isEmpty) {
      await showEditingDialog();
      return;
    }

    try {
      final nodes = customMarkdownToDocument(source)
          .root
          .children
          .map((child) => child.deepCopy())
          .toList();
      if (nodes.isEmpty) {
        await showEditingDialog();
        return;
      }

      final insertPath = node.path.next;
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

  Future<void> showEditingDialog() async {
    if (!editorState.editable) return;
    final labelController = TextEditingController(text: label);
    final markdownController = TextEditingController(text: markdown);
    final draft = await showDialog<_TemplateButtonDraft>(
      context: context,
      builder: (dialogContext) => AlertDialog(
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
                TextField(
                  controller: markdownController,
                  minLines: 5,
                  maxLines: 12,
                  keyboardType: TextInputType.multiline,
                  decoration: InputDecoration(
                    labelText: 'notionTemplateButton.templateContent'.tr(),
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
              Navigator.of(dialogContext).pop(
                _TemplateButtonDraft(
                  label: trimmedLabel,
                  markdown: markdownController.text,
                ),
              );
            },
            child: Text('save'.tr()),
          ),
        ],
      ),
    );
    labelController.dispose();
    markdownController.dispose();
    if (draft == null || !mounted) return;

    final transaction = editorState.transaction
      ..updateNode(node, {
        TemplateButtonBlockKeys.label: draft.label,
        TemplateButtonBlockKeys.markdown: draft.markdown,
      });
    await editorState.apply(transaction);
  }
}

class _TemplateButtonDraft {
  const _TemplateButtonDraft({required this.label, required this.markdown});

  final String label;
  final String markdown;
}
