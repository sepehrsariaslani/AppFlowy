import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

const appFlowyGridViewSettingsKey = 'appflowy_grid_view_settings';

class GridViewSettings {
  const GridViewSettings({this.openMode = DatabasePageOpenMode.center});

  factory GridViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const GridViewSettings();
      final settings = decoded[appFlowyGridViewSettingsKey];
      if (settings is! Map) return const GridViewSettings();
      return GridViewSettings(
        openMode: DatabasePageOpenMode.values.firstWhere(
          (mode) => mode.name == settings['open_mode'],
          orElse: () => DatabasePageOpenMode.center,
        ),
      );
    } on FormatException {
      return const GridViewSettings();
    }
  }

  final DatabasePageOpenMode openMode;

  Map<String, Object?> toJson() => {'open_mode': openMode.name};
}

class GridViewSettingsButton extends StatefulWidget {
  const GridViewSettingsButton({
    super.key,
    required this.databaseController,
  });

  final DatabaseController databaseController;

  @override
  State<GridViewSettingsButton> createState() => _GridViewSettingsButtonState();
}

class _GridViewSettingsButtonState extends State<GridViewSettingsButton> {
  final PopoverController _controller = PopoverController();

  @override
  Widget build(BuildContext context) => AppFlowyPopover(
        controller: _controller,
        constraints: BoxConstraints.loose(const Size(280, 220)),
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
        popupBuilder: (_) => _GridViewSettingsPanel(
          databaseController: widget.databaseController,
        ),
      );
}

class _GridViewSettingsPanel extends StatefulWidget {
  const _GridViewSettingsPanel({required this.databaseController});

  final DatabaseController databaseController;

  @override
  State<_GridViewSettingsPanel> createState() => _GridViewSettingsPanelState();
}

class _GridViewSettingsPanelState extends State<_GridViewSettingsPanel> {
  GridViewSettings _settings = const GridViewSettings();
  bool _loading = true;
  bool _saving = false;
  bool _loaded = false;
  bool _editable = false;
  String? _error;

  bool get _disabled => _loading || _saving || !_loaded || !_editable;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<bool> _canEdit() async {
    try {
      final viewResult = await ViewBackendService.getView(
        widget.databaseController.viewId,
      );
      final view = viewResult.fold((value) => value, (_) => null);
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
    } catch (_) {
      return false;
    }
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
      if (view == null) throw StateError('Grid view unavailable');
      final decoded =
          view.extra.isEmpty ? <String, dynamic>{} : jsonDecode(view.extra);
      if (decoded is! Map ||
          (decoded.containsKey(appFlowyGridViewSettingsKey) &&
              decoded[appFlowyGridViewSettingsKey] is! Map)) {
        throw const FormatException('Invalid grid settings');
      }
      final editable = await _canEdit();
      if (!mounted) return;
      setState(() {
        _settings = GridViewSettings.fromExtra(view.extra);
        _editable = editable;
        _loaded = true;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'databaseGallery.loadFailed'.tr();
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
        throw StateError('Grid view is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          final stored = extra[appFlowyGridViewSettingsKey];
          if (extra.containsKey(appFlowyGridViewSettingsKey) && stored is! Map) {
            throw const FormatException('Invalid grid settings');
          }
          final settings = stored is Map
              ? Map<String, dynamic>.from(stored)
              : <String, dynamic>{};
          settings.addAll(GridViewSettings(openMode: mode).toJson());
          extra[appFlowyGridViewSettingsKey] = settings;
        },
      );
      if (result.isFailure) throw StateError('Grid settings could not be saved');
      if (!mounted) return;
      setState(() {
        _settings = GridViewSettings.fromExtra(result.getOrThrow().extra);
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
              child: Text('databaseFeed.retry'.tr()),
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
          if (!_editable)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                'databaseFeed.readOnly'.tr(),
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
          if (_saving) const LinearProgressIndicator(minHeight: 2),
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
