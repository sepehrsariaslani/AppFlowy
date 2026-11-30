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
import 'package:universal_platform/universal_platform.dart';

const appFlowyBoardViewSettingsKey = 'appflowy_board_view_settings';

class BoardViewSettings {
  const BoardViewSettings({this.openMode = DatabasePageOpenMode.center});

  factory BoardViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const BoardViewSettings();
      final settings = decoded[appFlowyBoardViewSettingsKey];
      if (settings is! Map) return const BoardViewSettings();
      return BoardViewSettings(
        openMode: DatabasePageOpenMode.values.firstWhere(
          (mode) => mode.name == settings['open_mode'],
          orElse: () => DatabasePageOpenMode.center,
        ),
      );
    } on FormatException {
      return const BoardViewSettings();
    }
  }

  final DatabasePageOpenMode openMode;

  Map<String, Object?> toJson() => {'open_mode': openMode.name};
}

class BoardViewSettingsButton extends StatefulWidget {
  const BoardViewSettingsButton({
    super.key,
    required this.databaseController,
  });

  final DatabaseController databaseController;

  @override
  State<BoardViewSettingsButton> createState() =>
      _BoardViewSettingsButtonState();
}

class _BoardViewSettingsButtonState extends State<BoardViewSettingsButton> {
  final PopoverController _controller = PopoverController();

  @override
  Widget build(BuildContext context) {
    if (UniversalPlatform.isMobile) return const SizedBox.shrink();
    return AppFlowyPopover(
      controller: _controller,
      constraints: BoxConstraints.loose(const Size(280, 240)),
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
      popupBuilder: (_) => _BoardViewSettingsPanel(
        databaseController: widget.databaseController,
      ),
    );
  }
}

class _BoardViewSettingsPanel extends StatefulWidget {
  const _BoardViewSettingsPanel({required this.databaseController});

  final DatabaseController databaseController;

  @override
  State<_BoardViewSettingsPanel> createState() =>
      _BoardViewSettingsPanelState();
}

class _BoardViewSettingsPanelState extends State<_BoardViewSettingsPanel> {
  BoardViewSettings _settings = const BoardViewSettings();
  bool _loading = true;
  bool _saving = false;
  bool _editable = false;
  bool _loaded = false;
  String? _error;

  bool get _disabled => _loading || _saving || !_loaded || !_editable;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<bool> _canEdit() async {
    final viewResult = await ViewBackendService.getView(
      widget.databaseController.viewId,
    );
    final view = viewResult.fold((view) => view, (_) => null);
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
      final view = result.fold((view) => view, (_) => null);
      if (view == null) throw StateError('Board view could not be loaded');
      final decoded =
          view.extra.isEmpty ? <String, dynamic>{} : jsonDecode(view.extra);
      if (decoded is! Map ||
          (decoded.containsKey(appFlowyBoardViewSettingsKey) &&
              decoded[appFlowyBoardViewSettingsKey] is! Map)) {
        throw const FormatException('Invalid board settings');
      }
      final editable = await _canEdit();
      if (!mounted) return;
      setState(() {
        _settings = BoardViewSettings.fromExtra(view.extra);
        _editable = editable;
        _loaded = true;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'board.mobile.failedToLoad'.tr();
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
        throw StateError('Board view is read-only');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          final stored = extra[appFlowyBoardViewSettingsKey];
          if (extra.containsKey(appFlowyBoardViewSettingsKey) &&
              stored is! Map) {
            throw const FormatException('Invalid board settings');
          }
          final next = stored is Map
              ? Map<String, dynamic>.from(stored)
              : <String, dynamic>{};
          next.addAll(BoardViewSettings(openMode: mode).toJson());
          extra[appFlowyBoardViewSettingsKey] = next;
        },
      );
      if (result.isFailure) {
        throw StateError('Board settings could not be saved');
      }
      if (!mounted) return;
      setState(() {
        _settings = BoardViewSettings.fromExtra(result.getOrThrow().extra);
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
            Text(_error ?? 'board.mobile.failedToLoad'.tr()),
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
