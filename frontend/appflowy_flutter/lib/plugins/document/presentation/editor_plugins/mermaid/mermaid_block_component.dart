import 'dart:async';

import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/default_selectable_mixin.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

import 'mermaid_flowchart.dart';

class MermaidBlockKeys {
  const MermaidBlockKeys._();

  static const String type = 'mermaid';
  static const String source = 'source';
}

const _starterDiagram = 'graph TD\n  A[Start] --> B[End]';

Node mermaidBlockNode({String source = _starterDiagram}) => Node(
      type: MermaidBlockKeys.type,
      attributes: {MermaidBlockKeys.source: source},
    );

class MermaidBlockComponentBuilder extends BlockComponentBuilder {
  MermaidBlockComponentBuilder({super.configuration});

  @override
  BlockComponentValidate get validate => (node) =>
      node.children.isEmpty &&
      (node.attributes[MermaidBlockKeys.source] == null ||
          node.attributes[MermaidBlockKeys.source] is String);

  @override
  BlockComponentWidget build(BlockComponentContext context) {
    final node = context.node;
    return MermaidBlockWidget(
      key: node.key,
      node: node,
      configuration: configuration,
      showActions: showActions(node),
      actionBuilder: (_, state) => actionBuilder(context, state),
    );
  }
}

class MermaidBlockWidget extends BlockComponentStatefulWidget {
  const MermaidBlockWidget({
    super.key,
    required super.node,
    super.configuration = const BlockComponentConfiguration(),
    super.showActions,
    super.actionBuilder,
  });

  @override
  State<MermaidBlockWidget> createState() => _MermaidBlockWidgetState();
}

class _MermaidBlockWidgetState
    extends DefaultSelectableMixinState<MermaidBlockWidget>
    with BlockComponentConfigurable {
  bool _dialogOpen = false;

  @override
  Node get node => widget.node;

  @override
  Node get currentNode => widget.node;

  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  EdgeInsets get boxPadding => padding;

  String get source =>
      widget.node.attributes[MermaidBlockKeys.source] as String? ?? '';

  Future<void> _editSource(EditorState editor) async {
    if (_dialogOpen || editor.isDisposed || !editor.editable) return;
    final initialSource = source;
    final nodeId = widget.node.id;
    _dialogOpen = true;
    try {
      final result = await showDialog<String>(
        context: context,
        builder: (_) => _MermaidSourceDialog(source: initialSource),
      );
      if (!mounted || editor.isDisposed || !editor.editable || result == null) {
        return;
      }
      final current = editor.getNodeAtPath(widget.node.path);
      if (current == null ||
          current.id != nodeId ||
          current.attributes[MermaidBlockKeys.source] != initialSource) {
        return;
      }
      await editor.apply(
        editor.transaction
          ..updateNode(current, {MermaidBlockKeys.source: result}),
      );
    } finally {
      _dialogOpen = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final editor = context.read<EditorState>();
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final diagram = MermaidFlowchart.parse(source);
    final editable = !editor.isDisposed && editor.editable;
    Widget child = Container(
      key: widgetKey,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: colors.surfaceContainerLow,
        border: Border.all(color: colors.outlineVariant),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Icon(Icons.account_tree_outlined, color: colors.primary),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'notionUi.mermaidBlock'.tr(),
                  style: theme.textTheme.titleSmall,
                ),
              ),
              Tooltip(
                message: 'notionUi.mermaidEdit'.tr(),
                child: TextButton.icon(
                  onPressed:
                      editable ? () => unawaited(_editSource(editor)) : null,
                  icon: const Icon(Icons.edit_outlined),
                  label: Text('notionUi.mermaidEdit'.tr()),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (diagram != null)
            MermaidFlowchartPreview(
              diagram: diagram,
              textDirection: Directionality.of(context),
            )
          else
            _UnsupportedMermaidSource(source: source),
        ],
      ),
    );
    if (widget.showActions && widget.actionBuilder != null) {
      child = BlockComponentActionWrapper(
        node: widget.node,
        actionBuilder: widget.actionBuilder!,
        child: child,
      );
    }
    return Padding(padding: padding, child: child);
  }
}

class _UnsupportedMermaidSource extends StatelessWidget {
  const _UnsupportedMermaidSource({required this.source});

  final String source;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          source.trim().isEmpty
              ? 'notionUi.mermaidEmpty'.tr()
              : 'notionUi.mermaidUnsupported'.tr(),
          style: theme.textTheme.bodySmall?.copyWith(
            color: colors.onSurfaceVariant,
          ),
        ),
        if (source.isNotEmpty) ...[
          const SizedBox(height: 8),
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(6),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: SelectableText(
              source,
              textDirection: TextDirection.ltr,
              style: theme.textTheme.bodySmall?.copyWith(
                fontFamily: 'monospace',
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _MermaidSourceDialog extends StatefulWidget {
  const _MermaidSourceDialog({required this.source});

  final String source;

  @override
  State<_MermaidSourceDialog> createState() => _MermaidSourceDialogState();
}

class _MermaidSourceDialogState extends State<_MermaidSourceDialog> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.source);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('notionUi.mermaidEdit'.tr()),
      content: SizedBox(
        width: 520,
        child: TextField(
          controller: _controller,
          autofocus: true,
          minLines: 8,
          maxLines: 16,
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.left,
          style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                fontFamily: 'monospace',
              ),
          decoration: InputDecoration(
            labelText: 'notionUi.mermaidSource'.tr(),
            helperText: 'notionUi.mermaidSyntaxHint'.tr(),
            alignLabelWithHint: true,
            border: const OutlineInputBorder(),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text('button.cancel'.tr()),
        ),
        FilledButton(
          onPressed: () => Navigator.pop(context, _controller.text),
          child: Text('button.done'.tr()),
        ),
      ],
    );
  }
}
