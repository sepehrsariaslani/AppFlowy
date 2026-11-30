import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/plugins/database/board/presentation/board_view_settings.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_open_mode_settings.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/presentation/widgets/toolbar/grid_view_settings.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

/// Mobile access to open-mode preferences for views whose settings live in
/// desktop toolbars. Gallery, List and Feed expose their own settings.
class MobileOpenModeSettings extends StatefulWidget {
  const MobileOpenModeSettings({
    super.key,
    required this.viewId,
    required this.databaseController,
  });

  final String viewId;
  final DatabaseController databaseController;

  static bool supports(ViewPB view) => _settingsKey(view) != null;

  @override
  State<MobileOpenModeSettings> createState() =>
      _MobileOpenModeSettingsState();
}

class _MobileOpenModeSettingsState extends State<MobileOpenModeSettings> {
  DatabasePageOpenMode _mode = DatabasePageOpenMode.center;
  bool _loading = true;
  bool _saving = false;
  bool _editable = false;
  ViewLayoutPB? _layout;
  bool _isTimeline = false;
  String? _error;

  bool get _disabled => _loading || _saving || !_editable;

  Future<bool> _canEdit(ViewPB view) async {
    if (view.isLocked) return false;
    final result = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      view.id,
      failOnLookupError: true,
    );
    return result.fold(
      (level) => level == ShareAccessLevel.fullAccess ||
          level == ShareAccessLevel.readAndWrite,
      (_) => false,
    );
  }

  Future<void> _load() async {
    if (mounted) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final result = await ViewBackendService.getView(widget.viewId);
      final view = result.fold((value) => value, (_) => null);
      final key = view == null ? null : _settingsKey(view);
      if (view == null || key == null) {
        throw StateError('Database view is unavailable');
      }
      final mode = _readMode(view.extra, key);
      final editable = await _canEdit(view);
      if (!mounted) return;
      setState(() {
        _mode = mode;
        _layout = view.layout;
        _isTimeline = isTimelineDatabaseView(view);
        _editable = editable;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _editable = false;
        _error = 'notionParity.saveFailed'.tr();
      });
    }
  }

  Future<void> _save(DatabasePageOpenMode mode) async {
    if (_disabled || mode == _mode) return;
    final previous = _mode;
    setState(() {
      _saving = true;
      _error = null;
      _mode = mode;
    });
    try {
      final currentResult = await ViewBackendService.getView(widget.viewId);
      final current = currentResult.fold((value) => value, (_) => null);
      final key = current == null ? null : _settingsKey(current);
      if (current == null || key == null || !await _canEdit(current)) {
        throw StateError('Database view is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.viewId,
        update: (extra) {
          final raw = extra[key];
          if (extra.containsKey(key) && raw is! Map) {
            throw const FormatException('Invalid database view settings');
          }
          final settings = raw is Map
              ? Map<String, dynamic>.from(raw)
              : <String, dynamic>{};
          settings['open_mode'] = mode.name;
          extra[key] = settings;
        },
      );
      if (result.isFailure) throw StateError('Settings could not be saved');
      if (!mounted) return;
      setState(() {
        _mode = _readMode(result.getOrThrow().extra, key);
        _saving = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _mode = previous;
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
        height: 100,
        child: Center(child: CircularProgressIndicator.adaptive()),
      );
    }

    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final mode in DatabasePageOpenMode.values)
                ChoiceChip(
                  label: Text('databaseFeed.openMode.${mode.name}'.tr()),
                  selected: _mode == mode,
                  onSelected: _disabled ? null : (_) => _save(mode),
                ),
            ],
          ),
          if (_layout == ViewLayoutPB.Calendar || _isTimeline) ...[
            const Divider(height: 20),
            DatabaseCardPropertyVisibilitySettings(
              databaseController: widget.databaseController,
              settingsKey: _isTimeline
                  ? appFlowyTimelineViewSettingsKey
                  : appFlowyCalendarViewSettingsKey,
              defaultVisiblePropertyIds:
                  _isTimeline ? const <String>{} : null,
              useFullWidth: true,
            ),
          ],
          if (!_editable)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text('databaseFeed.readOnly'.tr()),
            ),
          if (_saving) ...[
            const SizedBox(height: 8),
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
      ),
    );
  }
}

String? _settingsKey(ViewPB view) {
  if (view.layout == ViewLayoutPB.Board) return appFlowyBoardViewSettingsKey;
  if (view.layout == ViewLayoutPB.Calendar) {
    return appFlowyCalendarViewSettingsKey;
  }
  if (isTimelineDatabaseView(view)) return appFlowyTimelineViewSettingsKey;
  if (view.layout != ViewLayoutPB.Grid ||
      isFeedDatabaseView(view) ||
      isGalleryDatabaseView(view) ||
      isListDatabaseView(view) ||
      isChartDatabaseView(view) ||
      isDashboardDatabaseView(view)) {
    return null;
  }
  return appFlowyGridViewSettingsKey;
}

DatabasePageOpenMode _readMode(String rawExtra, String key) {
  final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
  if (decoded is! Map) throw const FormatException('Invalid view metadata');
  final rawSettings = decoded[key];
  if (rawSettings == null) return DatabasePageOpenMode.center;
  if (rawSettings is! Map) {
    throw const FormatException('Invalid view settings');
  }
  return DatabasePageOpenMode.values.firstWhere(
    (mode) => mode.name == rawSettings['open_mode'],
    orElse: () => DatabasePageOpenMode.center,
  );
}
