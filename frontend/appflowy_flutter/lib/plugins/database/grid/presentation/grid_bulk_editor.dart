import 'package:appflowy/plugins/database/domain/bulk_cell_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

String bulkText(BuildContext context, String fa, String en) =>
    context.locale.languageCode == 'fa' ? fa : en;

class GridBulkEditDraft {
  const GridBulkEditDraft(this.field, this.value);
  final FieldPB field;
  final String value;
}

class GridBulkEditor extends StatefulWidget {
  const GridBulkEditor({super.key, required this.fields, required this.rowCount});
  final List<FieldPB> fields;
  final int rowCount;

  @override
  State<GridBulkEditor> createState() => _GridBulkEditorState();
}

class _GridBulkEditorState extends State<GridBulkEditor> {
  final _value = TextEditingController();
  FieldPB? _field;
  bool _checked = true;
  bool _confirmed = false;

  @override
  void dispose() {
    _value.dispose();
    super.dispose();
  }

  String? get _encoded => _field == null ? null :
      BulkCellValues.encode(_field!.fieldType, _value.text, checked: _checked);

  @override
  Widget build(BuildContext context) {
    final value = _encoded;
    final colors = Theme.of(context).colorScheme;
    return AlertDialog(
      scrollable: true,
      title: Text(bulkText(context, 'ویرایش گروهی', 'Bulk edit')),
      content: SizedBox(
        width: 420,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(bulkText(context, 'تعداد ردیف‌های انتخاب‌شده: ${widget.rowCount}',
              'Selected rows: ${widget.rowCount}')),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              isExpanded: true,
              value: _field?.id,
              decoration: InputDecoration(
                labelText: bulkText(context, 'ویژگی', 'Property'),
              ),
              items: widget.fields.map((field) => DropdownMenuItem(
                value: field.id,
                child: Text(field.name, overflow: TextOverflow.ellipsis),
              )).toList(),
              onChanged: (id) => setState(() {
                _field = widget.fields.where((f) => f.id == id).firstOrNull;
                _value.clear();
                _checked = true;
                _confirmed = false;
              }),
            ),
            if (_field != null) ...[
              const SizedBox(height: 12),
              if (_field!.fieldType == FieldType.Checkbox)
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(bulkText(context, 'علامت‌خورده', 'Checked')),
                  value: _checked,
                  onChanged: (checked) => setState(() {
                    _checked = checked;
                    _confirmed = false;
                  }),
                )
              else
                TextField(
                  controller: _value,
                  keyboardType: _field!.fieldType == FieldType.Number
                      ? const TextInputType.numberWithOptions(decimal: true, signed: true)
                      : _field!.fieldType == FieldType.URL
                          ? TextInputType.url : TextInputType.multiline,
                  maxLines: _field!.fieldType == FieldType.RichText ? 3 : 1,
                  decoration: InputDecoration(
                    labelText: bulkText(context, 'مقدار جدید', 'New value'),
                    errorText: value == null
                        ? bulkText(context, 'مقدار نامعتبر است', 'Invalid value') : null,
                    helperText: bulkText(context, 'مقدار خالی، محتوا را پاک می‌کند.',
                      'An empty value clears the cell.'),
                  ),
                  onChanged: (_) => setState(() => _confirmed = false),
                ),
              const SizedBox(height: 12),
              Text(bulkText(context,
                'مقدار قبلی این ویژگی در ردیف‌های انتخاب‌شده جایگزین می‌شود. در صورت خطا ممکن است فقط بخشی از ردیف‌ها تغییر کنند.',
                'Existing values will be replaced. If a write fails, only some rows may change.'),
                style: TextStyle(color: colors.onSurfaceVariant)),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                value: _confirmed,
                title: Text(bulkText(context, 'تغییر همه ردیف‌های انتخاب‌شده را تأیید می‌کنم',
                  'Confirm changes to all selected rows')),
                onChanged: (checked) => setState(() => _confirmed = checked ?? false),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context),
          child: Text(bulkText(context, 'انصراف', 'Cancel'))),
        FilledButton(
          onPressed: value != null && _confirmed && _field != null
              ? () => Navigator.pop(context, GridBulkEditDraft(_field!, value)) : null,
          child: Text(bulkText(context, 'اعمال تغییرات', 'Apply changes')),
        ),
      ],
    );
  }
}

/// Shared flow for any database view that exposes a stable row selection.
/// The caller owns its busy state and revalidates the current view/selection.
Future<void> showDatabaseBulkEdit({
  required BuildContext context,
  required String viewId,
  required Set<String> selected,
  required bool Function() stillValid,
}) async {
  void message(String fa, String en) {
    if (!context.mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(content: Text(bulkText(context, fa, en))),
    );
  }
  if (selected.isEmpty || !stillValid()) return;
  if (selected.length > BulkCellValues.maxRows) {
    message('حداکثر ۱۰۰۰ ردیف را انتخاب کنید.', 'Select at most 1,000 rows.');
    return;
  }
  try {
    final fields = await BulkCellService.editableFields(viewId);
    if (!context.mounted || !stillValid()) return;
    if (fields.isEmpty) {
      message('ویژگی قابل ویرایش گروهی یافت نشد.', 'No supported editable properties.');
      return;
    }
    final draft = await showDialog<GridBulkEditDraft>(
      context: context,
      builder: (_) => GridBulkEditor(fields: fields, rowCount: selected.length),
    );
    if (draft == null || !context.mounted || !stillValid()) return;
    final result = await BulkCellService.apply(
      viewId: viewId, field: draft.field, rowIds: selected,
      value: draft.value, stillValid: stillValid,
    );
    final updated = result.updatedRowIds.toSet().intersection(selected);
    final failed = selected.difference(updated);
    message('${updated.length} ردیف تغییر کرد؛ ${failed.length} ردیف تأیید نشد.',
      '${updated.length} rows updated; ${failed.length} rows not confirmed.');
  } catch (_) {
    message('ویرایش گروهی تأیید نشد؛ دسترسی، انتخاب و داده‌ها را بررسی کنید.',
      'Bulk edit was not confirmed. Check access, selection and data.');
  }
}
