import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter/material.dart';
import 'computed_property_dialog_theme.dart';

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
  return showComputedPropertyDialog<FormulaDraft>(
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
  static const _evaluator = FormulaExpressionEvaluator();

  Map<String, String> get _currentPropertyNames => {
        for (final field
            in widget.databaseController.fieldController.fieldInfos)
          field.id: field.name,
      };

  // Do not silently retarget an open expression if a property is renamed
  // or replaced while this dialog is open.
  late final Map<String, String> _propertyNames = _currentPropertyNames;

  String _bindExpression(String expression) {
    final bound = _evaluator.bindPropertyNames(expression, _propertyNames);
    final current = _currentPropertyNames;
    for (final id in _evaluator.referencedFieldIds(bound)) {
      if (!current.containsKey(id) || current[id] != _propertyNames[id]) {
        throw const FormatException(
          'ویژگی‌ها تغییر کرده‌اند؛ ویرایشگر فرمول را دوباره باز کن.',
        );
      }
    }
    return bound;
  }

  String _initialExpression() {
    final expression = widget.initialExpression ?? '';
    try {
      return _evaluator.displayPropertyNames(expression, _propertyNames);
    } on FormatException {
      // Keep old invalid expressions editable rather than losing their content.
      return expression;
    }
  }

  late final _expressionController = TextEditingController(
    text: _initialExpression(),
  );
  late final List<FieldInfo> _availableFields =
      widget.databaseController.fieldController.fieldInfos
          .where(
            (field) => field.id != widget.initialFieldId,
          )
          .toList(growable: false);

  @override
  void dispose() {
    _nameController.dispose();
    _expressionController.dispose();
    super.dispose();
  }

  void _insertProperty(FieldInfo field) {
    final reference = _evaluator.displayPropertyNames(
      'prop(' + FormulaExpressionEvaluator.quotePropertyReference(field.id) + ')',
      _propertyNames,
    );
    _insertExpression(reference);
  }

  void _insertExpression(String expression) {
    final editingValue = _expressionController.value;
    final selection = editingValue.selection;
    final start =
        selection.isValid ? selection.start : editingValue.text.length;
    final end = selection.isValid ? selection.end : editingValue.text.length;
    final text = editingValue.text.replaceRange(start, end, expression);
    _expressionController.value = TextEditingValue(
      text: text,
      selection: TextSelection.collapsed(offset: start + expression.length),
    );
  }

  static const _functions = <(String, String, String)>[
    ('if', 'شرط', 'if(true, "بله", "خیر")'),
    ('ifs', 'چند شرط', 'ifs(true, 1, 0)'),
    ('empty', 'بررسی مقدار خالی', 'empty("")'),
    ('length', 'طول متن یا فهرست', 'length("متن")'),
    ('sum', 'مجموع اعداد', 'sum([1, 2, 3])'),
    ('mean', 'میانگین اعداد', 'mean([1, 2, 3])'),
    ('round', 'گرد کردن عدد', 'round(12.345, 2)'),
    ('toNumber', 'تبدیل به عدد', 'toNumber("12")'),
    ('format', 'تبدیل به متن', 'format(1234)'),
    ('formatNumber', 'قالب‌بندی عدد', 'formatNumber(1234, "number", 0)'),
    ('replaceAll', 'جایگزینی متن', 'replaceAll("متن", "م", "س")'),
    ('map', 'تبدیل اعضای فهرست', '[1, 2].map(current * 2)'),
    ('filter', 'فیلتر اعضای فهرست', '[1, 2].filter(current > 1)'),
    ('unique', 'مقادیر یکتا', 'unique([1, 1, 2])'),
    ('join', 'اتصال اعضای فهرست', 'join(["الف", "ب"], ", ")'),
    ('now', 'تاریخ و زمان فعلی', 'now()'),
    ('today', 'تاریخ امروز', 'today()'),
    ('dateAdd', 'افزودن مدت به تاریخ', 'dateAdd(today(), 7, "days")'),
    ('dateBetween', 'اختلاف تاریخ', 'dateBetween(today(), parseDate("2024-01-01"), "days")'),
    ('formatDate', 'قالب نمایش تاریخ', 'formatDate(today(), "YYYY/MM/DD")'),
    ('let', 'تعریف متغیر', 'let(x, 2, x * 3)'),
    ('style', 'قالب‌بندی و رنگ متن', 'style("متن", "b", "green")'),
    ('unstyle', 'حذف قالب‌بندی متن', 'unstyle(style("متن", "b"))'),
    ('link', 'ساخت لینک', 'link("جزئیات", "https://example.com")'),
  ];

  Future<void> _showFunctionBrowser() async {
    var query = '';
    final example = await showDatabaseFeatureDialog<String>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setDialogState) {
          final matches = _functions.where((item) =>
              item.$1.toLowerCase().contains(query.toLowerCase()) ||
              item.$2.contains(query)).toList();
          return AlertDialog(
            title: const Text('توابع فرمول'),
            content: SizedBox(
              width: 420,
              height: 360,
              child: Column(
                children: [
                  TextField(
                    autofocus: true,
                    onChanged: (value) => setDialogState(() => query = value.trim()),
                    decoration: const InputDecoration(
                      prefixIcon: Icon(Icons.search),
                      hintText: 'جست‌وجوی تابع یا توضیح',
                    ),
                  ),
                  const SizedBox(height: 8),
                  Expanded(
                    child: matches.isEmpty
                        ? const Center(child: Text('تابعی پیدا نشد.'))
                        : ListView.builder(
                            itemCount: matches.length,
                            itemBuilder: (context, index) {
                              final (name, description, snippet) = matches[index];
                              return ListTile(
                                title: Text(name, textDirection: TextDirection.ltr),
                                subtitle: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(description),
                                    Text(snippet, textDirection: TextDirection.ltr),
                                  ],
                                ),
                                onTap: () => Navigator.of(context).pop(snippet),
                              );
                            },
                          ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
    if (example != null && mounted) _insertExpression(example);
  }

  Future<void> _insertRelatedProperty(FieldInfo relationField) async {
    try {
      final targetFields = await RollupFieldService.targetFieldsForRelation(
        databaseController: widget.databaseController,
        relationFieldId: relationField.id,
      );
      if (!mounted) return;
      if (targetFields.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('ویژگی معمولی در دیتابیس مقصد پیدا نشد.'),
          ),
        );
        return;
      }
      final targetField = await showDatabaseFeatureDialog<FieldInfo>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: Text('ویژگی‌های «${relationField.name}»'),
          content: SizedBox(
            width: 380,
            height: 320,
            child: ListView.builder(
              itemCount: targetFields.length,
              itemBuilder: (context, index) {
                final field = targetFields[index];
                return ListTile(
                  title: Text(field.name),
                  trailing: field.isPrimary
                      ? const Icon(Icons.title_rounded, size: 18)
                      : null,
                  onTap: () => Navigator.of(dialogContext).pop(field),
                );
              },
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('انصراف'),
            ),
          ],
        ),
      );
      if (targetField == null || !mounted) return;
      _insertExpression(
        'map(prop("${relationField.id}"), '
        'current.prop("${targetField.id}"))',
      );
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(error.toString())),
      );
    }
  }

  void _save() {
    if (!_formKey.currentState!.validate()) return;
    Navigator.of(context).pop(
      FormulaDraft(
        name: _nameController.text.trim(),
        expression: _bindExpression(_expressionController.text.trim()),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isEditing = widget.initialExpression != null;
    return AlertDialog(
      backgroundColor: Theme.of(context).colorScheme.surface,
      elevation: 3,
      shape: computedPropertyDialogShape(context),
      insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
      titlePadding: const EdgeInsetsDirectional.fromSTEB(18, 16, 18, 6),
      contentPadding: const EdgeInsetsDirectional.fromSTEB(18, 8, 18, 12),
      actionsPadding: const EdgeInsetsDirectional.fromSTEB(12, 0, 12, 12),
      titleTextStyle: Theme.of(context).textTheme.titleLarge,
      contentTextStyle: Theme.of(context).textTheme.bodyMedium,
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
                  textAlign: TextAlign.start,
                  style: Theme.of(context).textTheme.bodyMedium,
                  decoration: const InputDecoration(
                    labelText: 'نام ویژگی',
                  ),
                  validator: (value) => value == null || value.trim().isEmpty
                      ? 'نام را وارد کن.'
                      : null,
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: Text('فرمول', style: theme.textTheme.labelLarge),
                    ),
                    TextButton.icon(
                      onPressed: _showFunctionBrowser,
                      icon: const Icon(Icons.functions, size: 18),
                      label: const Text('توابع'),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                TextFormField(
                  controller: _expressionController,
                  minLines: 4,
                  maxLines: 10,
                  textDirection: TextDirection.ltr,
                  textAlign: TextAlign.left,
                  style: theme.textTheme.bodyMedium?.copyWith(fontFamily: 'RobotoMono', fontWeight: FontWeight.w400),
                  decoration: const InputDecoration(
                    hintText: 'prop("قیمت") * 2',
                    alignLabelWithHint: true,
                  ),
                  validator: (value) {
                    if (value == null || value.trim().isEmpty) {
                      return 'فرمول را وارد کن.';
                    }
                    try {
                      final bound = _bindExpression(value);
                      FormulaDependencyPlan.forController(
                        controller: widget.databaseController,
                        rootId: widget.initialFieldId ?? '',
                        expression: bound,
                      );
                      _evaluator.evaluate(
                        bound,
                        pageId: 'preview',
                        propertyValue: (fieldId) {
                          final field = widget
                              .databaseController.fieldController
                              .getField(fieldId);
                          // Use typed examples, not a numeric placeholder for
                          // every field. This is still a sample evaluation,
                          // not a static type checker or a live row preview.
                          return switch (field?.fieldType) {
                            FieldType.RichText ||
                            FieldType.SingleSelect ||
                            FieldType.URL ||
                            FieldType.Summary ||
                            FieldType.Translate => 'نمونه',
                            FieldType.Number || FieldType.Time ||
                            FieldType.Checklist || FieldType.Media => 1,
                            FieldType.Checkbox => true,
                            FieldType.MultiSelect => ['نمونه'],
                            FieldType.DateTime ||
                            FieldType.CreatedTime ||
                            FieldType.LastEditedTime => DateTime(2024, 1, 1),
                            FieldType.Relation => [
                                const FormulaPageReference(
                                  id: 'preview',
                                  properties: {},
                                ),
                              ],
                            _ => 0,
                          };
                        },
                      );
                      return null;
                    } on FormatException catch (error) {
                      return error.message.toString();
                    }
                  },
                ),
                const SizedBox(height: 12),
                Text(
                  'برای افزودن ویژگی، روی نام آن بزن یا نامش را در prop بنویس. شناسهٔ ثابت هنگام ذخیره ثبت می‌شود.',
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
                      for (final field in _availableFields) ...[
                        ActionChip(
                          label: Text(field.name),
                          onPressed: () => _insertProperty(field),
                        ),
                        if (field.fieldType == FieldType.Relation)
                          ActionChip(
                            avatar: const Icon(Icons.link_rounded, size: 16),
                            label: Text('${field.name} · ویژگی مرتبط'),
                            onPressed: () => _insertRelatedProperty(field),
                          ),
                      ],
                    ],
                  ),
                const SizedBox(height: 12),
                Text(
                  'عملگرهای ریاضی، مقایسه و منطق؛ شرط کوتاه مثل «شرط ? true : false»؛ آرایه‌هایی مثل [1, 2]؛ و توابع متن، فهرست، عدد و تاریخ پشتیبانی می‌شوند. شناسهٔ این صفحه را با id() بگیر؛ برای صفحهٔ مرتبط از current.id() و current.name() استفاده کن. متغیر موقت: let(x, 2, x * 3) یا lets(x, 1, y, 2, x + y). برای propertyهای مرتبط: prop("شناسهٔ Relation").filter(current.prop("شناسهٔ ویژگی") != "انجام‌شده"). شکل تابعی map(prop(...), ...) هم پشتیبانی می‌شود.',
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
