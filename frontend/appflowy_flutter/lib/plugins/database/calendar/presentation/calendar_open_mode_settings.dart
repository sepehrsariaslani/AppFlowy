import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/widgets/setting/field_visibility_extension.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:universal_platform/universal_platform.dart';

const appFlowyCalendarViewSettingsKey = 'appflowy_calendar_view_settings';

class CalendarViewSettings {
  const CalendarViewSettings({
    this.openMode = DatabasePageOpenMode.center,
    this.visiblePropertyIds,
  });

  factory CalendarViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const CalendarViewSettings();
      final settings = decoded[appFlowyCalendarViewSettingsKey];
      if (settings is! Map) return const CalendarViewSettings();
      return CalendarViewSettings(
        openMode: DatabasePageOpenMode.values.firstWhere(
          (mode) => mode.name == settings['open_mode'],
          orElse: () => DatabasePageOpenMode.center,
        ),
        visiblePropertyIds: settings['visible_property_ids'] is List
            ? (settings['visible_property_ids'] as List)
                .whereType<String>()
                .toSet()
            : null,
      );
    } on FormatException {
      return const CalendarViewSettings();
    }
  }

  final DatabasePageOpenMode openMode;
  final Set<String>? visiblePropertyIds;

  Map<String, Object?> toJson() {
    final json = <String, Object?>{'open_mode': openMode.name};
    if (visiblePropertyIds != null) {
      json['visible_property_ids'] = visiblePropertyIds!.toList();
    }
    return json;
  }
}

class CalendarOpenModeSettingsButton extends StatefulWidget {
  const CalendarOpenModeSettingsButton({
    super.key,
    required this.databaseController,
  });

  final DatabaseController databaseController;

  @override
  State<CalendarOpenModeSettingsButton> createState() =>
      _CalendarOpenModeSettingsButtonState();
}

class _CalendarOpenModeSettingsButtonState
    extends State<CalendarOpenModeSettingsButton> {
  final PopoverController _controller = PopoverController();

  @override
  Widget build(BuildContext context) {
    if (UniversalPlatform.isMobile) return const SizedBox.shrink();
    return AppFlowyPopover(
      controller: _controller,
      constraints: BoxConstraints.loose(const Size(360, 500)),
      direction: PopoverDirection.bottomWithCenterAligned,
      offset: const Offset(0, 8),
      triggerActions: PopoverTriggerFlags.none,
      child: MouseRegion(
        cursor: SystemMouseCursors.click,
        child: FlowyIconButton(
          tooltipText: 'databaseFeed.openPagesIn'.tr(),
          width: 28,
          height: 28,
          iconPadding: const EdgeInsets.all(3),
          hoverColor: AFThemeExtension.of(context).lightGreyHover,
          icon: const FlowySvg(FlowySvgs.view_item_open_in_new_tab_s),
          onPressed: _controller.show,
        ),
      ),
      popupBuilder: (_) => _CalendarOpenModeSettingsPanel(
        databaseController: widget.databaseController,
      ),
    );
  }
}

class _CalendarOpenModeSettingsPanel extends StatefulWidget {
  const _CalendarOpenModeSettingsPanel({required this.databaseController});

  final DatabaseController databaseController;

  @override
  State<_CalendarOpenModeSettingsPanel> createState() =>
      _CalendarOpenModeSettingsPanelState();
}

