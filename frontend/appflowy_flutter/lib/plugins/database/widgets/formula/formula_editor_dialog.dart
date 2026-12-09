import 'dart:async';

import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/formula_expression.dart';
import 'package:appflowy/plugins/database/application/formula/formula_dependency_plan.dart';
import 'package:appflowy/plugins/database/application/formula/rollup_field_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter/material.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'computed_property_dialog_theme.dart';

class FormulaDraft {
  const FormulaDraft({required this.name, required this.expression});

  final String name;
  final String expression;
}

typedef FormulaEditorSaveHandler = Future<String?> Function(FormulaDraft draft);

Future<FormulaDraft?> showFormulaEditorDialog({
  required BuildContext context,
  required DatabaseController databaseController,
  String? initialName,
  String? initialExpression,
  String? initialFieldId,
  Widget Function(String expression)? rowPreviewBuilder,
  FormulaEditorSaveHandler? onSave,
}) {
  return showComputedPropertyDialog<FormulaDraft>(
    context: context,
    builder: (context) => _FormulaEditorDialog(
      databaseController: databaseController,
      initialName: initialName,
      initialExpression: initialExpression,
      initialFieldId: initialFieldId,
      rowPreviewBuilder: rowPreviewBuilder,
      onSave: onSave,
    ),
  );
}

class _FormulaEditorDialog extends StatefulWidget {
  const _FormulaEditorDialog({
    required this.databaseController,
    this.initialName,
    this.initialExpression,
    this.initialFieldId,
    this.rowPreviewBuilder,
    this.onSave,
  });

  final DatabaseController databaseController;
  final String? initialName;
  final String? initialExpression;
  final String? initialFieldId;
  final Widget Function(String expression)? rowPreviewBuilder;
  final FormulaEditorSaveHandler? onSave;

  @override
  State<_FormulaEditorDialog> createState() => _FormulaEditorDialogState();
}

