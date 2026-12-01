import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/date_cell_service.dart';
import 'package:appflowy/plugins/database/domain/select_option_cell_service.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/shared/markdown_to_document.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pbenum.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:nanoid/nanoid.dart';
import 'package:provider/provider.dart';

const _databaseTemplatesExtraKey = 'database_row_templates';

class DatabaseTemplatesActionButton extends StatelessWidget {
  const DatabaseTemplatesActionButton({
    super.key,
    required this.controller,
  });

  final DatabaseController controller;

  @override
  Widget build(BuildContext context) {
    final canEdit = context.watch<PageAccessLevelBloc?>()?.state.isEditable ??
        !controller.view.isLocked;
    if (!canEdit) return const SizedBox.shrink();

    return Tooltip(
      message: 'databaseTemplates.open'.tr(),
      child: MouseRegion(
        cursor: SystemMouseCursors.click,
        child: InkWell(
          borderRadius: BorderRadius.circular(6),
          onTap: () => showDatabaseTemplatesDialog(context, controller),
          child: const SizedBox(
            width: 24,
            height: 24,
            child: Icon(Icons.copy_all_outlined, size: 17),
          ),
        ),
      ),
    );
  }
}

Future<void> showDatabaseTemplatesDialog(
  BuildContext context,
  DatabaseController controller,
) async {
  await showDialog<void>(
    context: context,
    barrierDismissible: false,
    builder: (_) => DatabaseTemplatesDialog(controller: controller),
  );
}

class DatabaseTemplatesDialog extends StatefulWidget {
  const DatabaseTemplatesDialog({
    super.key,
    required this.controller,
  });

  final DatabaseController controller;

  @override
  State<DatabaseTemplatesDialog> createState() =>
      _DatabaseTemplatesDialogState();
}

class _DatabaseTemplatesDialogState extends State<DatabaseTemplatesDialog> {
  List<_DatabaseRowTemplate> _templates = [];
  String _loadedTemplatesJson = '[]';
  List<_DatabaseRowTemplate>? _pendingTemplates;
  bool _isLoading = true;
  bool _isPersisting = false;
  bool _isEditingTemplate = false;
  bool _templatesConflict = false;
  bool _loadFailed = false;
  String? _savingTemplateId;
  String? _error;

  List<FieldInfo> get _fields => widget.controller.fieldController.fieldInfos;
  List<_DatabaseRowTemplate> get _displayedTemplates =>
      _pendingTemplates ?? _templates;
  bool get _isBusy =>
      _savingTemplateId != null || _isPersisting || _isEditingTemplate;

  Future<bool> _ensureCanEditView() async {
    String? errorKey;
    try {
      final viewResult =
          await ViewBackendService.getView(widget.controller.viewId);
      final view = viewResult.fold((value) => value, (_) => null);
      if (view == null) {
        errorKey = 'databaseTemplates.permissionCheckFailed';
      } else if (view.isLocked) {
        errorKey = 'databaseTemplates.permissionDenied';
      } else {
        final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
          view.id,
          failOnLookupError: true,
        );
        errorKey = access.fold(
          (level) => level == ShareAccessLevel.fullAccess ||
                  level == ShareAccessLevel.readAndWrite
              ? null
              : 'databaseTemplates.permissionDenied',
          (_) => 'databaseTemplates.permissionCheckFailed',
        );
      }
    } catch (_) {
      errorKey = 'databaseTemplates.permissionCheckFailed';
    }

