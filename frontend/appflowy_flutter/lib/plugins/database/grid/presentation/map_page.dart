import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/cell/map_place_codec.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/field/field_service.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/domain/location.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/widgets/row/row_detail.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/url_entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';
import 'package:universal_platform/universal_platform.dart';
import 'package:url_launcher/url_launcher.dart';

import 'map_tile_provider.dart';

class MapPage extends StatefulWidget {
  const MapPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.shrinkWrap = false,
    this.initialRowId,
  });

  final ViewPB view;
  final DatabaseController databaseController;
  final bool shrinkWrap;
  final String? initialRowId;

  @override
  State<MapPage> createState() => _MapPageState();
}

class _MapPageState extends State<MapPage> {
  late final GridBloc _gridBloc = GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());
  final MapController _mapController = MapController();
  late final TileProvider _tileProvider = createOsmTileProvider();
  MapViewSettings _settings = const MapViewSettings();
  Future<List<_MapRowPlace>>? _placesFuture;
  String? _placesFutureKey;
  bool _creatingPlaceField = false;
  bool _didFitInitialPlaces = false;
  bool _didOpenInitialRow = false;
  String _placeSearch = '';
  final TextEditingController _placeSearchController = TextEditingController();
  String? _selectedRowId;
  bool _showingPlacesOnCompactLayout = false;

  @override
  void initState() {
    super.initState();
    _settings = MapViewSettings.fromExtra(widget.view.extra);
  }

  @override
  void didUpdateWidget(covariant MapPage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.view.extra != widget.view.extra) {
      _settings = MapViewSettings.fromExtra(widget.view.extra);
      _placesFuture = null;
      _placesFutureKey = null;
      _didFitInitialPlaces = false;
    }
  }

  @override
  void dispose() {
    _mapController.dispose();
    _placeSearchController.dispose();
    _gridBloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MultiBlocProvider(
        providers: [
          BlocProvider.value(value: _gridBloc),
          BlocProvider(
            create: (_) => PageAccessLevelBloc(view: widget.view)
              ..add(PageAccessLevelEvent.initial()),
          ),
        ],
        child: BlocBuilder<GridBloc, GridState>(
          builder: (context, gridState) =>
              BlocBuilder<PageAccessLevelBloc, PageAccessLevelState>(
            builder: (context, access) {
              return gridState.loadingState.map(
                idle: (_) => const SizedBox.shrink(),
                loading: (_) => const Center(
                  child: CircularProgressIndicator.adaptive(),
                ),
                finish: (result) => result.successOrFail.fold(
                  (_) {
                    _openInitialRowIfNeeded(context);
                    return _buildMap(context, gridState, access);
                  },
                  (error) => Center(child: AppFlowyErrorPage(error: error)),
                ),
              );
            },
          ),
        ),
      );

  Widget _buildMap(
    BuildContext context,
    GridState state,
    PageAccessLevelState access,
  ) {
    final placeFields = _urlFields(state.fields);
    final configuredFieldExists = state.fields.any(
      (field) =>
          field.id == _settings.placeFieldId &&
          field.fieldType == FieldType.URL,
    );
    final defaultPlaceField = placeFields.where(
        (field) => field.name.toLowerCase() == 'place' || field.name == 'مکان');
    final selectedId = configuredFieldExists
        ? _settings.placeFieldId
        : (defaultPlaceField.isEmpty ? null : defaultPlaceField.first.id);
    final places = selectedId == null
        ? Future<List<_MapRowPlace>>.value(const [])
        : _placesFor(state, selectedId);
    final content = LayoutBuilder(
      builder: (context, constraints) {
        final compact = constraints.maxWidth < 760;
        final map = _buildMapCanvas(context, places, state, selectedId);
        final list =
            _buildPlaceList(context, places, state, selectedId, access);
        if (compact) {
          return Column(
            children: [
              Padding(
                padding: EdgeInsets.all(AppFlowyTheme.of(context).spacing.xs),
                child: Row(
                  children: [
                    Expanded(
                      child: _compactPaneButton(
                        context,
                        label: 'databaseMap.mapPane'.tr(),
                        selected: !_showingPlacesOnCompactLayout,
                        onPressed: () => setState(
                          () => _showingPlacesOnCompactLayout = false,
                        ),
                      ),
                    ),
                    SizedBox(width: AppFlowyTheme.of(context).spacing.xs),
                    Expanded(
                      child: _compactPaneButton(
                        context,
                        label: 'databaseMap.placesPane'.tr(),
                        selected: _showingPlacesOnCompactLayout,
                        onPressed: () => setState(
                          () => _showingPlacesOnCompactLayout = true,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: _showingPlacesOnCompactLayout ? list : map,
              ),
            ],
          );
        }
        return Row(
          children: [
            Expanded(child: map),
            SizedBox(width: 300, child: list),
          ],
        );
      },
    );
    return widget.shrinkWrap
        ? SizedBox(height: 640, child: content)
        : SizedBox.expand(child: content);
  }

  Widget _compactPaneButton(
    BuildContext context, {
    required String label,
    required bool selected,
    required VoidCallback onPressed,
  }) =>
      SizedBox(
        height: 48,
        child: selected
            ? FilledButton(onPressed: onPressed, child: Text(label))
            : OutlinedButton(onPressed: onPressed, child: Text(label)),
      );

  Widget _buildMapCanvas(
    BuildContext context,
    Future<List<_MapRowPlace>> places,
    GridState state,
    String? selectedFieldId,
  ) {
    return Stack(
      children: [
        Positioned.fill(
          child: FutureBuilder<List<_MapRowPlace>>(
            future: places,
            builder: (context, snapshot) {
              if (snapshot.hasError) {
                return ColoredBox(
                  color: Theme.of(context).colorScheme.surface,
                  child: _loadError(context, onRetry: _retryPlaces),
                );
              }
              final records = snapshot.data ?? const <_MapRowPlace>[];
              final points = records
                  .where((record) => record.location?.hasCoordinates == true)
                  .toList(growable: false);
              _fitOnce(points);
              return FlutterMap(
                mapController: _mapController,
                options: MapOptions(
                  initialCenter: const LatLng(0, 0),
                  initialZoom: 2,
                  cameraConstraint: CameraConstraint.contain(
                    bounds: LatLngBounds(
                      const LatLng(-85, -180),
                      const LatLng(85, 180),
                    ),
                  ),
                ),
                children: [
                  TileLayer(
                    urlTemplate:
                        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                    userAgentPackageName: 'io.appflowy.app',
                    tileProvider: _tileProvider,
                  ),
                  MarkerLayer(
                    markers: [
                      for (final record in points)
                        Marker(
                          point: LatLng(
                            record.location!.latitude!,
                            record.location!.longitude!,
                          ),
                          width: 44,
                          height: 48,
                          alignment: Alignment.topCenter,
                          child: Semantics(
                            button: true,
                            label: record.title.isNotEmpty
                                ? record.title
                                : (record.location!.address ??
                                    'databaseMap.place'.tr()),
                            child: Tooltip(
                              message: record.title.isNotEmpty
                                  ? record.title
                                  : (record.location!.address ??
                                      'databaseMap.place'.tr()),
                              child: InkResponse(
                                radius: 26,
                                onTap: () => _openRow(context, record.rowId),
                                child: Icon(
                                  Icons.location_on,
                                  size: 40,
                                  color: Theme.of(context).colorScheme.primary,
                                ),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              );
            },
          ),
        ),
        PositionedDirectional(
          top: 12,
          start: 12,
          end: 12,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _mapToolbar(context, state, selectedFieldId),
              Padding(
                padding: EdgeInsetsDirectional.fromSTEB(
                  AppFlowyTheme.of(context).spacing.xs,
                  AppFlowyTheme.of(context).spacing.s,
                  AppFlowyTheme.of(context).spacing.xs,
                  0,
                ),
                child: Text(
                  'databaseMap.tilePrivacy'.tr(),
                  style: Theme.of(context).textTheme.labelSmall?.copyWith(
                        color: Theme.of(context).colorScheme.onSurfaceVariant,
                      ),
                ),
              ),
            ],
          ),
        ),
        PositionedDirectional(
          bottom: 20,
          end: 12,
          child: Column(
            children: [
              _MapIconButton(
                label: 'databaseMap.zoomIn'.tr(),
                icon: Icons.add,
                onPressed: () => _zoomBy(1),
              ),
              const SizedBox(height: 8),
              _MapIconButton(
                label: 'databaseMap.zoomOut'.tr(),
                icon: Icons.remove,
                onPressed: () => _zoomBy(-1),
              ),
            ],
          ),
        ),
        PositionedDirectional(
          bottom: 8,
          start: 8,
          child: Material(
            color: Theme.of(context).colorScheme.surface.withValues(alpha: .92),
            borderRadius: BorderRadius.circular(
              AppFlowyTheme.of(context).borderRadius.xs,
            ),
            child: InkWell(
              borderRadius: BorderRadius.circular(
                AppFlowyTheme.of(context).borderRadius.xs,
              ),
              onTap: () => launchUrl(
                Uri.parse('https://www.openstreetmap.org/copyright'),
                mode: LaunchMode.externalApplication,
              ),
              child: Padding(
                padding: EdgeInsets.symmetric(
                  horizontal: AppFlowyTheme.of(context).spacing.xs,
                  vertical: AppFlowyTheme.of(context).spacing.xs / 2,
                ),
                child: Text(
                  'databaseMap.osmAttribution'.tr(),
                  style: Theme.of(context).textTheme.labelSmall,
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _mapToolbar(
    BuildContext context,
    GridState state,
    String? selectedFieldId,
  ) {
    final fields = _urlFields(state.fields);
    final theme = AppFlowyTheme.of(context);
    final editable = context.watch<PageAccessLevelBloc>().state.isEditable;
    return Material(
      color: Theme.of(context).colorScheme.surface,
      elevation: 2,
      borderRadius: BorderRadius.circular(theme.borderRadius.s),
      child: Padding(
        padding: EdgeInsetsDirectional.fromSTEB(
          theme.spacing.s,
          theme.spacing.xs,
          theme.spacing.xs,
          theme.spacing.xs,
        ),
        child: Row(
          children: [
            Text('databaseMap.mapBy'.tr()),
            const SizedBox(width: 8),
            Expanded(
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  isExpanded: true,
                  value: fields.any((field) => field.id == selectedFieldId)
                      ? selectedFieldId
                      : null,
                  hint: Text('databaseMap.noPlaceField'.tr()),
                  items: [
                    for (final field in fields)
                      DropdownMenuItem(
                        value: field.id,
                        child:
                            Text(field.name, overflow: TextOverflow.ellipsis),
                      ),
                  ],
                  onChanged:
                      editable ? (value) => _selectPlaceField(value) : null,
                ),
              ),
            ),
            IconButton(
              tooltip: 'databaseMap.addPlaceField'.tr(),
              onPressed: editable ? () => _createPlaceField(context) : null,
              icon: const Icon(Icons.add_location_alt_outlined),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildPlaceList(
    BuildContext context,
    Future<List<_MapRowPlace>> places,
    GridState state,
    String? selectedFieldId,
    PageAccessLevelState access,
  ) {
    final editable = access.isEditable && !access.isLoadingLockStatus;
    return Material(
      color: Theme.of(context).colorScheme.surface,
      child: FutureBuilder<List<_MapRowPlace>>(
        future: places,
        builder: (context, snapshot) {
          if (selectedFieldId == null) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'databaseMap.noPlaceField'.tr(),
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 12),
                    FilledButton.icon(
                      onPressed: editable && !_creatingPlaceField
                          ? () => _createPlaceField(context)
                          : null,
                      icon: const Icon(Icons.add_location_alt_outlined),
                      label: Text('databaseMap.addPlaceField'.tr()),
                    ),
                  ],
                ),
              ),
            );
          }
          if (snapshot.connectionState == ConnectionState.waiting) {
            return const Center(child: CircularProgressIndicator.adaptive());
          }
          if (snapshot.hasError) {
            return _loadError(context, onRetry: _retryPlaces);
          }
          final records = snapshot.data ?? const <_MapRowPlace>[];
          if (records.isEmpty) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text('databaseMap.noRows'.tr()),
                    if (editable) ...[
                      const SizedBox(height: 12),
                      FilledButton.icon(
                        onPressed: _createPage,
                        icon: const Icon(Icons.add),
                        label: Text('databaseMap.newPage'.tr()),
                      ),
                    ],
                  ],
                ),
              ),
            );
          }
          final normalizedQuery = _placeSearch.trim().toLowerCase();
          final filteredRecords = normalizedQuery.isEmpty
              ? records
              : records.where((record) {
                  final searchable = [
                    record.title,
                    record.location?.address ?? '',
                    if (record.location?.latitude != null)
                      record.location!.latitude.toString(),
                    if (record.location?.longitude != null)
                      record.location!.longitude.toString(),
                  ].join(' ').toLowerCase();
                  return searchable.contains(normalizedQuery);
                }).toList(growable: false);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (editable)
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: Padding(
                    padding: const EdgeInsetsDirectional.fromSTEB(8, 4, 8, 0),
                    child: TextButton.icon(
                      onPressed: _createPage,
                      icon: const Icon(Icons.add),
                      label: Text('databaseMap.newPage'.tr()),
                    ),
                  ),
                ),
              Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(12, 12, 12, 4),
                child: TextField(
                  controller: _placeSearchController,
                  decoration: InputDecoration(
                    isDense: true,
                    prefixIcon: const Icon(Icons.search),
                    hintText: 'databaseMap.searchPlaces'.tr(),
                    suffixIcon: _placeSearch.isEmpty
                        ? null
                        : IconButton(
                            tooltip: 'databaseMap.clearSearch'.tr(),
                            onPressed: _placeSearchController.clear,
                            icon: const Icon(Icons.close),
                          ),
                  ),
                  onChanged: (value) => setState(() => _placeSearch = value),
                ),
              ),
              Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(16, 4, 16, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      state.rowCount > 100
                          ? 'databaseMap.showingLimit'.tr(args: ['100'])
                          : 'databaseMap.pinCount'.tr(args: [
                              records
                                  .where((record) =>
                                      record.location?.hasCoordinates == true)
                                  .length
                                  .toString(),
                            ]),
                      style: Theme.of(context).textTheme.labelMedium,
                    ),
                    if (records.any((record) => record.loadError)) ...[
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              'databaseMap.partialLoadError'.tr(),
                              style: Theme.of(context)
                                  .textTheme
                                  .labelSmall
                                  ?.copyWith(
                                    color: Theme.of(context).colorScheme.error,
                                  ),
                            ),
                          ),
                          TextButton(
                            onPressed: _retryPlaces,
                            child: Text('databaseMap.retry'.tr()),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
              if (filteredRecords.isEmpty)
                Expanded(
                  child: Center(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Text('databaseMap.noSearchResults'.tr()),
                    ),
                  ),
                )
              else
                Expanded(
                  child: ListView.builder(
                    itemCount: filteredRecords.length,
                    itemBuilder: (context, index) {
                      final record = filteredRecords[index];
                      final place = record.location;
                      final title = place?.address?.isNotEmpty == true
                          ? place!.address!
                          : (place?.hasCoordinates == true
                              ? '${place!.latitude}, ${place.longitude}'
                              : 'databaseMap.noCoordinates'.tr());
                      return ListTile(
                        leading: Icon(
                          place?.hasCoordinates == true
                              ? Icons.location_on_outlined
                              : Icons.location_searching,
                        ),
                        title: Text(
                          record.title.isNotEmpty
                              ? record.title
                              : 'databaseMap.page'.tr(
                                  args: [(index + 1).toString()],
                                ),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        subtitle: Text(
                          title,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        onTap: () {
                          if (place?.hasCoordinates == true) {
                            _focusPlace(record);
                          } else if (editable) {
                            _editPlace(context, record, selectedFieldId);
                          } else {
                            _openRow(context, record.rowId);
                          }
                        },
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (editable)
                              IconButton(
                                tooltip: 'databaseMap.editPlace'.tr(),
                                onPressed: () => _editPlace(
                                  context,
                                  record,
                                  selectedFieldId,
                                ),
                                icon: const Icon(Icons.edit_outlined),
                              ),
                            IconButton(
                              tooltip: 'databaseMap.openPage'.tr(),
                              onPressed: () => _openRow(context, record.rowId),
                              icon: const Icon(Icons.open_in_new),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          );
        },
      ),
    );
  }

  Widget _loadError(BuildContext context, {required VoidCallback onRetry}) =>
      Center(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'databaseMap.loadFailed'.tr(),
                textAlign: TextAlign.center,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
              const SizedBox(height: 8),
              TextButton.icon(
                onPressed: onRetry,
                icon: const Icon(Icons.refresh),
                label: Text('databaseMap.retry'.tr()),
              ),
            ],
          ),
        ),
      );

  void _retryPlaces() {
    setState(() {
      _placesFuture = null;
      _placesFutureKey = null;
    });
  }

  Future<void> _createPage() async {
    if (!await canWriteView(widget.view.id) || !mounted) return;
    _gridBloc.add(const GridEvent.createRow(openRowDetail: true));
  }

  void _focusPlace(_MapRowPlace record) {
    final location = record.location;
    if (location?.hasCoordinates != true) return;
    setState(() {
      _selectedRowId = record.rowId;
      _showingPlacesOnCompactLayout = false;
    });
    final target = LatLng(location!.latitude!, location.longitude!);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      try {
        _mapController.move(
          target,
          _mapController.camera.zoom.clamp(12, 18).toDouble(),
        );
      } on StateError {
        // The map controller is not attached while the compact places pane is
        // still transitioning into the map pane.
      }
    });
  }

  List<FieldInfo> _urlFields(List<FieldInfo> fields) => fields
      .where((field) => field.fieldType == FieldType.URL)
      .toList(growable: false);

  Future<List<_MapRowPlace>> _placesFor(
    GridState state,
    String fieldId,
  ) {
    final rows = state.rowInfos.take(100).toList(growable: false);
    final key =
        '$fieldId:${state.reason.hashCode}:${rows.map((row) => row.rowId).join(',')}';
    if (_placesFutureKey != key || _placesFuture == null) {
      _placesFutureKey = key;
      _placesFuture = _loadPlaces(rows, fieldId);
    }
    return _placesFuture!;
  }

  Future<List<_MapRowPlace>> _loadPlaces(
    List<RowInfo> rows,
    String fieldId,
  ) async {
    return Future.wait(rows.map((row) async {
      var loadError = false;
      try {
        final result = await CellBackendService.getCell(
          viewId: widget.view.id,
          cellContext: CellContext(fieldId: fieldId, rowId: row.rowId),
        );
        final raw = result.fold<String?>((cell) {
          if (cell.data.isEmpty) return null;
          try {
            return URLCellDataPB.fromBuffer(cell.data).content;
          } catch (_) {
            return null;
          }
        }, (_) {
          loadError = true;
          return null;
        });
        final title = await _loadRowTitle(row);
        return _MapRowPlace(
          rowId: row.rowId,
          rowMeta: row.rowMeta,
          title: title ?? '',
          location: raw == null ? null : decodeMapPlace(raw),
          loadError: loadError,
        );
      } catch (_) {
        return _MapRowPlace(
          rowId: row.rowId,
          rowMeta: row.rowMeta,
          title: '',
          location: null,
          loadError: true,
        );
      }
    }));
  }

  Future<String?> _loadRowTitle(RowInfo row) async {
    FieldInfo? primaryField;
    for (final field in row.fields) {
      if (field.isPrimary) {
        primaryField = field;
        break;
      }
    }
    if (primaryField == null) return null;
    final result = await CellBackendService.getCell(
      viewId: widget.view.id,
      cellContext: CellContext(
        fieldId: primaryField.id,
        rowId: row.rowId,
      ),
    );
    return result.fold<String?>((cell) {
      if (cell.data.isEmpty) return null;
      try {
        final text = switch (primaryField!.fieldType) {
          FieldType.URL => URLCellDataPB.fromBuffer(cell.data).content,
          FieldType.RichText => utf8.decode(cell.data, allowMalformed: true),
          _ => '',
        };
        return text.trim().isEmpty ? null : text.trim();
      } catch (_) {
        return null;
      }
    }, (_) => null);
  }

  Future<void> _selectPlaceField(String? fieldId) async {
    if (fieldId == null || !await canWriteView(widget.view.id)) return;
    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.view.id,
      update: (extra) {
        extra[appFlowyMapViewSettingsKey] =
            MapViewSettings(placeFieldId: fieldId).toJson();
      },
    );
    if (!mounted) return;
    if (result.isFailure) {
      _showMessage(context, 'databaseMap.saveFailed'.tr());
      return;
    }
    setState(() {
      _settings = MapViewSettings(placeFieldId: fieldId);
      _placesFuture = null;
      _placesFutureKey = null;
      _didFitInitialPlaces = false;
    });
  }

  Future<void> _createPlaceField(BuildContext context) async {
    if (_creatingPlaceField) return;
    setState(() => _creatingPlaceField = true);
    try {
      if (!await canWriteView(widget.view.id)) return;
      final created = await FieldBackendService.createField(
        viewId: widget.view.id,
        fieldType: FieldType.URL,
        fieldName: 'databaseMap.place'.tr(),
      );
      final field = created.fold<FieldPB?>((value) => value, (_) => null);
      if (!mounted) return;
      if (field == null) {
        _showMessage(context, 'databaseMap.createFieldFailed'.tr());
        return;
      }

      final saved = await ViewBackendService.updateViewExtra(
        viewId: widget.view.id,
        update: (extra) {
          extra[appFlowyMapViewSettingsKey] =
              MapViewSettings(placeFieldId: field.id).toJson();
        },
      );
      if (!mounted) return;
      if (saved.isFailure) {
        _showMessage(context, 'databaseMap.createFieldFailed'.tr());
        return;
      }
      setState(() {
        _settings = MapViewSettings(placeFieldId: field.id);
        _placesFuture = null;
        _placesFutureKey = null;
        _didFitInitialPlaces = false;
      });
    } finally {
      if (mounted) setState(() => _creatingPlaceField = false);
    }
  }

  Future<void> _editPlace(
    BuildContext context,
    _MapRowPlace record,
    String fieldId,
  ) async {
    if (!await canWriteView(widget.view.id) || !context.mounted) return;
    final current = record.location;
    final address = TextEditingController(text: current?.address ?? '');
    final latitude = TextEditingController(
      text: current?.latitude?.toString() ?? '',
    );
    final longitude = TextEditingController(
      text: current?.longitude?.toString() ?? '',
    );
    String? error;
    final value = await showDialog<Location>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          title: Text('databaseMap.editPlace'.tr()),
          content: SizedBox(
            width: 380,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: address,
                  decoration: InputDecoration(
                    labelText: 'databaseMap.address'.tr(),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: latitude,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                    signed: true,
                  ),
                  decoration: InputDecoration(
                    labelText: 'databaseMap.latitude'.tr(),
                  ),
                ),
                const SizedBox(height: 8),
                TextField(
                  controller: longitude,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                    signed: true,
                  ),
                  decoration: InputDecoration(
                    labelText: 'databaseMap.longitude'.tr(),
                  ),
                ),
                if (error != null) ...[
                  const SizedBox(height: 8),
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Text(
                      error!,
                      style:
                          TextStyle(color: Theme.of(context).colorScheme.error),
                    ),
                  ),
                ],
                const SizedBox(height: 8),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    'databaseMap.addressPrivacy'.tr(),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: Text('databaseMap.cancel'.tr()),
            ),
            FilledButton(
              onPressed: () {
                final latText = latitude.text.trim();
                final lonText = longitude.text.trim();
                final lat = latText.isEmpty ? null : double.tryParse(latText);
                final lon = lonText.isEmpty ? null : double.tryParse(lonText);
                if (latText.isNotEmpty != lonText.isNotEmpty ||
                    (latText.isNotEmpty && lat == null) ||
                    (lonText.isNotEmpty && lon == null)) {
                  setDialogState(
                      () => error = 'databaseMap.invalidLocation'.tr());
                  return;
                }
                final location = Location.tryCreate(
                  address: address.text,
                  latitude: lat,
                  longitude: lon,
                );
                if (location == null) {
                  setDialogState(
                      () => error = 'databaseMap.invalidLocation'.tr());
                  return;
                }
                Navigator.of(dialogContext).pop(location);
              },
              child: Text('databaseMap.save'.tr()),
            ),
          ],
        ),
      ),
    );
    address.dispose();
    latitude.dispose();
    longitude.dispose();
    if (value == null || !mounted || !await canWriteView(widget.view.id))
      return;

    final saved = await CellBackendService.updateCell(
      viewId: widget.view.id,
      cellContext: CellContext(fieldId: fieldId, rowId: record.rowId),
      data: encodeMapPlace(value),
    );
    if (!mounted) return;
    if (saved.isFailure) {
      _showMessage(context, 'databaseMap.saveFailed'.tr());
      return;
    }
    setState(() {
      _placesFuture = null;
      _placesFutureKey = null;
    });
  }

  void _fitOnce(List<_MapRowPlace> records) {
    if (_didFitInitialPlaces || records.isEmpty) return;
    final locations = records
        .map((record) => record.location)
        .whereType<Location>()
        .where((location) => location.hasCoordinates)
        .map((location) => LatLng(location.latitude!, location.longitude!))
        .toList(growable: false);
    if (locations.isEmpty) return;
    _didFitInitialPlaces = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (locations.length == 1) {
        _mapController.move(locations.single, 12);
      } else {
        _mapController.fitCamera(
          CameraFit.coordinates(
            coordinates: locations,
            padding: const EdgeInsets.all(56),
            maxZoom: 14,
          ),
        );
      }
    });
  }

  void _zoomBy(double delta) {
    final camera = _mapController.camera;
    _mapController.move(
      camera.center,
      (camera.zoom + delta).clamp(2, 18).toDouble(),
    );
  }

  void _showMessage(BuildContext context, String message) {
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(content: Text(message)),
    );
  }

  void _openInitialRowIfNeeded(BuildContext context) {
    final rowId = widget.initialRowId;
    if (_didOpenInitialRow || rowId == null) return;
    _didOpenInitialRow = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && context.mounted) _openRow(context, rowId);
    });
  }

  void _openRow(BuildContext context, String rowId) {
    final row = _gridBloc.rowCache.getRow(rowId);
    if (row == null) return;
    if (UniversalPlatform.isMobile) {
      context.push(
        MobileRowDetailPage.routeName,
        extra: {
          MobileRowDetailPage.argRowId: rowId,
          MobileRowDetailPage.argDatabaseController: widget.databaseController,
        },
      );
      return;
    }
    final rowController = RowController(
      viewId: widget.view.id,
      rowMeta: row.rowMeta,
      rowCache: _gridBloc.rowCache,
    );
    FlowyOverlay.show(
      context: context,
      builder: (_) => BlocProvider.value(
        value: context.read<UserWorkspaceBloc>(),
        child: RowDetailPage(
          databaseController: widget.databaseController,
          rowController: rowController,
          userProfile: _gridBloc.userProfile,
        ),
      ),
    );
  }
}

class _MapRowPlace {
  const _MapRowPlace({
    required this.rowId,
    required this.rowMeta,
    required this.title,
    required this.location,
    this.loadError = false,
  });

  final String rowId;
  final RowMetaPB rowMeta;
  final String title;
  final Location? location;
  final bool loadError;
}

class _MapIconButton extends StatelessWidget {
  const _MapIconButton({
    required this.label,
    required this.icon,
    required this.onPressed,
  });

  final String label;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => Material(
        color: Theme.of(context).colorScheme.surface,
        elevation: 2,
        shape: const CircleBorder(),
        child: IconButton(
          tooltip: label,
          onPressed: onPressed,
          icon: Icon(icon),
        ),
      );
}