class _FormulaEditorDialogState extends State<_FormulaEditorDialog> {
  final _formKey = GlobalKey<FormState>();
  late final _nameController = TextEditingController(
    text: widget.initialName ?? 'databaseFormulaEditor.defaultName'.tr(),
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
        throw FormatException('databaseFormulaEditor.propertyChanged'.tr());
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

  late final _expressionController = _FormulaSyntaxController(
    text: _initialExpression(),
  );
  final _formulaFocus = FocusNode();
  Timer? _previewTimer;
  String? _previewExpression;
  String? _scheduledSource;
  bool _previewPending = false;
  String? _previewError;
  String? _saveError;
  bool _isSaving = false;
  String _query = '';
  (String, String, String)? _activeHelp;
  String _functionLabel(String name) =>
      'databaseFormulaEditor.functions.$name'.tr();
  late final List<FieldInfo> _availableFields =
      widget.databaseController.fieldController.fieldInfos
          .where(
            (field) => field.id != widget.initialFieldId,
          )
          .toList(growable: false);

  @override
  void initState() {
    super.initState();
    _expressionController.addListener(_schedulePreview);
    _schedulePreview();
  }

  void _schedulePreview() {
    if (widget.rowPreviewBuilder == null) return;
    final source = _expressionController.text;
    if (_scheduledSource == source) return;
    _scheduledSource = source;
    _previewTimer?.cancel();
    _previewPending = true;
    _previewTimer = Timer(const Duration(milliseconds: 350), () {
      if (!mounted) return;
      try {
        final bound = _bindExpression(_expressionController.text.trim());
        FormulaDependencyPlan.forController(
          controller: widget.databaseController,
          rootId: widget.initialFieldId ?? '',
          expression: bound,
        );
        setState(() {
          _previewExpression = bound;
          _previewError = null;
          _previewPending = false;
        });
      } catch (error) {
        setState(() {
          _previewExpression = null;
          _previewError = error is FormatException
              ? error.message.toString()
              : error.toString();
          _previewPending = false;
        });
      }
    });
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _previewTimer?.cancel();
    _expressionController.removeListener(_schedulePreview);
    _nameController.dispose();
    _expressionController.dispose();
    _formulaFocus.dispose();
    super.dispose();
  }

  void _insertProperty(FieldInfo field) {
    final reference = _evaluator.displayPropertyNames(
      'prop(' +
          FormulaExpressionEvaluator.quotePropertyReference(field.id) +
          ')',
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
    _formulaFocus.requestFocus();
  }

  static const _functions = <(String, String, String)>[
    ('if', 'شرط', 'if(true, "بله", "خیر")'),
    ('ifs', 'چند شرط', 'ifs(true, 1, 0)'),
    ('empty', 'بررسی مقدار خالی', 'empty("")'),
    ('length', 'طول متن یا فهرست', 'length("متن")'),
    ('sum', 'مجموع اعداد', 'sum([1, 2, 3])'),
    ('add', 'جمع دو عدد', 'add(5, 10)'),
    ('subtract', 'تفریق دو عدد', 'subtract(10, 5)'),
    ('multiply', 'ضرب دو عدد', 'multiply(5, 10)'),
    ('divide', 'تقسیم دو عدد', 'divide(5, 10)'),
    ('mod', 'باقی‌مانده تقسیم', 'mod(5, 10)'),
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
    (
      'dateBetween',
      'اختلاف تاریخ',
      'dateBetween(today(), parseDate("2024-01-01"), "days")'
    ),
    ('formatDate', 'قالب نمایش تاریخ', 'formatDate(today(), "YYYY/MM/DD")'),
    ('let', 'تعریف متغیر', 'let(x, 2, x * 3)'),
    ('style', 'قالب‌بندی و رنگ متن', 'style("متن", "b", "green")'),
    ('unstyle', 'حذف قالب‌بندی متن', 'unstyle(style("متن", "b"))'),
    ('link', 'ساخت لینک', 'link("جزئیات", "https://example.com")'),
    ('and', 'همه شرط‌ها', 'and(true, false)'),
    ('or', 'حداقل یک شرط', 'or(true, false)'),
    ('not', 'معکوس شرط', 'not(true)'),
    ('equal', 'مقایسه برابری', 'equal(1, 1)'),
    ('unequal', 'مقایسه نابرابری', 'unequal(1, 2)'),
    ('substring', 'بخشی از متن', 'substring("Notion", 0, 3)'),
    ('contains', 'جست‌وجو در متن', 'contains("Notion", "ot")'),
    ('test', 'آزمون عبارت منظم', 'test("Notion", "Not")'),
    ('match', 'تمام تطبیق‌ها', 'match("Notion Notion", "Not")'),
    ('replace', 'جایگزینی اولین تطبیق', 'replace("Notion", "N", "M")'),
    ('split', 'جدا کردن متن', 'split("a,b", ",")'),
    ('repeat', 'تکرار متن', 'repeat("a", 3)'),
    ('trim', 'حذف فاصله ابتدا و انتها', 'trim(" متن ")'),
    ('lower', 'حروف کوچک', 'lower("ABC")'),
    ('upper', 'حروف بزرگ', 'upper("abc")'),
    ('abs', 'قدر مطلق', 'abs(-2)'),
    ('ceil', 'گرد کردن به بالا', 'ceil(2.1)'),
    ('floor', 'گرد کردن به پایین', 'floor(2.9)'),
    ('sqrt', 'ریشه دوم', 'sqrt(9)'),
    ('cbrt', 'ریشه سوم', 'cbrt(8)'),
    ('pow', 'توان', 'pow(2, 3)'),
    ('ln', 'لگاریتم طبیعی', 'ln(2)'),
    ('log10', 'لگاریتم پایه ده', 'log10(100)'),
    ('log2', 'لگاریتم پایه دو', 'log2(8)'),
    ('exp', 'توان عدد اویلر', 'exp(1)'),
    ('sign', 'علامت عدد', 'sign(-2)'),
    ('pi', 'عدد پی', 'pi()'),
    ('e', 'عدد اویلر', 'e()'),
    ('min', 'کمینه', 'min([1, 2])'),
    ('max', 'بیشینه', 'max([1, 2])'),
    ('median', 'میانه', 'median([1, 2, 3])'),
    ('dateSubtract', 'کاهش مدت از تاریخ', 'dateSubtract(today(), 1, "days")'),
    ('dateRange', 'بازه تاریخ', 'dateRange(today(), today())'),
    ('dateStart', 'آغاز بازه', 'dateStart(dateRange(today(), today()))'),
    ('dateEnd', 'پایان بازه', 'dateEnd(dateRange(today(), today()))'),
    ('parseDate', 'خواندن تاریخ ISO', 'parseDate("2024-01-01")'),
    ('timestamp', 'زمان یونیکس', 'timestamp(now())'),
    ('fromTimestamp', 'تاریخ از زمان یونیکس', 'fromTimestamp(1689024900000)'),
    ('year', 'سال میلادی', 'year(today())'),
    ('month', 'ماه میلادی', 'month(today())'),
    ('day', 'روز هفته', 'day(today())'),
    ('date', 'روز ماه', 'date(today())'),
    ('week', 'هفته ISO', 'week(today())'),
    ('hour', 'ساعت', 'hour(now())'),
    ('minute', 'دقیقه', 'minute(now())'),
    ('at', 'عضو در موقعیت', 'at([1, 2, 3], 1)'),
    ('first', 'اولین عضو', 'first([1, 2])'),
    ('last', 'آخرین عضو', 'last([1, 2])'),
    ('slice', 'برش فهرست', 'slice([1, 2, 3], 1)'),
    ('concat', 'ادغام فهرست‌ها', 'concat([1], [2])'),
    ('sort', 'مرتب‌سازی', 'sort([3, 1, 2])'),
    ('reverse', 'معکوس فهرست', 'reverse([1, 2])'),
    ('includes', 'وجود عضو در فهرست', 'includes([1, 2], 2)'),
    ('find', 'اولین عضو مطابق شرط', 'find([1, 2], current > 1)'),
    ('findIndex', 'موقعیت اولین عضو', 'findIndex([1, 2], current > 1)'),
    ('some', 'حداقل یک عضو مطابق شرط', 'some([1, 2], current > 1)'),
    ('every', 'تمام اعضای مطابق شرط', 'every([1, 2], current > 0)'),
    ('flat', 'تخت کردن فهرست', 'flat([[1], [2]])'),
    ('id', 'شناسه صفحه', 'id()'),
    ('lets', 'تعریف چند متغیر', 'lets(x, 1, y, 2, x + y)'),
  ];

  Widget _completionPanel() => ValueListenableBuilder<TextEditingValue>(
        valueListenable: _expressionController,
        builder: (context, value, _) {
          final selection = value.selection;
          if (!selection.isValid ||
              !selection.isCollapsed ||
              (value.isComposingRangeValid && !value.composing.isCollapsed)) {
            return const SizedBox.shrink();
          }
          final offset = selection.extentOffset;
          if (offset < 0 || offset > value.text.length) {
            return const SizedBox.shrink();
          }
          final before = value.text.substring(0, offset);
          final match = RegExp(r'[A-Za-z_][A-Za-z0-9_]*$').firstMatch(before);
          if (match == null) return const SizedBox.shrink();
          // Do not suggest functions within strings or block comments, including
          // incomplete literals that the highlighter cannot yet recognize.
          String? quote;
          var comment = false;
          for (var i = 0; i < match.start; i++) {
            final char = before[i];
            if (comment) {
              if (before.startsWith('*/', i)) {
                comment = false;
                i++;
              }
            } else if (quote != null) {
              if (char == r'\') {
                i++;
              } else if (char == quote) {
                quote = null;
              }
            } else if (before.startsWith('/*', i)) {
              comment = true;
              i++;
            } else if (char == '"' || char == "'") {
              quote = char;
            }
          }
          if (comment || quote != null) return const SizedBox.shrink();
          final prefix = match.group(0)!.toLowerCase();
          final suggestions = _functions
              .where((entry) =>
                  entry.$1.toLowerCase().startsWith(prefix) &&
                  entry.$1.toLowerCase() != prefix,)
              .take(6)
              .toList();
          if (suggestions.isEmpty) return const SizedBox.shrink();
          return Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Wrap(spacing: 4, runSpacing: 4, children: [
              for (final entry in suggestions)
                ActionChip(
                  avatar: const Icon(Icons.functions, size: 14),
                  label: Text(entry.$1, textDirection: TextDirection.ltr),
                  onPressed: () {
                    final current = _expressionController.value;
                    if (current.text != value.text ||
                        current.selection != selection) {
                      return;
                    }
                    var end = offset;
                    while (end < value.text.length &&
                        RegExp('[A-Za-z0-9_]').hasMatch(value.text[end])) {
                      end++;
                    }
                    final hasParen =
                        end < value.text.length && value.text[end] == '(';
                    final insertion = entry.$1 + (hasParen ? '' : '()');
                    _expressionController.value = TextEditingValue(
                      text:
                          value.text.replaceRange(match.start, end, insertion),
                      selection: TextSelection.collapsed(
                          offset: match.start + entry.$1.length + 1,),
                    );
                    _formulaFocus.requestFocus();
                    setState(() => _activeHelp = (
                          entry.$1,
                          _functionLabel(entry.$1),
                          entry.$3,
                        ),);
                  },
                ),
            ],),
          );
        },
      );

  Widget _referencePanel(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    bool matches(String value) =>
        value.toLowerCase().contains(_query.toLowerCase());
    final fields = _availableFields.where((field) => matches(field.name));
    final functions = _functions.where((item) =>
        matches(item.$1) || matches(_functionLabel(item.$1)),);
    final builtins = <(String, String, String)>[
      ('true', 'databaseFormulaEditor.operators.true'.tr(), 'true'),
      ('false', 'databaseFormulaEditor.operators.false'.tr(), 'false'),
      ('current', 'databaseFormulaEditor.operators.current'.tr(), 'current'),
      ('index', 'databaseFormulaEditor.operators.index'.tr(), 'index'),
      ('+', 'databaseFormulaEditor.operators.add'.tr(), '+'),
      ('-', 'databaseFormulaEditor.operators.subtract'.tr(), '-'),
      ('*', 'databaseFormulaEditor.operators.multiply'.tr(), '*'),
      ('/', 'databaseFormulaEditor.operators.divide'.tr(), '/'),
      ('%', 'databaseFormulaEditor.operators.modulo'.tr(), '5 % 2'),
      ('^', 'databaseFormulaEditor.operators.power'.tr(), '2 ^ 3'),
      ('&&', 'databaseFormulaEditor.operators.and'.tr(), 'true && false'),
      ('||', 'databaseFormulaEditor.operators.or'.tr(), 'true || false'),
      ('!', 'databaseFormulaEditor.operators.not'.tr(), '!true'),
      ('==', 'databaseFormulaEditor.operators.equal'.tr(), '=='),
      ('!=', 'databaseFormulaEditor.operators.notEqual'.tr(), '!='),
      ('>', 'databaseFormulaEditor.operators.greater'.tr(), '>'),
      ('<', 'databaseFormulaEditor.operators.less'.tr(), '<'),
      ('>=', 'databaseFormulaEditor.operators.greaterOrEqual'.tr(), '>='),
      ('<=', 'databaseFormulaEditor.operators.lessOrEqual'.tr(), '<='),
      ('?', 'databaseFormulaEditor.operators.ternary'.tr(), 'true ? 1 : 0'),
    ].where((item) => matches(item.$1) || matches(item.$2));

    Widget section(String title) => Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(8, 10, 8, 4),
          child: Text(title,
              style: theme.textTheme.bodySmall?.copyWith(
                  color: colors.onSurfaceVariant, fontWeight: FontWeight.w600,),),
        );
    Widget item((String, String, String) entry, VoidCallback insert,
            {IconData icon = Icons.functions,}) =>
        MouseRegion(
          onEnter: (_) => setState(() => _activeHelp = entry),
          child: ListTile(
            dense: true,
            minTileHeight: 32,
            visualDensity: VisualDensity.compact,
            leading: Icon(icon, size: 16, color: colors.onSurfaceVariant),
            title: Text(entry.$1, maxLines: 1, overflow: TextOverflow.ellipsis),
            selected: _activeHelp == entry,
            onTap: () {
              setState(() => _activeHelp = entry);
              insert();
            },
          ),
        );
    final help = _activeHelp;
    final list =
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      TextField(
        onChanged: (value) => setState(() => _query = value.trim()),
        decoration: InputDecoration(
          prefixIcon: Icon(Icons.search, size: 16),
          hintText: 'databaseFormulaEditor.searchHint'.tr(),
        ),
      ),
      const SizedBox(height: 4),
      Expanded(
          child: ListView(children: [
        if (fields.isNotEmpty)
          section('databaseFormulaEditor.properties'.tr()),
        for (final field in fields) ...[
          item((
            field.name,
            'databaseFormulaEditor.currentProperty'.tr(),
            'prop(' +
                FormulaExpressionEvaluator.quotePropertyReference(field.name) +
                ')'
          ), () => _insertProperty(field), icon: Icons.view_column_outlined,),
          if (field.fieldType == FieldType.Relation)
            item((
              '${field.name} · ${'databaseFormulaEditor.relatedProperty'.tr()}',
              'databaseFormulaEditor.relatedTargetField'.tr(),
              'current.prop("...")'
            ), () => _insertRelatedProperty(field), icon: Icons.link,),
        ],
        if (builtins.isNotEmpty)
          section('databaseFormulaEditor.operatorsSection'.tr()),
        for (final entry in builtins)
          item(entry, () => _insertExpression(entry.$3), icon: Icons.code),
        if (functions.isNotEmpty)
          section('databaseFormulaEditor.functionsSection'.tr()),
        for (final entry in functions)
          item(
            (entry.$1, _functionLabel(entry.$1), entry.$3),
            () => _insertExpression(entry.$3),
          ),
      ],),),
    ],);
    Widget details() => Padding(
          padding: const EdgeInsets.all(12),
          child: help == null
              ? Text(
                  'databaseFormulaEditor.helpHint'.tr(),
                  style: theme.textTheme.bodySmall,)
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                      Text(help.$1, style: theme.textTheme.titleMedium),
                      const SizedBox(height: 8),
                      Text(help.$2),
                      const SizedBox(height: 12),
                      Text('databaseFormulaEditor.example'.tr(),
                          style: theme.textTheme.bodySmall,),
                      const SizedBox(height: 4),
                      DecoratedBox(
                        decoration: BoxDecoration(
                            color: colors.surfaceContainerHighest,
                            borderRadius: BorderRadius.circular(4),),
                        child: Padding(
                            padding: const EdgeInsets.all(8),
                            child: SelectableText(help.$3,
                                textDirection: TextDirection.ltr,),),
                      ),
                    ],),
        );
    return LayoutBuilder(builder: (context, constraints) {
      if (constraints.maxWidth < 480) {
        return SizedBox(
            height: 300,
            child: Column(children: [
              Expanded(child: list),
              if (help != null) details(),
            ],),);
      }
      return SizedBox(
          height: 248,
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Expanded(flex: 2, child: list),
            VerticalDivider(width: 20, color: colors.outlineVariant),
            Expanded(flex: 3, child: SingleChildScrollView(child: details())),
          ],),);
    },);
  }

  Future<void> _insertRelatedProperty(FieldInfo relationField) async {
    try {
      final targetFields = await RollupFieldService.targetPropertiesForRelation(
        databaseController: widget.databaseController,
        relationFieldId: relationField.id,
        rootFieldId: widget.initialFieldId,
      );
      if (!mounted) return;
      if (targetFields.isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('databaseFormulaEditor.targetNoProperties'.tr()),
          ),
        );
        return;
      }
      final targetField = await showDatabaseFeatureDialog<RollupTargetProperty>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          title: Text(
            'databaseFormulaEditor.relatedPropertiesTitle'
                .tr(namedArgs: {'name': relationField.name}),
          ),
          content: SizedBox(
            width: 380,
            height: 320,
            child: ListView.builder(
              itemCount: targetFields.length,
              itemBuilder: (context, index) {
                final field = targetFields[index];
                return ListTile(
                  title: Text(field.isRollup
                      ? 'databaseFormulaGraph.nestedProperty'
                          .tr(args: [field.name])
                      : field.name,),
                  trailing: field.field.isPrimary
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
              child: Text('databaseFormulaEditor.cancel'.tr()),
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

  Future<void> _save() async {
    if (_isSaving) return;
    if (!_formKey.currentState!.validate()) return;
    final draft = FormulaDraft(
      name: _nameController.text.trim(),
      expression: _bindExpression(_expressionController.text.trim()),
    );
    final onSave = widget.onSave;
    if (onSave == null) {
      Navigator.of(context).pop(draft);
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() {
      _isSaving = true;
      _saveError = null;
    });
    String? saveError;
    try {
      saveError = await onSave(draft);
    } catch (_) {
      saveError = 'notionParity.saveFailed'.tr();
    }
    if (!mounted) return;
    if (saveError != null && saveError.trim().isEmpty) {
      saveError = 'notionParity.saveFailed'.tr();
    }
    setState(() {
      _isSaving = false;
      _saveError = saveError;
    });
    if (saveError == null) Navigator.of(context).pop(draft);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isEditing = widget.initialExpression != null;
    return PopScope<FormulaDraft>(
      canPop: !_isSaving,
      child: AlertDialog(
        backgroundColor: Theme.of(context).colorScheme.surface,
        elevation: 3,
        shape: computedPropertyDialogShape(context),
        insetPadding: const EdgeInsets.symmetric(horizontal: 20, vertical: 24),
        titlePadding: const EdgeInsetsDirectional.fromSTEB(18, 16, 18, 6),
        contentPadding: const EdgeInsetsDirectional.fromSTEB(18, 8, 18, 12),
        actionsPadding: const EdgeInsetsDirectional.fromSTEB(12, 0, 12, 12),
        titleTextStyle: Theme.of(context).textTheme.titleLarge,
        contentTextStyle: Theme.of(context).textTheme.bodyMedium,
        title: Text(
          isEditing
              ? 'databaseFormulaEditor.editTitle'.tr()
              : 'databaseFormulaEditor.createTitle'.tr(),
        ),
        content: SizedBox(
          width: 740,
          child: AbsorbPointer(
            absorbing: _isSaving,
            child: Form(
              key: _formKey,
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextFormField(
                      controller: _nameController,
                      autofocus: false,
                      textAlign: TextAlign.start,
                      style: Theme.of(context).textTheme.bodyMedium,
                      decoration: InputDecoration(
                        labelText: 'databaseFormulaEditor.fieldName'.tr(),
                      ),
                      validator: (value) =>
                          value == null || value.trim().isEmpty
                              ? 'databaseFormulaEditor.fieldNameRequired'.tr()
                              : null,
                    ),
                    const SizedBox(height: 16),
                    Text('databaseFormulaEditor.expressionLabel'.tr(),
                        style: theme.textTheme.labelLarge,),
                    const SizedBox(height: 6),
                    TextFormField(
                      controller: _expressionController,
                      focusNode: _formulaFocus,
                      autofocus: true,
                      autovalidateMode: AutovalidateMode.onUserInteraction,
                      minLines: 4,
                      maxLines: 10,
                      textDirection: TextDirection.ltr,
                      textAlign: TextAlign.left,
                      style: theme.textTheme.bodyMedium?.copyWith(
                          fontFamily: 'RobotoMono',
                          fontWeight: FontWeight.w400,),
                      decoration: InputDecoration(
                        hintText: 'databaseFormulaEditor.expressionHint'.tr(),
                        alignLabelWithHint: true,
                      ),
                      validator: (value) {
                        if (value == null || value.trim().isEmpty) {
                          return 'databaseFormulaEditor.expressionRequired'.tr();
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
                                FieldType.Translate =>
                                  'databaseFormulaEditor.example'.tr(),
                                FieldType.Number ||
                                FieldType.Time ||
                                FieldType.Checklist ||
                                FieldType.Media =>
                                  1,
                                FieldType.Checkbox => true,
                                FieldType.MultiSelect => ['نمونه'],
                                FieldType.DateTime ||
                                FieldType.CreatedTime ||
                                FieldType.LastEditedTime =>
                                  DateTime(2024, 1, 1),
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
                        } catch (_) {
                          return 'databaseFormulaEditor.validationFailed'.tr();
                        }
                      },
                    ),
                    _completionPanel(),
                    if (widget.rowPreviewBuilder != null) ...[
                      const SizedBox(height: 8),
                      Text('databaseFormulaEditor.currentRowPreview'.tr(),
                          style: theme.textTheme.bodySmall,),
                      const SizedBox(height: 4),
                      Container(
                        constraints: const BoxConstraints(minHeight: 36),
                        decoration: BoxDecoration(
                          border: Border.all(
                              color: theme.colorScheme.outlineVariant,),
                          borderRadius: BorderRadius.circular(4),
                        ),
                        child: _previewPending
                            ? const LinearProgressIndicator(minHeight: 2)
                            : _previewError != null
                                ? Padding(
                                    padding: const EdgeInsets.all(8),
                                    child: Text(_previewError!,
                                        style: TextStyle(
                                            color: theme.colorScheme.error,),),)
                                : _previewExpression == null
                                    ? const SizedBox.shrink()
                                    : KeyedSubtree(
                                        key: ValueKey(_previewExpression),
                                        child: widget.rowPreviewBuilder!(
                                            _previewExpression!,),),
                      ),
                    ],
                    const SizedBox(height: 10),
                    _referencePanel(context),
                    const SizedBox(height: 8),
                    Text(
                        'databaseFormulaEditor.stableIdNote'.tr(),
                        style: theme.textTheme.bodySmall,),
                    if (_saveError != null) ...[
                      const SizedBox(height: 8),
                      Semantics(
                        liveRegion: true,
                        child: Text(
                          _saveError!,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.error,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
        actions: [
          TextButton(
            onPressed: _isSaving ? null : () => Navigator.of(context).pop(),
            child: Text('databaseFormulaEditor.cancel'.tr()),
          ),
          FilledButton(
            onPressed: _isSaving ? null : _save,
            child: _isSaving
                ? Semantics(
                    label: 'databaseFormulaGraph.saving'.tr(),
                    child: const SizedBox.square(
                      dimension: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  )
                : Text(
                    isEditing
                        ? 'databaseFormulaEditor.save'.tr()
                        : 'databaseFormulaEditor.create'.tr(),
                  ),
          ),
        ],
      ),
    );
  }
}

/// Paint syntax tokens without modifying the source or IME composing text.
class _FormulaSyntaxController extends TextEditingController {
  _FormulaSyntaxController({super.text});

  static final _pattern = RegExp(
    r'''/\*[\s\S]*?\*/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b[0-9]+(?:\.[0-9]+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[+\-*/%^!<>=?:&|]+''',
  );

  @override
  TextSpan buildTextSpan({
    required BuildContext context,
    TextStyle? style,
    required bool withComposing,
  }) {
    if (withComposing &&
        value.isComposingRangeValid &&
        !value.composing.isCollapsed) {
      return super.buildTextSpan(
          context: context, style: style, withComposing: withComposing,);
    }
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final children = <TextSpan>[];
    var offset = 0;
    for (final match in _pattern.allMatches(text)) {
      if (match.start > offset) {
          children.add(TextSpan(text: text.substring(offset, match.start)));
      }
      final token = match.group(0)!;
      final color = token.startsWith('/*')
          ? theme.colorScheme.onSurfaceVariant
          : token.startsWith('"') || token.startsWith("'")
              ? (dark ? const Color(0xFF8FBD83) : const Color(0xFF448361))
              : RegExp('^[0-9]').hasMatch(token)
                  ? (dark ? const Color(0xFFE0A66E) : const Color(0xFF976D57))
                  : RegExp('^[A-Za-z_]').hasMatch(token)
                      ? (dark
                          ? const Color(0xFFC0A1DE)
                          : const Color(0xFF6940A5))
                      : theme.colorScheme.onSurfaceVariant;
      children.add(TextSpan(text: token, style: TextStyle(color: color)));
      offset = match.end;
    }
    if (offset < text.length) {
        children.add(TextSpan(text: text.substring(offset)));
    }
    return TextSpan(style: style, children: children);
  }
}
