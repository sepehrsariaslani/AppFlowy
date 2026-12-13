import 'dart:async';

import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/default_selectable_mixin.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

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
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return MermaidBlockWidget(
      key: node.key,
      node: node,
      configuration: configuration,
      showActions: showActions(node),
      actionBuilder: (_, state) => actionBuilder(blockComponentContext, state),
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
    final appFlowyTheme = AppFlowyTheme.of(context);
    final colors = theme.colorScheme;
    final diagram = MermaidFlowchart.parse(source);
    final editable = !editor.isDisposed && editor.editable;
    Widget child = Container(
      key: widgetKey,
      padding: EdgeInsets.all(appFlowyTheme.spacing.l),
      decoration: BoxDecoration(
        color: colors.surfaceContainerLow,
        border: Border.all(color: colors.outlineVariant),
        borderRadius: BorderRadius.circular(appFlowyTheme.borderRadius.m),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Icon(Icons.account_tree_outlined, color: colors.primary),
              SizedBox(width: appFlowyTheme.spacing.m),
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
          SizedBox(height: appFlowyTheme.spacing.m),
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
    final appFlowyTheme = AppFlowyTheme.of(context);
    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          source.trim().isEmpty
              ? 'notionUi.mermaidEmpty'.tr()
              : 'notionUi.mermaidUnsupported'.tr(),
          style: appFlowyTheme.textStyle.caption.standard(
            color: colors.onSurfaceVariant,
          ),
        ),
        if (source.isNotEmpty) ...[
          SizedBox(height: appFlowyTheme.spacing.m),
          Container(
            width: double.infinity,
            padding: EdgeInsets.all(appFlowyTheme.spacing.m),
            decoration: BoxDecoration(
              color: colors.surface,
              borderRadius: BorderRadius.circular(appFlowyTheme.borderRadius.s),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: SelectableText(
              source,
              textDirection: TextDirection.ltr,
              style: appFlowyTheme.textStyle.caption
                  .standard(
                    color: colors.onSurface,
                  )
                  .copyWith(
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
    final appFlowyTheme = AppFlowyTheme.of(context);
    final colors = Theme.of(context).colorScheme;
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
          style: appFlowyTheme.textStyle.body
              .standard(
                color: colors.onSurface,
              )
              .copyWith(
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
