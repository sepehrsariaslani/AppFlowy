import 'dart:convert';

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/plugins/database/application/row/task_dependency_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

String dependencyText(BuildContext context, String fa, String en) =>
    context.locale.languageCode == 'fa' ? fa : en;

class GridTaskDependenciesButton extends StatelessWidget {
  const GridTaskDependenciesButton({super.key, this.onChanged});
  final ValueChanged<TaskDependencyGraph>? onChanged;

  @override
  Widget build(BuildContext context) {
    final bloc = context.read<GridBloc>();
    final editable = context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: TextButton.icon(
        icon: const Icon(Icons.link, size: 18),
        label: Text(dependencyText(context, 'وابستگی وظایف', 'Dependencies')),
        onPressed: () => showDatabaseFeatureDialog<void>(
          context: context,
          builder: (_) => _DependenciesDialog(
            controller: bloc.databaseController, editable: editable, onChanged: onChanged,
          ),
        ),
      ),
    );
  }
}

Future<void> showDependenciesManager(BuildContext context, DatabaseController controller, bool editable, {String? taskId}) =>
  showDatabaseFeatureDialog<void>(context: context, builder: (_) => _DependenciesDialog(controller: controller, editable: editable, taskId: taskId));

class _DependenciesDialog extends StatefulWidget {
  const _DependenciesDialog({required this.controller, required this.editable, this.onChanged, this.taskId});
  final DatabaseController controller;
  final String? taskId;
  final bool editable;
  final ValueChanged<TaskDependencyGraph>? onChanged;

  @override
  State<_DependenciesDialog> createState() => _DependenciesDialogState();
}

class _DependenciesDialogState extends State<_DependenciesDialog> {
  late final _viewId = widget.controller.viewId;
  TaskDependencyGraph? _graph;
  final _titles = <String, String>{};
  String? _task;
  bool _busy = false;
  bool _loadingTitles = false;
  bool _error = false;
  int _generation = 0;
  late final DatabaseCallbacks _callbacks = DatabaseCallbacks(onNumOfRowsChanged: (_,__,___) { if (_valid) setState(() {}); });

  bool get _valid => mounted && !widget.controller.isDisposed && widget.controller.viewId == _viewId;
  List<String> get _ids => widget.controller.rowCache.rowInfos.map((r) => r.rowId).toList();

  bool _protectsTitle(FieldInfo field) =>
      field.fieldType == FieldType.RichText &&
      widget.controller.shouldProtectRichTextField(field.id);

  void _onComputedFieldsChanged() {
    if (!_valid) return;
    _titles.clear();
    setState(() {});
  }

  @override
  void initState() {
    super.initState();
    _task = widget.taskId;
    widget.controller.addListener(onDatabaseChanged: _callbacks);
    widget.controller.computedFieldsRevision.addListener(_onComputedFieldsChanged);
    _reload();
  }

  @override
  void dispose() {
    _generation++;
    widget.controller.removeListener(onDatabaseChanged: _callbacks);
    widget.controller.computedFieldsRevision.removeListener(_onComputedFieldsChanged);
    super.dispose();
  }

  Future<void> _reload() async {
    if (!_valid || _busy) return;
    final generation = ++_generation;
    setState(() {
      _busy = true;
      _error = false;
      _loadingTitles = false;
    });
    try {
      final graph = await TaskDependencyService.load(_viewId);
      if (!_valid || generation != _generation) return;
      setState(() {
        _graph = graph;
        if (!_ids.contains(_task)) _task = null;
        _titles.clear();
        _busy = false;
        _loadingTitles = true;
      });
      widget.onChanged?.call(graph);
      final primary = widget.controller.fieldController.fieldInfos.where((f) => f.isPrimary).firstOrNull;
      if (primary == null) return;
      if (_protectsTitle(primary)) {
        setState(() {
          _titles.clear();
          _loadingTitles = false;
        });
        return;
      }
      final ids = _ids;
      for (var offset = 0; offset < ids.length; offset += 12) {
        if (!_valid || generation != _generation) return;
        final batch = await Future.wait(ids.skip(offset).take(12).map((id) async {
          try {
            final cell = (await CellBackendService.getCell(
              viewId: _viewId,
              cellContext: CellContext(fieldId: primary.id, rowId: id),
            )).getOrThrow();
            return MapEntry(id, utf8.decode(cell.data, allowMalformed: true));
          } catch (_) {
            return MapEntry(id, '');
          }
        }));
        if (!_valid || generation != _generation) return;
        if (_protectsTitle(primary)) {
          setState(() {
            _titles.clear();
            _loadingTitles = false;
          });
          return;
        }
        setState(() => _titles.addEntries(batch));
      }
    } catch (_) {
      if (_valid && generation == _generation) setState(() {
        _graph = null;
        _titles.clear();
        _error = true;
      });
    } finally {
      if (_valid && generation == _generation) setState(() {
        _busy = false;
        _loadingTitles = false;
      });
    }
  }

