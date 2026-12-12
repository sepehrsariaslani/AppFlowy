import 'dart:async';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart' show FieldType;
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

String _text(BuildContext context, String fa, String en) =>
    context.locale.languageCode == 'fa' ? fa : en;

class GridSubItemsButton extends StatelessWidget {
  const GridSubItemsButton({super.key, required this.onOpenRow});
  final ValueChanged<String> onOpenRow;

  @override
  Widget build(BuildContext context) {
    final bloc = context.read<GridBloc>();
    final editable = context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: TextButton.icon(
        icon: const Icon(Icons.account_tree_outlined, size: 18),
        label: Text(_text(context, 'زیرمجموعه ردیف‌ها', 'Sub-items')),
        onPressed: () async {
          final rowId = await showDatabaseFeatureDialog<String>(
            context: context,
            builder: (_) => _SubItemsDialog(controller: bloc.databaseController, editable: editable),
          );
          if (context.mounted && !bloc.isClosed && rowId != null &&
              bloc.state.rowInfos.any((row) => row.rowId == rowId)) {
            onOpenRow(rowId);
          }
        },
      ),
    );
  }
}

Future<String?> showSubItemsManager(BuildContext context, DatabaseController controller, bool editable) =>
  showDatabaseFeatureDialog<String>(context: context, builder: (_) => _SubItemsDialog(controller: controller, editable: editable));

class _SubItemsDialog extends StatefulWidget {
  const _SubItemsDialog({required this.controller, required this.editable});
  final DatabaseController controller;
  final bool editable;

  @override
  State<_SubItemsDialog> createState() => _SubItemsDialogState();
}

enum _Action { create, move, detach }

class _SubItemsDialogState extends State<_SubItemsDialog> {
  late final String _viewId = widget.controller.viewId;
  final _search = TextEditingController();
  final _titles = <String, String>{};
  final _collapsed = <String>{};
  SubItemTree? _tree;
  bool _busy = false;
  bool _loadingTitles = false;
  String? _noticeFa;
  String? _noticeEn;
  int _loadGeneration = 0;
  late final DatabaseCallbacks _callbacks = DatabaseCallbacks(onNumOfRowsChanged: (_,__,___) {
    if (_valid) { setState(() {}); if (_tree != null) unawaited(_loadTitles()); }
  },);

  bool _protectsTitle(FieldInfo field) =>
      field.fieldType == FieldType.RichText &&
      widget.controller.shouldProtectRichTextField(field.id);

  void _onComputedFieldsChanged() {
    if (!_valid) return;
    _titles.clear();
    setState(() {});
    if (_tree != null) unawaited(_loadTitles());
  }

  bool get _valid => mounted && !widget.controller.isDisposed && widget.controller.viewId == _viewId;
  List<String> get _ids => widget.controller.rowCache.rowInfos.map((row) => row.rowId).toList();

  @override
  void initState() {
    super.initState();
    widget.controller.addListener(onDatabaseChanged: _callbacks);
    widget.controller.computedFieldsRevision.addListener(_onComputedFieldsChanged);
    _reload();
  }

  @override
  void dispose() {
    _loadGeneration++;
    widget.controller.removeListener(onDatabaseChanged: _callbacks);
    widget.controller.computedFieldsRevision.removeListener(_onComputedFieldsChanged);
    _search.dispose();
    super.dispose();
  }

  void _notice(String fa, String en) {
    if (mounted) {
      setState(() {
        _noticeFa = fa;
        _noticeEn = en;
      });
    }
  }

  Future<void> _reload() async {
    if (_busy || !_valid) return;
    setState(() {
      _busy = true;
      _noticeFa = null;
      _noticeEn = null;
    });
    try {
      final tree = await SubItemService.load(_viewId);
      if (_valid) setState(() => _tree = tree);
    } catch (_) {
      if (_valid) {
        setState(() => _tree = null);
        _notice('ساختار زیرمجموعه‌ها قابل خواندن نیست.', 'Unable to load sub-items.');
      }
    } finally {
      if (_valid) setState(() => _busy = false);
    }
    if (_valid && _tree != null) await _loadTitles();
  }

