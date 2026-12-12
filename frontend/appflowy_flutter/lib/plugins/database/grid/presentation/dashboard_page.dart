import 'dart:async';
import 'dart:convert';

import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/chart_page.dart';
import 'package:appflowy/plugins/database/grid/presentation/dashboard_source.dart';
import 'package:appflowy/plugins/database/grid/presentation/dashboard_linked_view.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:uuid/uuid.dart';

class DashboardPage extends StatefulWidget {
  const DashboardPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.shrinkWrap = false,
  });
  final ViewPB view;
  final DatabaseController databaseController;
  final bool shrinkWrap;

  @override
  State<DashboardPage> createState() => _DashboardPageState();
}

class _DashboardDrag {
  const _DashboardDrag(this.owner, this.cardId, this.order);
  final Object owner;
  final String cardId;
  final String order;
}

class _DashboardPageState extends State<DashboardPage> with WidgetsBindingObserver {
  final Map<String, DashboardSourceSession> _sources = {};
  late final DashboardSourceAccess _sourceAccess;
  final Set<DashboardSourceSession> _retiredSources = {};
  late final PageAccessLevelBloc _access;
  final _readPool = ChartReadPool(maxConcurrent: 16);
  late final _listener = ViewListener(viewId: widget.view.id);
  DashboardViewSettings? _settings;
  bool _saving = false;
  bool _loading = false;
  int _readRevision = 0;
  bool _reloadAfterSave = false;
  bool _hostInvalidated = false;
  final Object _dragOwner = Object();
  bool _dragging = false;
  bool _editMode = false;
  final _dashboardScroll = ScrollController();
  final _scrollViewport = GlobalKey();
  Timer? _autoScroll;
  double _scrollSpeed = 0;