  String _title(String id) {
    final primary = widget.controller.fieldController.fieldInfos.where((f) => f.isPrimary).firstOrNull;
    final name = _titles[id]?.trim() ?? '';
    if (primary != null && !_protectsTitle(primary) && name.isNotEmpty) return name;
    return '${dependencyText(context, 'ردیف', 'Row')} · ${id.length > 8 ? id.substring(0,8) : id}';
  }

  Future<String?> _pick(List<String> ids, String fa, String en) =>
      showDatabaseFeatureDialog<String>(
        context: context,
        builder: (_) => _DependencyRowPicker(
          ids: ids, titles: {for (final id in ids) id: _title(id)},
          title: dependencyText(context, fa, en),
          controller: widget.controller,
          primary: widget.controller.fieldController.fieldInfos.where((f) => f.isPrimary).firstOrNull,
        ),
      );

  Future<void> _pickTask() async {
    final id = await _pick(_ids, 'انتخاب وظیفه', 'Choose task');
    if (_valid && id != null && _ids.contains(id)) setState(() => _task = id);
  }

  Future<void> _add() async {
    final graph = _graph;
    final task = _task;
    if (graph == null || task == null || _busy) return;
    final candidates = _ids.where((id) => graph.canAdd(task,id)).toList();
    final selected = await _pick(candidates, 'انتخاب پیش‌نیاز', 'Choose prerequisite');
    if (_valid && selected != null && _task == task) await _change(task,selected,true);
  }

