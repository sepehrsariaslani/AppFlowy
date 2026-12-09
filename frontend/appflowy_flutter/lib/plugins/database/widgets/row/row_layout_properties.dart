import 'dart:async';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/row_page_layout.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

import '../cell/editable_cell_builder.dart';
import 'row_property.dart';

class RowLayoutProperties extends StatefulWidget {
  const RowLayoutProperties({super.key, required this.controller,
    required this.cellBuilder, this.discussions, this.contentTabs = false,
    this.onContentVisibilityChanged, this.onFullWidthChanged,});
  final DatabaseController controller;
  final EditableCellBuilder cellBuilder;
  final Widget? discussions;
  final bool contentTabs;
  final ValueChanged<bool>? onContentVisibilityChanged;
  final ValueChanged<bool>? onFullWidthChanged;

  @override
  State<RowLayoutProperties> createState() => _RowLayoutPropertiesState();
}
class _RowLayoutPropertiesState extends State<RowLayoutProperties> {
  RowPageLayout _layout = const RowPageLayout();
  String? _owner;
  ViewListener? _listener;
  bool _ready = false;
  bool _saving = false;
  bool _detailsOpen = false;
  String _tab = 'properties';

  void _notifyParent() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      widget.onContentVisibilityChanged?.call(!widget.contentTabs ||
          _layout.structure == RowPageStructure.simple || _tab == 'content',);
      widget.onFullWidthChanged?.call(_layout.fullWidth);
    });
  }

  void _selectTab(String id) {
    setState(() => _tab = id);
    _notifyParent();
  }

  void _setLayout(RowPageLayout next) {
    final switched = _layout.structure != next.structure;
    setState(() {
      _layout = next;
      _ready = true;
      if (switched || (_tab != 'properties' && _tab != 'content' &&
          !_layout.groups.any((g) => g.id == _tab))) {
        _tab = widget.contentTabs && next.structure == RowPageStructure.tabbed ? 'content' : 'properties';
      }
    });
    _notifyParent();
  }

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      final result = await DatabaseViewBackendService(viewId: widget.controller.viewId).getDatabaseId();
      if (result.isFailure) return;
      final ownerResult = await DatabaseEventGetDefaultDatabaseViewId(
        DatabaseIdPB(value: result.getOrThrow()),).send();
      if (ownerResult.isFailure || !mounted) return;
      final owner = ownerResult.getOrThrow().value;
      if (owner.isEmpty) return;
      final view = await ViewBackendService.getView(owner);
      if (view.isFailure || !mounted) return;
      final layout = RowPageLayout.fromExtra(view.getOrThrow().extra);
      _owner = owner;
      _listener = ViewListener(viewId: owner)..start(onViewUpdated: (view) {
        if (!mounted || _saving) return;
        try {
          final next = RowPageLayout.fromExtra(view.extra);
          _setLayout(next);
        } catch (_) { setState(() => _ready = false); }
      },);
      _setLayout(layout);
    } catch (_) {
      // Leave existing page rendering intact if metadata is unavailable.
    }
  }

  @override
  void dispose() {
    final listener = _listener;
    if (listener != null) unawaited(listener.stop());
    super.dispose();
  }

  Future<void> _customize() async {
    final owner = _owner;
    if (!_ready || _saving || owner == null || !await canWriteView(owner) ||
        !await canWriteView(widget.controller.viewId) || !mounted) {
      return;
    }
    final original = _layout;
    final fields = widget.controller.fieldController.fieldInfos.where((f) => !f.isPrimary).toList();
    final draft = await showDatabaseFeatureDialog<RowPageLayout>(context: context,
      builder: (_) => _RowLayoutEditor(initial: original,
        fields: {for (final field in fields) field.id: field.name},
        supportsFullWidth: widget.onFullWidthChanged != null,),);
    if (draft == null || !mounted || !await canWriteView(owner) ||
        !await canWriteView(widget.controller.viewId) || !mounted) {
      return;
    }
    setState(() => _saving = true);
    try {
      final result = await ViewBackendService.updateViewExtra(viewId: owner, update: (extra) {
        final current = RowPageLayout.fromJson(extra[rowPageLayoutKey]);
        if (jsonEncode(current.toJson()) != jsonEncode(original.toJson())) {
          throw const FormatException('Layout changed elsewhere');
        }
        final raw = extra[rowPageLayoutKey];
        extra[rowPageLayoutKey] = {if (raw is Map) ...Map<String, dynamic>.from(raw), ...draft.toJson()};
      },);
      if (!mounted) return;
      if (result.isFailure) throw StateError('Save failed');
      _setLayout(RowPageLayout.fromExtra(result.getOrThrow().extra));
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          const SnackBar(content: Text('ذخیره چیدمان ناموفق بود؛ دوباره بررسی کنید.')),);
      }
    } finally { if (mounted) setState(() => _saving = false); }
  }

  Widget _properties({List<String>? ids, Set<String> exclude = const {}}) =>
    RowPropertyList(viewId: widget.controller.viewId,
      fieldController: widget.controller.fieldController, cellBuilder: widget.cellBuilder,
      fieldIds: ids, excludedFieldIds: exclude,);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    Widget group(RowPagePropertyGroup group) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(group.name, style: theme.textTheme.titleSmall),
        const SizedBox(height: 4), _properties(ids: group.fields),
        const SizedBox(height: 12),
      ],);
    final defaultProps = _properties(exclude: _layout.assigned);
    final main = _layout.structure == RowPageStructure.simple
        ? Column(children: [for (final g in _layout.groups) group(g), defaultProps])
        : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
            for (final (id, label) in [if (widget.contentTabs) ('content', 'محتوا'), ('properties', 'ویژگی‌ها'), for (final g in _layout.groups) (g.id, g.name)])
              Padding(padding: const EdgeInsetsDirectional.only(end: 5), child: ChoiceChip(
                label: Text(label), selected: _tab == id, showCheckmark: false,
                onSelected: (_) => _selectTab(id),),),
          ],),),
          const Divider(height: 12),
          if (_tab == 'content' && widget.contentTabs) const SizedBox.shrink()
          else if (_tab == 'properties' || !_layout.groups.any((g) => g.id == _tab)) defaultProps
          else for (final g in _layout.groups.where((g) => g.id == _tab)) group(g),
        ],);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        if (_layout.details.isNotEmpty) TextButton.icon(
          onPressed: () => setState(() => _detailsOpen = !_detailsOpen),
          icon: Icon(_detailsOpen ? Icons.expand_less : Icons.expand_more, size: 16),
          label: const Text('نمایش جزئیات'),),
        const Spacer(),
        if (_ready) TextButton.icon(onPressed: _saving ? null : _customize,
          icon: const Icon(Icons.tune, size: 16), label: const Text('سفارشی‌سازی چیدمان'),),
      ],),
      if (_layout.pinned.isNotEmpty) ...[
        _properties(ids: _layout.pinned), const Divider(height: 16),
      ],
      LayoutBuilder(builder: (context, constraints) {
        final side = _detailsOpen && _layout.details.isNotEmpty;
        final details = Container(
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(border: Border.all(color: colors.outlineVariant),
            borderRadius: BorderRadius.circular(6),),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('جزئیات', style: theme.textTheme.titleSmall),
            _properties(ids: _layout.details),
          ],),);
        if (side && constraints.maxWidth >= 740) {
          return Row(
            crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(flex: 2, child: main), const SizedBox(width: 12),
              Expanded(child: details),
            ],);
        }
        return Column(children: [main, if (side) details]);
      },),
      if (_layout.discussions && widget.discussions != null) widget.discussions!,
    ],);
  }
}

