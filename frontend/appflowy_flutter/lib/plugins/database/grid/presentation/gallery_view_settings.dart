import 'dart:async';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/domain/list_checkbox_tint.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/plugins/database/domain/group_service.dart';
import 'package:appflowy/plugins/database/board/group_ext.dart';
import 'package:appflowy/plugins/database/widgets/setting/field_visibility_extension.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:universal_platform/universal_platform.dart';

import 'list_property_keyboard_order.dart';

class GalleryViewSettingsPopover extends StatefulWidget {
  const GalleryViewSettingsPopover({
    super.key,
    required this.databaseController,
    this.useFullWidth = false,
  });

  final DatabaseController databaseController;
  final bool useFullWidth;

  @override
  State<GalleryViewSettingsPopover> createState() =>
      _GalleryViewSettingsPopoverState();
}

class _GalleryViewSettingsPopoverState
    extends State<GalleryViewSettingsPopover> {
  GalleryViewSettings _settings = const GalleryViewSettings();
  ListViewSettings _listSettings = const ListViewSettings();
  bool _isLoading = true;
  bool _isSaving = false;
  bool _movingProperty = false;
  bool _groupSummariesLoading = false;
  bool _groupSummariesFailed = false;
  bool _loaded = false;
  bool _editable = false;
  String _query = '';
  String? _error;
  List<GroupSummaryPB> _groupSummaries = const [];
  final Set<String> _savingGroupIds = {};
  late final ViewListener _viewListener = ViewListener(
    viewId: widget.databaseController.viewId,
  );
  int _loadRevision = 0;
  bool _refreshPending = false;

  bool get _disabled => _isSaving || !_loaded || !_editable;
  bool get _isList => isListDatabaseView(widget.databaseController.view);
  bool get _hasGrouping => widget.databaseController.fieldController.fieldInfos
      .any((field) => field.isGroupField);
  String get _loadFailedMessage =>
      (_isList ? 'databaseList.loadFailed' : 'databaseGallery.loadFailed').tr();
  String get _saveFailedMessage =>
      (_isList ? 'databaseList.saveFailed' : 'databaseGallery.saveFailed').tr();

  String _groupName(GroupSummaryPB summary) {
    final group = GroupPB.create()
      ..fieldId = summary.fieldId
      ..groupId = summary.groupId
      ..isDefault = summary.isDefault
      ..isVisible = summary.isVisible;
    final name = group.generateGroupName(widget.databaseController);
    if (name.isNotEmpty) return name;
    final groupId = summary.groupId.trim();
    return groupId.isEmpty ? 'databaseGallery.unknownGroup'.tr() : groupId;
  }

  Future<bool> _canEdit() async {
    final id = widget.databaseController.viewId;
    final view = await ViewBackendService.getView(id);
    if (view.isFailure || view.getOrThrow().isLocked) return false;
    final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      id, failOnLookupError: true,
    );
    return access.fold(
      (level) => level == ShareAccessLevel.fullAccess ||
          level == ShareAccessLevel.readAndWrite,
      (_) => false,
    );
  }

  @override
  void initState() {
    super.initState();
    _viewListener.start(onViewUpdated: (view) {
      if (!mounted || view.id != widget.databaseController.viewId) return;
      // Never let an older read overwrite a newer view notification.
      _loadRevision++;
      if (_isSaving) {
        _refreshPending = true;
      } else {
        unawaited(_loadSettings());
      }
    },);
    widget.databaseController.fieldController.addListener(
      onReceiveFields: _onFieldOrderChanged,
    );
    unawaited(_loadSettings());
  }

  @override
  void didUpdateWidget(covariant GalleryViewSettingsPopover oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.databaseController != widget.databaseController) {
      oldWidget.databaseController.fieldController.removeListener(
        onFieldsListener: _onFieldOrderChanged,
      );
      widget.databaseController.fieldController.addListener(
        onReceiveFields: _onFieldOrderChanged,
      );
    }
  }

  void _onFieldOrderChanged(List<FieldInfo> _) {
    if (mounted && _isList) setState(() {});
  }

  Future<void> _moveListProperty(String id, int direction) async {
    if (_disabled || !_isList || _movingProperty || _query.trim().isNotEmpty) return;
    final controller = widget.databaseController;
    final viewId = controller.viewId;
    String? neighbor() => adjacentListProperty(
      controller.fieldController.fieldInfos
          .map((field) => (id: field.id, primary: field.isPrimary))
          .toList(growable: false),
      id,
      direction,
    );
    final target = neighbor();
    if (target == null) return;

    _movingProperty = true;
    try {
      final allowed = await canWriteView(viewId);
      if (!mounted || widget.databaseController != controller ||
          controller.viewId != viewId || !_isList) {
        return;
      }
      if (!allowed) {
        setState(() => _editable = false);
        return;
      }
      if (_disabled || _query.trim().isNotEmpty || neighbor() != target) return;

      final result = await FieldBackendService.moveField(
        viewId: viewId,
        fromFieldId: id,
        toFieldId: target,
      );
      if (!mounted || widget.databaseController != controller) return;
      setState(() => _error = result.isFailure ? _saveFailedMessage : null);
    } finally {
      _movingProperty = false;
    }
  }

  @override
  void dispose() {
    widget.databaseController.fieldController.removeListener(
      onFieldsListener: _onFieldOrderChanged,
    );
    _loadRevision++;
    unawaited(_viewListener.stop());
    super.dispose();
  }

  void _refreshAfterSave() {
    if (!mounted || !_refreshPending) return;
    _refreshPending = false;
    unawaited(_loadSettings(preserveError: true));
  }

  Future<void> _loadSettings({bool preserveError = false}) async {
    final revision = ++_loadRevision;
    setState(() {
      _isLoading = true;
      _loaded = false;
      _editable = false;
      if (!preserveError) _error = null;
    });
    try {
      final result = await ViewBackendService.getView(
        widget.databaseController.viewId,
      );
      if (result.isFailure) throw StateError('Gallery unavailable');
      final view = result.getOrThrow();
      // Never replace malformed metadata with defaults after a failed read.
      final decoded =
          view.extra.isEmpty ? <String, dynamic>{} : jsonDecode(view.extra);
      if (decoded is! Map ||
          (decoded.containsKey(appFlowyGalleryViewSettingsKey) &&
              decoded[appFlowyGalleryViewSettingsKey] is! Map) ||
          (decoded.containsKey(appFlowyListViewSettingsKey) &&
              decoded[appFlowyListViewSettingsKey] is! Map)) {
        throw const FormatException('Invalid gallery metadata');
      }
      final editable = await _canEdit();
      if (!mounted || revision != _loadRevision) return;
      setState(() {
        _settings = GalleryViewSettings.fromExtra(view.extra);
        _listSettings = ListViewSettings.fromExtra(view.extra);
        _editable = editable;
        _loaded = true;
        _isLoading = false;
      });
      if (_hasGrouping) unawaited(_loadGroupSummaries());
    } catch (_) {
      if (!mounted || revision != _loadRevision) return;
      setState(() {
        _error = _loadFailedMessage;
        _isLoading = false;
      });
    }
  }

  Future<void> _loadGroupSummaries() async {
    if (!mounted || !_hasGrouping || _groupSummariesLoading) return;
    if (widget.databaseController.hasUnsupportedGroupConfiguration ||
        widget.databaseController.hasUnsupportedComputedQuery) {
      if (mounted) {
        setState(() {
          _groupSummariesLoading = false;
          _groupSummariesFailed = true;
        });
      }
      return;
    }

    setState(() {
      _groupSummariesLoading = true;
      _groupSummariesFailed = false;
    });
    try {
      final result = await DatabaseViewBackendService(
        viewId: widget.databaseController.viewId,
      ).loadGroupSummaries();
      if (!mounted) return;
      result.fold(
        (summaries) => setState(() {
          _groupSummaries = summaries.items;
          _groupSummariesLoading = false;
          _groupSummariesFailed = false;
        }),
        (_) => setState(() {
          _groupSummariesLoading = false;
          _groupSummariesFailed = true;
        }),
      );
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _groupSummariesLoading = false;
        _groupSummariesFailed = true;
      });
    }
  }

  Future<void> _setGroupVisibility(
    GroupSummaryPB summary,
    bool isVisible,
  ) async {
    if (_disabled ||
        summary.isDefault ||
        !_savingGroupIds.add(summary.groupId)) {
      return;
    }
    setState(() {
      _isSaving = true;
      _error = null;
    });
    try {
      if (!await _canEdit()) {
        if (mounted) setState(() => _editable = false);
        throw StateError('Gallery group is read-only');
      }
      final result = await GroupBackendService(
        widget.databaseController.viewId,
      ).updateGroup(groupId: summary.groupId, visible: isVisible);
      if (!mounted) return;
      if (result.isFailure) throw StateError('Group visibility update failed');
      await _loadGroupSummaries();
    } catch (_) {
      if (mounted) setState(() => _error = _saveFailedMessage);
    } finally {
      if (mounted) {
        setState(() {
          _savingGroupIds.remove(summary.groupId);
          _isSaving = false;
        });
        _refreshAfterSave();
      }
    }
  }

  Future<void> _saveListDensity(ListRowDensity rowDensity) async {
    if (_disabled || !_isList) return;
    setState(() {
      _isSaving = true;
      _error = null;
    });

    try {
      if (!await _canEdit()) {
        if (mounted) setState(() => _editable = false);
        throw StateError('List view is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          final storedSettings = extra[appFlowyListViewSettingsKey];
          if (extra.containsKey(appFlowyListViewSettingsKey) &&
              storedSettings is! Map) {
            throw const FormatException('Invalid List metadata');
          }
          final nextSettings = storedSettings is Map
              ? Map<String, dynamic>.from(storedSettings)
              : <String, dynamic>{};
          nextSettings['row_density'] = rowDensity.name;
          extra[appFlowyListViewSettingsKey] = nextSettings;
        },
      );
      if (!mounted) return;
      if (result.isFailure) throw StateError('List update failed');
      setState(() {
        _isSaving = false;
        _listSettings = ListViewSettings.fromExtra(result.getOrThrow().extra);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isSaving = false;
        _error = _saveFailedMessage;
      });
    } finally {
      _refreshAfterSave();
    }
  }

  Future<void> _saveListCardPreview(ListCardPreviewMode cardPreview) async {
    if (_disabled || !_isList) return;
    setState(() {
      _isSaving = true;
      _error = null;
    });

    try {
      if (!await _canEdit()) {
        if (mounted) setState(() => _editable = false);
        throw StateError('List view is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          final storedSettings = extra[appFlowyListViewSettingsKey];
          if (extra.containsKey(appFlowyListViewSettingsKey) &&
              storedSettings is! Map) {
            throw const FormatException('Invalid List metadata');
          }
          final nextSettings = storedSettings is Map
              ? Map<String, dynamic>.from(storedSettings)
              : <String, dynamic>{};
          nextSettings['card_preview'] = cardPreview.name;
          extra[appFlowyListViewSettingsKey] = nextSettings;
        },
      );
      if (!mounted) return;
      if (result.isFailure) throw StateError('List preview update failed');
      setState(() {
        _isSaving = false;
        _listSettings = ListViewSettings.fromExtra(result.getOrThrow().extra);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isSaving = false;
        _error = _saveFailedMessage;
      });
    } finally {
      _refreshAfterSave();
    }
  }

  Future<void> _saveListColorField(String? fieldId, {bool? matchUnchecked}) async {
    if (_disabled || !_isList) return;
    final field = fieldId == null
        ? null
        : widget.databaseController.fieldController.getField(fieldId);
    final fieldType = field?.fieldType;
    if (fieldId != null && (field == null || field.isPrimary ||
        (fieldType != FieldType.SingleSelect &&
            fieldType != FieldType.MultiSelect &&
            fieldType != FieldType.Checkbox))) {
      return;
    }
    if (matchUnchecked != null && fieldType != FieldType.Checkbox) return;

    setState(() {
      _isSaving = true;
      _error = null;
    });
    try {
      if (!await _canEdit()) {
        if (mounted) setState(() => _editable = false);
        throw StateError('List view is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          final storedSettings = extra[appFlowyListViewSettingsKey];
          if (extra.containsKey(appFlowyListViewSettingsKey) &&
              storedSettings is! Map) {
            throw const FormatException('Invalid List metadata');
          }
          extra[appFlowyListViewSettingsKey] = applyListColorFieldSettings(
            storedSettings is Map
                ? Map<String, dynamic>.from(storedSettings)
                : const {},
            fieldId: fieldId,
            matchUnchecked: matchUnchecked,
          );
        },
      );
      if (!mounted) return;
      if (result.isFailure) throw StateError('List color update failed');
      setState(() {
        _isSaving = false;
        _listSettings = ListViewSettings.fromExtra(result.getOrThrow().extra);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isSaving = false;
        _error = _saveFailedMessage;
      });
    } finally {
      _refreshAfterSave();
    }
  }

  Future<void> _save(
    GalleryViewSettings Function(GalleryViewSettings current) change,
  ) async {
    if (_disabled) return;
    setState(() {
      _isSaving = true;
      _error = null;
    });

    try {
      if (!await _canEdit()) {
        if (mounted) setState(() => _editable = false);
        throw StateError('Gallery is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          final storedSettings = extra[appFlowyGalleryViewSettingsKey];
          if (extra.containsKey(appFlowyGalleryViewSettingsKey) &&
              storedSettings is! Map) {
            throw const FormatException('Invalid gallery metadata');
          }
          final nextSettings = storedSettings is Map
              ? Map<String, dynamic>.from(storedSettings)
              : <String, dynamic>{};
          final current = GalleryViewSettings.fromExtra(jsonEncode(extra));
          final settings = change(current);
          nextSettings.addAll(settings.toJson());
          // Migrate metadata written by the earlier boolean Side Peek setting.
          nextSettings.remove('side_peek');
          if (settings.visiblePropertyIds == null) {
            nextSettings.remove('visible_property_ids');
          }
          extra[appFlowyGalleryViewSettingsKey] = nextSettings;
        },
      );
      if (!mounted) return;
      if (result.isFailure) throw StateError('Gallery update failed');
      setState(() {
        _isSaving = false;
        _settings = GalleryViewSettings.fromExtra(result.getOrThrow().extra);
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isSaving = false;
        _error = _saveFailedMessage;
      });
    } finally {
      _refreshAfterSave();
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isLoading) {
      return const SizedBox(
        width: 220,
        height: 120,
        child: Center(child: CircularProgressIndicator.adaptive()),
      );
    }

    if (!_loaded) {
      return SizedBox(
        width: widget.useFullWidth ? double.infinity : 280,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(_error ?? _loadFailedMessage),
            TextButton(
              onPressed: () => _loadSettings(),
              child: Text('databaseGallery.previewRetry'.tr()),),
          ],),
        ),
      );
    }

    final availableProperties = widget
        .databaseController.fieldController.fieldInfos
        .where((field) => !field.isPrimary)
        .toList();
    final listColorProperties = availableProperties
        .where(
          (field) =>
              field.fieldType == FieldType.SingleSelect ||
              field.fieldType == FieldType.MultiSelect ||
              field.fieldType == FieldType.Checkbox,
        )
        .toList();
    final selectedColorFieldId = _listSettings.colorFieldId;
    final selectedColorField = selectedColorFieldId == null
        ? null
        : widget.databaseController.fieldController.getField(selectedColorFieldId);
    final checkboxColorField = selectedColorField?.fieldType == FieldType.Checkbox &&
            selectedColorField?.isPrimary == false
        ? selectedColorField
        : null;
    final defaultVisiblePropertyIds = availableProperties
        .where((field) => field.visibility?.isVisibleState() ?? false)
        .map((field) => field.id)
        .toSet();
    final selectedPropertyIds = _settings.visiblePropertyIds ??
        defaultVisiblePropertyIds;
    final isGrouped = widget.databaseController.fieldController.fieldInfos
        .any((field) => field.isGroupField);

    final normalizedQuery =
        _isList ? listPropertySearchKey(_query) : _query.trim().toLowerCase();
    final listOrderEnabled = _isList && !_disabled && normalizedQuery.isEmpty;
    final matchingProperties = availableProperties.where((field) {
      final name =
          _isList ? listPropertySearchKey(field.name) : field.name.toLowerCase();
      return name.contains(normalizedQuery);
    }).toList();
    final spacing = AppFlowyTheme.of(context).spacing;
    return SizedBox(
      width: widget.useFullWidth ? double.infinity : 300,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: widget.useFullWidth ? 480 : 400),
        child: SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (_isList) ...[
                  Text(
                    'databaseList.rowDensity'.tr(),
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: [
                      for (final density in ListRowDensity.values)
                        ChoiceChip(
                          label: Text(
                            'databaseList.rowDensity_${density.name}'.tr(),
                          ),
                          selected: _listSettings.rowDensity == density,
                          onSelected: _disabled
                              ? null
                              : (_) => _saveListDensity(density),
                        ),
                    ],
                  ),
                  if (_listSettings.cardPreview == ListCardPreviewMode.image)
                    Padding(
                      padding: EdgeInsetsDirectional.only(top: spacing.xs),
                      child: Text(
                        'databaseGallery.imagePreviewHint'.tr(),
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ),
                  SizedBox(height: spacing.m),
                  Text(
                    'databaseGallery.cardPreview'.tr(),
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      for (final mode in ListCardPreviewMode.values)
                        ChoiceChip(
                          label: Text(
                            'databaseGallery.previewMode_${mode.name}'.tr(),
                          ),
                          selected: _listSettings.cardPreview == mode,
                          onSelected: _disabled
                              ? null
                              : (_) => _saveListCardPreview(mode),
                        ),
                    ],
                  ),
                  SizedBox(height: spacing.m),
                  DropdownButtonFormField<String>(
                    value: listColorProperties.any(
                      (field) => field.id == _listSettings.colorFieldId,
                    )
                        ? _listSettings.colorFieldId!
                        : '',
                    isExpanded: true,
                    decoration: InputDecoration(
                      labelText: 'databaseList.colorByProperty'.tr(),
                    ),
                    items: [
                      DropdownMenuItem(
                        value: '',
                        child: Text('databaseList.colorByNone'.tr()),
                      ),
                      for (final field in listColorProperties)
                        DropdownMenuItem(
                          value: field.id,
                          child: Text(field.name),
                        ),
                    ],
                    onChanged: _disabled || listColorProperties.isEmpty
                        ? null
                        : (fieldId) => _saveListColorField(
                              fieldId == null || fieldId.isEmpty
                                  ? null
                                  : fieldId,
                            ),
                  ),
                  if (checkboxColorField != null) ...[
                    SizedBox(height: spacing.xs),
                    DropdownButtonFormField<bool>(
                      key: ValueKey((checkboxColorField.id, _listSettings.colorUnchecked)),
                      value: _listSettings.colorUnchecked,
                      isExpanded: true,
                      decoration: InputDecoration(
                        labelText: 'databaseList.checkboxColorCondition'.tr(),
                      ),
                      items: [
                        DropdownMenuItem(
                          value: false,
                          child: Text('databaseList.checkboxColorChecked'.tr()),
                        ),
                        DropdownMenuItem(
                          value: true,
                          child: Text('databaseList.checkboxColorUnchecked'.tr()),
                        ),
                      ],
                      onChanged: _disabled
                          ? null
                          : (value) {
                              if (value != null) {
                                unawaited(
                                  _saveListColorField(checkboxColorField.id, matchUnchecked: value),
                                );
                              }
                            },
                    ),
                  ],
                  Padding(
                    padding: EdgeInsetsDirectional.only(top: spacing.xs),
                    child: Text(
                      'databaseList.colorByPropertyHint'.tr(),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                  const Divider(height: 20),
                ],
                if (!_isList) ...[
                  Text(
                    'databaseGallery.cardSize'.tr(),
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: [
                      for (final size in GalleryCardSize.values)
                        ChoiceChip(
                          label: Text('databaseGallery.${size.name}'.tr()),
                          selected: _settings.cardSize == size,
                          onSelected: _disabled
                              ? null
                              : (_) => _save(
                                    (current) =>
                                        current.copyWith(cardSize: size),
                                  ),
                        ),
                    ],
                  ),
                  const Divider(height: 20),
                  Text(
                    'databaseGallery.cardPreview'.tr(),
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      for (final mode in GalleryPreviewMode.values)
                        ChoiceChip(
                          label: Text(
                            'databaseGallery.previewMode_${mode.name}'.tr(),
                          ),
                          selected: _settings.previewMode == mode,
                          onSelected: _disabled
                              ? null
                              : (_) => _save(
                                    (current) => current.withPreviewMode(mode),
                                  ),
                        ),
                    ],
                  ),
                  if (_settings.previewMode == GalleryPreviewMode.image)
                    Text(
                      'databaseGallery.imagePreviewHint'.tr(),
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  const Divider(height: 20),
                ],
                if (!UniversalPlatform.isMobile || _isList) ...[
                  Text(
                    'databaseFeed.openPagesIn'.tr(),
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 6,
                    children: [
                      for (final mode in galleryListOpenModes(
                        isMobile: UniversalPlatform.isMobile,
                      ))
                        ChoiceChip(
                          label: Text(
                            'databaseFeed.openMode.${mode.name}'.tr(),
                          ),
                          selected: _settings.openMode == mode,
                          onSelected: _disabled
                              ? null
                              : (_) => _save(
                                    (current) => current.copyWith(
                                      openMode: mode,
                                    ),
                                  ),
                        ),
                    ],
                  ),
                  const Divider(height: 20),
                ],
                if (isGrouped) ...[
                  Text(
                    'databaseGallery.groupVisibility'.tr(),
                    style: Theme.of(context).textTheme.labelLarge,
                  ),
                  if (_groupSummariesLoading)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 12),
                      child: Center(
                        child: CircularProgressIndicator.adaptive(),
                      ),
                    )
                  else if (_groupSummariesFailed)
                    Padding(
                      padding: EdgeInsetsDirectional.only(top: spacing.xs),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              'databaseGallery.groupsLoadFailed'.tr(),
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ),
                          TextButton(
                            onPressed: _loadGroupSummaries,
                            child: Text('databaseGallery.retryGroupLoad'.tr()),
                          ),
                        ],
                      ),
                    )
                  else
                    for (final summary
                        in _groupSummaries.where((group) => !group.isDefault))
                      CheckboxListTile.adaptive(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          _groupName(summary),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        secondary: _savingGroupIds.contains(summary.groupId)
                            ? const SizedBox.square(
                                dimension: 16,
                                child: CircularProgressIndicator.adaptive(
                                  strokeWidth: 2,
                                ),
                              )
                            : Text('${summary.rowCount}'),
                        value: summary.isVisible,
                        onChanged: _disabled || _groupSummariesLoading
                            ? null
                            : (visible) => _setGroupVisibility(
                                  summary,
                                  visible ?? false,
                                ),
                      ),
                  CheckboxListTile.adaptive(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text('databaseGallery.showUngrouped'.tr()),
                    value: !_settings.hideUngrouped,
                    onChanged: _disabled
                        ? null
                        : (show) => _save(
                              (current) => current.copyWith(
                                hideUngrouped: !(show ?? false),
                              ),
                            ),
                  ),
                  const Divider(height: 20),
                ],
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        _isList
                            ? LocaleKeys.grid_settings_properties.tr()
                            : 'databaseGallery.propertiesOnCard'.tr(),
                        style: Theme.of(context).textTheme.labelLarge,
                      ),
                    ),
                    TextButton(
                      onPressed:
                          _disabled || _settings.visiblePropertyIds == null
                              ? null
                              : () => _save(
                                    (current) => current.copyWith(
                                      resetVisiblePropertyIds: true,
                                    ),
                                  ),
                      child: Text('databaseGallery.resetProperties'.tr()),
                    ),
                  ],
                ),
                Text(
                  'databaseGallery.titleAlwaysVisible'.tr(),
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                if (listOrderEnabled)
                  Text(
                    'databaseList.keyboardPropertyOrder'.tr(),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                if (availableProperties.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  TextField(
                    onChanged: (value) => setState(() => _query = value),
                    decoration: InputDecoration(
                      isDense: true,
                      prefixIcon: const Icon(Icons.search, size: 18),
                      hintText: 'databaseGallery.searchProperties'.tr(),
                    ),
                  ),
                ],
                if (matchingProperties.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Text(
                      _isList && normalizedQuery.isNotEmpty && availableProperties.isNotEmpty
                          ? 'databaseList.noPropertiesMatch'.tr()
                          : 'databaseGallery.noVisibleProperties'.tr(),
                    ),
                  )
                else
                  for (final field in matchingProperties)
                    ListPropertyKeyboardOrder(
                      key: ValueKey(field.id),
                      onMove: listOrderEnabled
                          ? (direction) => _moveListProperty(field.id, direction)
                          : null,
                      child: CheckboxListTile.adaptive(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          field.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        value: selectedPropertyIds.contains(field.id),
                        onChanged: _disabled
                            ? null
                            : (visible) => _save((current) {
                                final next = Set<String>.from(current.visiblePropertyIds ??
                                    defaultVisiblePropertyIds,);
                                if (visible ?? false) {
                                  next.add(field.id);
                                } else {
                                  next.remove(field.id);
                                }
                                return current.copyWith(visiblePropertyIds: next);
                              }),
                      ),
                    ),
                if (_isSaving) ...[
                  const SizedBox(height: 4),
                  const LinearProgressIndicator(minHeight: 2),
                ],
                if (_error != null) ...[
                  const SizedBox(height: 6),
                  Text(
                    _error!,
                    style:
                        TextStyle(color: Theme.of(context).colorScheme.error),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