  Future<void> _change(String task, String prerequisite, bool add) async {
    if (!_valid || _busy || !widget.editable) return;
    ++_generation;
    setState(() {
      _busy = true;
      _loadingTitles = false;
      _error = false;
    });
    try {
      final updated = await TaskDependencyService.change(
        viewId: _viewId, task: task, prerequisite: prerequisite, add: add,
        stillValid: () => _valid && _ids.contains(task) &&
            (!add || _ids.contains(prerequisite)),
      );
      if (_valid) {
        setState(() => _graph = updated);
        widget.onChanged?.call(updated);
      }
    } catch (_) {
      if (_valid) setState(() => _error = true);
    } finally {
      if (_valid) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(dependencyText(context, 'وابستگی وظایف', 'Task dependencies')),
      content: SizedBox(
        width: 540,
        height: 420,
        child: Builder(
          builder: (context) {
            final graph = _graph;
            final task = _task;
            final current = task != null && _ids.contains(task);
            final before = current ? graph?.before(task!) ?? <String>{} : <String>{};
            final after = current ? graph?.after(task!) ?? <String>{} : <String>{};
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(dependencyText(context,
                  'پایان به شروع؛ ارتباط‌ها در همین نما ذخیره می‌شوند. تاریخ‌ها خودکار تغییر نمی‌کنند.',
                  'Finish-to-start; links are stored in this view. Dates are not changed automatically.'),
                  style: Theme.of(context).textTheme.bodySmall),
                const SizedBox(height: 8),
                if (_busy || _loadingTitles) const LinearProgressIndicator(),
                if (_error) Text(dependencyText(context,
                  'عملیات تأیید نشد. دسترسی یا تغییر هم‌زمان داده را بررسی و تازه‌سازی کنید.',
                  'Operation not confirmed. Refresh and check access or concurrent changes.'),
                  style: TextStyle(color: Theme.of(context).colorScheme.error)),
                OutlinedButton(
                  onPressed: graph == null || _busy ? null : _pickTask,
                  child: Text(current ? _title(task!) : dependencyText(context, 'انتخاب وظیفه', 'Choose task')),
                ),
                if (current && graph != null) ...[
                  Row(children: [
                    Expanded(child: Text(dependencyText(context, 'پیش‌نیازها', 'Prerequisites'))),
                    if (widget.editable) TextButton.icon(
                      onPressed: _busy ? null : _add,
                      icon: const Icon(Icons.add, size: 16),
                      label: Text(dependencyText(context, 'افزودن', 'Add')),
                    ),
                  ]),
                  Expanded(child: ListView(
                    children: [
                      if (before.isEmpty) Text(dependencyText(context, 'بدون پیش‌نیاز', 'No prerequisites')),
                      for (final id in before)
                        ListTile(
                          dense: true,
                          leading: const Icon(Icons.link),
                          title: Text(_title(id)),
                          subtitle: !_ids.contains(id) ? Text(dependencyText(context,
                            'خارج از نمای جاری یا حذف‌شده', 'Outside current view or deleted')) : null,
                          trailing: widget.editable ? IconButton(
                            tooltip: dependencyText(context,'حذف ارتباط','Remove link'),
                            onPressed: _busy ? null : () => _change(task!,id,false),
                            icon: const Icon(Icons.link_off),
                          ) : null,
                        ),
                      const Divider(),
                      Text(dependencyText(context,'وظایف وابسته','Dependent tasks')),
                      if (after.isEmpty) Text(dependencyText(context,'بدون وظیفه وابسته','No dependent tasks')),
                      for (final id in after)
                        ListTile(
                          dense: true,
                          leading: const Icon(Icons.arrow_forward),
                          title: Text(_title(id)),
                          onTap: _busy || !_ids.contains(id) ? null : () => setState(() => _task = id),
                        ),
                    ],
                  )),
                ],
              ],
            );
          },
        ),
      ),
      actions: [
        TextButton(onPressed: _busy ? null : _reload,
          child: Text(dependencyText(context,'تازه‌سازی','Refresh'))),
        TextButton(onPressed: () => Navigator.pop(context),
          child: Text(dependencyText(context,'بستن','Close'))),
      ],
    );
  }
}

class _DependencyRowPicker extends StatefulWidget {
  const _DependencyRowPicker({required this.ids, required this.titles, required this.title,
    required this.controller, required this.primary});
  final List<String> ids;
  final Map<String,String> titles;
  final String title;
  final DatabaseController controller;
  final FieldInfo? primary;
  @override
  State<_DependencyRowPicker> createState() => _DependencyRowPickerState();
}

class _DependencyRowPickerState extends State<_DependencyRowPicker> {
  String _query = '';
  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<int>(
      valueListenable: widget.controller.computedFieldsRevision,
      builder: (context, _, __) {
        final protect = widget.primary?.fieldType == FieldType.RichText &&
            widget.controller.shouldProtectRichTextField(widget.primary!.id);
        final titles = protect ? const <String, String>{} : widget.titles;
        final ids = widget.ids.where((id) => PersianSearch.compact(_query).isEmpty ||
            PersianSearch.matches(titles[id] ?? id,_query)).toList();
        return AlertDialog(
      title: Text(widget.title),
      content: SizedBox(width: 420, height: 300, child: Column(children: [
        TextField(autofocus: true, onChanged: (v) => setState(() => _query = v),
          decoration: InputDecoration(hintText: dependencyText(context,'جست‌وجو','Search'))),
        Expanded(child: ids.isEmpty
          ? Center(child: Text(dependencyText(context,'ردیف معتبری یافت نشد','No eligible rows')))
          : ListView.builder(itemCount: ids.length,itemBuilder: (context,index) {
            final id = ids[index];
            return ListTile(title: Text(titles[id] ?? id),
              onTap: () => Navigator.pop(context,id));
          })),
      ])),
      actions: [TextButton(onPressed: () => Navigator.pop(context),
        child: Text(dependencyText(context,'انصراف','Cancel')))],
        );
      },
    );
  }
}