  Future<void> _loadTitles() async {
    if (!_valid) return;
    final generation = ++_loadGeneration;
    final primary = widget.controller.fieldController.fieldInfos.where((field) => field.isPrimary).firstOrNull;
    if (primary == null) {
      setState(() => _loadingTitles = false);
      return;
    }
    final ids = _ids;
    setState(() => _loadingTitles = true);
    try {
      await SubItemService.checkRead(_viewId);
    } catch (_) {
      if (_valid && generation == _loadGeneration) {
        setState(() {
          _loadingTitles = false;
          _titles.clear();
          _tree = null;
        });
        _notice('دسترسی خواندن این نما تأیید نشد.', 'Read access could not be verified.');
      }
      return;
    }
    if (!_valid || generation != _loadGeneration) return;
    if (_protectsTitle(primary)) {
      setState(() {
        _loadingTitles = false;
        _titles.clear();
      });
      return;
    }
    for (var offset = 0; offset < ids.length; offset += 12) {
      if (!_valid || generation != _loadGeneration) return;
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
      }),);
      if (!_valid || generation != _loadGeneration) return;
      if (_protectsTitle(primary)) {
        setState(() {
          _loadingTitles = false;
          _titles.clear();
        });
        return;
      }
      setState(() => _titles.addEntries(batch));
    }
    if (_valid && generation == _loadGeneration) {
      setState(() => _loadingTitles = false);
    }
  }

  String _title(String id) {
    final primary = widget.controller.fieldController.fieldInfos
        .where((field) => field.isPrimary).firstOrNull;
    final title = _titles[id]?.trim() ?? '';
    return primary != null && !_protectsTitle(primary) && title.isNotEmpty
        ? title
        : '${_text(context, 'ردیف بدون عنوان', 'Untitled row')} · ${id.length > 8 ? id.substring(0, 8) : id}';
  }

  Future<void> _move(String child, String? parent, {required String? expectedParent}) async {
    if (_busy || !_valid || !widget.editable) return;
    final previous = _tree;
    if (previous == null || !previous.canMove(child, parent)) return;
    setState(() {
      _busy = true;
      _noticeFa = null;
      _noticeEn = null;
    });
    try {
      final updated = await SubItemService.move(
        viewId: _viewId, child: child, parent: parent,
        expectedParent: expectedParent,
        stillValid: () => _valid && _ids.contains(child) &&
            (parent == null || _ids.contains(parent)),
      );
      if (_valid) {
        setState(() {
          _tree = updated;
          if (parent != null) _collapsed.remove(parent);
        });
      }
    } catch (_) {
      _notice('تغییر ذخیره نشد. ساختار و دسترسی را دوباره بررسی کنید.',
        'Change was not saved. Refresh the tree and check access.',);
    } finally {
      if (_valid) setState(() => _busy = false);
    }
  }

  Future<void> _chooseParent(String child) async {
    final tree = _tree;
    if (tree == null || _busy) return;
    final candidates = _ids.where((id) =>
        tree.canMove(child, id) && tree.parents[child] != id,).toList();
    final selected = await showDatabaseFeatureDialog<String>(
      context: context,
      builder: (_) => _ParentPicker(ids: candidates,
        titles: {for (final id in candidates) id: _title(id)},
        controller: widget.controller, primary: widget.controller.fieldController
            .fieldInfos.where((field) => field.isPrimary).firstOrNull,),
    );
    if (_valid && selected != null) {
      await _move(child, selected, expectedParent: tree.parents[child]);
    }
  }

  Future<void> _create(String parent) async {
    if (_busy || !_valid || !widget.editable || !_ids.contains(parent)) return;
    setState(() {
      _busy = true;
      _noticeFa = null;
      _noticeEn = null;
    });
    String? created;
    try {
      final row = await SubItemService.createChildRow(_viewId, parent,
        stillValid: () => _valid && _ids.contains(parent),);
      created = row.id;
      if (!_valid) return;
      final updated = await SubItemService.move(
        viewId: _viewId, child: row.id, parent: parent,
        expectedParent: null,
        stillValid: () => _valid && _ids.contains(parent),
      );
      if (_valid) {
        setState(() {
          _tree = updated;
          _collapsed.remove(parent);
        });
      }
    } catch (_) {
      if (created != null) {
        _notice('ردیف ساخته شد، اما اتصال آن ذخیره نشد. ردیف را می‌توانید دوباره متصل کنید.',
          'The row was created but could not be attached. You can attach it again.',);
      } else {
        _notice('ایجاد زیرمجموعه انجام نشد.', 'Unable to create a sub-item.');
      }
    } finally {
      if (_valid) setState(() => _busy = false);
    }
    if (_valid) await _loadTitles();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(_text(context, 'زیرمجموعه ردیف‌ها', 'Sub-items')),
      content: SizedBox(
        width: 600,
        height: 460,
        child: Builder(
          builder: (context) {
            final tree = _tree;
            final ids = _ids;
            final query = _search.text;
            final searching = PersianSearch.compact(query).isNotEmpty;
            final entries = tree?.project(ids, searching ? {} : _collapsed)
                .where((entry) => !searching ||
                    PersianSearch.matches(_title(entry.id), query),).toList()
                ?? <SubItemEntry>[];
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(_text(context,
                  'ارتباط والد و فرزند در همین نما ذخیره می‌شود. حذف ارتباط، ردیف را حذف نمی‌کند.',
                  'Parent relationships are stored in this view. Detaching never deletes a row.',),
                  style: Theme.of(context).textTheme.bodySmall,),
                const SizedBox(height: 8),
                TextField(
                  controller: _search,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    hintText: _text(context, 'جست‌وجوی ردیف‌ها', 'Search rows'),
                  ),
                ),
                if (_busy || _loadingTitles) const LinearProgressIndicator(),
                if (_noticeFa != null)
                  Padding(
                    padding: const EdgeInsets.all(8),
                    child: Text(_text(context, _noticeFa!, _noticeEn!)),
                  ),
                Expanded(
                  child: tree == null && _busy
                    ? const Center(child: CircularProgressIndicator())
                    : entries.isEmpty
                      ? Center(child: Text(_text(context, 'ردیفی برای نمایش وجود ندارد.', 'No rows to display.')))
                      : ListView.builder(
                          itemCount: entries.length,
                          itemBuilder: (context, index) {
                            final entry = entries[index];
                            final parent = tree?.parents[entry.id];
                            return Padding(
                              padding: EdgeInsetsDirectional.only(
                                start: (entry.depth.clamp(0, 8) * 14).toDouble(),),
                              child: ListTile(
                                dense: true,
                                leading: entry.childCount > 0
                                  ? IconButton(
                                      tooltip: _text(context, 'باز و بسته کردن زیرمجموعه‌ها', 'Toggle sub-items'),
                                      onPressed: searching ? null : () => setState(() {
                                        if (!_collapsed.add(entry.id)) _collapsed.remove(entry.id);
                                      }),
                                      icon: Icon(_collapsed.contains(entry.id)
                                        ? Icons.chevron_right : Icons.expand_more,),)
                                  : const Icon(Icons.description_outlined),
                                title: Text(_title(entry.id), maxLines: 1, overflow: TextOverflow.ellipsis),
                                subtitle: entry.childCount == 0 ? null : Text(_text(context,
                                  '${entry.childCount} زیرمجموعه', '${entry.childCount} sub-items',),),
                                onTap: _busy ? null : () => Navigator.pop(context, entry.id),
                                trailing: !widget.editable ? null : PopupMenuButton<_Action>(
                                  enabled: !_busy,
                                  tooltip: _text(context, 'عملیات ردیف', 'Row actions'),
                                  onSelected: (action) async {
                                    switch (action) {
                                      case _Action.create: await _create(entry.id); break;
                                      case _Action.move: await _chooseParent(entry.id); break;
                                      case _Action.detach: await _move(entry.id, null, expectedParent: parent); break;
                                    }
                                  },
                                  itemBuilder: (_) => [
                                    PopupMenuItem(value: _Action.create,
                                      child: Text(_text(context, 'ایجاد زیرمجموعه', 'Create sub-item')),),
                                    PopupMenuItem(value: _Action.move,
                                      child: Text(_text(context, 'انتقال به زیرمجموعه', 'Move under parent')),),
                                    if (parent != null)
                                      PopupMenuItem(value: _Action.detach,
                                        child: Text(_text(context, 'تبدیل به ردیف مستقل', 'Detach from parent')),),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                ),
              ],
            );
          },
        ),
      ),
      actions: [
        TextButton(onPressed: _busy ? null : _reload,
          child: Text(_text(context, 'تازه‌سازی', 'Refresh')),),
        TextButton(onPressed: () => Navigator.pop(context),
          child: Text(_text(context, 'بستن', 'Close')),),
      ],
    );
  }
}

class _ParentPicker extends StatefulWidget {
  const _ParentPicker({required this.ids, required this.titles,
    required this.controller, required this.primary,});
  final List<String> ids;
  final Map<String, String> titles;
  final DatabaseController controller;
  final FieldInfo? primary;
  @override
  State<_ParentPicker> createState() => _ParentPickerState();
}

class _ParentPickerState extends State<_ParentPicker> {
  String _query = '';
  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<int>(
      valueListenable: widget.controller.computedFieldsRevision,
      builder: (context, _, __) {
        final protect = widget.primary?.fieldType == FieldType.RichText &&
            widget.controller.shouldProtectRichTextField(widget.primary!.id);
        final titles = protect ? const <String, String>{} : widget.titles;
        final ids = widget.ids.where((id) =>
            PersianSearch.matches(titles[id] ?? id, _query) ||
            PersianSearch.compact(_query).isEmpty,).toList();
        return AlertDialog(
          title: Text(_text(context, 'انتخاب ردیف والد', 'Choose parent row')),
          content: SizedBox(
            width: 420, height: 320,
            child: Column(children: [
              TextField(
                autofocus: true,
                onChanged: (value) => setState(() => _query = value),
                decoration: InputDecoration(hintText: _text(context, 'جست‌وجو', 'Search')),
              ),
              Expanded(child: ids.isEmpty
                ? Center(child: Text(_text(context, 'مقصد معتبری یافت نشد.', 'No valid destination.')))
                : ListView.builder(itemCount: ids.length, itemBuilder: (context, index) {
                  final id = ids[index];
                  return ListTile(title: Text(titles[id] ?? id),
                    onTap: () => Navigator.pop(context, id),);
                },),),
            ],),
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(context),
            child: Text(_text(context, 'انصراف', 'Cancel')),),],
        );
      },
    );
  }
}