    if (errorKey == null) return true;
    if (mounted) setState(() => _error = errorKey!.tr());
    return false;
  }

  @override
  void initState() {
    super.initState();
    _loadTemplates();
  }

  Future<void> _loadTemplates() async {
    dynamic view;
    try {
      view = (await ViewBackendService.getView(widget.controller.viewId))
          .toNullable();
    } catch (_) {
      view = null;
    }
    if (!mounted) return;
    if (view == null) {
      setState(() {
        _isLoading = false;
        _loadFailed = true;
        _error = 'databaseTemplates.loadFailed'.tr();
      });
      return;
    }

    try {
      final root =
          view.extra.isEmpty ? <String, dynamic>{} : jsonDecode(view.extra);
      if (root is! Map) {
        throw const FormatException('Invalid view metadata');
      }
      final rawTemplates = root[_databaseTemplatesExtraKey];
      if (rawTemplates != null && rawTemplates is! List) {
        throw const FormatException('Invalid database templates');
      }
      if (rawTemplates is List && rawTemplates.any((item) => item is! Map)) {
        throw const FormatException('Invalid database template entry');
      }
      final templates = rawTemplates is List
          ? rawTemplates
              .whereType<Map>()
              .map(
                (item) => _DatabaseRowTemplate.fromJson(
                  Map<String, dynamic>.from(item),
                ),
              )
              .toList()
          : <_DatabaseRowTemplate>[];
      final templateIds = <String>{};
      if (templates.any((template) => !templateIds.add(template.id))) {
        throw const FormatException('Duplicate database template identifier');
      }
      setState(() {
        _templates = templates;
        _loadedTemplatesJson = jsonEncode(rawTemplates ?? []);
        _isLoading = false;
        _loadFailed = false;
        _error = null;
      });
    } catch (_) {
      setState(() {
        _isLoading = false;
        _loadFailed = true;
        _error = 'databaseTemplates.loadFailed'.tr();
      });
    }
  }

  void _retryLoadTemplates() {
    setState(() {
      _isLoading = true;
      _error = null;
    });
    _loadTemplates();
  }

  Future<void> _persistTemplates(List<_DatabaseRowTemplate> templates) async {
    if (_isBusy) return;
    final expectedTemplatesJson = _loadedTemplatesJson;
    final nextTemplates =
        templates.map((template) => template.toJson()).toList();
    var templatesChanged = false;
    setState(() {
      _isPersisting = true;
      _pendingTemplates = templates;
      _templatesConflict = false;
      _error = null;
    });
    try {
      if (!await _ensureCanEditView()) return;
      if (!mounted) return;
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.controller.viewId,
        update: (extra) {
          if (jsonEncode(extra[_databaseTemplatesExtraKey] ?? []) !=
              expectedTemplatesJson) {
            templatesChanged = true;
            throw const FormatException('Database templates changed');
          }
          extra[_databaseTemplatesExtraKey] = nextTemplates;
        },
      );
      if (!mounted) return;
      if (result.isFailure) {
        setState(() {
          _templatesConflict = templatesChanged;
          _error = (templatesChanged
                  ? 'databaseTemplates.changedElsewhere'
                  : 'databaseTemplates.saveFailed')
              .tr();
        });
      } else {
        setState(() {
          _templates = templates;
          _loadedTemplatesJson = jsonEncode(nextTemplates);
          _pendingTemplates = null;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'databaseTemplates.saveFailed'.tr());
      }
    } finally {
      if (mounted) setState(() => _isPersisting = false);
    }
  }

  Future<void> _retryPendingSave() async {
    final pending = _pendingTemplates;
    if (pending != null) await _persistTemplates(pending);
  }

  void _reloadAfterConflict() {
    setState(() {
      _pendingTemplates = null;
      _templatesConflict = false;
      _isLoading = true;
      _error = null;
    });
    _loadTemplates();
  }

  Future<void> _createOrEditTemplate([_DatabaseRowTemplate? template]) async {
    if (_isBusy || _isLoading || _loadFailed || _pendingTemplates != null) {
      return;
    }
    setState(() => _isEditingTemplate = true);
    _DatabaseRowTemplate? edited;
    try {
      edited = await showDialog<_DatabaseRowTemplate>(
        context: context,
        builder: (_) => _DatabaseRowTemplateEditor(
          fields: _fields,
          template: template,
        ),
      );
    } finally {
      if (mounted) setState(() => _isEditingTemplate = false);
    }
    final updatedTemplate = edited;
    if (updatedTemplate == null || !mounted) return;

    final templates = [..._templates];
    final index = templates.indexWhere((item) => item.id == updatedTemplate.id);
    if (template == null && index >= 0) {
      setState(() => _error = 'databaseTemplates.saveFailed'.tr());
      return;
    }
    if (index < 0) {
      templates.add(updatedTemplate);
    } else {
      templates[index] = updatedTemplate;
    }
    await _persistTemplates(templates);
  }

  Future<void> _deleteTemplate(_DatabaseRowTemplate template) async {
    if (_isBusy || _isLoading || _loadFailed || _pendingTemplates != null) {
      return;
    }
    setState(() => _isEditingTemplate = true);
    var confirmed = false;
    try {
      confirmed = await showDialog<bool>(
            context: context,
            builder: (dialogContext) => AlertDialog(
              title: Text('databaseTemplates.deleteTitle'.tr()),
              content: Text('databaseTemplates.deletePrompt'.tr()),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(dialogContext).pop(false),
                  child: Text('cancel'.tr()),
                ),
                FilledButton(
                  onPressed: () => Navigator.of(dialogContext).pop(true),
                  child: Text('databaseTemplates.delete'.tr()),
                ),
              ],
            ),
          ) ??
          false;
    } finally {
      if (mounted) setState(() => _isEditingTemplate = false);
    }
    if (!confirmed || !mounted) return;
    await _persistTemplates(
      _templates.where((item) => item.id != template.id).toList(),
    );
  }

  Future<void> _duplicateTemplate(_DatabaseRowTemplate template) async {
    if (_isBusy || _isLoading || _loadFailed || _pendingTemplates != null) {
      return;
    }

    final copySuffix = 'databaseTemplates.copySuffix'.tr();
    final baseName = '${template.name} ($copySuffix)';
    var duplicateName = baseName;
    var copyNumber = 2;
    while (_templates.any((item) => item.name == duplicateName)) {
      duplicateName = '$baseName $copyNumber';
      copyNumber++;
    }

    var duplicateId = nanoid(8);
    while (_templates.any((item) => item.id == duplicateId)) {
      duplicateId = nanoid(8);
    }

    final duplicate = _DatabaseRowTemplate(
      id: duplicateId,
      name: duplicateName,
      description: template.description,
      bodyMarkdown: template.bodyMarkdown,
      values: {
        for (final entry in template.values.entries)
          entry.key: entry.value is List
              ? List<dynamic>.from(entry.value as List)
              : entry.value,
      },
    );
    await _persistTemplates([..._templates, duplicate]);
  }

  Future<void> _createRowFromTemplate(_DatabaseRowTemplate template) async {
    if (_isBusy || _isLoading || _loadFailed || _pendingTemplates != null) {
      return;
    }
    setState(() {
      _savingTemplateId = template.id;
      _error = null;
    });

    if (!await _ensureCanEditView()) {
      if (mounted) setState(() => _savingTemplateId = null);
      return;
    }
    if (!mounted) return;

    RowMetaPB? row;
    try {
      final result = await RowBackendService.createRow(
        viewId: widget.controller.viewId,
      );
      row = result.toNullable();
    } catch (_) {
      row = null;
    }
    if (row == null) {
      if (mounted) {
        setState(() {
          _savingTemplateId = null;
          _error = 'databaseTemplates.createFailed'.tr();
        });
      }
      return;
    }

    try {
      final fields = List<FieldInfo>.of(_fields);
      for (final field in fields) {
        final value = template.values[field.id];
        if (value == null) continue;
        if (!mounted || !await _ensureCanEditView() || !mounted) {
          throw StateError('Template access changed');
        }
        final currentField =
            widget.controller.fieldController.getField(field.id);
        if (currentField == null || currentField.fieldType != field.fieldType) {
          throw StateError('Template property changed');
        }
        final error = await _writeTemplateValue(
          field: currentField,
          rowId: row.id,
          value: value,
        );
        if (error != null) throw error;
      }

      final bodyMarkdown = template.bodyMarkdown.trim();
      if (bodyMarkdown.isNotEmpty) {
        if (!mounted || !await _ensureCanEditView() || !mounted) {
          throw StateError('Template access changed');
        }
        final document = customMarkdownToDocument(bodyMarkdown);
        final initialData = DocumentDataPBFromTo.fromDocument(document);
        if (initialData == null) {
          throw StateError('Could not build the template page content.');
        }

        final documentView = await ViewBackendService.createOrphanView(
          viewId: row.documentId,
          name: LocaleKeys.menuAppHeader_defaultNewPageName.tr(),
          layoutType: ViewLayoutPB.Document,
          initialDataBytes: initialData.writeToBuffer(),
        );
        if (documentView.isFailure) throw documentView.getFailure();
      }
    } catch (_) {
      var rollbackFailed = true;
      try {
        if (await _ensureCanEditView()) {
          rollbackFailed = (await RowBackendService.deleteRows(
            widget.controller.viewId,
            [row.id],
          ))
              .isFailure;
        }
      } catch (_) {
        rollbackFailed = true;
      }
      if (mounted) {
        setState(() {
          _savingTemplateId = null;
          _error = rollbackFailed
              ? 'databaseTemplates.rollbackFailed'.tr()
              : 'databaseTemplates.createFailed'.tr();
        });
      }
      return;
    }

    if (mounted) Navigator.of(context).pop();
  }

  Future<Object?> _writeTemplateValue({
    required FieldInfo field,
    required String rowId,
    required dynamic value,
  }) async {
    if (value == null) return null;
    final viewId = widget.controller.viewId;
    final cellContext = CellContext(fieldId: field.id, rowId: rowId);

    switch (field.fieldType) {
      case FieldType.RichText:
      case FieldType.Number:
      case FieldType.URL:
        final text = value.toString().trim();
        if (text.isEmpty) return null;
        final data =
            field.fieldType == FieldType.Number ? _normalizeNumber(text) : text;
        final result = await CellBackendService.updateCell(
          viewId: viewId,
          cellContext: cellContext,
          data: data,
        );
        return result.isFailure ? result.getFailure() : null;
      case FieldType.Checkbox:
        if (value != true) return null;
        final result = await CellBackendService.updateCell(
          viewId: viewId,
          cellContext: cellContext,
          data: 'Yes',
        );
        return result.isFailure ? result.getFailure() : null;
      case FieldType.DateTime:
        final date = DateTime.tryParse(value.toString());
        if (date == null) return null;
        final result = await DateCellBackendService(
          viewId: viewId,
          fieldId: field.id,
          rowId: rowId,
        ).update(date: date, includeTime: false);
        return result.isFailure ? result.getFailure() : null;
      case FieldType.SingleSelect:
        final optionId = value.toString();
        if (optionId.isEmpty) return null;
        final availableOptionIds =
            _selectOptionsForField(field).map((option) => option.id).toSet();
        if (!availableOptionIds.contains(optionId)) return null;
        final result = await SelectOptionCellBackendService(
          viewId: viewId,
          fieldId: field.id,
          rowId: rowId,
        ).select(optionIds: [optionId]);
        return result.isFailure ? result.getFailure() : null;
      case FieldType.MultiSelect:
        if (value is! List) return null;
        final availableOptionIds =
            _selectOptionsForField(field).map((option) => option.id).toSet();
        final optionIds = value
            .map((item) => item.toString())
            .where(availableOptionIds.contains)
            .toList();
        if (optionIds.isEmpty) return null;
        final result = await SelectOptionCellBackendService(
          viewId: viewId,
          fieldId: field.id,
          rowId: rowId,
        ).select(optionIds: optionIds);
        return result.isFailure ? result.getFailure() : null;
      case FieldType.Relation:
        if (value is! List) return null;
        final rowIds = value.whereType<String>().toSet();
        if (rowIds.isEmpty) return null;
        final payload = RelationCellChangesetPB(
          viewId: viewId,
          cellId: CellIdPB(
            viewId: viewId,
            fieldId: field.id,
            rowId: rowId,
          ),
        )..insertedRowIds.addAll(rowIds);
        final result = await DatabaseEventUpdateRelationCell(payload).send();
        return result.isFailure ? result.getFailure() : null;
      default:
        return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final height = (MediaQuery.sizeOf(context).height * 0.78)
        .clamp(420.0, 760.0)
        .toDouble();
    return PopScope(
      canPop: !_isBusy,
      child: Dialog(
        child: SizedBox(
          width: 560,
          height: height,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(20, 12, 12, 12),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'databaseTemplates.title'.tr(),
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                    ),
                    IconButton(
                      tooltip: 'databaseTemplates.new'.tr(),
                      onPressed: !_isBusy &&
                              !_isLoading &&
                              !_loadFailed &&
                              _pendingTemplates == null
                          ? () => _createOrEditTemplate()
                          : null,
                      icon: const Icon(Icons.add),
                    ),
                    IconButton(
                      tooltip: 'databaseTemplates.close'.tr(),
                      onPressed:
                          _isBusy ? null : () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
              ),
              const Divider(height: 1),
              Expanded(
                child: _isLoading
                    ? const Center(child: CircularProgressIndicator.adaptive())
                    : _loadFailed && _displayedTemplates.isEmpty
                        ? Center(
                            child: Column(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Padding(
                                  padding: const EdgeInsets.all(20),
                                  child: Text(
                                    _error!,
                                    textAlign: TextAlign.center,
                                  ),
                                ),
                                TextButton.icon(
                                  onPressed: _retryLoadTemplates,
                                  icon: const Icon(Icons.refresh),
                                  label: Text('databaseTemplates.retry'.tr()),
                                ),
                              ],
                            ),
                          )
                        : _displayedTemplates.isEmpty
                            ? Center(
                                child: Text('databaseTemplates.empty'.tr()),
                              )
                            : ListView.separated(
                                padding: const EdgeInsets.all(12),
                                itemCount: _displayedTemplates.length,
                                separatorBuilder: (_, __) =>
                                    const Divider(height: 1),
                                itemBuilder: (context, index) {
                                  final template = _displayedTemplates[index];
                                  final isSaving =
                                      _savingTemplateId == template.id;
                                  return ListTile(
                                    enabled: !_isBusy &&
                                        _pendingTemplates == null &&
                                        !_loadFailed,
                                    leading: isSaving
                                        ? const SizedBox.square(
                                            dimension: 22,
                                            child: CircularProgressIndicator(
                                              strokeWidth: 2,
                                            ),
                                          )
                                        : const Icon(Icons.article_outlined),
                                    title: Text(template.name),
                                    subtitle: template.description.isEmpty
                                        ? null
                                        : Text(template.description),
                                    onTap: () =>
                                        _createRowFromTemplate(template),
                                    trailing: PopupMenuButton<String>(
                                      enabled: !_isBusy &&
                                          _pendingTemplates == null &&
                                          !_loadFailed,
                                      onSelected: (action) {
                                        if (action == 'edit') {
                                          _createOrEditTemplate(template);
                                        } else if (action == 'duplicate') {
                                          _duplicateTemplate(template);
                                        } else if (action == 'delete') {
                                          _deleteTemplate(template);
                                        }
                                      },
                                      itemBuilder: (_) => [
                                        PopupMenuItem(
                                          value: 'edit',
                                          child: Text(
                                            'databaseTemplates.edit'.tr(),
                                          ),
                                        ),
                                        PopupMenuItem(
                                          value: 'duplicate',
                                          child: Text(
                                            'databaseTemplates.duplicate'.tr(),
                                          ),
                                        ),
                                        PopupMenuItem(
                                          value: 'delete',
                                          child: Text(
                                            'databaseTemplates.delete'.tr(),
                                          ),
                                        ),
                                      ],
                                    ),
                                  );
                                },
                              ),
              ),
              if (_error != null && !_loadFailed)
                Padding(
                  padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 8),
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center,
                      spacing: 8,
                      children: [
                        Text(
                          _error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                        if (_pendingTemplates != null)
                          TextButton(
                            onPressed: _isBusy
                                ? null
                                : _templatesConflict
                                    ? _reloadAfterConflict
                                    : _retryPendingSave,
                            child: Text((_templatesConflict
                                    ? 'databaseTemplates.reloadAfterConflict'
                                    : 'databaseTemplates.retrySave')
                                .tr()),
                          ),
                      ],
                    ),
                  ),
                ),
              if (!_isLoading && _displayedTemplates.isNotEmpty)
                Padding(
                  padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 12),
                  child: Text(
                    'databaseTemplates.applyHint'.tr(),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DatabaseRowTemplateEditor extends StatefulWidget {
  const _DatabaseRowTemplateEditor({
    required this.fields,
    this.template,
  });

  final List<FieldInfo> fields;
  final _DatabaseRowTemplate? template;

  @override
  State<_DatabaseRowTemplateEditor> createState() =>
      _DatabaseRowTemplateEditorState();
}

class _DatabaseRowTemplateEditorState
    extends State<_DatabaseRowTemplateEditor> {
  static const _supportedTypes = {
    FieldType.RichText,
    FieldType.Number,
    FieldType.DateTime,
    FieldType.SingleSelect,
    FieldType.MultiSelect,
    FieldType.Checkbox,
    FieldType.URL,
    FieldType.Relation,
  };

  final _formKey = GlobalKey<FormState>();
  final _nameController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _bodyController = TextEditingController();
  final _textControllers = <String, TextEditingController>{};
  final _dateValues = <String, DateTime?>{};
  final _singleSelectValues = <String, String?>{};
  final _multiSelectValues = <String, Set<String>>{};
  final _checkboxValues = <String, bool>{};
  final _relationValues = <String, Set<String>>{};

  List<FieldInfo> get _fields => widget.fields
      .where(
        (field) =>
            _supportedTypes.contains(field.fieldType) &&
            (field.fieldType != FieldType.Relation ||
                _relationDatabaseId(field).isNotEmpty),
      )
      .toList();

  @override
  void initState() {
    super.initState();
    final template = widget.template;
    _nameController.text = template?.name ?? '';
    _descriptionController.text = template?.description ?? '';
    _bodyController.text = template?.bodyMarkdown ?? '';
    for (final field in _fields) {
      final value = template?.values[field.id];
      switch (field.fieldType) {
        case FieldType.RichText:
        case FieldType.Number:
        case FieldType.URL:
          if (value != null) _textController(field.id).text = value.toString();
        case FieldType.Checkbox:
          _checkboxValues[field.id] = value == true;
        case FieldType.DateTime:
          _dateValues[field.id] =
              value == null ? null : DateTime.tryParse(value.toString());
        case FieldType.SingleSelect:
          final optionId = value?.toString();
          final optionIds = _options(field).map((option) => option.id).toSet();
          _singleSelectValues[field.id] =
              optionIds.contains(optionId) ? optionId : null;
        case FieldType.MultiSelect:
          final optionIds = _options(field).map((option) => option.id).toSet();
          _multiSelectValues[field.id] = value is List
              ? value
                  .map((item) => item.toString())
                  .where(optionIds.contains)
                  .toSet()
              : <String>{};
        case FieldType.Relation:
          _relationValues[field.id] =
              value is List ? value.whereType<String>().toSet() : <String>{};
        default:
          break;
      }
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    _descriptionController.dispose();
    _bodyController.dispose();
    for (final controller in _textControllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  TextEditingController _textController(String fieldId) =>
      _textControllers.putIfAbsent(fieldId, TextEditingController.new);

  List<SelectOptionPB> _options(FieldInfo field) =>
      _selectOptionsForField(field);

  Widget _buildFieldEditor(BuildContext context, FieldInfo field) {
    switch (field.fieldType) {
      case FieldType.RichText:
      case FieldType.Number:
      case FieldType.URL:
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextFormField(
            controller: _textController(field.id),
            keyboardType: field.fieldType == FieldType.Number
                ? const TextInputType.numberWithOptions(
                    decimal: true,
                    signed: true,
                  )
                : field.fieldType == FieldType.URL
                    ? TextInputType.url
                    : TextInputType.text,
            decoration: InputDecoration(
              labelText: field.name,
              border: const OutlineInputBorder(),
            ),
            validator: (value) {
              final text = value?.trim() ?? '';
              if (text.isEmpty || field.fieldType == FieldType.RichText) {
                return null;
              }
              if (field.fieldType == FieldType.Number &&
                  num.tryParse(_normalizeNumber(text)) == null) {
                return 'databaseTemplates.invalidNumber'.tr();
              }
              if (field.fieldType == FieldType.URL && !_isValidUrl(text)) {
                return 'databaseTemplates.invalidUrl'.tr();
              }
              return null;
            },
          ),
        );
      case FieldType.Checkbox:
        return CheckboxListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(field.name),
          value: _checkboxValues[field.id] ?? false,
          onChanged: (value) => setState(() {
            _checkboxValues[field.id] = value ?? false;
          }),
        );
      case FieldType.DateTime:
        final date = _dateValues[field.id];
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () async {
                    final selected = await showAppFlowyDatePicker(
                      context: context,
                      initialDate: date ?? DateTime.now(),
                      firstDate: DateTime(1900),
                      lastDate: DateTime(2100),
                    );
                    if (selected != null) {
                      setState(() => _dateValues[field.id] = selected);
                    }
                  },
                  icon: const Icon(Icons.calendar_today_outlined),
                  label: Text(
                    date == null
                        ? field.name
                        : '${field.name}: ${formatAppFlowyDate(context, date)}',
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
              if (date != null)
                IconButton(
                  tooltip: 'databaseTemplates.clearDefault'.tr(),
                  onPressed: () => setState(() => _dateValues[field.id] = null),
                  icon: const Icon(Icons.close),
                ),
            ],
          ),
        );
      case FieldType.SingleSelect:
        final options = _options(field);
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: DropdownButtonFormField<String>(
            value: _singleSelectValues[field.id],
            decoration: InputDecoration(
              labelText: field.name,
              border: const OutlineInputBorder(),
            ),
            items: [
              DropdownMenuItem(
                value: '',
                child: Text('databaseTemplates.noDefault'.tr()),
              ),
              for (final option in options)
                DropdownMenuItem(value: option.id, child: Text(option.name)),
            ],
            onChanged: (value) => setState(() {
              _singleSelectValues[field.id] =
                  value?.isEmpty == true ? null : value;
            }),
          ),
        );
      case FieldType.MultiSelect:
        final selected = _multiSelectValues.putIfAbsent(
          field.id,
          () => <String>{},
        );
        return Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(field.name, style: Theme.of(context).textTheme.titleSmall),
              for (final option in _options(field))
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  title: Text(option.name),
                  value: selected.contains(option.id),
                  onChanged: (checked) => setState(() {
                    if (checked == true) {
                      selected.add(option.id);
                    } else {
                      selected.remove(option.id);
                    }
                  }),
                ),
            ],
          ),
        );
      case FieldType.Relation:
        return _RelationTemplateFieldEditor(
          key: ValueKey(field.id),
          field: field,
          databaseId: _relationDatabaseId(field),
          initialSelectedRowIds: _relationValues[field.id] ?? const {},
          onChanged: (rowIds) => setState(() {
            _relationValues[field.id] = rowIds;
          }),
        );
      default:
        return const SizedBox.shrink();
    }
  }

  Map<String, dynamic> _buildValues() {
    final values = <String, dynamic>{};
    for (final field in _fields) {
      switch (field.fieldType) {
        case FieldType.RichText:
        case FieldType.Number:
        case FieldType.URL:
          final value = _textController(field.id).text.trim();
          if (value.isNotEmpty) values[field.id] = value;
        case FieldType.Checkbox:
          if (_checkboxValues[field.id] == true) {
            values[field.id] = true;
          }
        case FieldType.DateTime:
          final date = _dateValues[field.id];
          if (date != null) values[field.id] = date.toIso8601String();
        case FieldType.SingleSelect:
          final value = _singleSelectValues[field.id];
          if (value != null) values[field.id] = value;
        case FieldType.MultiSelect:
          final value = _multiSelectValues[field.id] ?? const <String>{};
          if (value.isNotEmpty) values[field.id] = value.toList();
        case FieldType.Relation:
          final value = _relationValues[field.id] ?? const <String>{};
          if (value.isNotEmpty) values[field.id] = value.toList();
        default:
          break;
      }
    }
    return values;
  }

  void _save() {
    if (!_formKey.currentState!.validate()) return;
    final name = _nameController.text.trim();
    if (name.isEmpty) return;
    // Keep defaults for fields this editor cannot currently edit. Removing a
    // supported default still works: its old value is removed before the
    // values currently visible in the editor are applied.
    final values = <String, dynamic>{
      ...?widget.template?.values,
    };
    for (final field in _fields) {
      values.remove(field.id);
    }
    values.addAll(_buildValues());
    Navigator.of(context).pop(
      _DatabaseRowTemplate(
        id: widget.template?.id ?? nanoid(8),
        name: name,
        description: _descriptionController.text.trim(),
        bodyMarkdown: _bodyController.text.trim(),
        values: values,
        unknownProperties: widget.template?.unknownProperties ?? const {},
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      child: SizedBox(
        width: 620,
        height: (MediaQuery.sizeOf(context).height * 0.84)
            .clamp(440.0, 820.0)
            .toDouble(),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(20, 16, 12, 12),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      widget.template == null
                          ? 'databaseTemplates.newTitle'.tr()
                          : 'databaseTemplates.editTitle'.tr(),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  IconButton(
                    tooltip: 'databaseTemplates.close'.tr(),
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: Form(
                key: _formKey,
                child: ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    TextFormField(
                      controller: _nameController,
                      decoration: InputDecoration(
                        labelText: 'databaseTemplates.name'.tr(),
                        border: const OutlineInputBorder(),
                      ),
                      validator: (value) => value?.trim().isNotEmpty == true
                          ? null
                          : 'databaseTemplates.nameRequired'.tr(),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _descriptionController,
                      minLines: 1,
                      maxLines: 3,
                      decoration: InputDecoration(
                        labelText: 'databaseTemplates.description'.tr(),
                        border: const OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 20),
                    TextField(
                      controller: _bodyController,
                      minLines: 5,
                      maxLines: 12,
                      keyboardType: TextInputType.multiline,
                      decoration: InputDecoration(
                        labelText: 'databaseTemplates.pageContent'.tr(),
                        helperText: 'databaseTemplates.markdownHint'.tr(),
                        alignLabelWithHint: true,
                        border: const OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 20),
                    Text(
                      'databaseTemplates.defaults'.tr(),
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 10),
                    if (_fields.isEmpty)
                      Text('databaseTemplates.noSupportedFields'.tr())
                    else
                      for (final field in _fields)
                        _buildFieldEditor(context, field),
                  ],
                ),
              ),
            ),
            const Divider(height: 1),
            Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(16, 10, 16, 12),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(
                    onPressed: () => Navigator.of(context).pop(),
                    child: Text('cancel'.tr()),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: _save,
                    child: Text('databaseTemplates.save'.tr()),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _RelationTemplateFieldEditor extends StatefulWidget {
  const _RelationTemplateFieldEditor({
    super.key,
    required this.field,
    required this.databaseId,
    required this.initialSelectedRowIds,
    required this.onChanged,
  });

  final FieldInfo field;
  final String databaseId;
  final Set<String> initialSelectedRowIds;
  final ValueChanged<Set<String>> onChanged;

  @override
  State<_RelationTemplateFieldEditor> createState() =>
      _RelationTemplateFieldEditorState();
}

class _RelationTemplateFieldEditorState
    extends State<_RelationTemplateFieldEditor> {
  late Future<List<RelatedRowDataPB>> _rowsFuture;
  late final Set<String> _selectedRowIds =
      Set<String>.from(widget.initialSelectedRowIds);
  String _query = '';

  @override
  void initState() {
    super.initState();
    _rowsFuture = _loadRelatedRows();
  }

  Future<List<RelatedRowDataPB>> _loadRelatedRows() async {
    final payload = DatabaseIdPB(value: widget.databaseId);
    final result = await DatabaseEventGetRelatedDatabaseRows(payload).send();
    return result.fold(
      (data) => data.rows.toList(),
      (_) => throw StateError('Could not load related database rows.'),
    );
  }

  void _retryLoadRows() {
    setState(() => _rowsFuture = _loadRelatedRows());
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            widget.field.name,
            style: Theme.of(context).textTheme.titleSmall,
          ),
          const SizedBox(height: 6),
          TextField(
            decoration: InputDecoration(
              hintText: 'databaseTemplates.searchRelatedPages'.tr(),
              prefixIcon: const Icon(Icons.search),
              border: const OutlineInputBorder(),
              isDense: true,
            ),
            onChanged: (value) => setState(() => _query = value),
          ),
          const SizedBox(height: 4),
          FutureBuilder<List<RelatedRowDataPB>>(
            future: _rowsFuture,
            builder: (context, snapshot) {
              if (snapshot.connectionState != ConnectionState.done) {
                return const SizedBox(
                  height: 72,
                  child: Center(child: CircularProgressIndicator.adaptive()),
                );
              }
              if (snapshot.hasError) {
                return SizedBox(
                  height: 76,
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(
                        'databaseTemplates.relatedPagesLoadFailed'.tr(),
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.error,
                        ),
                      ),
                      TextButton(
                        onPressed: _retryLoadRows,
                        child: Text('databaseTemplates.retry'.tr()),
                      ),
                    ],
                  ),
                );
              }

              final rows = snapshot.data ?? const <RelatedRowDataPB>[];
              final filteredRows = rows.where((row) {
                final name = row.name.isEmpty
                    ? LocaleKeys.grid_row_titlePlaceholder.tr()
                    : row.name;
                return name.toLowerCase().contains(_query.toLowerCase());
              }).toList();
              if (filteredRows.isEmpty) {
                return SizedBox(
                  height: 56,
                  child: Center(
                    child: Text(
                      'databaseTemplates.noRelatedPages'.tr(),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                );
              }

              return SizedBox(
                height: 180,
                child: ListView.builder(
                  itemCount: filteredRows.length,
                  itemBuilder: (context, index) {
                    final row = filteredRows[index];
                    final selected = _selectedRowIds.contains(row.rowId);
                    final name = row.name.isEmpty
                        ? LocaleKeys.grid_row_titlePlaceholder.tr()
                        : row.name;
                    return CheckboxListTile(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text(
                        name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      value: selected,
                      onChanged: (value) {
                        setState(() {
                          if (value == true) {
                            _selectedRowIds.add(row.rowId);
                          } else {
                            _selectedRowIds.remove(row.rowId);
                          }
                        });
                        widget.onChanged(Set<String>.from(_selectedRowIds));
                      },
                    );
                  },
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}

String _relationDatabaseId(FieldInfo field) {
  try {
    return RelationTypeOptionPB.fromBuffer(field.field.typeOptionData)
        .databaseId;
  } catch (_) {
    return '';
  }
}

class _DatabaseRowTemplate {
  const _DatabaseRowTemplate({
    required this.id,
    required this.name,
    required this.description,
    required this.bodyMarkdown,
    required this.values,
    this.unknownProperties = const {},
  });

  factory _DatabaseRowTemplate.fromJson(Map<String, dynamic> json) {
    final id = json['id'];
    if (id is! String || id.trim().isEmpty) {
      throw const FormatException('Invalid database template identifier');
    }
    final rawValues = json['values'];
    if (rawValues != null && rawValues is! Map) {
      throw const FormatException('Invalid template defaults');
    }
    final unknownProperties = Map<String, dynamic>.from(json)
      ..remove('id')
      ..remove('name')
      ..remove('description')
      ..remove('body_markdown')
      ..remove('values');
    return _DatabaseRowTemplate(
      id: id,
      name: json['name']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      bodyMarkdown: json['body_markdown']?.toString() ?? '',
      values:
          rawValues is Map ? Map<String, dynamic>.from(rawValues) : const {},
      unknownProperties: unknownProperties,
    );
  }

  final String id;
  final String name;
  final String description;
  final String bodyMarkdown;
  final Map<String, dynamic> values;
  final Map<String, dynamic> unknownProperties;

  Map<String, dynamic> toJson() => {
        ...unknownProperties,
        'id': id,
        'name': name,
        'description': description,
        'body_markdown': bodyMarkdown,
        'values': values,
      };
}

List<SelectOptionPB> _selectOptionsForField(FieldInfo field) {
  try {
    return switch (field.fieldType) {
      FieldType.SingleSelect =>
        SingleSelectTypeOptionPB.fromBuffer(field.field.typeOptionData).options,
      FieldType.MultiSelect =>
        MultiSelectTypeOptionPB.fromBuffer(field.field.typeOptionData).options,
      _ => const <SelectOptionPB>[],
    };
  } catch (_) {
    return const <SelectOptionPB>[];
  }
}

String _normalizeNumber(String value) {
  return value
      .replaceAllMapped(RegExp('[۰-۹٠-٩]'), (match) {
        final code = match.group(0)!.runes.single;
        final asciiDigit = code >= 0x06F0 ? code - 0x06F0 : code - 0x0660;
        return String.fromCharCode(0x30 + asciiDigit);
      })
      .replaceAll('٫', '.')
      .replaceAll('٬', '')
      .replaceAll(',', '');
}

bool _isValidUrl(String value) {
  final normalized = value.startsWith('http://') || value.startsWith('https://')
      ? value
      : 'https://$value';
  final uri = Uri.tryParse(normalized);
  return uri != null && uri.host.isNotEmpty;
}