class _RowLayoutEditor extends StatefulWidget {
  const _RowLayoutEditor({required this.initial, required this.fields, required this.supportsFullWidth});
  final RowPageLayout initial;
  final Map<String, String> fields;
  final bool supportsFullWidth;
  @override
  State<_RowLayoutEditor> createState() => _RowLayoutEditorState();
}
class _RowLayoutEditorState extends State<_RowLayoutEditor> {
  late RowPageLayout _draft = widget.initial;
  String _region(String id) {
    if (_draft.pinned.contains(id)) return 'pinned';
    if (_draft.details.contains(id)) return 'details';
    for (final g in _draft.groups) { if (g.fields.contains(id)) return g.id; }
    return 'properties';
  }
  Future<void> _addGroup() async {
    var name = '';
    final result = await showDatabaseFeatureDialog<String>(context: context,
      builder: (context) => AlertDialog(title: const Text('گروه ویژگی جدید'),
        content: TextField(autofocus: true, onChanged: (v) => name = v),
        actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('انصراف')),
          FilledButton(onPressed: () => Navigator.pop(context, name.trim()), child: const Text('افزودن')),],),);
    if (!mounted || result == null || result.isEmpty) return;
    setState(() => _draft = _draft.copyWith(groups: [..._draft.groups,
      RowPagePropertyGroup(id: const Uuid().v4(), name: result),],),);
  }
  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return AlertDialog(title: const Text('تنظیمات صفحه'),
      content: SizedBox(width: 650, height: 480, child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('ساختار'),
          const SizedBox(height: 8),
          Row(children: [for (final mode in RowPageStructure.values)
            Expanded(child: Padding(padding: const EdgeInsets.all(4), child: InkWell(
              onTap: () => setState(() => _draft = _draft.copyWith(structure: mode)),
              child: Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(
                border: Border.all(color: _draft.structure == mode ? colors.primary : colors.outlineVariant,
                  width: _draft.structure == mode ? 2 : 1,), borderRadius: BorderRadius.circular(8),),
                child: Column(children: [Icon(mode == RowPageStructure.simple ? Icons.article_outlined : Icons.tab, size: 38),
                  Text(mode == RowPageStructure.simple ? 'ساده' : 'تب‌بندی‌شده'),],),),),),),],),
          SwitchListTile(title: const Text('گفت‌وگوهای صفحه'), value: _draft.discussions,
            onChanged: (v) => setState(() => _draft = _draft.copyWith(discussions: v)),),
          if (widget.supportsFullWidth) SwitchListTile(title: const Text('تمام عرض'), value: _draft.fullWidth,
            onChanged: (v) => setState(() => _draft = _draft.copyWith(fullWidth: v)),),
          Row(children: [
            const Expanded(child: Text('گروه‌ها و جایگاه ویژگی‌ها')),
            TextButton.icon(onPressed: _addGroup, icon: const Icon(Icons.add), label: const Text('گروه جدید')),
          ],),
          Wrap(children: [for (final group in _draft.groups) Padding(padding: const EdgeInsets.all(3),
            child: InputChip(label: Text(group.name), onDeleted: () => setState(() =>
              _draft = _draft.copyWith(groups: _draft.groups.where((g) => g.id != group.id).toList()),),),),],),
          Expanded(child: ListView(children: [for (final entry in widget.fields.entries)
            ListTile(dense: true, title: Text(entry.value), trailing: DropdownButton<String>(
              value: _region(entry.key), items: [
                const DropdownMenuItem(value: 'properties', child: Text('ویژگی‌های اصلی')),
                const DropdownMenuItem(value: 'pinned', child: Text('سنجاق‌شده')),
                const DropdownMenuItem(value: 'details', child: Text('پنل جزئیات')),
                for (final group in _draft.groups) DropdownMenuItem(value: group.id, child: Text(group.name)),
              ], onChanged: (region) { if (region != null) setState(() => _draft = _draft.place(entry.key, region)); },
            ),),
          ],),),
        ],),),
      actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('انصراف')),
        FilledButton(onPressed: () => Navigator.pop(context, _draft), child: const Text('اعمال به همه صفحات دیتابیس')),],);
  }
}
