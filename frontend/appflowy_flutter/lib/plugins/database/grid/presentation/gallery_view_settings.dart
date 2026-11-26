import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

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
  bool _isLoading = true;
  bool _isSaving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  Future<void> _loadSettings() async {
    final result = await ViewBackendService.getView(
      widget.databaseController.viewId,
    );
    if (!mounted) return;
    result.fold(
      (view) {
        setState(() {
          _settings = GalleryViewSettings.fromExtra(view.extra);
          _isLoading = false;
        });
      },
      (_) {
        setState(() {
          _error = 'databaseGallery.loadFailed'.tr();
          _isLoading = false;
        });
      },
    );
  }

  Future<void> _save(GalleryViewSettings settings) async {
    if (_isSaving) return;
    setState(() {
      _isSaving = true;
      _error = null;
    });

    try {
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.databaseController.viewId,
        update: (extra) {
          extra[appFlowyGalleryViewSettingsKey] = settings.toJson();
        },
      );
      if (!mounted) return;
      setState(() {
        _isSaving = false;
        if (result.isFailure) {
          _error = 'databaseGallery.saveFailed'.tr();
        } else {
          _settings = settings;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isSaving = false;
        _error = 'databaseGallery.saveFailed'.tr();
      });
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

    return SizedBox(
      width: widget.useFullWidth ? double.infinity : 240,
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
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
                    onSelected: _isSaving
                        ? null
                        : (_) => _save(_settings.copyWith(cardSize: size)),
                  ),
              ],
            ),
            const Divider(height: 20),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text('databaseGallery.showPageCover'.tr()),
              value: _settings.showPageCover,
              onChanged: _isSaving
                  ? null
                  : (show) => _save(_settings.copyWith(showPageCover: show)),
            ),
            if (_isSaving) ...[
              const SizedBox(height: 4),
              const LinearProgressIndicator(minHeight: 2),
            ],
            if (_error != null) ...[
              const SizedBox(height: 6),
              Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
