import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/base/emoji/emoji_picker.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/date_cell_service.dart';
import 'package:appflowy/plugins/database/domain/select_option_cell_service.dart';
import 'package:appflowy/plugins/database/forms/form_answer_validation.dart';
import 'package:appflowy/plugins/database/forms/form_configuration_metadata.dart';
import 'package:appflowy/plugins/database/forms/form_response_receipts.dart';
import 'package:appflowy/plugins/database/forms/form_submission_session.dart';
import 'package:appflowy/plugins/database/forms/form_submission_schema_guard.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/plugins/database/forms/form_linked_source_guard.dart';
import 'package:appflowy/plugins/database/forms/presentation/create_standalone_form_dialog.dart';
import 'package:appflowy/plugins/database/forms/presentation/form_primary_action_label.dart';
import 'package:appflowy/plugins/database/forms/presentation/form_response_report_dialog.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/file/file_util.dart';
import 'package:appflowy/shared/appflowy_network_image.dart';
import 'package:appflowy/shared/custom_image_cache_manager.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/shared/feature_flags.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/util/default_extensions.dart';
import 'package:appflowy/util/xfile_ext.dart' hide FileType;
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/settings/application_data_storage.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/workspace.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart' show UserProfilePB;
import 'package:collection/collection.dart';
import 'package:cross_file/cross_file.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/file_picker/file_picker_service.dart';
import 'package:flowy_infra/uuid.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;
import 'package:provider/provider.dart';
import 'package:string_validator/string_validator.dart' show isURL;

const _databaseFormExtraKey = databaseFormMetadataKey;
const _formCoverTypeKey = 'cover_image_type';
const _formCoverValueKey = 'cover_image_value';

class _FormRelationAccessChangedException implements Exception {}

class DatabaseFormActionButton extends StatelessWidget {
  const DatabaseFormActionButton({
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
      message: 'databaseForm.open'.tr(),
      child: MouseRegion(
        cursor: SystemMouseCursors.click,
        child: InkWell(
          borderRadius: BorderRadius.circular(6),
          onTap: () => showDatabaseFormDialog(context, controller),
          child: const SizedBox(
            width: 24,
            height: 24,
            child: Icon(Icons.dynamic_form_outlined, size: 17),
          ),
        ),
      ),
    );
  }
}

Future<void> showDatabaseFormDialog(
  BuildContext context,
  DatabaseController controller,
) async {
  final navigation = context.read<ActionNavigationBloc?>();
  final created = await showDatabaseFeatureDialog<ViewPB>(
    context: context,
    builder: (_) => DatabaseFormDialog(controller: controller),
  );
  if (created == null || !context.mounted) return;
  if (navigation != null && !navigation.isClosed) {
    navigation.add(ActionNavigationEvent.performAction(
      action: NavigationAction(objectId: created.id),
      showErrorToast: true,
    ),);
  } else {
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
      content: Text('databaseForm.standaloneCreated'.tr()),
    ),);
  }
}

class DatabaseFormDialog extends StatefulWidget {
  const DatabaseFormDialog({
    super.key,
    required this.controller,
    this.previewConfiguration,
    this.previewCoverBytes,
    this.onShowTable,
  });

  final DatabaseController controller;
  final Map<String, dynamic>? previewConfiguration;
  final Uint8List? previewCoverBytes;
  /// When present, render in a page instead of opening a nested dialog.
  final VoidCallback? onShowTable;

  @override
  State<DatabaseFormDialog> createState() => _DatabaseFormDialogState();
}

class _DatabaseFormDialogState extends State<DatabaseFormDialog> {
  static const _supportedFieldTypes = {
    FieldType.RichText,
    FieldType.Number,
    FieldType.DateTime,
    FieldType.SingleSelect,
    FieldType.MultiSelect,
    FieldType.Relation,
    FieldType.Checkbox,
    FieldType.URL,
    FieldType.Media,
  };
  static const _builtInFormCoverIds = [
    'm_cover_image_1',
    'm_cover_image_2',
    'm_cover_image_3',
    'm_cover_image_4',
    'm_cover_image_5',
    'm_cover_image_6',
  ];

  final _responseFormKey = GlobalKey<FormState>();
  final _titleController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _submitButtonTextController = TextEditingController();
  final _successTitleController = TextEditingController();
  final _successMessageController = TextEditingController();
  final _answerControllers = <String, TextEditingController>{};
  final _relationSearchControllers = <String, TextEditingController>{};
  final _localCoverBytesFutures = <String, Future<Uint8List?>>{};
  final _dateAnswers = <String, DateTime?>{};
  final _includeTimeByFieldId = <String, bool>{};
  final _singleSelectAnswers = <String, String?>{};
  final _multiSelectAnswers = <String, Set<String>>{};
  final _relationAnswers = <String, Set<String>>{};
  final _relationRowsFutures = <String, Future<List<RelatedRowDataPB>>>{};
  final _relationRowsByFieldId = <String, List<RelatedRowDataPB>>{};
  final _relationDatabaseIdsByFieldId = <String, String>{};
  final _checkboxAnswers = <String, bool>{};
  final _fileAnswers = <String, List<XFile>>{};
  final _submissionFileBytes = <XFile, Uint8List>{};
  final _visibleByFieldId = <String, bool>{};
  final _requiredByFieldId = <String, bool>{};
  final _questionTitleByFieldId = <String, String>{};
  final _questionDescriptionByFieldId = <String, String>{};
  final _longAnswerByFieldId = <String, bool>{};
  final _textValidationByFieldId = <String, String>{};
  final _choiceDisplayByFieldId = <String, String>{};
  final _maxSelectionsTextByFieldId = <String, String>{};
  final _conditionsByFieldId = <String, List<Map<String, String>>>{};
  final _conditionOperatorByFieldId = <String, String>{};
  final _fieldOrder = <String>[];

  bool get _isPreview => widget.previewConfiguration != null;

  bool _isLoading = true;
  bool _isSaving = false;
  bool _isSubmitting = false;
  bool _isConfigured = false;
  bool _isEditing = true;
  bool _isSubmitted = false;
  bool _submissionOutcomeUnresolved = false;
  String _submitButtonColor = 'primary';
  String _formIconEmoji = '';
  String _formCoverImageId = '';
  String _formCoverType = '';
  String _formCoverValue = '';
  XFile? _pendingFormCoverFile;
  Uint8List? _pendingFormCoverBytes;
  Future<UserProfilePB?>? _formCoverProfileFuture;
  int _coverPickerGeneration = 0;
  int _responseSubmissionGeneration = 0;
  String? _error;
  bool _loadFailed = false;
  bool _configurationConflict = false;
  FormResponseReceipt? _unrecordedReceipt;
  bool _isRecordingReceipt = false;
  bool _includeRespondentId = false;
  FormSubmissionSession? _receiptSession;
  String _loadedFormJson = 'null';
  Set<String> _protectedFieldIds = const {};
  bool _protectAllRichText = false;

  List<FieldInfo> get _fields {
    final remaining = {
      for (final field in widget.controller.fieldController.fieldInfos)
        if (_supportedFieldTypes.contains(field.fieldType) &&
            !_isProtectedField(field))
          field.id: field,
    };
    final ordered = <FieldInfo>[];
    for (final id in _fieldOrder) {
      final field = remaining.remove(id);
      if (field != null) ordered.add(field);
    }
    return [...ordered, ...remaining.values];
  }

  bool _isProtectedField(FieldInfo field) =>
      field.fieldType == FieldType.RichText &&
      (_protectAllRichText ||
          _protectedFieldIds.contains(field.id) ||
          widget.controller.shouldProtectRichTextField(field.id));

  List<FieldInfo> get _visibleFields => _fields
      .where((field) => _visibleByFieldId[field.id] ?? !_isConfigured)
      .toList();

  List<FieldInfo> get _activeFields =>
      _visibleFields.where(_isConditionSatisfied).toList();

  @override
  void initState() {
    super.initState();
    _pendingFormCoverBytes = widget.previewCoverBytes;
    _titleController.text = widget.onShowTable != null && widget.controller.view.name.trim().isNotEmpty
        ? widget.controller.view.name
        : 'databaseForm.defaultTitle'.tr();
    _successTitleController.text = 'databaseForm.defaultSuccessTitle'.tr();
    _successMessageController.text = 'databaseForm.defaultSuccess'.tr();
    _setDefaultFieldOptions();
    final preview = widget.previewConfiguration;
    if (preview != null) {
      _applyFormConfiguration(preview);
      _isLoading = false;
    } else {
      _loadFormConfiguration();
    }
  }

