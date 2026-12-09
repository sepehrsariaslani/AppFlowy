import 'dart:async';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/formula/computed_group_metadata.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/dashboard_source.dart';
import 'package:appflowy/plugins/database_document/database_document_plugin.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

/// Uses the dashboard's existing read-only source session instead of opening
/// another database controller that could close the main workspace's view.
class DashboardLinkedView extends StatefulWidget {
  const DashboardLinkedView({super.key, required this.source, required this.state,
    required this.view, required this.height,});
  final DashboardSourceSession source;
  final GridState state;
  final ViewPB view;
  final double height;

  @override
  State<DashboardLinkedView> createState() => _DashboardLinkedViewState();
}

class _DashboardLinkedViewState extends State<DashboardLinkedView> {
  final _titles = <String, Future<String>>{};
  List<GroupPB>? _groups;
  bool _groupError = false;
  bool _moving = false;
  bool _canMove = false;
  int _revision = 0;
  int _limit = 20;
  final _owner = Object();

  @override
  void initState() { super.initState(); _refresh(); }
  @override
  void didUpdateWidget(covariant DashboardLinkedView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.state != widget.state || oldWidget.view.id != widget.view.id) _refresh();
  }

  void _refresh() {
    _titles.clear();
    _groups = null;
    _groupError = false;
    _canMove = false;
    final revision = ++_revision;
    if (widget.view.layout == ViewLayoutPB.Board) unawaited(_readGroups(revision));
  }

  Future<void> _readGroups(int revision) async {
    try {
      if (ComputedGroupMetadata.read(widget.view.extra).fieldId != null) {
        throw StateError('A computed property cannot group this view');
      }
      if (!await widget.source.authorize() || !mounted || revision != _revision) return;
      final result = await DatabaseViewBackendService(viewId: widget.view.id).loadGroups();
      if (result.isFailure) throw StateError('Groups unavailable');
      final groups = result.getOrThrow().items;
      if (groups.any((group) =>
          widget.source.computedFieldIds.contains(group.fieldId),)) {
        throw StateError('A computed property cannot group this view');
      }
      final writable = await canWriteView(widget.view.id);
      if (!await widget.source.authorize() || !mounted || revision != _revision) return;
      setState(() { _groups = groups; _canMove = writable; });
    } catch (_) {
      if (mounted && revision == _revision) setState(() => _groupError = true);
    }
  }

  Future<String> _title(String rowId) async {
    final revision = _revision;
    final primary = widget.state.fields.firstWhereOrNull((field) => field.isPrimary);
    if (primary == null) return 'databaseFeed.referenceUntitledRow'.tr();
    if (primary.fieldType == FieldType.RichText &&
        widget.source.computedFieldIds.contains(primary.id)) {
      return 'databaseFeed.referenceUntitledRow'.tr();
    }
    if (!await widget.source.authorize() || !mounted || revision != _revision) throw StateError('Source unavailable');
    final result = await CellBackendService.getCell(viewId: widget.view.id,
      cellContext: CellContext(fieldId: primary.id, rowId: rowId),);
    if (result.isFailure || !mounted || revision != _revision) throw StateError('Cell unavailable');
    final title = utf8.decode(result.getOrThrow().data);
    return title.trim().isEmpty
        ? 'databaseFeed.referenceUntitledRow'.tr()
        : title;
  }

  Future<void> _open(RowInfo row) async {
    final revision = _revision;
    if (!await widget.source.authorize() || !mounted || revision != _revision) return;
    final result = await DatabaseViewBackendService(viewId: widget.view.id).getDatabaseId();
    if (result.isFailure || !mounted || revision != _revision || !await widget.source.authorize()) return;
    if (!mounted || revision != _revision) return;
    getIt<TabsBloc>().add(TabsEvent.openPlugin(
      plugin: DatabaseDocumentPlugin(
        data: DatabaseDocumentContext(view: widget.view, databaseId: result.getOrThrow(),
          rowId: row.rowId, documentId: row.rowMeta.documentId,),
        pluginType: PluginType.databaseDocument,
      ), setLatest: false,),);
  }

  String _groupName(GroupPB group) {
    final field = widget.state.fields.firstWhereOrNull((f) => f.id == group.fieldId);
    if (field == null) return group.groupId;
    if (group.isDefault) return 'بدون ${field.name}';
    try {
      final options = switch (field.fieldType) {
        FieldType.SingleSelect => SingleSelectTypeOptionPB.fromBuffer(field.field.typeOptionData).options,
        FieldType.MultiSelect => MultiSelectTypeOptionPB.fromBuffer(field.field.typeOptionData).options,
        _ => <SelectOptionPB>[],
      };
      return options.firstWhereOrNull((o) => o.id == group.groupId)?.name ?? group.groupId;
    } catch (_) { return group.groupId; }
  }

  Future<void> _move(_LinkedRowDrag drag, GroupPB target) async {
    if (_moving || !_canMove || !identical(drag.owner, _owner) ||
        drag.revision != _revision || drag.groupId == target.groupId) {
      return;
    }
    final revision = _revision;
    setState(() => _moving = true);
    try {
      if (!await widget.source.authorize() || !await canWriteView(widget.view.id) ||
          !mounted || revision != _revision) {
        return;
      }
      final groups = _groups ?? const <GroupPB>[];
      if (!groups.any((g) => g.groupId == drag.groupId && g.rows.any((r) => r.id == drag.rowId)) ||
          !groups.any((g) => g.groupId == target.groupId)) {
        return;
      }
      final result = await DatabaseViewBackendService(viewId: widget.view.id).moveGroupRow(
        fromRowId: drag.rowId, fromGroupId: drag.groupId, toGroupId: target.groupId,);
      if (result.isFailure) throw StateError('Move failed');
      await widget.source.refresh();
    } catch (_) {
      if (mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text('انتقال ردیف انجام نشد.')));
    } finally { if (mounted) setState(() => _moving = false); }
  }

  Widget _row(RowInfo row, {String? groupId}) {
    final primary = widget.state.fields.firstWhereOrNull((field) => field.isPrimary);
    final protectsPrimaryTitle = primary != null &&
        primary.fieldType == FieldType.RichText &&
        widget.source.computedFieldIds.contains(primary.id);
    final colors = Theme.of(context).colorScheme;
    final child = Material(color: colors.surface, borderRadius: BorderRadius.circular(6),
      child: InkWell(borderRadius: BorderRadius.circular(6), onTap: () => _open(row),
        child: Padding(padding: const EdgeInsets.all(9), child: Row(children: [
          Icon(Icons.description_outlined, size: 15, color: colors.onSurfaceVariant),
          const SizedBox(width: 6),
          Expanded(child: FutureBuilder<String>(
            future: _titles.putIfAbsent(row.rowId, () => _title(row.rowId)),
            builder: (context, state) {
              final title = protectsPrimaryTitle
                  ? 'databaseFeed.referenceUntitledRow'.tr()
                  : state.hasError
                      ? 'خواندن ناموفق'
                      : state.data ?? '…';
              return Text(title, maxLines: 2, overflow: TextOverflow.ellipsis);
            },
          ),),
        ],),),),);
    if (!_canMove || _moving || groupId == null) return child;
    return LongPressDraggable<_LinkedRowDrag>(
      data: _LinkedRowDrag(_owner, _revision, row.rowId, groupId),
      feedback: Material(elevation: 3, child: SizedBox(width: 190, child: child)),
      child: child,);
  }

  Widget _board() {
    if (_groupError) return const Center(child: Text('گروه‌های نما قابل خواندن نیستند.'));
    final groups = _groups;
    if (groups == null) return const Center(child: CircularProgressIndicator.adaptive());
    final byId = {for (final row in widget.state.rowInfos) row.rowId: row};
    final colors = Theme.of(context).colorScheme;
    return SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final group in groups)
          Padding(padding: const EdgeInsetsDirectional.only(end: 10), child: SizedBox(width: 225,
            child: DragTarget<_LinkedRowDrag>(
              onWillAcceptWithDetails: (d) => _canMove && !_moving && identical(d.data.owner, _owner) &&
                d.data.revision == _revision && d.data.groupId != group.groupId,
              onAcceptWithDetails: (d) => unawaited(_move(d.data, group)),
              builder: (context, accepted, rejected) => Container(
                decoration: BoxDecoration(color: accepted.isNotEmpty
                  ? colors.primary.withValues(alpha: .10) : colors.surfaceContainerHighest.withValues(alpha: .35),
                  borderRadius: BorderRadius.circular(8),),
                padding: const EdgeInsets.all(8), child: Column(children: [
                  Row(children: [Expanded(child: Text(_groupName(group), style: Theme.of(context).textTheme.titleSmall)),
                    Text('${group.rows.where((r) => byId.containsKey(r.id)).length}'),],),
                  const SizedBox(height: 8),
                  Expanded(child: ListView(children: [
                    for (final row in group.rows.where((r) => byId.containsKey(r.id)).take(_limit))
                      Padding(padding: const EdgeInsets.only(bottom: 6), child: _row(byId[row.id]!, groupId: group.groupId)),
                    if (group.rows.length > _limit) TextButton(onPressed: () => setState(() => _limit += 20), child: const Text('نمایش بیشتر')),
                  ],),),
                ],),),
            ),),),
      ],),);
  }

  @override
  Widget build(BuildContext context) {
    if (!widget.source.isReady) return const Center(child: CircularProgressIndicator.adaptive());
    return SizedBox(height: widget.height, child: Padding(padding: const EdgeInsets.all(8),
      child: widget.view.layout == ViewLayoutPB.Board ? _board()
      : ListView(children: [
        for (final row in widget.state.rowInfos.take(_limit)) ...[_row(row), const Divider(height: 1)],
        if (widget.state.rowInfos.length > _limit) TextButton(onPressed: () => setState(() => _limit += 20),
          child: const Text('نمایش بیشتر'),),
      ],),),);
  }
}

class _LinkedRowDrag {
  const _LinkedRowDrag(this.owner, this.revision, this.rowId, this.groupId);
  final Object owner;
  final int revision;
  final String rowId;
  final String groupId;
}
