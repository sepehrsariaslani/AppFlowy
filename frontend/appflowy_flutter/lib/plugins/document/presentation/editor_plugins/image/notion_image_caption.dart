import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

const notionImageCaptionKey = 'caption';

String notionImageCaption(Node node) {
  final value = node.attributes[notionImageCaptionKey];
  return value is String ? value : '';
}

class NotionImageCaption extends StatefulWidget {
  const NotionImageCaption({super.key, required this.node, required this.editorState});
  final Node node;
  final EditorState editorState;

  @override
  State<NotionImageCaption> createState() => _NotionImageCaptionState();
}

class _NotionImageCaptionState extends State<NotionImageCaption> {
  bool _editing = false;
  bool get _editable => !widget.editorState.isDisposed && widget.editorState.editable;

  Future<void> _edit() async {
    if (_editing || !_editable || !mounted) return;
    final editor = widget.editorState;
    final id = widget.node.id;
    final original = notionImageCaption(widget.node);
    _editing = true;
    try {
      final value = await showDialog<String>(
        context: context,
        builder: (_) => NotionCaptionDialog(initial: original),
      );
      if (!mounted || editor != widget.editorState || !_editable ||
          value == null || value == original) {
        return;
      }
      final current = editor.getNodeAtPath(widget.node.path);
      if (current == null || current.id != id ||
          notionImageCaption(current) != original) {
        return;
      }
      await editor.apply(editor.transaction
        ..updateNode(current, {notionImageCaptionKey: value}),);
    } finally {
      _editing = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final caption = notionImageCaption(widget.node);
    final colors = Theme.of(context).colorScheme;
    if (caption.isEmpty && !_editable) return const SizedBox.shrink();
    final text = Text(
      caption.isEmpty ? 'notionUi.imageAddCaption'.tr() : caption,
      style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),
      textAlign: TextAlign.start,
    );
    if (!_editable) return Padding(padding: const EdgeInsets.all(8), child: text);
    return Tooltip(
      message: 'notionUi.imageEditCaption'.tr(),
      child: InkWell(
        borderRadius: BorderRadius.circular(6),
        onTap: _edit,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 44),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            child: Align(alignment: AlignmentDirectional.centerStart, child: text),
          ),
        ),
      ),
    );
  }
}

class NotionCaptionDialog extends StatefulWidget {
  const NotionCaptionDialog({super.key, required this.initial});
  final String initial;

  @override
  State<NotionCaptionDialog> createState() => NotionCaptionDialogState();
}

class NotionCaptionDialogState extends State<NotionCaptionDialog> {
  late final TextEditingController _controller;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initial);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    scrollable: true,
    title: Text('notionUi.imageCaption'.tr()),
    content: SizedBox(
      width: 380,
      child: TextField(
        autofocus: true,
        controller: _controller,
        minLines: 2,
        maxLines: 6,
        decoration: InputDecoration(
          hintText: 'notionUi.imageCaptionHint'.tr(),
          border: const OutlineInputBorder(),
        ),
      ),
    ),
    actions: [
      TextButton(onPressed: () => Navigator.pop(context),
        child: Text(LocaleKeys.button_cancel.tr()),),
      FilledButton(onPressed: () => Navigator.pop(context, _controller.text.trim()),
        child: Text(LocaleKeys.button_done.tr()),),
    ],
  );
}