  @override
  void dispose() {
    _coverPickerGeneration++;
    _titleController.dispose();
    _descriptionController.dispose();
    _submitButtonTextController.dispose();
    _successTitleController.dispose();
    _successMessageController.dispose();
    for (final controller in _answerControllers.values) {
      controller.dispose();
    }
    for (final controller in _relationSearchControllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  void _setDefaultFieldOptions() {
    for (final field in _fields) {
      _visibleByFieldId[field.id] = true;
      _requiredByFieldId[field.id] =
          field.isPrimary && field.fieldType != FieldType.Checkbox;
    }
  }

  Future<void> _loadFormConfiguration() async {
    try {
      final view = (await ViewBackendService.getView(widget.controller.viewId))
          .toNullable();
      if (!mounted) return;
      if (view == null || !await canUseFormSource(view, write: true)) {
        throw const FormatException('View unavailable');
      }
      if (!mounted) return;
      final form = readDatabaseFormMetadata(view.extra);
      final computed = ComputedFieldMetadata.readViewExtra(view.extra);
      _protectAllRichText = computed.mustProtectRichText;
      _protectedFieldIds = computed.definitions?.fieldIds ?? const {};
      _loadedFormJson = jsonEncode(form);
      if (form != null) _applyFormConfiguration(form);
      setState(() {
        _isLoading = false;
        _loadFailed = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _loadFailed = true;
        _error = 'databaseForm.loadFailed'.tr();
      });
    }
  }

  /// Detect stale configuration and computed backing fields before writing.
  Future<bool> _isCurrentFormConfiguration() async {
    try {
      final view = (await ViewBackendService.getView(widget.controller.viewId))
          .toNullable();
      if (view == null || !await canUseFormSource(view, write: true)) return false;
      final form = readDatabaseFormMetadata(view.extra);
      if (jsonEncode(form) != _loadedFormJson) return false;
      return !_hasProtectedFieldsInExtra(view.extra);
    } catch (_) {
      return false;
    }
  }

  bool _hasProtectedFieldsInExtra(String extra) {
    final computed = ComputedFieldMetadata.readViewExtra(extra);
    return _visibleFields.any((field) =>
        field.fieldType == FieldType.RichText &&
        (computed.mustProtectRichText ||
            (computed.definitions?.fieldIds.contains(field.id) ?? false)),);
  }

  void _applyFormConfiguration(Map<String, dynamic> config) {
    _titleController.text =
        config['title']?.toString() ?? _titleController.text;
    _descriptionController.text = config['description']?.toString() ?? '';
    _formIconEmoji = config['icon_emoji']?.toString() ?? '';
    final savedCover = config['cover_image']?.toString() ?? '';
    _formCoverImageId = _builtInFormCoverIds.contains(savedCover)
        ? savedCover
        : '';
    final savedCoverType = config[_formCoverTypeKey]?.toString() ?? '';
    final savedCoverValue = config[_formCoverValueKey]?.toString() ?? '';
    if (savedCoverType == 'cloud' && _isValidCoverUrl(savedCoverValue)) {
      _formCoverType = savedCoverType;
      _formCoverValue = savedCoverValue;
      _formCoverImageId = '';
    } else if (savedCoverType == 'local' &&
        _isSafeLocalCoverName(savedCoverValue)) {
      _formCoverType = savedCoverType;
      _formCoverValue = savedCoverValue;
      _formCoverImageId = '';
    }
    _submitButtonTextController.text =
        config['submit_button_text']?.toString() ?? '';
    final savedSubmitButtonColor = config['submit_button_color']?.toString();
    if (const {'primary', 'secondary', 'tertiary'}
        .contains(savedSubmitButtonColor)) {
      _submitButtonColor = savedSubmitButtonColor!;
    }
    _successTitleController.text =
        config['success_title']?.toString() ?? _successTitleController.text;
    _successMessageController.text =
        config['success_message']?.toString() ??
            _successMessageController.text;
    // New database properties are opt-in for already configured forms.
    for (final field in _fields) {
      _visibleByFieldId[field.id] = false;
    }
    final savedFields = config['fields'];
    if (savedFields is List) {
      for (final item in savedFields.whereType<Map>()) {
        final saved = Map<String, dynamic>.from(item);
        final id = saved['id']?.toString();
        if (id == null || !_fields.any((field) => field.id == id)) {
          continue;
        }
        if (!_fieldOrder.contains(id)) _fieldOrder.add(id);
        _visibleByFieldId[id] = saved['visible'] != false;
        _requiredByFieldId[id] = saved['required'] == true;
        _questionTitleByFieldId[id] =
            (saved['title'] ?? saved['question_title'])?.toString() ?? '';
        _questionDescriptionByFieldId[id] =
            (saved['description'] ?? saved['question_description'])
                    ?.toString() ??
                '';
        if (saved['long_answer'] is bool) {
          _longAnswerByFieldId[id] = saved['long_answer'] as bool;
        }
        if (saved['include_time'] is bool) {
          _includeTimeByFieldId[id] = saved['include_time'] as bool;
        }
        final textValidation = saved['text_validation']?.toString();
        if (textValidation == 'email') {
          _textValidationByFieldId[id] = 'email';
        }
        final choiceDisplay = saved['choice_display']?.toString();
        if (choiceDisplay == 'dropdown' || choiceDisplay == 'list') {
          _choiceDisplayByFieldId[id] = choiceDisplay!;
        }
        final maxSelections = saved['max_selections'];
        if (maxSelections is num && maxSelections > 0) {
          _maxSelectionsTextByFieldId[id] = maxSelections.toInt().toString();
        } else if (maxSelections is String) {
          _maxSelectionsTextByFieldId[id] = maxSelections;
        }
        final savedConditions = saved['conditions'];
        final rawConditions = savedConditions is List &&
                savedConditions.isNotEmpty
            ? savedConditions.whereType<Map>()
            : [if (saved['condition'] is Map) saved['condition'] as Map];
        final conditions = <Map<String, String>>[];
        for (final condition in rawConditions) {
          final sourceId = condition['field_id']?.toString();
          final value = condition['value']?.toString();
          if (sourceId != null && value != null && value.isNotEmpty) {
            conditions.add({'field_id': sourceId, 'value': value});
          }
        }
        if (conditions.isNotEmpty) {
          _conditionsByFieldId[id] = conditions;
          final operator = saved['condition_operator']?.toString();
          _conditionOperatorByFieldId[id] = operator == 'or' ? 'or' : 'and';
        }
      }
    }
    // Keep stale rules for explicit repair instead of broadening visibility.
    _isConfigured = true;
    _isEditing = false;
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final keyboardHeight = MediaQuery.viewInsetsOf(context).bottom;
    final content = _isLoading
        ? const Center(child: CircularProgressIndicator.adaptive())
        : _loadFailed
            ? _buildLoadFailure(context)
            : _buildDialogContent(context);
    return PopScope(
      canPop: !_isSaving && !_isSubmitting && !_isRecordingReceipt,
      child: widget.onShowTable != null
          ? Material(
              color: Theme.of(context).colorScheme.surface,
              child: content,
            )
          : Dialog(
              insetPadding: const EdgeInsets.all(12),
              child: SizedBox(
                width: (size.width - 24).clamp(0, 680).toDouble(),
                height: (size.height - keyboardHeight - 24).clamp(1, 820).toDouble(),
                child: content,
              ),
            ),
    );
  }

  void _closeForm() {
    if (_isSaving || _isSubmitting || _isRecordingReceipt) return;
    final showTable = widget.onShowTable;
    if (showTable != null) {
      showTable();
    } else {
      Navigator.of(context).pop();
    }
  }

  String get _closeFormLabel => widget.onShowTable != null
      ? 'databaseForm.standaloneTable'.tr()
      : 'databaseForm.close'.tr();

  Future<void> _createStandalone() async {
    if (_isPreview || _isSaving || _isSubmitting || _submissionOutcomeUnresolved) return;
    final created = await showDatabaseFeatureDialog<ViewPB>(
      context: context,
      builder: (_) => CreateStandaloneFormDialog(sourceViewId: widget.controller.viewId),
    );
    if (created != null && mounted) Navigator.of(context).pop(created);
  }

  Widget _buildLoadFailure(BuildContext context) {
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.error_outline, color: Theme.of(context).colorScheme.error),
            const SizedBox(height: 12),
            Text(
              _error ?? 'databaseForm.loadFailed'.tr(),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: () {
                setState(() {
                  _isLoading = true;
                  _loadFailed = false;
                  _error = null;
                });
                _loadFormConfiguration();
              },
              child: Text('databaseForm.retryLoad'.tr()),
            ),
            TextButton(
              onPressed: _closeForm,
              child: Text(_closeFormLabel),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildDialogContent(BuildContext context) {
    if (_isSubmitted) return _buildSuccessPage(context);

    return Column(
      children: [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(20, 16, 12, 12),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  _isPreview
                      ? 'databaseForm.preview'.tr()
                      : _isEditing
                          ? 'databaseForm.configure'.tr()
                          : _titleController.text,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              if (!_isPreview && widget.onShowTable == null &&
                  !isStandaloneFormView(widget.controller.view))
                IconButton(
                  tooltip: 'databaseForm.createStandalone'.tr(),
                  onPressed: _isSaving || _isSubmitting || _submissionOutcomeUnresolved
                      ? null : _createStandalone,
                  icon: const Icon(Icons.post_add_outlined),
                ),
              if (_isEditing && !_isPreview)
                IconButton(
                  tooltip: 'databaseForm.preview'.tr(),
                  onPressed: _isSaving || _configurationConflict ? null : _openPreview,
                  icon: const Icon(Icons.visibility_outlined),
                ),
              if (!_isPreview && _isConfigured && !_isEditing)
                IconButton(
                  tooltip: 'databaseForm.responseReport'.tr(),
                  onPressed: _isSubmitting || _isSaving
                      ? null
                      : () => showDatabaseFeatureDialog<void>(
                            context: context,
                            builder: (_) => FormResponseReportDialog(
                              viewId: widget.controller.viewId,
                            ),
                          ),
                  icon: const Icon(Icons.bar_chart_outlined),
                ),
              if (!_isPreview && _isConfigured && !_isEditing)
                IconButton(
                  tooltip: 'databaseForm.edit'.tr(),
                  onPressed: _isSubmitting || _submissionOutcomeUnresolved
                      ? null
                      : () => setState(() {
                            _isEditing = true;
                            _error = null;
                          }),
                  icon: const Icon(Icons.edit_outlined),
                ),
              IconButton(
                tooltip: _closeFormLabel,
                onPressed: _isSaving || _isSubmitting ? null : _closeForm,
                icon: Icon(widget.onShowTable != null ? Icons.table_chart_outlined : Icons.close),
              ),
            ],
          ),
        ),
        const Divider(height: 1),
        Expanded(
          child: ExcludeFocus(
            excluding: _isSaving || _isSubmitting,
            child: AbsorbPointer(
              absorbing: _isSaving || _isSubmitting,
              child: _isEditing
                  ? _buildFormEditor(context)
                  : _buildResponseForm(context),
            ),
          ),
        ),
        if (_error != null)
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(20, 0, 20, 8),
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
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
                onPressed: _isSaving || _isSubmitting
                      ? null
                      : _closeForm,
                child: Text(widget.onShowTable != null || _isPreview
                    ? _closeFormLabel : 'cancel'.tr(),),
              ),
              const SizedBox(width: 8),
              FilledButton(
                style: _isEditing && !_isPreview
                    ? null
                    : _submitButtonStyle(context),
                onPressed: _isSaving ||
                        _isSubmitting ||
                        _submissionOutcomeUnresolved ||
                        _configurationConflict
                    ? null
                    : _isPreview
                        ? _submitResponse
                        : _isEditing
                            ? _saveFormConfiguration
                            : _submitResponse,
                child: _isSaving || _isSubmitting
                    ? const SizedBox.square(
                        dimension: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Text(
                        _primaryActionLabel(),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildFormEditor(BuildContext context) {
    final fields = _fields;
    final hasCustomCover =
        _pendingFormCoverBytes != null || _formCoverType.isNotEmpty;
    final coverSelection = hasCustomCover
        ? 'custom'
        : _formCoverImageId.isEmpty
            ? 'none'
            : _formCoverImageId;
    return ReorderableListView.builder(
      padding: const EdgeInsets.all(20),
      buildDefaultDragHandles: false,
      itemCount: fields.length,
      onReorder: (oldIndex, newIndex) {
        if (_isSaving) return;
        setState(() {
          final ids = fields.map((field) => field.id).toList();
          if (newIndex > oldIndex) newIndex--;
          final id = ids.removeAt(oldIndex);
          ids.insert(newIndex, id);
          _fieldOrder
            ..clear()
            ..addAll(ids);
        });
      },
      itemBuilder: (context, index) {
        final field = fields[index];
        return _buildFieldConfiguration(context, field, index);
      },
      header: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: _titleController,
            decoration: InputDecoration(
              labelText: 'databaseForm.title'.tr(),
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 14),
          TextField(
            controller: _descriptionController,
            minLines: 2,
            maxLines: 4,
            decoration: InputDecoration(
              labelText: 'databaseForm.description'.tr(),
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              OutlinedButton.icon(
                onPressed: _isSaving ? null : _chooseFormIcon,
                icon: _formIconEmoji.isEmpty
                    ? const Icon(Icons.emoji_emotions_outlined)
                    : Text(
                        _formIconEmoji,
                        style: Theme.of(context).textTheme.titleLarge,
                      ),
                label: Text('databaseForm.chooseIcon'.tr()),
              ),
              if (_formIconEmoji.isNotEmpty)
                IconButton(
                  tooltip: 'databaseForm.removeIcon'.tr(),
                  onPressed: _isSaving
                      ? null
                      : () => setState(() => _formIconEmoji = ''),
                  icon: const Icon(Icons.close),
                ),
            ],
          ),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            value: coverSelection,
            isExpanded: true,
            decoration: InputDecoration(
              labelText: 'databaseForm.coverImage'.tr(),
              border: const OutlineInputBorder(),
            ),
            items: [
              DropdownMenuItem(
                value: 'none',
                child: Text('databaseForm.noCover'.tr()),
              ),
              for (var index = 0;
                  index < _builtInFormCoverIds.length;
                  index++)
                DropdownMenuItem(
                  value: _builtInFormCoverIds[index],
                  child: Row(
                    children: [
                      Image.asset(
                        _formCoverAsset(_builtInFormCoverIds[index])!,
                        width: 64,
                        height: 28,
                        fit: BoxFit.cover,
                      ),
                      const SizedBox(width: 8),
                      Text('databaseForm.coverNumber'.tr(
                        namedArgs: {'number': '${index + 1}'},
                      ),),
                    ],
                  ),
                ),
              if (hasCustomCover)
                DropdownMenuItem(
                  value: 'custom',
                  child: Text('databaseForm.customCoverSelected'.tr()),
                ),
            ],
            onChanged: _isSaving
                ? null
                : (value) {
                    if (value == null || value == 'custom') return;
                    _coverPickerGeneration++;
                    setState(() {
                      _formCoverImageId = value == 'none' ? '' : value;
                      _formCoverType = '';
                      _formCoverValue = '';
                      _pendingFormCoverFile = null;
                      _pendingFormCoverBytes = null;
                    });
                  },
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              OutlinedButton.icon(
                onPressed: _isSaving ? null : _pickCustomFormCover,
                icon: const Icon(Icons.upload_file_outlined),
                label: Text('databaseForm.uploadCustomCover'.tr()),
              ),
              if (_pendingFormCoverFile != null) ...[
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    _pendingFormCoverFile!.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ],
          ),
          if (hasCustomCover) ...[
            const SizedBox(height: 8),
            SizedBox(
              height: 88,
              child: _buildFormCoverImage(context),
            ),
          ],
          const SizedBox(height: 14),
          Text(
            'databaseForm.submitScreen'.tr(),
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _submitButtonTextController,
            decoration: InputDecoration(
              labelText: 'databaseForm.submitButtonText'.tr(),
              hintText: 'databaseForm.submit'.tr(),
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 8),
          DropdownButtonFormField<String>(
            value: _submitButtonColor,
            decoration: InputDecoration(
              labelText: 'databaseForm.submitButtonColor'.tr(),
              border: const OutlineInputBorder(),
            ),
            items: [
              DropdownMenuItem(
                value: 'primary',
                child: Text('databaseForm.themePrimary'.tr()),
              ),
              DropdownMenuItem(
                value: 'secondary',
                child: Text('databaseForm.themeSecondary'.tr()),
              ),
              DropdownMenuItem(
                value: 'tertiary',
                child: Text('databaseForm.themeTertiary'.tr()),
              ),
            ],
            onChanged: (value) {
              if (value == null) return;
              setState(() => _submitButtonColor = value);
            },
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _successTitleController,
            decoration: InputDecoration(
              labelText: 'databaseForm.successTitle'.tr(),
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 8),
          TextField(
            controller: _successMessageController,
            minLines: 2,
            maxLines: 4,
            decoration: InputDecoration(
              labelText: 'databaseForm.successMessage'.tr(),
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 22),
          Text(
            'databaseForm.chooseFields'.tr(),
            style: Theme.of(context).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          if (fields.isEmpty)
            Text('databaseForm.noSupportedFields'.tr())
          else
            Text(
              'databaseForm.reorderHint'.tr(),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          const SizedBox(height: 8),
        ],
      ),
    );
  }

  Widget _buildFieldConfiguration(
    BuildContext context,
    FieldInfo field,
    int index,
  ) {
    final isVisible = _visibleByFieldId[field.id] ?? !_isConfigured;
    final canBeRequired = field.fieldType != FieldType.Checkbox;
    return Padding(
      key: ValueKey(field.id),
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border.all(color: Theme.of(context).dividerColor),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(8, 2, 12, 8),
          child: Column(
            children: [
              Row(
                children: [
                  Checkbox(
                    value: isVisible,
                    onChanged: (value) => setState(() {
                      _visibleByFieldId[field.id] = value ?? false;
                      if (value == false) {
                        _conditionsByFieldId.remove(field.id);
                        _conditionOperatorByFieldId.remove(field.id);
                      }
                    }),
                  ),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(field.name),
                        Text(
                          _fieldTypeLabel(field.fieldType),
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  ReorderableDragStartListener(
                    index: index,
                    enabled: !_isSaving,
                    child: Tooltip(
                      message: 'databaseForm.reorderQuestion'.tr(),
                      child: const Padding(
                        padding: EdgeInsets.all(8),
                        child: Icon(Icons.drag_handle),
                      ),
                    ),
                  ),
                  if (canBeRequired)
                    Tooltip(
                      message: 'databaseForm.required'.tr(),
                      child: Switch.adaptive(
                        value: _requiredByFieldId[field.id] ?? false,
                        onChanged: isVisible
                            ? (value) => setState(() {
                                  _requiredByFieldId[field.id] = value;
                                })
                            : null,
                      ),
                    ),
                ],
              ),
              if (isVisible) ...[
                _buildQuestionTextEditor(context, field),
                _buildConditionEditor(context, field),
              ],
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildQuestionTextEditor(BuildContext context, FieldInfo field) {
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(48, 4, 0, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextFormField(
            key: ValueKey('question-title-${field.id}'),
            initialValue: _questionTitleByFieldId[field.id] ?? '',
            onChanged: (value) => _questionTitleByFieldId[field.id] = value,
            decoration: InputDecoration(
              labelText: 'databaseForm.questionTitle'.tr(),
              hintText: field.name,
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 8),
          TextFormField(
            key: ValueKey('question-description-${field.id}'),
            initialValue: _questionDescriptionByFieldId[field.id] ?? '',
            onChanged: (value) =>
                _questionDescriptionByFieldId[field.id] = value,
            minLines: 1,
            maxLines: 4,
            decoration: InputDecoration(
              labelText: 'databaseForm.questionDescription'.tr(),
              border: const OutlineInputBorder(),
            ),
          ),
          if (field.fieldType == FieldType.RichText) ...[
            const SizedBox(height: 4),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text('databaseForm.longAnswer'.tr()),
              value: _longAnswerByFieldId[field.id] ?? false,
              onChanged: (value) => setState(() {
                _longAnswerByFieldId[field.id] = value;
              }),
            ),
            DropdownButtonFormField<String>(
              value: _textValidationByFieldId[field.id] ?? 'text',
              decoration: InputDecoration(
                labelText: 'databaseForm.textAnswerType'.tr(),
                border: const OutlineInputBorder(),
              ),
              items: [
                DropdownMenuItem(
                  value: 'text',
                  child: Text('databaseForm.plainText'.tr()),
                ),
                DropdownMenuItem(
                  value: 'email',
                  child: Text('databaseForm.emailAddress'.tr()),
                ),
              ],
              onChanged: (value) => setState(() {
                if (value == 'email') {
                  _textValidationByFieldId[field.id] = 'email';
                } else {
                  _textValidationByFieldId.remove(field.id);
                }
              }),
            ),
          ],
          if (field.fieldType == FieldType.DateTime) ...[
            const SizedBox(height: 4),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text('databaseForm.includeTime'.tr()),
              value: _includeTimeByFieldId[field.id] ?? false,
              onChanged: (value) => setState(() {
                _includeTimeByFieldId[field.id] = value;
              }),
            ),
          ],
          if (field.fieldType == FieldType.SingleSelect ||
              field.fieldType == FieldType.MultiSelect) ...[
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              value: _choiceDisplayForField(field),
              decoration: InputDecoration(
                labelText: 'databaseForm.showOptionsAs'.tr(),
                border: const OutlineInputBorder(),
              ),
              items: [
                DropdownMenuItem(
                  value: 'list',
                  child: Text('databaseForm.optionsAsList'.tr()),
                ),
                DropdownMenuItem(
                  value: 'dropdown',
                  child: Text('databaseForm.optionsAsDropdown'.tr()),
                ),
              ],
              onChanged: (value) {
                if (value == null) return;
                setState(() => _choiceDisplayByFieldId[field.id] = value);
              },
            ),
          ],
          if (field.fieldType == FieldType.MultiSelect ||
              field.fieldType == FieldType.Relation) ...[
            const SizedBox(height: 8),
            TextFormField(
              key: ValueKey('max-selections-${field.id}'),
              initialValue: _maxSelectionsTextByFieldId[field.id] ?? '',
              keyboardType: TextInputType.number,
              onChanged: (value) =>
                  _maxSelectionsTextByFieldId[field.id] = value.trim(),
              decoration: InputDecoration(
                labelText: 'databaseForm.maxSelections'.tr(),
                hintText: 'databaseForm.noSelectionLimit'.tr(),
                border: const OutlineInputBorder(),
              ),
            ),
          ],
        ],
      ),
    );
  }

  String _questionTitle(FieldInfo field) {
    final title = _questionTitleByFieldId[field.id]?.trim() ?? '';
    return title.isEmpty ? field.name : title;
  }

  String _choiceDisplayForField(FieldInfo field) =>
      _choiceDisplayByFieldId[field.id] ??
      (field.fieldType == FieldType.SingleSelect ? 'dropdown' : 'list');

  int? _maxSelectionsForField(String fieldId) {
    final text = _maxSelectionsTextByFieldId[fieldId]?.trim() ?? '';
    if (text.isEmpty) return null;
    return _parseMaxSelections(text);
  }

  int? _parseMaxSelections(String text) {
    if (!hasValidFormNumberGrouping(text)) return null;
    final value = int.tryParse(normalizeFormNumber(text));
    return value != null && value > 0 ? value : null;
  }

  bool _hasInvalidMaxSelections() => _visibleFields.any((field) {
        if (field.fieldType != FieldType.MultiSelect &&
            field.fieldType != FieldType.Relation) {
          return false;
        }
        final text = _maxSelectionsTextByFieldId[field.id]?.trim() ?? '';
        if (text.isEmpty) return false;
        return _parseMaxSelections(text) == null;
      });

  ButtonStyle? _submitButtonStyle(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return switch (_submitButtonColor) {
      'secondary' => FilledButton.styleFrom(
          backgroundColor: colorScheme.secondary,
          foregroundColor: colorScheme.onSecondary,
        ),
      'tertiary' => FilledButton.styleFrom(
          backgroundColor: colorScheme.tertiary,
          foregroundColor: colorScheme.onTertiary,
        ),
      _ => null,
    };
  }

  String _primaryActionLabel() => databaseFormPrimaryActionLabel(
        isEditing: _isEditing,
        isPreview: _isPreview,
        authoredLabel: _submitButtonTextController.text,
        localized: (key) => key.tr(),
      );

  Widget _buildConditionEditor(BuildContext context, FieldInfo field) {
    final sources = _conditionSourcesFor(field);
    final conditions = _conditionsByFieldId[field.id] ?? const [];
    if (sources.isEmpty && conditions.isEmpty) {
      return const SizedBox.shrink();
    }
    final operator = _conditionOperatorByFieldId[field.id] ?? 'and';

    return Padding(
      padding: const EdgeInsetsDirectional.only(start: 48, bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var index = 0; index < conditions.length; index++)
            _buildConditionRow(context, field, index, sources, operator),
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 4,
            children: [
              TextButton.icon(
                onPressed: sources.isEmpty
                    ? null
                    : () => setState(() => _addCondition(field.id)),
                icon: const Icon(Icons.add, size: 16),
                label: Text('databaseForm.addCondition'.tr()),
              ),
              if (conditions.length > 1)
                DropdownButton<String>(
                  value: operator,
                  items: [
                    DropdownMenuItem(
                      value: 'and',
                      child: Text('databaseForm.conditionAnd'.tr()),
                    ),
                    DropdownMenuItem(
                      value: 'or',
                      child: Text('databaseForm.conditionOr'.tr()),
                    ),
                  ],
                  onChanged: (value) {
                    if (value == null) return;
                    setState(() {
                      _conditionOperatorByFieldId[field.id] = value;
                    });
                  },
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildConditionRow(
    BuildContext context,
    FieldInfo target,
    int index,
    List<FieldInfo> sources,
    String operator,
  ) {
    final condition = _conditionsByFieldId[target.id]![index];
    final savedSourceId = condition['field_id'];
    final source = sources
        .where((candidate) => candidate.id == savedSourceId)
        .firstOrNull;
    final choices = source == null
        ? const <MapEntry<String, String>>[]
        : _conditionChoices(source);
    final savedValue = condition['value'];
    final conditionValue =
        choices.any((choice) => choice.key == savedValue) ? savedValue : null;
    final ruleLabel = index == 0
        ? 'databaseForm.showWhen'.tr()
        : operator == 'or'
            ? 'databaseForm.conditionOr'.tr()
            : 'databaseForm.conditionAnd'.tr();

    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 8,
      runSpacing: 4,
      children: [
        Text(ruleLabel),
        DropdownButton<String>(
          value: source?.id,
          hint: Text('databaseForm.chooseConditionField'.tr()),
          items: [
            for (final candidate in sources)
              DropdownMenuItem<String>(
                value: candidate.id,
                child: Text(candidate.name),
              ),
          ],
          onChanged: (value) {
            if (value == null) return;
            setState(() => _changeConditionSource(target.id, index, value));
          },
        ),
        if (source != null)
          DropdownButton<String>(
            value: conditionValue,
            hint: Text('databaseForm.chooseConditionValue'.tr()),
            items: [
              for (final choice in choices)
                DropdownMenuItem<String>(
                  value: choice.key,
                  child: Text(choice.value),
                ),
            ],
            onChanged: (value) {
              if (value == null) return;
              setState(() => _changeConditionValue(target.id, index, value));
            },
          ),
        IconButton(
          tooltip: 'databaseForm.removeCondition'.tr(),
          onPressed: () => setState(() => _removeCondition(target.id, index)),
          icon: const Icon(Icons.close, size: 16),
        ),
      ],
    );
  }

  List<FieldInfo> _conditionSourcesFor(FieldInfo target) {
    return _visibleFields.where((field) {
      if (field.id == target.id || _conditionsByFieldId.containsKey(field.id)) {
        return false;
      }
      final isConditionType = field.fieldType == FieldType.SingleSelect ||
          field.fieldType == FieldType.MultiSelect ||
          field.fieldType == FieldType.Checkbox;
      return isConditionType && _conditionChoices(field).isNotEmpty;
    }).toList();
  }

  List<MapEntry<String, String>> _conditionChoices(FieldInfo source) {
    if (source.fieldType == FieldType.Checkbox) {
      return [
        MapEntry('Yes', 'databaseForm.checkboxYes'.tr()),
        MapEntry('No', 'databaseForm.checkboxNo'.tr()),
      ];
    }
    if (source.fieldType == FieldType.SingleSelect ||
        source.fieldType == FieldType.MultiSelect) {
      return [
        for (final option in _selectOptions(source))
          MapEntry(option.id, option.name),
      ];
    }
    return const [];
  }

  void _addCondition(String targetId) {
    _conditionsByFieldId
        .putIfAbsent(targetId, () => <Map<String, String>>[])
        .add(<String, String>{});
    _conditionOperatorByFieldId.putIfAbsent(targetId, () => 'and');
  }

  void _changeConditionSource(String targetId, int index, String sourceId) {
    final conditions = _conditionsByFieldId[targetId];
    if (conditions == null || index >= conditions.length) return;
    conditions[index] = {'field_id': sourceId, 'value': ''};
  }

  void _changeConditionValue(String targetId, int index, String value) {
    final conditions = _conditionsByFieldId[targetId];
    if (conditions == null || index >= conditions.length) return;
    conditions[index] = {
      ...conditions[index],
      'value': value,
    };
  }

  void _removeCondition(String targetId, int index) {
    final conditions = _conditionsByFieldId[targetId];
    if (conditions == null || index >= conditions.length) return;
    conditions.removeAt(index);
    if (conditions.isEmpty) {
      _conditionsByFieldId.remove(targetId);
      _conditionOperatorByFieldId.remove(targetId);
    }
  }

  bool _hasIncompleteConditions() {
    for (final entry in _conditionsByFieldId.entries) {
      if (!_visibleFields.any((field) => field.id == entry.key)) continue;
      for (final condition in entry.value) {
        final sourceId = condition['field_id'];
        final value = condition['value'];
        final source =
            _fields.where((field) => field.id == sourceId).firstOrNull;
        if (sourceId == null ||
            sourceId == entry.key ||
            value == null ||
            value.isEmpty ||
            source == null ||
            !_visibleFields.any((field) => field.id == sourceId) ||
            _conditionsByFieldId.containsKey(sourceId) ||
            !_conditionChoices(source).any((choice) => choice.key == value)) {
          return true;
        }
      }
    }
    return false;
  }

  bool _isConditionSatisfied(FieldInfo field) {
    final conditions = _conditionsByFieldId[field.id];
    if (conditions == null || conditions.isEmpty) return true;
    final results = conditions.map((condition) {
      final sourceId = condition['field_id'];
      final expectedValue = condition['value'];
      if (sourceId == null || expectedValue == null || expectedValue.isEmpty) {
        return false;
      }
      final source =
          _fields.where((candidate) => candidate.id == sourceId).firstOrNull;
      if (source == null ||
          !_visibleFields.any((field) => field.id == sourceId) ||
          _conditionsByFieldId.containsKey(sourceId) ||
          !_conditionChoices(source).any((choice) => choice.key == expectedValue)) {
        return false;
      }
      return switch (source.fieldType) {
        FieldType.SingleSelect =>
          _singleSelectAnswers[sourceId] == expectedValue,
        FieldType.MultiSelect =>
          _multiSelectAnswers[sourceId]?.contains(expectedValue) ?? false,
        FieldType.Checkbox =>
          ((_checkboxAnswers[sourceId] ?? false) ? 'Yes' : 'No') ==
              expectedValue,
        _ => false,
      };
    });
    return _conditionOperatorByFieldId[field.id] == 'or'
        ? results.any((result) => result)
        : results.every((result) => result);
  }

  Widget _buildResponseForm(BuildContext context) {
    final coverImage = _buildFormCoverImage(context);
    return Form(
      key: _responseFormKey,
      child: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          if (coverImage != null) ...[
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: SizedBox(
                width: double.infinity,
                height: 132,
                child: coverImage,
              ),
            ),
            const SizedBox(height: 12),
          ],
          Row(
            children: [
              if (_formIconEmoji.isNotEmpty) ...[
                Text(
                  _formIconEmoji,
                  style: Theme.of(context).textTheme.headlineMedium,
                ),
                const SizedBox(width: 8),
              ],
              Expanded(
                child: Text(
                  _titleController.text,
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
              ),
            ],
          ),
          if (_descriptionController.text.trim().isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(_descriptionController.text.trim()),
          ],
          if (!_isPreview) ...[
            const SizedBox(height: 8),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              value: _includeRespondentId,
              onChanged: _isSubmitting ? null : (value) => setState(() {
                _includeRespondentId = value ?? false;
              }),
              title: Text('databaseForm.includeRespondentId'.tr()),
              subtitle: Text('databaseForm.respondentPrivacyNotice'.tr()),
            ),
          ],
          if (_isPreview) ...[
            const SizedBox(height: 12),
            Text(
              'databaseForm.previewNotice'.tr(),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ],
          const SizedBox(height: 18),
          if (_activeFields.isEmpty)
            Text(
              'databaseForm.chooseOneField'.tr(),
              style: Theme.of(context).textTheme.bodyMedium,
            ),
          for (final field in _activeFields) ...[
            _buildQuestion(context, field),
            const SizedBox(height: 16),
          ],
        ],
      ),
    );
  }

  Widget _buildQuestion(BuildContext context, FieldInfo field) {
    final description = _questionDescriptionByFieldId[field.id]?.trim() ?? '';
    return Column(
      key: ValueKey(field.id),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AbsorbPointer(
          absorbing: _isSubmitting,
          child: _buildResponseField(context, field),
        ),
        if (description.isNotEmpty) ...[
          const SizedBox(height: 6),
          Text(description, style: Theme.of(context).textTheme.bodySmall),
        ],
      ],
    );
  }

  Widget _buildResponseField(BuildContext context, FieldInfo field) {
    final required = field.fieldType != FieldType.Checkbox &&
        (_requiredByFieldId[field.id] ?? false);
    final label = '${_questionTitle(field)}${required ? ' *' : ''}';

    switch (field.fieldType) {
      case FieldType.RichText:
        return TextFormField(
          controller: _answerController(field.id),
          keyboardType: _textValidationByFieldId[field.id] == 'email'
              ? TextInputType.emailAddress
              : TextInputType.text,
          autocorrect: _textValidationByFieldId[field.id] != 'email',
          enableSuggestions: _textValidationByFieldId[field.id] != 'email',
          maxLines: _longAnswerByFieldId[field.id] == true
              ? 5
              : field.isPrimary
                  ? 1
                  : 3,
          decoration: InputDecoration(
            labelText: label,
            border: const OutlineInputBorder(),
          ),
          validator: (value) => _textAnswerError(field, value ?? ''),
        );
      case FieldType.Number:
        return TextFormField(
          controller: _answerController(field.id),
          keyboardType: const TextInputType.numberWithOptions(
            decimal: true,
            signed: true,
          ),
          decoration: InputDecoration(
            labelText: label,
            border: const OutlineInputBorder(),
          ),
          validator: (value) => _textAnswerError(field, value ?? ''),
        );
      case FieldType.URL:
        return TextFormField(
          controller: _answerController(field.id),
          keyboardType: TextInputType.url,
          decoration: InputDecoration(
            labelText: label,
            border: const OutlineInputBorder(),
          ),
          validator: (value) => _textAnswerError(field, value ?? ''),
        );
      case FieldType.Checkbox:
        return SwitchListTile.adaptive(
          contentPadding: EdgeInsets.zero,
          title: Text(label),
          value: _checkboxAnswers[field.id] ?? false,
          onChanged: (value) => setState(() {
            _checkboxAnswers[field.id] = value;
          }),
        );
      case FieldType.DateTime:
        return FormField<DateTime>(
          initialValue: _dateAnswers[field.id],
          validator: (value) => required && value == null
              ? 'databaseForm.requiredError'.tr()
              : null,
          builder: (fieldState) {
            final selected = fieldState.value;
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: Theme.of(context).textTheme.bodyMedium),
                const SizedBox(height: 6),
                OutlinedButton.icon(
                  onPressed: () => _pickFormDate(field, selected, fieldState),
                  icon: const Icon(Icons.calendar_today_outlined),
                  label: Text(
                    selected == null
                        ? 'databaseForm.selectDate'.tr()
                        : _formatFormDate(context, field, selected),
                  ),
                ),
                if (fieldState.errorText != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    fieldState.errorText!,
                    style:
                        TextStyle(color: Theme.of(context).colorScheme.error),
                  ),
                ],
              ],
            );
          },
        );
      case FieldType.SingleSelect:
        return _choiceDisplayForField(field) == 'list'
            ? _buildSingleSelectList(context, field, label, required)
            : _buildSingleSelectField(context, field, label, required);
      case FieldType.MultiSelect:
        return _buildMultiSelectField(context, field, label, required);
      case FieldType.Relation:
        return _buildRelationField(context, field, label, required);
      case FieldType.Media:
        return _buildMediaField(context, field, label, required);
      default:
        return const SizedBox.shrink();
    }
  }

  Future<void> _pickFormDate(
    FieldInfo field,
    DateTime? selected,
    FormFieldState<DateTime> fieldState,
  ) async {
    final date = await showAppFlowyDatePicker(
      context: context,
      initialDate: selected ?? DateTime.now(),
      firstDate: DateTime(1900),
      lastDate: DateTime(2100),
    );
    if (date == null || !mounted || !fieldState.mounted || _isSubmitting) return;

    var selectedDate = date;
    if (_includeTimeByFieldId[field.id] ?? false) {
      final time = await showTimePicker(
        context: context,
        initialTime: selected == null
            ? TimeOfDay.now()
            : TimeOfDay.fromDateTime(selected),
      );
      if (time == null || !mounted || !fieldState.mounted || _isSubmitting) return;
      selectedDate = DateTime(
        date.year,
        date.month,
        date.day,
        time.hour,
        time.minute,
      );
    }

    _dateAnswers[field.id] = selectedDate;
    fieldState.didChange(selectedDate);
  }

  String _formatFormDate(BuildContext context, FieldInfo field, DateTime date) {
    final formattedDate = formatAppFlowyDate(context, date);
    if (!(_includeTimeByFieldId[field.id] ?? false)) return formattedDate;

    var formattedTime = DateFormat.jm(context.locale.toLanguageTag()).format(date);
    if (context.locale.languageCode == 'fa') {
      const digits = '۰۱۲۳۴۵۶۷۸۹';
      formattedTime = formattedTime.replaceAllMapped(
        RegExp('[0-9]'),
        (match) => digits[int.parse(match.group(0)!)],
      );
    }
    return '$formattedDate  $formattedTime';
  }

  Widget _buildRelationField(
    BuildContext context,
    FieldInfo field,
    String label,
    bool required,
  ) {
    return FutureBuilder<List<RelatedRowDataPB>>(
      future: _relationRowsFuture(field),
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(
            child: CircularProgressIndicator.adaptive(),
          );
        }
        if (snapshot.hasError) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(label),
              const SizedBox(height: 4),
              Text(
                'databaseForm.relatedRowsLoadFailed'.tr(),
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
              TextButton(
                onPressed: () => setState(() {
                  _relationRowsFutures.remove(field.id);
                  _relationRowsByFieldId.remove(field.id);
                  _relationDatabaseIdsByFieldId.remove(field.id);
                }),
                child: Text('databaseForm.retryRelatedRows'.tr()),
              ),
            ],
          );
        }

        final rows = snapshot.data ?? const <RelatedRowDataPB>[];
        final searchQuery =
            _relationSearchController(field.id).text.trim().toLowerCase();
        final filteredRows = searchQuery.isEmpty
            ? rows
            : rows
                .where((row) => row.name.toLowerCase().contains(searchQuery))
                .toList();
        final maxSelections = _maxSelectionsForField(field.id);
        return FormField<Set<String>>(
          initialValue: Set<String>.from(
            _relationAnswers[field.id] ?? const <String>{},
          ),
          validator: (selected) {
            final ids = selected ?? const <String>{};
            if (required && ids.isEmpty) {
              return 'databaseForm.requiredError'.tr();
            }
            if (maxSelections != null && ids.length > maxSelections) {
              return 'databaseForm.selectionLimitError'
                  .tr(namedArgs: {'count': '$maxSelections'});
            }
            return null;
          },
          builder: (fieldState) {
            final selectedIds = fieldState.value ?? const <String>{};
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(label, style: Theme.of(context).textTheme.bodyMedium),
                if (rows.length > 8) ...[
                  const SizedBox(height: 8),
                  TextField(
                    controller: _relationSearchController(field.id),
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(
                      hintText: 'databaseForm.searchRelatedRows'.tr(),
                      prefixIcon: const Icon(Icons.search),
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ],
                if (rows.isEmpty || filteredRows.isEmpty)
                  Padding(
                    padding: const EdgeInsetsDirectional.only(top: 6),
                    child: Text(
                      rows.isEmpty
                          ? 'databaseForm.noRelatedRows'.tr()
                          : 'databaseForm.noMatchingRelatedRows'.tr(),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  )
                else
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 280),
                    child: ListView.builder(
                      primary: false,
                      shrinkWrap: true,
                      itemCount: filteredRows.length,
                      itemBuilder: (context, index) {
                        final row = filteredRows[index];
                        final isSelected = selectedIds.contains(row.rowId);
                        final isAtLimit = maxSelections != null &&
                            selectedIds.length >= maxSelections;
                        return CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          title: Text(
                            row.name.trim().isEmpty
                                ? 'databaseForm.unnamedRelatedRow'.tr()
                                : row.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          value: isSelected,
                          onChanged: isSelected || !isAtLimit
                              ? (selected) {
                                  final updated = Set<String>.from(selectedIds);
                                  if (selected == true) {
                                    updated.add(row.rowId);
                                  } else {
                                    updated.remove(row.rowId);
                                  }
                                  _relationAnswers[field.id] = updated;
                                  fieldState.didChange(updated);
                                }
                              : null,
                        );
                      },
                    ),
                  ),
                if (fieldState.errorText != null)
                  Padding(
                    padding: const EdgeInsetsDirectional.only(top: 4),
                    child: Text(
                      fieldState.errorText!,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.error,
                      ),
                    ),
                  ),
              ],
            );
          },
        );
      },
    );
  }

  Future<List<RelatedRowDataPB>> _relationRowsFuture(FieldInfo field) {
    return _relationRowsFutures.putIfAbsent(
      field.id,
      () => _loadRelationRows(field).then((rows) {
        _relationRowsByFieldId[field.id] = rows;
        return rows;
      }),
    );
  }

  Future<List<RelatedRowDataPB>> _loadRelationRows(FieldInfo field) async {
    final databaseId = _relationDatabaseId(field);
    _relationDatabaseIdsByFieldId[field.id] = databaseId;
    final databaseMeta = await _relationDatabaseMeta(field);
    if (databaseMeta == null) {
      if (databaseId.isEmpty) return const [];
      throw StateError('The related database is unavailable.');
    }
    if (!await RustPageAccessLevelRepositoryImpl()
        .canReadPage(databaseMeta.viewId)) {
      throw StateError('The related database is not readable.');
    }

    final result = await DatabaseEventGetRelatedDatabaseRows(
      DatabaseIdPB(value: databaseId),
    ).send();
    return result.fold(
      (data) => data.rows,
      (error) => throw StateError(error.msg),
    );
  }

  Future<DatabaseMetaPB?> _relationDatabaseMeta(FieldInfo field) async {
    final databaseId = _relationDatabaseId(field);
    if (databaseId.isEmpty) return null;
    final databases = await DatabaseEventGetDatabases().send();
    final databaseMeta = databases.fold<DatabaseMetaPB?>(
      (data) => data.items.firstWhereOrNull(
        (meta) => meta.databaseId == databaseId,
      ),
      (_) => null,
    );
    return databaseMeta?.viewId.isNotEmpty == true ? databaseMeta : null;
  }

  String _relationDatabaseId(FieldInfo field) =>
      RelationTypeOptionPB.fromBuffer(field.field.typeOptionData).databaseId;

  Future<bool> _canReadSelectedRelationDatabases() async {
    for (final field in _activeFields) {
      if (field.fieldType != FieldType.Relation ||
          (_relationAnswers[field.id]?.isEmpty ?? true)) {
        continue;
      }
      try {
        final databaseMeta = await _relationDatabaseMeta(field);
        if (databaseMeta == null ||
            !await RustPageAccessLevelRepositoryImpl()
                .canReadPage(databaseMeta.viewId)) {
          return false;
        }
      } catch (_) {
        return false;
      }
    }
    return true;
  }

  Widget _buildMediaField(
    BuildContext context,
    FieldInfo field,
    String label,
    bool required,
  ) {
    return FormField<List<XFile>>(
      initialValue: List<XFile>.from(_fileAnswers[field.id] ?? const []),
      validator: (files) => required && (files?.isEmpty ?? true)
          ? 'databaseForm.requiredError'.tr()
          : null,
      builder: (fieldState) {
        final files = _fileAnswers[field.id] ?? const <XFile>[];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: Theme.of(context).textTheme.bodyMedium),
            const SizedBox(height: 6),
            OutlinedButton.icon(
              onPressed: _isSubmitting
                  ? null
                  : () => _pickFormFiles(field, fieldState),
              icon: const Icon(Icons.attach_file),
              label: Text('databaseForm.addFiles'.tr()),
            ),
            for (final file in files)
              ListTile(
                contentPadding: EdgeInsets.zero,
                dense: true,
                leading: const Icon(Icons.insert_drive_file_outlined),
                title: Text(
                  file.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                trailing: IconButton(
                  tooltip: 'databaseForm.removeFile'.tr(),
                  onPressed: _isSubmitting
                      ? null
                      : () {
                          final updated = List<XFile>.from(files)..remove(file);
                          setState(() => _fileAnswers[field.id] = updated);
                          fieldState.didChange(updated);
                        },
                  icon: const Icon(Icons.close),
                ),
              ),
            if (fieldState.errorText != null) ...[
              const SizedBox(height: 4),
              Text(
                fieldState.errorText!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
          ],
        );
      },
    );
  }

  Future<void> _pickFormFiles(
    FieldInfo field,
    FormFieldState<List<XFile>> fieldState,
  ) async {
    if (_isSubmitting) return;
    final submissionGeneration = _responseSubmissionGeneration;
    final result = await (() async {
      try {
        return await getIt<FilePickerService>().pickFiles(
          dialogTitle: 'databaseForm.addFiles'.tr(),
          allowMultiple: true,
          // Browser XFiles carry bytes; their path is an object URL, not a
          // native path.
          withData: kIsWeb,
        );
      } catch (_) {
        if (mounted &&
            fieldState.mounted &&
            !_isSubmitting &&
            submissionGeneration == _responseSubmissionGeneration) {
          setState(() => _error = 'databaseForm.filePickerFailed'.tr());
        }
        return null;
      }
    })();
    if (!mounted ||
        !fieldState.mounted ||
        _isSubmitting ||
        submissionGeneration != _responseSubmissionGeneration ||
        result == null ||
        result.files.isEmpty) {
      return;
    }

    final List<XFile> picked;
    try {
      picked = result.files.map((file) => file.xFile).toList();
    } catch (_) {
      if (!mounted ||
          !fieldState.mounted ||
          _isSubmitting ||
          submissionGeneration != _responseSubmissionGeneration) {
        return;
      }
      setState(() => _error = 'databaseForm.fileUnreadable'.tr());
      return;
    }
    final updated = [...?_fileAnswers[field.id], ...picked];
    setState(() {
      _fileAnswers[field.id] = updated;
      _error = null;
    });
    fieldState.didChange(updated);
  }

  Widget _buildSingleSelectField(
    BuildContext context,
    FieldInfo field,
    String label,
    bool required,
  ) {
    final options = _selectOptions(field);
    return DropdownButtonFormField<String>(
      value: options.any((option) => option.id == _singleSelectAnswers[field.id])
          ? _singleSelectAnswers[field.id]
          : null,
      isExpanded: true,
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
      ),
      items: [
        for (final option in options)
          DropdownMenuItem(
            value: option.id,
            child: Text(option.name, overflow: TextOverflow.ellipsis),
          ),
      ],
      onChanged: (value) => setState(() {
        _singleSelectAnswers[field.id] = value;
      }),
      validator: (value) =>
          required && value == null ? 'databaseForm.requiredError'.tr() : null,
    );
  }

  Widget _buildSingleSelectList(
    BuildContext context,
    FieldInfo field,
    String label,
    bool required,
  ) {
    final options = _selectOptions(field);
    return FormField<String>(
      initialValue: _singleSelectAnswers[field.id],
      validator: (value) =>
          required && value == null ? 'databaseForm.requiredError'.tr() : null,
      builder: (fieldState) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: Theme.of(context).textTheme.titleSmall),
          for (final option in options)
            RadioListTile<String>(
              contentPadding: EdgeInsets.zero,
              dense: true,
              title: Text(option.name),
              value: option.id,
              groupValue: fieldState.value,
              onChanged: (value) {
                if (value == null) return;
                setState(() => _singleSelectAnswers[field.id] = value);
                fieldState.didChange(value);
              },
            ),
          if (fieldState.errorText != null)
            Text(
              fieldState.errorText!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
        ],
      ),
    );
  }

  Widget _buildMultiSelectField(
    BuildContext context,
    FieldInfo field,
    String label,
    bool required,
  ) {
    final options = _selectOptions(field);
    final maxSelections = _maxSelectionsForField(field.id);
    return FormField<Set<String>>(
      initialValue: Set<String>.from(_multiSelectAnswers[field.id] ?? {}),
      validator: (value) {
        if (required && (value?.isEmpty ?? true)) {
          return 'databaseForm.requiredError'.tr();
        }
        if (maxSelections != null && (value?.length ?? 0) > maxSelections) {
          return 'databaseForm.selectionLimitError'
              .tr(namedArgs: {'count': maxSelections.toString()});
        }
        return null;
      },
      builder: (fieldState) {
        final selectedIds = fieldState.value ?? <String>{};
        final selectedLabels = options
            .where((option) => selectedIds.contains(option.id))
            .map((option) => option.name)
            .join(', ');

        void updateSelection(String optionId, bool selected) {
          final updated = Set<String>.from(selectedIds);
          if (selected) {
            if (maxSelections != null && selectedIds.length >= maxSelections) {
              return;
            }
            updated.add(optionId);
          } else {
            updated.remove(optionId);
          }
          setState(() => _multiSelectAnswers[field.id] = updated);
          fieldState.didChange(updated);
        }

        final selectionHint = maxSelections == null
            ? null
            : 'databaseForm.maxSelectionsHint'
                .tr(namedArgs: {'count': maxSelections.toString()});
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (_choiceDisplayForField(field) == 'dropdown')
              InputDecorator(
                decoration: InputDecoration(
                  labelText: label,
                  helperText: selectionHint,
                  errorText: fieldState.errorText,
                  border: const OutlineInputBorder(),
                ),
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<String>(
                    isExpanded: true,
                    hint: Text(
                      selectedLabels.isEmpty
                          ? 'databaseForm.chooseOptions'.tr()
                          : selectedLabels,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    items: [
                      for (final option in options)
                        DropdownMenuItem(
                          value: option.id,
                          enabled: selectedIds.contains(option.id) ||
                              maxSelections == null ||
                              selectedIds.length < maxSelections,
                          child: Row(
                            children: [
                              Icon(
                                selectedIds.contains(option.id)
                                    ? Icons.check_box
                                    : Icons.check_box_outline_blank,
                                color: selectedIds.contains(option.id)
                                    ? Theme.of(context).colorScheme.primary
                                    : Theme.of(context)
                                        .colorScheme
                                        .onSurfaceVariant,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  option.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                    onChanged: (optionId) {
                      if (optionId == null) return;
                      updateSelection(
                        optionId,
                        !selectedIds.contains(optionId),
                      );
                    },
                  ),
                ),
              )
            else ...[
              Text(label, style: Theme.of(context).textTheme.titleSmall),
              if (selectionHint != null) ...[
                const SizedBox(height: 4),
                Text(
                  selectionHint,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
              for (final option in options)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  title: Text(option.name),
                  value: selectedIds.contains(option.id),
                  onChanged: selectedIds.contains(option.id) ||
                          maxSelections == null ||
                          selectedIds.length < maxSelections
                      ? (checked) => updateSelection(option.id, checked == true)
                      : null,
                ),
            ],
            if (_choiceDisplayForField(field) != 'dropdown' &&
                fieldState.errorText != null)
              Text(
                fieldState.errorText!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
          ],
        );
      },
    );
  }

  List<SelectOptionPB> _selectOptions(FieldInfo field) {
    try {
      return switch (field.fieldType) {
        FieldType.SingleSelect =>
          SingleSelectTypeOptionPB.fromBuffer(field.field.typeOptionData)
              .options,
        FieldType.MultiSelect =>
          MultiSelectTypeOptionPB.fromBuffer(field.field.typeOptionData)
              .options,
        _ => const <SelectOptionPB>[],
      };
    } catch (_) {
      return const <SelectOptionPB>[];
    }
  }

  TextEditingController _answerController(String fieldId) {
    return _answerControllers.putIfAbsent(fieldId, TextEditingController.new);
  }

  TextEditingController _relationSearchController(String fieldId) {
    return _relationSearchControllers.putIfAbsent(
      fieldId,
      TextEditingController.new,
    );
  }

  Map<String, dynamic> _formConfiguration({
    String? coverType,
    String? coverValue,
  }) {
    final effectiveCoverType = coverType ?? _formCoverType;
    final effectiveCoverValue = coverValue ?? _formCoverValue;
    return {
      'version': 1,
      'title': _titleController.text.trim(),
      'description': _descriptionController.text.trim(),
      'icon_emoji': _formIconEmoji,
      'cover_image': _formCoverImageId,
      if (effectiveCoverType.isNotEmpty && effectiveCoverValue.isNotEmpty)
        _formCoverTypeKey: effectiveCoverType,
      if (effectiveCoverType.isNotEmpty && effectiveCoverValue.isNotEmpty)
        _formCoverValueKey: effectiveCoverValue,
      'submit_button_text': _submitButtonTextController.text.trim(),
      'submit_button_color': _submitButtonColor,
      'success_title': _successTitleController.text.trim(),
      'success_message': _successMessageController.text.trim(),
      'fields': [
        for (final field in _fields)
          {
            'id': field.id,
            'visible': _visibleByFieldId[field.id] ?? !_isConfigured,
            'title': _questionTitleByFieldId[field.id]?.trim() ?? '',
            'description':
                _questionDescriptionByFieldId[field.id]?.trim() ?? '',
            'required': field.fieldType != FieldType.Checkbox &&
                (_requiredByFieldId[field.id] ?? false),
            if (field.fieldType == FieldType.RichText)
              'long_answer': _longAnswerByFieldId[field.id] ?? false,
            if (field.fieldType == FieldType.RichText &&
                _textValidationByFieldId[field.id] == 'email')
              'text_validation': 'email',
            if (field.fieldType == FieldType.DateTime &&
                (_includeTimeByFieldId[field.id] ?? false))
              'include_time': true,
            if (field.fieldType == FieldType.SingleSelect ||
                field.fieldType == FieldType.MultiSelect)
              'choice_display': _choiceDisplayForField(field),
            if (field.fieldType == FieldType.MultiSelect &&
                _maxSelectionsForField(field.id) != null)
              'max_selections': _maxSelectionsForField(field.id),
            if (field.fieldType == FieldType.Relation &&
                _maxSelectionsForField(field.id) != null)
              'max_selections': _maxSelectionsForField(field.id),
            // Keep the first rule for older clients that only understand the
            // original single-condition metadata shape.
            if (_conditionsByFieldId[field.id]?.isNotEmpty ?? false)
              'condition': _conditionsByFieldId[field.id]!.first,
            if (_conditionsByFieldId[field.id]?.isNotEmpty ?? false)
              'conditions': _conditionsByFieldId[field.id],
            if (_conditionsByFieldId[field.id]?.isNotEmpty ?? false)
              'condition_operator':
                  _conditionOperatorByFieldId[field.id] ?? 'and',
          },
      ],
    };
  }

  Future<void> _openPreview() async {
    if (_isPreview || _isSaving || _isSubmitting) return;
    final configurationError = _configurationError();
    if (configurationError != null) {
      setState(() => _error = configurationError);
      return;
    }
    final configuration = _formConfiguration();
    await showDatabaseFeatureDialog<void>(
      context: context,
      builder: (_) => DatabaseFormDialog(
        controller: widget.controller,
        previewConfiguration: configuration,
        previewCoverBytes: _pendingFormCoverBytes,
      ),
    );
  }

  Future<void> _chooseFormIcon() async {
    final size = MediaQuery.sizeOf(context);
    final textDirection = Directionality.of(context);
    final selectedEmoji = await showDialog<String>(
      context: context,
      builder: (dialogContext) {
        final keyboardHeight = MediaQuery.viewInsetsOf(dialogContext).bottom;
        return Directionality(
          textDirection: textDirection,
          child: Dialog(
            child: SizedBox(
              width: (size.width - 48).clamp(1, 420).toDouble(),
              height: (size.height - keyboardHeight - 48)
                  .clamp(1, 480)
                  .toDouble(),
              child: Column(
                children: [
                  Padding(
                    padding:
                        const EdgeInsetsDirectional.fromSTEB(16, 16, 16, 8),
                    child: Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: Text(
                        'databaseForm.chooseIcon'.tr(),
                        style: Theme.of(dialogContext).textTheme.titleMedium,
                      ),
                    ),
                  ),
                  Expanded(
                    child: FlowyEmojiPicker(
                      ensureFocus: true,
                      emojiPerLine: 8,
                      onEmojiSelected: (result) =>
                          Navigator.of(dialogContext).pop(result.emoji),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
    if (!mounted || selectedEmoji == null) return;
    setState(() => _formIconEmoji = selectedEmoji);
  }

  String? _formCoverAsset(String imageId) {
    if (!_builtInFormCoverIds.contains(imageId)) return null;
    return 'assets/images/built_in_cover_images/$imageId.png';
  }

  Widget? _buildFormCoverImage(BuildContext context) {
    final pendingBytes = _pendingFormCoverBytes;
    if (pendingBytes != null) {
      return Image.memory(
        pendingBytes,
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => const Icon(Icons.broken_image_outlined),
      );
    }

    final asset = _formCoverAsset(_formCoverImageId);
    if (asset != null) {
      return Image.asset(
        asset,
        fit: BoxFit.cover,
        errorBuilder: (_, __, ___) => const Icon(Icons.broken_image_outlined),
      );
    }

    if (_formCoverType == 'cloud' && _isValidCoverUrl(_formCoverValue)) {
      return FutureBuilder<UserProfilePB?>(
        future: _formCoverProfileFuture ??= UserBackendService
            .getCurrentUserProfile()
            .then((result) => result.toNullable()),
        builder: (context, snapshot) {
          final profile = snapshot.data;
          if (profile == null) {
            return snapshot.connectionState == ConnectionState.done
                ? const Center(child: Icon(Icons.broken_image_outlined))
                : const Center(child: CircularProgressIndicator.adaptive());
          }
          return FlowyNetworkImage(
            url: _formCoverValue,
            userProfilePB: profile,
          );
        },
      );
    }

    if (_formCoverType == 'local' &&
        !kIsWeb &&
        _isSafeLocalCoverName(_formCoverValue)) {
      return FutureBuilder<Uint8List?>(
        future: _localFormCoverBytes(_formCoverValue),
        builder: (context, snapshot) {
          final bytes = snapshot.data;
          if (bytes == null) {
            return snapshot.connectionState == ConnectionState.done
                ? const Center(child: Icon(Icons.broken_image_outlined))
                : const Center(child: CircularProgressIndicator.adaptive());
          }
          return Image.memory(
            bytes,
            fit: BoxFit.cover,
            errorBuilder: (_, __, ___) =>
                const Icon(Icons.broken_image_outlined),
          );
        },
      );
    }
    return null;
  }

  Future<Uint8List?> _localFormCoverBytes(String fileName) {
    return _localCoverBytesFutures.putIfAbsent(fileName, () async {
      if (kIsWeb || !_isSafeLocalCoverName(fileName)) {
        return null;
      }
      try {
        final directory = await getIt<ApplicationDataStorage>().getPath();
        return await File(p.join(directory, 'files', fileName)).readAsBytes();
      } catch (_) {
        return null;
      }
    });
  }

  bool _isValidCoverUrl(String value) {
    final uri = Uri.tryParse(value);
    return uri != null &&
        isURL(value) &&
        (uri.scheme == 'http' || uri.scheme == 'https') &&
        uri.hasAuthority &&
        uri.host.isNotEmpty;
  }

  bool _isSafeLocalCoverName(String value) =>
      value.isNotEmpty &&
      value != '.' &&
      value != '..' &&
      !value.contains('/') &&
      !value.contains(String.fromCharCode(92)) &&
      p.basename(value) == value;

  Future<void> _pickCustomFormCover() async {
    if (_isSaving || _isSubmitting) return;
    final generation = ++_coverPickerGeneration;
    try {
      final result = await getIt<FilePickerService>().pickFiles(
        dialogTitle: 'databaseForm.uploadCustomCover'.tr(),
        type: FileType.custom,
        allowedExtensions: defaultImageExtensions,
        withData: true,
        lockParentWindow: true,
      );
      if (!mounted ||
          generation != _coverPickerGeneration ||
          _isSaving ||
          _isSubmitting) {
        return;
      }
      if (result == null || result.files.isEmpty) return;

      final file = result.files.first.xFile;
      final bytes = result.files.first.bytes ?? await file.readAsBytes();
      if (!mounted ||
          generation != _coverPickerGeneration ||
          _isSaving ||
          _isSubmitting) {
        return;
      }
      if (bytes.isEmpty) throw StateError('The selected image is empty.');

      setState(() {
        _formCoverImageId = '';
        _pendingFormCoverFile = file;
        _pendingFormCoverBytes = bytes;
        _error = null;
      });
    } catch (_) {
      if (!mounted ||
          generation != _coverPickerGeneration ||
          _isSaving ||
          _isSubmitting) {
        return;
      }
      setState(() => _error = 'databaseForm.coverPickerFailed'.tr());
    }
  }

  Future<({String? type, String? value, String? error})>
      _uploadPendingFormCover() async {
    final file = _pendingFormCoverFile;
    final bytes = _pendingFormCoverBytes;
    if (file == null || bytes == null) {
      return (type: null, value: null, error: null);
    }

    try {
      final profile = (await UserBackendService.getCurrentUserProfile())
          .toNullable();
      if (profile == null) {
        return (
          type: null,
          value: null,
          error: 'databaseForm.coverUploadFailed'.tr(),
        );
      }

      if (profile.workspaceType == WorkspaceTypePB.ServerW) {
        final result = await DocumentService().uploadFileBytes(
          fileBytes: bytes,
          fileName: '${uuid()}${p.extension(file.name)}',
          documentId: widget.controller.viewId,
        );
        final uploaded = result.toNullable();
        if (uploaded == null || !_isValidCoverUrl(uploaded.url)) {
          return (
            type: null,
            value: null,
            error: 'databaseForm.coverUploadFailed'.tr(),
          );
        }
        return (type: 'cloud', value: uploaded.url, error: null);
      }

      if (profile.workspaceType == WorkspaceTypePB.LocalW) {
        if (kIsWeb) {
          return (
            type: null,
            value: null,
            error: 'databaseForm.coverLocalWebUnsupported'.tr(),
          );
        }
        final path = await saveBytesToLocalStorage(bytes, file.name);
        if (path == null) {
          return (
            type: null,
            value: null,
            error: 'databaseForm.coverUploadFailed'.tr(),
          );
        }
        return (type: 'local', value: p.basename(path), error: null);
      }
    } catch (_) {
      return (
        type: null,
        value: null,
        error: 'databaseForm.coverUploadFailed'.tr(),
      );
    }

    return (
      type: null,
      value: null,
      error: 'databaseForm.coverUploadFailed'.tr(),
    );
  }

  Future<void> _deleteUploadedFormCover(String type, String value) async {
    try {
      if (type == 'cloud' && _isValidCoverUrl(value)) {
        await DocumentEventDeleteFile(DeleteFilePB(url: value)).send();
      } else if (type == 'local' &&
          !kIsWeb &&
          _isSafeLocalCoverName(value)) {
        final directory = await getIt<ApplicationDataStorage>().getPath();
        final file = File(p.join(directory, 'files', value));
        if (await file.exists()) await file.delete();
        // Removing the cached read is synchronous; its result is no longer needed.
        unawaited(_localCoverBytesFutures.remove(value));
      }
    } catch (_) {
      // Newly uploaded covers are cleaned up best effort if save fails.
    }
  }

  Future<bool> _canWriteFormView() async {
    final viewId = widget.controller.viewId;
    if (isStandaloneFormView(widget.controller.view)) {
      final current = await ViewBackendService.getView(viewId);
      if (current.isFailure || !isStandaloneFormView(current.getOrThrow()) ||
          !await canUseFormSource(current.getOrThrow(), write: true)) {
        return false;
      }
      return canWriteView(viewId);
    }
    if (FeatureFlag.sharedSection.isOn) return canWriteView(viewId);

    // Match PageAccessLevelBloc's legacy behavior when fine-grained sharing is
    // disabled, while still refreshing the target view's lock state.
    try {
      final view = (await ViewBackendService.getView(viewId)).toNullable();
      return view != null && !view.isLocked;
    } catch (_) {
      return false;
    }
  }

  String? _configurationError() {
    final title = _titleController.text.trim();
    if (title.isEmpty) {
      return 'databaseForm.titleRequired'.tr();
    }
    if (_visibleFields.isEmpty) {
      return 'databaseForm.chooseOneField'.tr();
    }
    if (_hasInvalidMaxSelections()) {
      return 'databaseForm.invalidMaxSelections'.tr();
    }
    if (_visibleFields.any((field) {
      final isSelectField = field.fieldType == FieldType.SingleSelect ||
          field.fieldType == FieldType.MultiSelect;
      return isSelectField &&
          (_requiredByFieldId[field.id] ?? false) &&
          _selectOptions(field).isEmpty;
    })) {
      return 'databaseForm.requiredSelectNeedsOptions'.tr();
    }
    if (_hasIncompleteConditions()) {
      return 'databaseForm.incompleteCondition'.tr();
    }

    return null;
  }

  Future<void> _saveFormConfiguration() async {
    if (_isPreview || _isSaving || _configurationConflict || _loadFailed) return;
    FocusManager.instance.primaryFocus?.unfocus();
    final configurationError = _configurationError();
    if (configurationError != null) {
      setState(() => _error = configurationError);
      return;
    }

    _coverPickerGeneration++;
    setState(() {
      _isSaving = true;
      _error = null;
    });

    if (!await _canWriteFormView()) {
      if (!mounted) return;
      setState(() {
        _isSaving = false;
        _error = 'databaseForm.permissionChanged'.tr();
      });
      return;
    }

    final uploadedCover = await _uploadPendingFormCover();
    if (!mounted) {
      if (uploadedCover.type != null && uploadedCover.value != null) {
        await _deleteUploadedFormCover(
          uploadedCover.type!,
          uploadedCover.value!,
        );
      }
      return;
    }
    if (uploadedCover.error != null) {
      setState(() {
        _isSaving = false;
        _error = uploadedCover.error;
      });
      return;
    }

    final nextCoverType = uploadedCover.type ?? _formCoverType;
    final nextCoverValue = uploadedCover.value ?? _formCoverValue;
    if (!await _canWriteFormView()) {
      if (uploadedCover.type != null && uploadedCover.value != null) {
        await _deleteUploadedFormCover(uploadedCover.type!, uploadedCover.value!);
      }
      if (!mounted) return;
      setState(() {
        _isSaving = false;
        _error = 'databaseForm.permissionChanged'.tr();
      });
      return;
    }

    final configuration = _formConfiguration(
      coverType: nextCoverType,
      coverValue: nextCoverValue,
    );
    var formChanged = false;
    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.controller.viewId,
      update: (extra) {
        final current = readDatabaseFormMetadata(jsonEncode(extra));
        if (jsonEncode(current) != _loadedFormJson ||
            _hasProtectedFieldsInExtra(jsonEncode(extra))) {
          formChanged = true;
          throw const FormatException('Form changed elsewhere');
        }
        extra[_databaseFormExtraKey] = configuration;
      },
    );

    if (result.isFailure) {
      if (uploadedCover.type != null && uploadedCover.value != null) {
        await _deleteUploadedFormCover(
          uploadedCover.type!,
          uploadedCover.value!,
        );
      }
      if (mounted) {
        setState(() {
          _isSaving = false;
          _configurationConflict = formChanged;
          _error = (formChanged
                  ? 'databaseForm.changedElsewhere'
                  : 'databaseForm.saveFailed')
              .tr();
        });
      }
      return;
    }

    if (!mounted) return;
    setState(() {
      _loadedFormJson = jsonEncode(configuration);
      _formCoverType = nextCoverType;
      _formCoverValue = nextCoverValue;
      _pendingFormCoverFile = null;
      _pendingFormCoverBytes = null;
      _coverPickerGeneration++;
      _isSaving = false;
      _isConfigured = true;
      _isEditing = false;
    });
  }

  String? _textAnswerError(FieldInfo field, String value) {
    final kind = switch (field.fieldType) {
      FieldType.Number => FormTextAnswerKind.number,
      FieldType.URL => FormTextAnswerKind.url,
      _ => _textValidationByFieldId[field.id] == 'email'
          ? FormTextAnswerKind.email
          : FormTextAnswerKind.text,
    };
    return validateFormTextAnswer(
      value,
      required: _requiredByFieldId[field.id] ?? false,
      kind: kind,
    )?.tr();
  }

  // ListView may not mount every FormField. Validate the answer model before
  // creating any database row, including questions outside the viewport.
  String? _validateActiveAnswerModels() {
    final fields = _activeFields;
    if (fields.isEmpty) return 'databaseForm.chooseOneField'.tr();
    if (_hasInvalidMaxSelections()) {
      return 'databaseForm.invalidMaxSelections'.tr();
    }
    for (final field in fields) {
      final required = _requiredByFieldId[field.id] ?? false;
      String? error;
      switch (field.fieldType) {
        case FieldType.RichText:
        case FieldType.Number:
        case FieldType.URL:
          error = _textAnswerError(
            field,
            _answerControllers[field.id]?.text ?? '',
          );
          break;
        case FieldType.DateTime:
          if (required && _dateAnswers[field.id] == null) {
            error = 'databaseForm.requiredError'.tr();
          }
          break;
        case FieldType.Media:
          if (required && (_fileAnswers[field.id]?.isEmpty ?? true)) {
            error = 'databaseForm.requiredError'.tr();
          }
          break;
        case FieldType.SingleSelect:
        case FieldType.MultiSelect:
          final single = _singleSelectAnswers[field.id];
          final selected = field.fieldType == FieldType.SingleSelect
              ? <String>{if (single != null) single}
              : _multiSelectAnswers[field.id] ?? const <String>{};
          final max = field.fieldType == FieldType.MultiSelect
              ? _maxSelectionsForField(field.id)
              : null;
          final issue = validateFormChoiceAnswer(
            selected: selected,
            available: _selectOptions(field).map((option) => option.id).toSet(),
            required: required,
            maxSelections: max,
          );
          if (issue != null) {
            error = issue == 'databaseForm.selectionLimitError'
                ? issue.tr(namedArgs: {'count': '$max'})
                : issue.tr();
          }
          break;
        default:
          // Relation is checked separately after asynchronous loading.
          break;
      }
      if (error != null) return '${_questionTitle(field)}: $error';
    }
    return null;
  }

  Future<void> _submitResponse() async {
    final formState = _responseFormKey.currentState;
    if (formState == null || _isSubmitting || _submissionOutcomeUnresolved) {
      return;
    }
    if ((_isEditing && !_isPreview) || _configurationConflict || _loadFailed) return;
    final configurationError = _configurationError();
    if (configurationError != null) {
      setState(() => _error = configurationError);
      return;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    _responseSubmissionGeneration++;
    final answerError = _validateActiveAnswerModels();
    final mountedFieldsValid = formState.validate();
    if (answerError != null || !mountedFieldsValid) {
      setState(() => _error = answerError ?? 'databaseForm.requiredError'.tr());
      return;
    }
    if (_isPreview) {
      setState(() {
        _isSubmitting = true;
        _error = null;
      });
      final relationError = await _validateRelationAnswers();
      if (!mounted) return;
      if (relationError != null) {
        setState(() {
          _isSubmitting = false;
          _error = relationError;
        });
        return;
      }
      if (!formState.validate()) {
        setState(() => _isSubmitting = false);
        return;
      }
      setState(() {
        _isSubmitting = false;
        _isSubmitted = true;
      });
      return;
    }

    setState(() {
      _isSubmitting = true;
      _error = null;
    });
    final relationError = await _validateRelationAnswers();
    if (!mounted) return;
    if (relationError != null) {
      setState(() {
        _isSubmitting = false;
        _error = relationError;
      });
      return;
    }
    if (!formState.validate()) {
      setState(() => _isSubmitting = false);
      return;
    }

    _submissionFileBytes.clear();
    final session = await FormSubmissionSession.capture();
    if (!mounted) return;
    if (session == null) {
      setState(() { _isSubmitting = false; _error = 'databaseForm.sessionChanged'.tr(); });
      return;
    }
    final includeRespondent = _includeRespondentId;

    if (!await _canWriteFormView()) {
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _error = 'databaseForm.permissionChanged'.tr();
      });
      return;
    }

    if (!await _canReadSelectedRelationDatabases()) {
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _error = 'databaseForm.relatedDatabaseAccessChanged'.tr();
      });
      return;
    }

    final attachmentError = await _formAttachmentUploadError();
    if (attachmentError != null) {
      _submissionFileBytes.clear();
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _error = attachmentError;
      });
      return;
    }

    if (!mounted) {
      _submissionFileBytes.clear();
      return;
    }
    final finalAnswerError = _validateActiveAnswerModels();
    if (finalAnswerError != null || !await _canWriteFormView()) {
      _submissionFileBytes.clear();
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _error = finalAnswerError ?? 'databaseForm.permissionChanged'.tr();
      });
      return;
    }
    if (!mounted) {
      _submissionFileBytes.clear();
      return;
    }
    if (!await _isCurrentFormConfiguration()) {
      _submissionFileBytes.clear();
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _configurationConflict = true;
        _error = 'databaseForm.changedElsewhere'.tr();
      });
      return;
    }
    if (!mounted) {
      _submissionFileBytes.clear();
      return;
    }
    final responseFields = List<FieldInfo>.of(_activeFields);
    final schema = FormSubmissionSchemaGuard(
      viewId: widget.controller.viewId,
      fields: _visibleFields.map((field) => field.field),
    );
    final schemaFailure = await schema.check();
    if (schemaFailure != null) {
      _submissionFileBytes.clear();
      if (mounted) {
        setState(() {
          _isSubmitting = false;
          _error = _submissionSchemaError(schemaFailure);
        });
      }
      return;
    }
    if (!await session.isCurrent() || !mounted) {
      _submissionFileBytes.clear();
      if (mounted) setState(() { _isSubmitting = false; _error = 'databaseForm.sessionChanged'.tr(); });
      return;
    }
    RowMetaPB? row;
    try {
      final rowResult = await RowBackendService.createRow(
        viewId: widget.controller.viewId,
      );
      row = rowResult.toNullable();
    } catch (_) {
      row = null;
    }
    if (row == null) {
      _submissionFileBytes.clear();
      if (mounted) {
        setState(() {
          _isSubmitting = false;
          _submissionOutcomeUnresolved = true;
          _error = 'databaseForm.submissionOutcomeUnknown'.tr();
        });
      }
      return;
    }

    final stagedSubmissionFiles = <MediaFilePB>[];
    try {
      for (final field in responseFields) {
        if (!await session.isCurrent() || !await _canWriteFormView() || !mounted) {
          throw StateError('Form session or access changed');
        }
        final result = await _writeAnswer(
          field,
          row.id,
          stagedSubmissionFiles,
          session,
        );
        if (result != null) throw result;
      }
      if (!await session.isCurrent() || !await _canWriteFormView() ||
          !await _isCurrentFormConfiguration()) {
        throw StateError('Form configuration or access changed');
      }
      final finalSchemaFailure = await schema.check();
      if (finalSchemaFailure != null) throw finalSchemaFailure;
    } catch (error) {
      var rollbackFailed = false;
      var fileCleanupFailed = false;
      try {
        if (!await session.isCurrent() || !await _canWriteFormView()) {
          throw StateError('Cannot roll back outside original session');
        }
        final rollback = await RowBackendService.deleteRows(
          widget.controller.viewId,
          [row.id],
        );
        rollbackFailed = rollback.isFailure;
      } catch (_) {
        rollbackFailed = true;
      }
      if (!rollbackFailed) {
        if (await session.isCurrent()) {
          fileCleanupFailed = !await _deleteStagedSubmissionFiles(stagedSubmissionFiles);
        } else {
          fileCleanupFailed = stagedSubmissionFiles.isNotEmpty;
        }
      }
      _submissionFileBytes.clear();
      if (!mounted) return;
      setState(() {
        _isSubmitting = false;
        _submissionOutcomeUnresolved = rollbackFailed;
        _error = rollbackFailed
            ? 'databaseForm.rollbackFailed'.tr()
            : fileCleanupFailed
                ? 'databaseForm.responseFileCleanupFailed'.tr()
                : error is _FormRelationAccessChangedException
                    ? 'databaseForm.relatedDatabaseAccessChanged'.tr()
                    : error is FormSubmissionSchemaFailure
                        ? _submissionSchemaError(error)
                        : 'databaseForm.submitFailed'.tr();
      });
      return;
    }

    // The response row is already committed at this point. Receipt failure
    // must not roll it back or permit another row to be created on retry.
    _submissionFileBytes.clear();
    final receipt = FormResponseReceipt(
      rowId: row.id,
      submittedAt: DateTime.now().toUtc(),
      respondentId: includeRespondent ? session.userId : null,
      activeQuestionIds: responseFields.length <= 200
          ? List.unmodifiable(responseFields.map((field) => field.id)) : null,
    );
    _receiptSession = session;
    final recorded = await _recordResponseReceipt(receipt);
    if (!mounted) return;
    setState(() {
      _unrecordedReceipt = recorded ? null : receipt;
      _isSubmitting = false;
      _isSubmitted = true;
    });
  }

  String _submissionSchemaError(FormSubmissionSchemaFailure failure) => switch (failure) {
    FormSubmissionSchemaFailure.filtered => 'databaseForm.filteredSubmissionBlocked'.tr(),
    FormSubmissionSchemaFailure.changed => 'databaseForm.submissionFieldsChanged'.tr(),
    FormSubmissionSchemaFailure.unavailable => 'databaseForm.submissionSchemaUnavailable'.tr(),
  };

  Future<bool> _recordResponseReceipt(FormResponseReceipt receipt) async {
    final viewId = widget.controller.viewId;
    final session = _receiptSession;
    try {
      if (session == null || !await session.isCurrent() ||
          !await _canWriteFormView() ||
          !await RustPageAccessLevelRepositoryImpl().canReadPage(viewId)) {
        return false;
      }
      final existingRow = await RowBackendService.getRow(
        viewId: viewId,
        rowId: receipt.rowId,
      );
      if (existingRow.isFailure) return false;
      if (!await session.isCurrent() || !await _canWriteFormView()) return false;
      final result = await ViewBackendService.updateViewExtra(
        viewId: viewId,
        update: (extra) {
          final receipts = FormResponseReceipts.read(extra, viewId: viewId);
          extra[formResponseReceiptsKey] = receipts.add(receipt).toJson();
        },
      );
      return !result.isFailure;
    } catch (_) {
      return false;
    }
  }

  Future<void> _retryResponseReceipt() async {
    final receipt = _unrecordedReceipt;
    if (receipt == null || _isRecordingReceipt || _isPreview) return;
    setState(() => _isRecordingReceipt = true);
    final recorded = await _recordResponseReceipt(receipt);
    if (!mounted) return;
    setState(() {
      _isRecordingReceipt = false;
      if (recorded) _unrecordedReceipt = null;
    });
  }

  Future<bool> _deleteStagedSubmissionFiles(
    List<MediaFilePB> stagedFiles,
  ) async {
    var succeeded = true;
    for (final file in stagedFiles.reversed) {
      try {
        if (file.uploadType == FileUploadTypePB.CloudFile) {
          final result =
              await DocumentEventDeleteFile(DeleteFilePB(url: file.url)).send();
          if (result.isFailure) {
            succeeded = false;
            Log.error(
              'Failed to clean up staged form file: ${result.getFailure().msg}',
            );
          } else if (file.fileType == MediaFileTypePB.Image) {
            await CustomImageCacheManager().removeFile(file.url);
          }
        } else if (file.uploadType == FileUploadTypePB.LocalFile && !kIsWeb) {
          final dataDirectory = await getIt<ApplicationDataStorage>().getPath();
          final filesDirectory = p.normalize(p.join(dataDirectory, 'files'));
          final filePath = p.normalize(file.url);
          if (!p.isWithin(filesDirectory, filePath)) {
            succeeded = false;
            Log.error('Refusing to delete a form file outside app storage.');
            continue;
          }
          final localFile = File(filePath);
          if (await localFile.exists()) await localFile.delete();
        }
      } catch (error) {
        succeeded = false;
        Log.error('Failed to clean up staged form file: $error');
      }
    }
    return succeeded;
  }

  Future<String?> _validateRelationAnswers() async {
    for (final field in _activeFields) {
      if (field.fieldType != FieldType.Relation) continue;

      final required = _requiredByFieldId[field.id] ?? false;
      final hasSelection = _relationAnswers[field.id]?.isNotEmpty ?? false;
      try {
        await _relationRowsFuture(field);
      } catch (_) {
        if (required || hasSelection) {
          return 'databaseForm.relatedRowsLoadFailed'.tr();
        }
        continue;
      }
      if (_relationDatabaseIdsByFieldId[field.id] !=
          _relationDatabaseId(field)) {
        if (required || hasSelection) {
          return 'databaseForm.selectedRelatedRowUnavailable'.tr();
        }
      }
    }
    return _validateLoadedRelationAnswers();
  }

  String? _validateLoadedRelationAnswers() {
    for (final field in _activeFields) {
      if (field.fieldType != FieldType.Relation) continue;
      final rows = _relationRowsByFieldId[field.id];
      final selectedIds = _relationAnswers[field.id] ?? const <String>{};
      final required = _requiredByFieldId[field.id] ?? false;
      if (rows == null) {
        if (required || selectedIds.isNotEmpty) {
          return 'databaseForm.relatedRowsLoadFailed'.tr();
        }
        continue;
      }
      if (required && selectedIds.isEmpty) {
        return 'databaseForm.requiredError'.tr();
      }
      final maxSelections = _maxSelectionsForField(field.id);
      if (maxSelections != null && selectedIds.length > maxSelections) {
        return 'databaseForm.selectionLimitError'
            .tr(namedArgs: {'count': '$maxSelections'});
      }
      final availableIds = rows.map((row) => row.rowId).toSet();
      if (selectedIds.any((id) => !availableIds.contains(id))) {
        return 'databaseForm.selectedRelatedRowUnavailable'.tr();
      }
    }
    return null;
  }

  Future<String?> _formAttachmentUploadError() async {
    _submissionFileBytes.clear();
    var hasByteBackedFiles = false;

    for (final field in _activeFields) {
      if (field.fieldType != FieldType.Media) continue;

      for (final file in _fileAnswers[field.id] ?? const <XFile>[]) {
        // On Web XFile.fromData.path is a browser object URL, not a local file
        // path. Read the selected bytes and use the storage byte-upload route.
        if (!kIsWeb && file.path.isNotEmpty) {
          try {
            await file.length();
          } catch (_) {
            _submissionFileBytes.clear();
            return 'databaseForm.fileUnreadable'.tr();
          }
          continue;
        }

        try {
          _submissionFileBytes[file] = await file.readAsBytes();
          hasByteBackedFiles = true;
        } catch (_) {
          _submissionFileBytes.clear();
          return 'databaseForm.fileUnreadable'.tr();
        }
      }
    }

    if (kIsWeb && hasByteBackedFiles) {
      try {
        final profileResult = await UserBackendService.getCurrentUserProfile();
        final profile = profileResult.toNullable();
        if (profile == null) {
          _submissionFileBytes.clear();
          return 'databaseForm.fileUploadUnavailable'.tr();
        }

        if (profile.workspaceType == WorkspaceTypePB.LocalW) {
          // Local workspace files are persisted through the native filesystem.
          _submissionFileBytes.clear();
          return 'databaseForm.fileUploadPathRequired'.tr();
        }
      } catch (_) {
        _submissionFileBytes.clear();
        return 'databaseForm.fileUploadUnavailable'.tr();
      }
    }

    return null;
  }

  Future<Object?> _writeAnswer(
    FieldInfo field,
    String rowId,
    List<MediaFilePB> stagedSubmissionFiles,
    FormSubmissionSession session,
  ) async {
    final cellContext = CellContext(fieldId: field.id, rowId: rowId);
    final required = field.fieldType != FieldType.Checkbox &&
        (_requiredByFieldId[field.id] ?? false);
    if (_isProtectedField(field)) {
      return StateError('Form field became read-only');
    }
    switch (field.fieldType) {
      case FieldType.RichText:
      case FieldType.Number:
      case FieldType.URL:
        final rawValue = _answerController(field.id).text.trim();
        final value = field.fieldType == FieldType.Number
            ? normalizeFormNumber(rawValue)
            : rawValue;
        if (value.isEmpty && !required) return null;
        final result = await CellBackendService.updateCell(
          viewId: widget.controller.viewId,
          cellContext: cellContext,
          data: value,
        );
        return result.isFailure ? result.getFailure() : null;
      case FieldType.Checkbox:
        final result = await CellBackendService.updateCell(
          viewId: widget.controller.viewId,
          cellContext: cellContext,
          data: (_checkboxAnswers[field.id] ?? false) ? 'Yes' : 'No',
        );
        return result.isFailure ? result.getFailure() : null;
      case FieldType.DateTime:
        final date = _dateAnswers[field.id];
        if (date == null) return null;
        final result = await DateCellBackendService(
          viewId: widget.controller.viewId,
          fieldId: field.id,
          rowId: rowId,
        ).update(
          date: date,
          includeTime: _includeTimeByFieldId[field.id] ?? false,
        );
        return result.isFailure ? result.getFailure() : null;
      case FieldType.SingleSelect:
        final optionId = _singleSelectAnswers[field.id];
        if (optionId == null) return null;
        final result = await SelectOptionCellBackendService(
          viewId: widget.controller.viewId,
          fieldId: field.id,
          rowId: rowId,
        ).select(optionIds: [optionId]);
        return result.isFailure ? result.getFailure() : null;
      case FieldType.MultiSelect:
        final optionIds = _multiSelectAnswers[field.id] ?? const <String>{};
        if (optionIds.isEmpty) return null;
        final result = await SelectOptionCellBackendService(
          viewId: widget.controller.viewId,
          fieldId: field.id,
          rowId: rowId,
        ).select(optionIds: optionIds);
        return result.isFailure ? result.getFailure() : null;
      case FieldType.Relation:
        final relatedRowIds = _relationAnswers[field.id] ?? const <String>{};
        if (relatedRowIds.isEmpty) return null;
        if (_relationDatabaseIdsByFieldId[field.id] !=
            _relationDatabaseId(field)) {
          return _FormRelationAccessChangedException();
        }
        final databaseMeta = await _relationDatabaseMeta(field);
        if (databaseMeta == null ||
            !await RustPageAccessLevelRepositoryImpl()
                .canReadPage(databaseMeta.viewId)) {
          return _FormRelationAccessChangedException();
        }
        final changeset = RelationCellChangesetPB(
          viewId: widget.controller.viewId,
          cellId: CellIdPB(
            viewId: widget.controller.viewId,
            fieldId: field.id,
            rowId: rowId,
          ),
        )..insertedRowIds.addAll(relatedRowIds);
        final result =
            await DatabaseEventUpdateRelationCell(changeset).send();
        return result.isFailure ? result.getFailure() : null;
      case FieldType.Media:
        final files = _fileAnswers[field.id] ?? const <XFile>[];
        if (files.isEmpty) return null;

        final profileResult = await UserBackendService.getCurrentUserProfile();
        final profile = profileResult.toNullable();
        if (profile == null) {
          throw StateError('Could not load the active workspace profile.');
        }

        final isLocalMode = profile.workspaceType == WorkspaceTypePB.LocalW;
        final uploadedFiles = <MediaFilePB>[];
        for (final file in files) {
          if (!await session.isCurrent() || !await _canWriteFormView()) {
            throw StateError('Attachment session or access changed');
          }
          final fileBytes = kIsWeb || file.path.isEmpty
              ? (_submissionFileBytes[file] ?? await file.readAsBytes())
              : null;

          final fileType = file.fileType.toMediaFileTypePB();
          final String? url;
          final String? uploadError;
          if (isLocalMode) {
            url = fileBytes == null
                ? await saveFileToLocalStorage(file.path)
                : await saveBytesToLocalStorage(fileBytes, file.name);
            uploadError = null;
          } else {
            final uploadResult = fileBytes == null
                ? await saveFileToCloudStorage(
                    file.path,
                    rowId,
                    fileType == MediaFileTypePB.Image,
                  )
                : await saveFileBytesToCloudStorage(
                    fileBytes,
                    file.name,
                    rowId,
                    fileType == MediaFileTypePB.Image,
                  );
            url = uploadResult.$1;
            uploadError = uploadResult.$2;
          }

          if (url == null || uploadError != null) {
            throw StateError(uploadError ?? 'The file could not be saved.');
          }

          final uploadedFile = MediaFilePB(
            id: uuid(),
            url: url,
            name: file.name,
            uploadType: isLocalMode
                ? FileUploadTypePB.LocalFile
                : FileUploadTypePB.CloudFile,
            fileType: fileType,
          );
          uploadedFiles.add(uploadedFile);
          stagedSubmissionFiles.add(uploadedFile);
        }

        if (!await session.isCurrent() || !await _canWriteFormView()) {
          throw StateError('Attachment session or access changed');
        }
        final result = await DatabaseEventUpdateMediaCell(
          MediaCellChangesetPB(
            viewId: widget.controller.viewId,
            cellId: CellIdPB(
              viewId: widget.controller.viewId,
              fieldId: field.id,
              rowId: rowId,
            ),
            insertedFiles: uploadedFiles,
            removedIds: const [],
          ),
        ).send();
        return result.isFailure ? result.getFailure() : null;
      default:
        return null;
    }
  }

  Widget _buildSuccessPage(BuildContext context) {
    final successTitle = _successTitleController.text.trim();
    final successMessage = _successMessageController.text.trim();

    return Column(
      children: [
        Expanded(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  Icons.check_circle_outline,
                  size: 56,
                  color: Theme.of(context).colorScheme.primary,
                ),
                const SizedBox(height: 16),
                Text(
                  successTitle.isEmpty
                      ? 'databaseForm.defaultSuccessTitle'.tr()
                      : successTitle,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 8),
                Text(
                  successMessage.isEmpty
                      ? 'databaseForm.defaultSuccess'.tr()
                      : successMessage,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodyLarge,
                ),
                if (_unrecordedReceipt != null) ...[
                  const SizedBox(height: 16),
                  Text(
                    'databaseForm.receiptFailed'.tr(),
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Theme.of(context).colorScheme.error),
                  ),
                  const SizedBox(height: 8),
                  TextButton(
                    onPressed: _isRecordingReceipt ? null : _retryResponseReceipt,
                    child: _isRecordingReceipt
                        ? const SizedBox.square(
                            dimension: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : Text('databaseForm.retryReceipt'.tr()),
                  ),
                ],
              ],
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 16, 16),
          child: FilledButton(
            onPressed: _isRecordingReceipt ? null : _closeForm,
            child: Text(_closeFormLabel),
          ),
        ),
      ],
    );
  }

  String _fieldTypeLabel(FieldType fieldType) => switch (fieldType) {
        FieldType.RichText => 'databaseForm.textType'.tr(),
        FieldType.Number => 'databaseForm.numberType'.tr(),
        FieldType.DateTime => 'databaseForm.dateType'.tr(),
        FieldType.SingleSelect => 'databaseForm.singleSelectType'.tr(),
        FieldType.MultiSelect => 'databaseForm.multiSelectType'.tr(),
        FieldType.Relation => 'databaseForm.relationType'.tr(),
        FieldType.Checkbox => 'databaseForm.checkboxType'.tr(),
        FieldType.URL => 'databaseForm.urlType'.tr(),
        FieldType.Media => 'databaseForm.mediaType'.tr(),
        _ => '',
      };


}