  bool get _editable => mounted && !_saving && !_loading &&
      !_hostInvalidated && _settings != null && _access.state.isEditable &&
      !_access.state.isLoadingLockStatus;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _sourceAccess = DashboardSourceAccess(dashboardViewId: widget.view.id);
    _access = PageAccessLevelBloc(view: widget.view)..add(PageAccessLevelEvent.initial());
    _read(widget.view.extra);
    _listener.start(
      onViewDeleted: (_) => _invalidateHost(),
      onViewMoveToTrash: (_) => _invalidateHost(),
      onViewRestored: (_) { if (mounted) unawaited(_reload()); },
      onViewUpdated: (view) {
      if (!mounted || _hostInvalidated) return;
      if (_saving) {
        _reloadAfterSave = true;
        return;
      }
      _readRevision++;
      setState(() => _read(view.extra));
    },);
    unawaited(_reload());
  }

  void _invalidateHost() {
    if (!mounted) return;
    _readRevision++;
    _hostInvalidated = true;
    for (final source in _sources.values) { source.invalidate(); }
    setState(() {
      _settings = null;
      _reconcileSources();
    });
  }

  void _read(String raw) {
    try {
      _settings = DashboardViewSettings.fromExtra(raw);
    } catch (_) {
      // Corrupt metadata is not an empty dashboard and must not be overwritten.
      _settings = null;
    }
    _reconcileSources();
  }

  String _sourceId(DashboardCardSettings card) => card.sourceViewId ?? widget.view.id;

  void _reconcileSources() {
    final ids = (_settings?.cards ?? const <DashboardCardSettings>[])
        .map(_sourceId).toSet();
    for (final id in _sources.keys.where((id) => !ids.contains(id)).toList()) {
      final session = _sources.remove(id)!;
      _retiredSources.add(session);
      // A child ChartPage still holds this session until the next rebuild.
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (_retiredSources.remove(session)) unawaited(session.close());
      });
    }
    for (final id in ids) {
      _sources.putIfAbsent(id, () => DashboardSourceSession(
        viewId: id, access: _sourceAccess,
      )..start(),);
    }
  }

  Future<void> _reload() async {
    if (_loading || _saving) return;
    final revision = ++_readRevision;
    setState(() => _loading = true);
    try {
      final view = await _sourceAccess.getAuthorizedView(widget.view.id);
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (revision != _readRevision) return;
        _hostInvalidated = view == null;
        if (view != null) {
          _read(view.extra);
        } else {
          _settings = null;
          _reconcileSources();
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        if (revision == _readRevision) {
          _settings = null;
          _reconcileSources();
        }
      });
    }
  }

  Future<bool> _save(List<DashboardCardSettings> cards) async {
    if (!_editable) return false;
    final previous = _settings!;
    final expected = jsonEncode(previous.toJson());
    final revision = _readRevision;
    _stopDrag();
    setState(() {
      _saving = true;
      _reloadAfterSave = false;
    });
    var success = false;
    try {
      final result = await ViewBackendService.updateViewExtra(
      viewId: widget.view.id,
      update: (extra) {
        if (_hostInvalidated || !_access.state.isEditable || _access.state.isLoadingLockStatus) {
          throw const FormatException('Dashboard is read-only');
        }
        if (extra[appFlowyDatabaseViewKindKey] != appFlowyDashboardViewKind) {
          throw const FormatException('Dashboard view changed');
        }
        final raw = extra[appFlowyDashboardViewSettingsKey];
        final current = DashboardViewSettings.fromJson(raw);
        if (jsonEncode(current.toJson()) != expected) {
          throw const FormatException('Dashboard changed elsewhere');
        }
        // Keep unknown top-level dashboard settings, and preserve other view metadata.
        final merged = raw is Map ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
        final previousCards = <String, Map<String, dynamic>>{};
        if (raw is Map && raw['cards'] is List) {
          for (final item in raw['cards'] as List) {
            if (item is Map && item['id'] is String) {
              previousCards[item['id'] as String] = Map<String, dynamic>.from(item);
            }
          }
        }
        merged['cards'] = [
          for (final card in cards) _mergeCard(previousCards[card.id], card),
        ];
        extra[appFlowyDashboardViewSettingsKey] = merged;
      },
    );
      if (!mounted) return false;
      success = result.fold((view) {
        if (_hostInvalidated || revision != _readRevision) return false;
        _read(view.extra);
        return _settings != null;
      }, (_) => false,);
    } catch (_) {
      // Dispatch or metadata reading can fail before the result is returned.
      success = false;
    }
    if (!mounted) return false;
    setState(() => _saving = false);
    if (!success) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('databaseDashboard.saveFailed'.tr())),
      );
      await _reload();
    } else if (_reloadAfterSave) {
      // Re-read after notifications received during the save; do not destroy cards.
      await _reload();
    }
    return success;
  }

  Map<String, dynamic> _mergeCard(Map<String, dynamic>? stored, DashboardCardSettings card) {
    final merged = <String, dynamic>{...?stored, ...card.toJson()};
    if (card.sourceViewId == null) merged.remove('source_view_id');
    final rawChart = stored?['chart'];
    final chart = <String, dynamic>{
      if (rawChart is Map) ...Map<String, dynamic>.from(rawChart),
      ...card.chart.toJson(),
    };
    if (card.chart.groupByFieldId == null) chart.remove('group_by_field_id');
    if (card.chart.valueFieldId == null) chart.remove('value_field_id');
    if (card.chart.hiddenSeriesKeys.isEmpty) {
      chart.remove('hidden_series_keys');
    }
    chart.remove('hidden_donut_category_keys');
    if (card.chart.hiddenGroupKeys.isEmpty) {
      chart.remove('hidden_group_keys');
    }
    merged['chart'] = chart;
    return merged;
  }

  Future<bool> _replaceCard(String id, DashboardCardSettings Function(DashboardCardSettings) update) {
    final cards = _settings?.cards;
    if (!_editable || cards == null || !cards.any((card) => card.id == id)) {
      return Future.value(false);
    }
    return _save([for (final card in cards) if (card.id == id) update(card) else card]);
  }

  String _typeName(DatabaseChartType type) => 'databaseChart.${type.name}'.tr();

  Future<void> _add(DatabaseChartType? type) async {
    if (!_editable || _settings!.cards.length >= DashboardViewSettings.maxCards) return;
    final selected = await showDatabaseFeatureDialog<String>(context: context,
      builder: (_) => DashboardSourcePicker(access: _sourceAccess, selectedId: widget.view.id),);
    if (!_editable || selected == null ||
        _settings!.cards.length >= DashboardViewSettings.maxCards) {
      return;
    }
    final source = await _sourceAccess.getAuthorizedView(selected);
    if (!mounted || !_editable || source == null ||
        _settings!.cards.length >= DashboardViewSettings.maxCards) {
      return;
    }
    if (type == null && (selected == widget.view.id ||
        (source.layout != ViewLayoutPB.Grid && source.layout != ViewLayoutPB.Board))) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('databaseDashboard.selectAnotherView'.tr())));
      return;
    }
    await _save([..._settings!.cards,
      DashboardCardSettings(id: const Uuid().v4(), title: type == null ? source.name : _typeName(type),
        linkedView: type == null,
        sourceViewId: selected == widget.view.id ? null : selected,
        chart: ChartViewSettings(chartType: type ?? DatabaseChartType.bar),),
    ]);
  }

  Future<void> _changeSource(DashboardCardSettings card) async {
    if (!_editable) return;
    final previous = _sourceId(card);
    final selected = await showDatabaseFeatureDialog<String>(context: context,
      builder: (_) => DashboardSourcePicker(access: _sourceAccess, selectedId: previous),);
    if (!mounted || !_editable || selected == null || selected == previous) return;
    final confirmed = await showDatabaseFeatureDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('databaseDashboard.changeSource'.tr()),
        content: Text('databaseDashboard.sourceReset'.tr()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false),
            child: Text('databaseDashboard.cancel'.tr()),),
          FilledButton(onPressed: () => Navigator.pop(context, true),
            child: Text('databaseDashboard.save'.tr()),),
        ],
      ),
    );
    if (!_editable || confirmed != true) return;
    final selectedView = await _sourceAccess.getAuthorizedView(selected);
    if (selectedView == null || !_editable) return;
    if (card.linkedView && (selected == widget.view.id ||
        (selectedView.layout != ViewLayoutPB.Grid && selectedView.layout != ViewLayoutPB.Board))) {
      return;
    }
    final current = _settings!.cards.where((item) => item.id == card.id).firstOrNull;
    if (current == null || _sourceId(current) != previous) return;
    await _replaceCard(card.id, (item) => item.copyWith(
      sourceViewId: selected, clearSource: selected == widget.view.id,
      chart: ChartViewSettings(chartType: item.chart.chartType,
        aggregation: item.chart.aggregation, dateBucket: item.chart.dateBucket,
        donutHoleSize: item.chart.donutHoleSize,
        donutPalette: item.chart.donutPalette,
        colorByValue: item.chart.colorByValue,),
    ),);
  }

  Future<void> _rename(DashboardCardSettings card) async {
    if (!_editable) return;
    var draft = card.title;
    final title = await showDatabaseFeatureDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('databaseDashboard.editName'.tr()),
        content: TextFormField(initialValue: card.title, autofocus: true,
          maxLength: 80, onChanged: (value) => draft = value,),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context),
            child: Text('databaseDashboard.cancel'.tr()),),
          FilledButton(onPressed: () => Navigator.pop(context, draft.trim()),
            child: Text('databaseDashboard.save'.tr()),),
        ],
      ),
    );
    if (!mounted || title == null || title.isEmpty || !_editable) return;
    await _replaceCard(card.id, (current) => current.copyWith(title: title));
  }

  Future<void> _remove(DashboardCardSettings card) async {
    if (!_editable) return;
    final confirmed = await showDatabaseFeatureDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('databaseDashboard.delete'.tr()),
        content: Text('databaseDashboard.deleteConfirm'.tr()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false),
            child: Text('databaseDashboard.cancel'.tr()),),
          FilledButton(onPressed: () => Navigator.pop(context, true),
            child: Text('databaseDashboard.delete'.tr()),),
        ],
      ),
    );
    if (confirmed == true && _editable) {
      await _save(_settings!.cards.where((item) => item.id != card.id).toList());
    }
  }

  Future<void> _action(String action, DashboardCardSettings card) async {
    if (!_editable) return;
    final cards = [..._settings!.cards];
    final index = cards.indexWhere((item) => item.id == card.id);
    if (index < 0) return;
    switch (action) {
      case 'source': await _changeSource(cards[index]);
      case 'rename': await _rename(cards[index]);
      case 'delete': await _remove(cards[index]);
      case 'width': await _replaceCard(card.id, (current) => current.copyWith(wide: !current.wide));
      case 'height': await _resizeCard(cards[index]);
      case 'up':
      case 'down':
        final target = index + (action == 'up' ? -1 : 1);
        if (target < 0 || target >= cards.length) return;
        cards.insert(target, cards.removeAt(index));
        await _save(cards);
      case 'duplicate':
        if (cards.length >= DashboardViewSettings.maxCards) return;
        final current = cards[index];
        cards.insert(index + 1, DashboardCardSettings(
          id: const Uuid().v4(), title: current.title,
          chart: current.chart, wide: current.wide, height: current.height, linkedView: current.linkedView, sourceViewId: current.sourceViewId,
        ),);
        await _save(cards);
    }
  }

  Future<void> _resizeCard(DashboardCardSettings card) async {
    var height = card.height;
    final next = await showDatabaseFeatureDialog<double>(context: context,
      builder: (context) => StatefulBuilder(builder: (context, update) => AlertDialog(
        title: Text('databaseDashboard.height'.tr()),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('${height.round()} px'),
          Slider(value: height.clamp(240, 720).toDouble(), min: 240, max: 720,
            divisions: 24, onChanged: (value) => update(() => height = value),),
        ],), actions: [TextButton(onPressed: () => Navigator.pop(context), child: Text('databaseDashboard.cancel'.tr())),
          FilledButton(onPressed: () => Navigator.pop(context, height), child: Text('databaseDashboard.save'.tr())),],
      ),),);
    if (next != null && _editable && _editMode) {
      await _replaceCard(card.id, (current) => current.copyWith(height: next));
    }
  }

  String _order(List<DashboardCardSettings> cards) =>
      jsonEncode(cards.map((card) => card.id).toList());

  bool _canDrop(_DashboardDrag data, String? beforeId) {
    final cards = _settings?.cards;
    if (!_editable || !_editMode || cards == null || !identical(data.owner, _dragOwner) ||
        data.order != _order(cards) || data.cardId == beforeId) {
      return false;
    }
    final from = cards.indexWhere((card) => card.id == data.cardId);
    final target = beforeId == null ? cards.length :
        cards.indexWhere((card) => card.id == beforeId);
    return from >= 0 && target >= 0 && from + 1 != target;
  }

  Future<void> _drop(_DashboardDrag data, String? beforeId) async {
    if (!_canDrop(data, beforeId)) return;
    final cards = [..._settings!.cards];
    final moving = cards.removeAt(cards.indexWhere((card) => card.id == data.cardId));
    final target = beforeId == null ? cards.length :
        cards.indexWhere((card) => card.id == beforeId);
    if (target < 0) return;
    cards.insert(target, moving);
    await _save(cards);
  }

  Widget _dropTarget(String? beforeId, {required Widget child}) =>
      DragTarget<_DashboardDrag>(
        onWillAcceptWithDetails: (details) => _canDrop(details.data, beforeId),
        onAcceptWithDetails: (details) => unawaited(_drop(details.data, beforeId)),
        builder: (context, candidates, rejected) {
          final active = candidates.isNotEmpty;
          final color = Theme.of(context).colorScheme.primary;
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (_dragging || active)
              AnimatedContainer(duration: const Duration(milliseconds: 100),
                height: 18,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: active ? color.withValues(alpha: .18) : Colors.transparent,
                  border: Border(top: BorderSide(color: active ? color : Theme.of(context).dividerColor,
                    width: active ? 3 : 1,),),
                ),
                child: Text('databaseDashboard.dropHere'.tr(),
                  style: Theme.of(context).textTheme.labelSmall,),
              ),
            child,
          ],);
        },
      );

  void _updateDrag(DragUpdateDetails details) {
    if (widget.shrinkWrap || !_dashboardScroll.hasClients || !_dragging) return;
    final render = _scrollViewport.currentContext?.findRenderObject();
    if (render is! RenderBox || !render.hasSize) return;
    final y = render.globalToLocal(details.globalPosition).dy;
    const edge = 64.0;
    final height = render.size.height;
    if (y < edge) {
      _scrollSpeed = -18 * ((edge - y) / edge).clamp(0.0, 1.0).toDouble();
    } else if (y > height - edge) {
      _scrollSpeed = 18 * ((y - height + edge) / edge).clamp(0.0, 1.0).toDouble();
    } else {
      _scrollSpeed = 0;
    }
    if (_scrollSpeed == 0) {
      _autoScroll?.cancel();
      _autoScroll = null;
      return;
    }
    _autoScroll ??= Timer.periodic(const Duration(milliseconds: 16), (_) {
      if (!mounted || !_dragging || !_dashboardScroll.hasClients) {
        _autoScroll?.cancel();
        _autoScroll = null;
        return;
      }
      final position = _dashboardScroll.position;
      final offset = (position.pixels + _scrollSpeed)
          .clamp(position.minScrollExtent, position.maxScrollExtent).toDouble();
      if (offset != position.pixels) _dashboardScroll.jumpTo(offset);
    });
  }

  void _stopDrag() {
    _autoScroll?.cancel();
    _autoScroll = null;
    _scrollSpeed = 0;
    if (mounted && _dragging) setState(() => _dragging = false);
  }

  Widget _dragHandle(DashboardCardSettings card) {
    final data = _DashboardDrag(_dragOwner, card.id, _order(_settings!.cards));
    final handle = Tooltip(message: 'databaseDashboard.drag'.tr(),
      child: const MouseRegion(cursor: SystemMouseCursors.grab,
        child: Padding(padding: EdgeInsets.all(8), child: Icon(Icons.drag_indicator)),),);
    return LongPressDraggable<_DashboardDrag>(
      data: data,
      maxSimultaneousDrags: 1,
      delay: const Duration(milliseconds: 250),
      onDragStarted: () { if (mounted) setState(() => _dragging = true); },
      onDragUpdate: _updateDrag,
      onDragEnd: (_) => _stopDrag(),
      onDragCompleted: _stopDrag,
      onDraggableCanceled: (_, __) => _stopDrag(),
      feedback: Material(elevation: 5, borderRadius: BorderRadius.circular(8),
        child: SizedBox(width: 200, child: ListTile(
          leading: const Icon(Icons.drag_indicator),
          title: Text(card.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),),),
      child: handle,
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      unawaited(_reload());
      for (final source in _sources.values) { unawaited(source.refresh()); }
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _autoScroll?.cancel();
    _dashboardScroll.dispose();
    unawaited(_listener.stop());
    for (final source in {..._sources.values, ..._retiredSources}) {
      unawaited(source.close());
    }
    _sources.clear();
    _retiredSources.clear();
    unawaited(_access.close());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => BlocProvider.value(
    value: _access,
    child: BlocBuilder<PageAccessLevelBloc, PageAccessLevelState>(
      builder: (context, state) {
        final body = _buildDashboard(context);
        return widget.shrinkWrap ? body : SingleChildScrollView(
          key: _scrollViewport, controller: _dashboardScroll, child: body,
        );
      },
    ),
  );

  Widget _buildDashboard(BuildContext context) {
    if (_loading && _settings == null) return const Center(child: CircularProgressIndicator.adaptive());
    final settings = _settings;
    if (settings == null) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text('databaseDashboard.invalid'.tr()),
        TextButton(onPressed: _reload, child: Text('databaseDashboard.retry'.tr())),
      ],),);
    }
    final editable = _editable && _editMode;
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Text('databaseDashboard.sharedRows'.tr(), style: Theme.of(context).textTheme.bodySmall),
            if (_editable) FilledButton.icon(
              icon: Icon(_editMode ? Icons.check : Icons.edit_outlined, size: 16),
              onPressed: () => setState(() => _editMode = !_editMode),
              label: Text(_editMode ? 'databaseDashboard.done'.tr() : 'databaseDashboard.editLayout'.tr()),
            ),
            if (editable && settings.cards.length < DashboardViewSettings.maxCards)
              PopupMenuButton<String>(
                onSelected: (type) => unawaited(_add(type == 'linked' ? null : DatabaseChartType.values.firstWhere((v) => v.name == type))),
                tooltip: 'databaseDashboard.addCard'.tr(),
                itemBuilder: (_) => [
                  for (final type in DatabaseChartType.values)
                    PopupMenuItem(value: type.name, child: Text(_typeName(type))),
                  PopupMenuItem(value: 'linked', child: Text('databaseDashboard.linkedView'.tr())),
                ],
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.add), Text('databaseDashboard.addCard'.tr()),
                ],),
              ),
            if (settings.cards.length >= DashboardViewSettings.maxCards)
              Text('databaseDashboard.limit'.tr()),
          ],),
        if (_saving || _loading) const LinearProgressIndicator(minHeight: 2),
        const SizedBox(height: 12),
        if (settings.cards.isEmpty)
          Padding(padding: const EdgeInsets.all(24),
            child: Text('databaseDashboard.empty'.tr(), textAlign: TextAlign.center),),
        LayoutBuilder(builder: (context, constraints) {
          final width = constraints.maxWidth;
          final columns = width >= 1600 ? 4 : width >= 1160 ? 3 : width >= 720 ? 2 : 1;
          return Wrap(spacing: 12, runSpacing: 12, children: [
            for (var index = 0; index < settings.cards.length; index++)
              SizedBox(key: ValueKey(settings.cards[index].id),
                width: !settings.cards[index].wide ? (width - 12 * (columns - 1)) / columns : width,
                child: _dropTarget(settings.cards[index].id,
                  child: _buildCard(settings.cards[index], index, settings.cards.length, editable),),),
            if (editable && settings.cards.length < DashboardViewSettings.maxCards)
              SizedBox(width: width, child: PopupMenuButton<String>(
                tooltip: 'databaseDashboard.addCard'.tr(), onSelected: (type) => unawaited(_add(type == 'linked' ? null : DatabaseChartType.values.firstWhere((v) => v.name == type))),
                itemBuilder: (_) => [for (final type in DatabaseChartType.values)
                  PopupMenuItem(value: type.name, child: Text(_typeName(type))),
                  PopupMenuItem(value: 'linked', child: Text('databaseDashboard.linkedView'.tr())),],
                child: Container(height: 44, alignment: Alignment.center,
                  decoration: BoxDecoration(border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
                    borderRadius: BorderRadius.circular(8),), child: const Icon(Icons.add),),
              ),),
            if (_dragging && settings.cards.isNotEmpty)
              SizedBox(width: width,
                child: _dropTarget(null, child: const SizedBox(height: 12)),),
          ],);
        },),
      ],),
    );
  }

  Widget _buildSourceChart(DashboardCardSettings card, bool editable) {
    final source = _sources[_sourceId(card)];
    if (source == null) {
      return Padding(padding: const EdgeInsets.all(24),
        child: Text('databaseDashboard.sourceUnavailable'.tr()),);
    }
    return BlocBuilder<DashboardSourceSession, GridState>(
      bloc: source,
      builder: (context, state) {
        final view = source.view;
        if (view == null) {
          return Padding(padding: const EdgeInsets.all(24),
            child: state.loadingState.isLoading()
              ? const Center(child: CircularProgressIndicator.adaptive())
              : Column(mainAxisSize: MainAxisSize.min, children: [
                  Text('databaseDashboard.sourceUnavailable'.tr()),
                  TextButton(onPressed: source.refresh,
                    child: Text('databaseDashboard.retry'.tr()),),
                ],),);
        }
        final ready = source.isReady && !state.loadingState.isLoading();
        if (card.linkedView) {
          return ready ? DashboardLinkedView(
            key: ValueKey((card.id, source.viewId)), source: source, state: state,
            view: view, height: card.height,
          ) : const SizedBox(height: 180, child: Center(child: CircularProgressIndicator.adaptive()));
        }
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 8, 0),
            child: Row(children: [
              const Icon(Icons.storage_outlined, size: 16),
              const SizedBox(width: 8),
              Expanded(child: Text(ready ? view.name : 'databaseDashboard.checkingSource'.tr(),
                maxLines: 1, overflow: TextOverflow.ellipsis,),),
              IconButton(tooltip: 'databaseDashboard.retry'.tr(),
                onPressed: ready ? source.refresh : null, icon: const Icon(Icons.refresh, size: 18),),
            ],),),
          ChartPage(
            key: ValueKey((card.id, source.viewId)),
            view: view,
            databaseController: null,
            sharedGridBloc: source,
            sourceComputedFieldIds: source.computedFieldIds,
            authorizeRead: source.authorize,
            readPool: _readPool,
            cardSettings: card.chart,
            allowCardEdits: _editable && ready,
            onSaveCardSettings: (previous, settings) {
              final id = _sourceId(card);
              final latest = _settings?.cards.where((item) => item.id == card.id).firstOrNull;
              if (latest == null || _sourceId(latest) != id || !source.isReady ||
                  jsonEncode(latest.chart.toJson()) != jsonEncode(previous.toJson())) {
                return Future.value(false);
              }
              return _replaceCard(card.id, (current) => current.copyWith(chart: settings));
            },
            shrinkWrap: true,
            plotHeight: card.height,
            compactToolbar: true,
          ),
        ],);
      },
    );
  }

  Widget _buildCard(DashboardCardSettings card, int index, int count, bool editable) => Card(
    margin: EdgeInsets.zero,
    elevation: 0,
    color: editable ? Theme.of(context).colorScheme.primary.withValues(alpha: .05) : Theme.of(context).colorScheme.surface,
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12),
      side: BorderSide(color: editable ? Theme.of(context).colorScheme.primary.withValues(alpha: .22) : Theme.of(context).colorScheme.outlineVariant),),
    clipBehavior: Clip.antiAlias,
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      ListTile(
        dense: true,
        leading: editable ? _dragHandle(card) : null,
        title: Text(card.title, maxLines: 1, overflow: TextOverflow.ellipsis),
        trailing: editable ? PopupMenuButton<String>(
          onSelected: (action) => unawaited(_action(action, card)),
          itemBuilder: (_) => [
            PopupMenuItem(value: 'source', child: Text('databaseDashboard.changeSource'.tr())),
            PopupMenuItem(value: 'rename', child: Text('databaseDashboard.editName'.tr())),
            PopupMenuItem(value: 'height', child: Text('databaseDashboard.height'.tr())),
            PopupMenuItem(value: 'width', child: Text((card.wide ? 'databaseDashboard.narrow' : 'databaseDashboard.wide').tr())),
            PopupMenuItem(value: 'up', enabled: index > 0, child: Text('databaseDashboard.up'.tr())),
            PopupMenuItem(value: 'down', enabled: index + 1 < count, child: Text('databaseDashboard.down'.tr())),
            PopupMenuItem(value: 'duplicate', enabled: count < DashboardViewSettings.maxCards, child: Text('databaseDashboard.duplicate'.tr())),
            PopupMenuItem(value: 'delete', child: Text('databaseDashboard.delete'.tr())),
          ],
        ) : null,
      ),
      const Divider(height: 1),
      _buildSourceChart(card, editable),
    ],),
  );
}