class _CalendarOpenModeSettingsPanelState
    extends State<_CalendarOpenModeSettingsPanel> {
  CalendarViewSettings _settings = const CalendarViewSettings();
  bool _loading = true;
  bool _saving = false;
  bool _editable = false;
  bool _loaded = false;
  String? _error;

  bool get _disabled => _loading || _saving || !_loaded || !_editable;

  Future<bool> _canEdit() async {
    final result = await ViewBackendService.getView(
      widget.databaseController.viewId,
    );
    final view = result.fold((value) => value, (_) => null);
    if (view == null || view.isLocked) return false;
    final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      view.id,
      failOnLookupError: true,
    );
    return access.fold(
      (level) => level == ShareAccessLevel.fullAccess ||
          level == ShareAccessLevel.readAndWrite,
      (_) => false,
    );
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _loaded = false;
      _error = null;
    });
    try {
      final result = await ViewBackendService.getView(
        widget.databaseController.viewId,
      );
      final view = result.fold((value) => value, (_) => null);
      if (view == null) throw StateError('Calendar view is unavailable');
      final decoded = view.extra.isEmpty ? <String, dynamic>{} : jsonDecode(view.extra);
      if (decoded is! Map ||
          (decoded.containsKey(appFlowyCalendarViewSettingsKey) &&
              decoded[appFlowyCalendarViewSettingsKey] is! Map)) {
        throw const FormatException('Invalid calendar settings');
      }
      final editable = await _canEdit();
      if (!mounted) return;
      setState(() {
        _settings = CalendarViewSettings.fromExtra(view.extra);
        _editable = editable;
        _loaded = true;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'notionParity.saveFailed'.tr();
        _loading = false;
      });
    }
  }

  Future<void> _save(DatabasePageOpenMode mode) async {
    if (_disabled) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      if (!await _canEdit()) {
        if (mounted) setState(() => _editable = false);
        throw StateError('Calendar view is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          final stored = extra[appFlowyCalendarViewSettingsKey];
          if (extra.containsKey(appFlowyCalendarViewSettingsKey) &&
              stored is! Map) {
            throw const FormatException('Invalid calendar settings');
          }
          final next = stored is Map
              ? Map<String, dynamic>.from(stored)
              : <String, dynamic>{};
          next.addAll(CalendarViewSettings(openMode: mode).toJson());
          extra[appFlowyCalendarViewSettingsKey] = next;
        },
      );
      if (result.isFailure) throw StateError('Calendar settings could not be saved');
      if (!mounted) return;
      setState(() {
        _settings = CalendarViewSettings.fromExtra(result.getOrThrow().extra);
        _saving = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = 'notionParity.saveFailed'.tr();
      });
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const SizedBox(
        width: 230,
        height: 100,
        child: Center(child: CircularProgressIndicator.adaptive()),
      );
    }
    if (!_loaded) {
      return Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error ?? 'notionParity.saveFailed'.tr()),
            TextButton(
              onPressed: _load,
              child: Text('databaseGallery.previewRetry'.tr()),
            ),
          ],
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'databaseFeed.openPagesIn'.tr(),
            style: Theme.of(context).textTheme.labelLarge,
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            children: [
              for (final mode in DatabasePageOpenMode.values)
                ChoiceChip(
                  label: Text('databaseFeed.openMode.${mode.name}'.tr()),
                  selected: _settings.openMode == mode,
                  onSelected: _disabled ? null : (_) => _save(mode),
                ),
            ],
          ),
          const Divider(height: 20),
          DatabaseCardPropertyVisibilitySettings(
            databaseController: widget.databaseController,
          ),
          if (!_editable)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                'notionParity.saveFailed'.tr(),
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ),
        ],
      ),
    );
  }
}

/// Per-view visibility controls for properties shown on database cards.
/// A null selection follows the database's normal property visibility.
class DatabaseCardPropertyVisibilitySettings extends StatefulWidget {
  const DatabaseCardPropertyVisibilitySettings({
    super.key,
    required this.databaseController,
    this.settingsKey = appFlowyCalendarViewSettingsKey,
    this.defaultVisiblePropertyIds,
    this.useFullWidth = false,
  });

  final DatabaseController databaseController;
  final String settingsKey;
  final Set<String>? defaultVisiblePropertyIds;
  final bool useFullWidth;

  @override
  State<DatabaseCardPropertyVisibilitySettings> createState() =>
      _DatabaseCardPropertyVisibilitySettingsState();
}

