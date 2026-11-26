import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:flutter/material.dart';

class FormulaDraft {
  const FormulaDraft({required this.name, required this.expression});

  final String name;
  final String expression;
}

Future<FormulaDraft?> showFormulaEditorDialog({
  required BuildContext context,
  required DatabaseController databaseController,
  String? initialName,
  String? initialExpression,
  String? initialFieldId,
}) {
  return showDialog<FormulaDraft>(
    context: context,
    builder: (context) => _FormulaEditorDialog(
      databaseController: databaseController,
      initialName: initialName,
      initialExpression: initialExpression,
      initialFieldId: initialFieldId,
    ),
  );
}

class _FormulaEditorDialog extends StatefulWidget {
  const _FormulaEditorDialog({
    required this.databaseController,
    this.initialName,
    this.initialExpression,
    this.initialFieldId,
  });

  final DatabaseController databaseController;
  final String? initialName;
  final String? initialExpression;
  final String? initialFieldId;

  @override
  State<_FormulaEditorDialog> createState() => _FormulaEditorDialogState();
}

class _FormulaEditorDialogState extends State<_FormulaEditorDialog> {
  final _formKey = GlobalKey<FormState>();
  late final _nameController = TextEditingController(
    text: widget.initialName ?? 'فرمول جدید',
  );
  late final _expressionController = TextEditingController(
    text: widget.initialExpression ?? '',
  );
  late final List<FieldInfo> _availableFields =
      widget.databaseController.fieldController.fieldInfos
          .where(
            (field) =>
                field.id != widget.initialFieldId &&
                !widget.databaseController.isFormulaField(field.id) &&
                !widget.databaseController.isRollupField(field.id),
          )
          .toList(growable: false);

  @override
  void dispose() {
    _nameController.dispose();
    _expressionController.dispose();
    super.dispose();
  }

  void _insertProperty(FieldInfo field) {
    final editingValue = _expressionController.value;
    final selection = editingValue.selection;
    final start =
        selection.isValid ? selection.start : editingValue.text.length;
    final end = selection.isValid ? selection.end : editingValue.text.length;
    final reference = 'prop("${field.id}")';
    final text = editingValue.text.replaceRange(start, end, reference);
    _expressionController.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: start + reference.length),
    );
  }

  void _save() {
    if (!_formKey.currentState!.validate()) return;
    Navigator.of(context).pop(
      FormulaDraft(
        name: _nameController.text.trim(),
        expression: _expressionController.text.trim(),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isEditing = widget.initialExpression != null;
    return AlertDialog(
      title: Text(isEditing ? 'ویرایش فرمول' : 'ساخت ویژگی فرمولی'),
      content: SizedBox(
        width: 560,
        child: Form(
          key: _formKey,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                TextFormField(
                  controller: _nameController,
                  autofocus: true,
                  decoration: const InputDecoration(
                    labelText: 'نام ویژگی',
                    border: OutlineInputBorder(),
                  ),
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'نام را وارد کن.'
                      : null,
                ),
                const SizedBox(height: 16),
                Text(
                  'فرمول',
                  style: theme.textTheme.labelLarge,
                  textAlign: TextAlign.start,
                ),
                const SizedBox(height: 6),
                TextFormField(
                  controller: _expressionController,
                  minLines: 2,
                  maxLines: 5,
                  textDirection: TextDirection.ltr,
                  textAlign: TextAlign.left,
                  style: const TextStyle(fontFamily: 'monospace'),
                  decoration: const InputDecoration(
                    hintText: 'prop("شناسهٔ ویژگی") * 2',
                    border: OutlineInputBorder(),
                    alignLabelWithHint: true,
                  ),
                  validator: (value) {
                    if (value == null || value.trim().isEmpty) {
                      return 'فرمول را وارد کن.';
                    }
                    try {
                      const FormulaExpressionEvaluator().evaluate(
                        value,
                        propertyValue: (_) => 0,
                      );
                      return null;
                    } on FormatException catch (error) {
                      return error.message.toString();
                    }
                  },
                ),
                const SizedBox(height: 12),
                Text(
                  'برای افزودن ویژگی، روی نام آن بزن تا شناسهٔ ثابتش وارد فرمول شود.',
                  style: theme.textTheme.bodySmall,
                ),
                const SizedBox(height: 8),
                if (_availableFields.isEmpty)
                  Text(
                    'برای استفاده از فرمول، ابتدا یک ویژگی دیگر در دیتابیس بساز.',
                    style: theme.textTheme.bodySmall,
                  )
                else
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (final field in _availableFields)
                        ActionChip(
                          label: Text(field.name),
                          onPressed: () => _insertProperty(field),
                        ),
                    ],
                  ),
                const SizedBox(height: 12),
                Text(
                  'عملگرهای ریاضی، مقایسه و منطق؛ شرط کوتاه مثل «شرط ? true : false»؛ آرایه‌هایی مثل [1, 2]؛ و توابع متن، فهرست، عدد و تاریخ پشتیبانی می‌شوند. نمونه‌ها: map([1, 2], current + index)، filter، ifs، replaceAll، formatNumber، dateAdd و formatDate.',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: const Text('انصراف'),
        ),
        FilledButton(
          onPressed: _save,
          child: Text(isEditing ? 'ذخیره' : 'ساخت ویژگی'),
        ),
      ],
    );
  }
}
