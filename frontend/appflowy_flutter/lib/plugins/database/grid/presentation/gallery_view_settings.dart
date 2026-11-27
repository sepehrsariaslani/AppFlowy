import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/widgets/setting/field_visibility_extension.dart';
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
          final storedSettings = extra[appFlowyGalleryViewSettingsKey];
          final nextSettings = storedSettings is Map
              ? Map<String, dynamic>.from(storedSettings)
              : <String, dynamic>{};
          nextSettings.addAll(settings.toJson());
          if (settings.visiblePropertyIds == null) {
            nextSettings.remove('visible_property_ids');
          }
          extra[appFlowyGalleryViewSettingsKey] = nextSettings;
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

    final availableProperties = widget
        .databaseController.fieldController.fieldInfos
        .where(
          (field) =>
              !field.isPrimary && (field.visibility?.isVisibleState() ?? false),
        )
        .toList();
    final selectedPropertyIds = _settings.visiblePropertyIds ??
        availableProperties.map((field) => field.id).toSet();

    return SizedBox(
      width: widget.useFullWidth ? double.infinity : 280,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: widget.useFullWidth ? 480 : 400),
        child: SingleChildScrollView(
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
                  onChanged: _isSaving || _settings.showDocumentPreview
                      ? null
                      : (show) =>
                          _save(_settings.copyWith(showPageCover: show)),
                ),
                SwitchListTile.adaptive(
                  contentPadding: EdgeInsets.zero,
                  title: Text('databaseGallery.showDocumentPreview'.tr()),
                  subtitle: Text('databaseGallery.documentPreviewHint'.tr()),
                  value: _settings.showDocumentPreview,
                  onChanged: _isSaving
                      ? null
                      : (show) => _save(
                            _settings.copyWith(showDocumentPreview: show),
                          ),
                ),
                const Divider(height: 20),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'databaseGallery.propertiesOnCard'.tr(),
                        style: Theme.of(context).textTheme.labelLarge,
                      ),
                    ),
                    TextButton(
                      onPressed:
                          _isSaving || _settings.visiblePropertyIds == null
                              ? null
                              : () => _save(
                                    _settings.copyWith(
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
                if (availableProperties.isEmpty)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 8),
                    child: Text('databaseGallery.noVisibleProperties'.tr()),
                  )
                else
                  for (final field in availableProperties)
                    CheckboxListTile.adaptive(
                      dense: true,
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        field.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      value: selectedPropertyIds.contains(field.id),
                      onChanged: _isSaving
                          ? null
                          : (visible) {
                              final next =
                                  Set<String>.from(selectedPropertyIds);
                              if (visible ?? false) {
                                next.add(field.id);
                              } else {
                                next.remove(field.id);
                              }
                              _save(
                                _settings.copyWith(visiblePropertyIds: next),
                              );
                            },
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