class _DatabaseCardPropertyVisibilitySettingsState
    extends State<DatabaseCardPropertyVisibilitySettings> {
  Set<String>? _visiblePropertyIds;
  bool _loading = true;
  bool _saving = false;
  bool _editable = false;
  bool _loaded = false;
  String? _error;
  String _fieldQuery = '';

  bool get _disabled => _loading || _saving || !_loaded || !_editable;

  Future<bool> _canEdit() async {
    final result = await ViewBackendService.getView(
      widget.databaseController.viewId,
    );
    final view = result.fold((value) => value, (_) => null);
    if (view == null || view.isLocked) return false;
    final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      view.id,
      failOnLookupError: true,
    );
    return access.fold(
      (level) => level == ShareAccessLevel.fullAccess ||
          level == ShareAccessLevel.readAndWrite,
      (_) => false,
    );
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _loaded = false;
      _error = null;
    });
    try {
      final result = await ViewBackendService.getView(
        widget.databaseController.viewId,
      );
      final view = result.fold((value) => value, (_) => null);
      if (view == null) throw StateError('Database view is unavailable');
      final decoded = view.extra.isEmpty ? <String, dynamic>{} : jsonDecode(view.extra);
      if (decoded is! Map ||
          (decoded.containsKey(widget.settingsKey) &&
              decoded[widget.settingsKey] is! Map)) {
        throw const FormatException('Invalid database view settings');
      }
      final settings = decoded[widget.settingsKey];
      final rawVisiblePropertyIds = settings is Map
          ? settings['visible_property_ids']
          : null;
      final editable = await _canEdit();
      if (!mounted) return;
      setState(() {
        _visiblePropertyIds = rawVisiblePropertyIds is List
            ? rawVisiblePropertyIds.whereType<String>().toSet()
            : null;
        _editable = editable;
        _loaded = true;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'notionParity.saveFailed'.tr();
        _loading = false;
      });
    }
  }

  Set<String> get _defaultVisiblePropertyIds =>
      widget.defaultVisiblePropertyIds ??
      widget.databaseController.fieldController.fieldInfos
          .where((field) =>
              !field.isPrimary &&
              !field.isGroupField &&
              (field.visibility?.isVisibleState() ?? false),)
          .map((field) => field.id)
          .toSet();

  Future<void> _setField(String fieldId, bool visible) {
    final selected = Set<String>.from(
      _visiblePropertyIds ?? _defaultVisiblePropertyIds,
    );
    if (visible) {
      selected.add(fieldId);
    } else {
      selected.remove(fieldId);
    }
    return _saveVisibility(selected);
  }

  Future<void> _resetVisibility() => _saveVisibility(null);

  Future<void> _saveVisibility(Set<String>? visiblePropertyIds) async {
    if (_disabled) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      if (!await _canEdit()) {
        if (mounted) setState(() => _editable = false);
        throw StateError('Database view is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          final stored = extra[widget.settingsKey];
          if (extra.containsKey(widget.settingsKey) &&
              stored is! Map) {
            throw const FormatException('Invalid database view settings');
          }
          final next = stored is Map
              ? Map<String, dynamic>.from(stored)
              : <String, dynamic>{};
          if (visiblePropertyIds == null) {
            next.remove('visible_property_ids');
          } else {
            next['visible_property_ids'] = visiblePropertyIds.toList()..sort();
          }
          extra[widget.settingsKey] = next;
        },
      );
      if (result.isFailure) {
        throw StateError('Database view settings could not be saved');
      }
      if (!mounted) return;
      setState(() {
        final decoded = jsonDecode(result.getOrThrow().extra);
        final settings = decoded is Map ? decoded[widget.settingsKey] : null;
        final rawVisiblePropertyIds = settings is Map
            ? settings['visible_property_ids']
            : null;
        _visiblePropertyIds = rawVisiblePropertyIds is List
            ? rawVisiblePropertyIds.whereType<String>().toSet()
            : null;
        _saving = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = 'notionParity.saveFailed'.tr();
      });
    }
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const SizedBox(
        height: 80,
        child: Center(child: CircularProgressIndicator.adaptive()),
      );
    }
    if (!_loaded) {
      return Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(_error ?? 'notionParity.saveFailed'.tr()),
            TextButton(
              onPressed: _load,
              child: Text('databaseGallery.previewRetry'.tr()),
            ),
          ],
        ),
      );
    }
    final fields = widget.databaseController.fieldController.fieldInfos
        .where((field) => !field.isPrimary && !field.isGroupField)
        .where((field) => field.name
            .toLowerCase()
            .contains(_fieldQuery.trim().toLowerCase()),)
        .toList();
    final selected = _visiblePropertyIds ?? _defaultVisiblePropertyIds;
    final content = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                'databaseGallery.propertiesOnCard'.tr(),
                style: Theme.of(context).textTheme.labelLarge,
              ),
            ),
            TextButton(
              onPressed: _disabled || _visiblePropertyIds == null
                  ? null
                  : _resetVisibility,
              child: Text('databaseGallery.resetProperties'.tr()),
            ),
          ],
        ),
        Text(
          'databaseGallery.titleAlwaysVisible'.tr(),
          style: Theme.of(context).textTheme.bodySmall,
        ),
        const SizedBox(height: 8),
        TextField(
          onChanged: (value) => setState(() => _fieldQuery = value),
          decoration: InputDecoration(
            isDense: true,
            prefixIcon: const Icon(Icons.search, size: 18),
            hintText: 'databaseGallery.searchProperties'.tr(),
          ),
        ),
        const SizedBox(height: 8),
        ConstrainedBox(
          constraints: BoxConstraints(
            maxHeight: widget.useFullWidth ? 220 : 180,
          ),
          child: fields.isEmpty
              ? Text('databaseGallery.noVisibleProperties'.tr())
              : ListView(
                  shrinkWrap: true,
                  children: [
                    for (final field in fields)
                      CheckboxListTile.adaptive(
                        dense: true,
                        contentPadding: EdgeInsets.zero,
                        title: Text(
                          field.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        value: selected.contains(field.id),
                        onChanged: _disabled
                            ? null
                            : (value) => _setField(field.id, value ?? false),
                      ),
                  ],
                ),
        ),
        if (!_editable)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              'notionParity.saveFailed'.tr(),
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        if (_saving) ...[
          const SizedBox(height: 6),
          const LinearProgressIndicator(minHeight: 2),
        ],
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text(
              _error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
      ],
    );
    return widget.useFullWidth ? content : SingleChildScrollView(child: content);
  }
}
