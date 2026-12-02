import 'dart:math' as math;

import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

class QuickCaptureDialog extends StatefulWidget {
  const QuickCaptureDialog({
    super.key,
    required this.onSave,
  });

  final Future<void> Function(String title, String content) onSave;

  @override
  State<QuickCaptureDialog> createState() => _QuickCaptureDialogState();
}

class _QuickCaptureDialogState extends State<QuickCaptureDialog> {
  final _titleController = TextEditingController();
  final _contentController = TextEditingController();
  bool _isSaving = false;
  String? _errorKey;

  @override
  void dispose() {
    _titleController.dispose();
    _contentController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_isSaving) return;
    final content = _contentController.text;
    if (content.trim().isEmpty) {
      setState(() => _errorKey = 'notionUi.quickCaptureEmpty');
      return;
    }

    final firstLine = content
        .split('\n')
        .map((line) => line.trim())
        .firstWhere((line) => line.isNotEmpty, orElse: () => '');
    final suggestedTitle = String.fromCharCodes(firstLine.runes.take(80));
    final title = _titleController.text.trim().isNotEmpty
        ? _titleController.text.trim()
        : (suggestedTitle.isEmpty
            ? 'notionUi.quickCaptureDefaultTitle'.tr()
            : suggestedTitle);

    setState(() {
      _isSaving = true;
      _errorKey = null;
    });
    try {
      await widget.onSave(title, content);
      if (mounted) Navigator.of(context).pop();
    } catch (_) {
      if (mounted) setState(() => _errorKey = 'notionUi.quickCaptureFailed');
    } finally {
      if (mounted) setState(() => _isSaving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final appFlowyTheme = AppFlowyTheme.of(context);
    final colors = Theme.of(context).colorScheme;
    final width = math
        .min(MediaQuery.sizeOf(context).width - 48, 560.0)
        .clamp(0.0, 560.0)
        .toDouble();

    return AlertDialog(
      title: Row(
        children: [
          Icon(Icons.bolt_outlined, color: colors.primary),
          SizedBox(width: appFlowyTheme.spacing.m),
          Expanded(child: Text('notionUi.quickCapture'.tr())),
        ],
      ),
      content: SingleChildScrollView(
        child: SizedBox(
          width: width,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: _titleController,
                textInputAction: TextInputAction.next,
                onChanged: (_) {
                  if (_errorKey != null) setState(() => _errorKey = null);
                },
                decoration: InputDecoration(
                  labelText: 'notionUi.quickCaptureTitle'.tr(),
                  hintText: 'notionUi.quickCaptureTitleHint'.tr(),
                  border: const OutlineInputBorder(),
                ),
              ),
              SizedBox(height: appFlowyTheme.spacing.m),
              TextField(
                controller: _contentController,
                autofocus: true,
                minLines: 6,
                maxLines: 12,
                textCapitalization: TextCapitalization.sentences,
                onChanged: (_) {
                  if (_errorKey != null) setState(() => _errorKey = null);
                },
                decoration: InputDecoration(
                  labelText: 'notionUi.quickCaptureContent'.tr(),
                  hintText: 'notionUi.quickCaptureContentHint'.tr(),
                  alignLabelWithHint: true,
                  border: const OutlineInputBorder(),
                ),
              ),
              if (_errorKey != null) ...[
                SizedBox(height: appFlowyTheme.spacing.s),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    _errorKey!.tr(),
                    style: appFlowyTheme.textStyle.caption.standard(
                      color: colors.error,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _isSaving ? null : () => Navigator.of(context).pop(),
          child: Text('button.cancel'.tr()),
        ),
        FilledButton.icon(
          onPressed: _isSaving ? null : _save,
          icon: _isSaving
              ? const SizedBox.square(
                  dimension: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.save_outlined),
          label: Text('notionUi.quickCaptureSave'.tr()),
        ),
      ],
    );
  }
}
