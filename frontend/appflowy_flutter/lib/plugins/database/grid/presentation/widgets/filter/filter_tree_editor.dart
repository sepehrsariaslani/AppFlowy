import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/field/filter_entities.dart';
import 'package:appflowy/plugins/database/domain/filter_service.dart';
import 'package:appflowy/plugins/database/grid/application/filter/filter_editor_bloc.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

/// The backend owns the persisted tree. The flat list is only used to reuse
/// the existing typed condition editors.
class FilterTreeEditor extends StatefulWidget {
  const FilterTreeEditor({
    super.key,
    required this.compact,
    required this.editable,
    required this.leafBuilder,
    this.trailing,
    this.empty,
  });

  final bool compact;
  final bool editable;
  final Widget Function(DatabaseFilter, FieldInfo) leafBuilder;
  final Widget? trailing;
  final Widget? empty;

  @override
  State<FilterTreeEditor> createState() => _FilterTreeEditorState();
}

class _FilterTreeEditorState extends State<FilterTreeEditor> {
  late final FilterEditorBloc _bloc;
  late final FieldController _controller;
  late final FilterBackendService _service;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _bloc = context.read<FilterEditorBloc>();
    _controller = _bloc.fieldController;
    _service = FilterBackendService(viewId: _bloc.viewId);
    _controller.addListener(onFilters: _onFilters);
  }

  void _onFilters(List<DatabaseFilter> _) {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _controller.removeListener(onFiltersListener: _onFilters);
    super.dispose();
  }

  Future<void> _mutate(Future<bool> Function() action) async {
    if (_busy || !widget.editable) return;
    setState(() => _busy = true);
    var success = false;
    try {
      success = await action();
    } catch (_) {
      success = false;
    }
    if (!mounted) return;
    setState(() => _busy = false);
    if (!success) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('databaseFilterTree.failed'.tr())),
      );
    }
  }

  Future<void> _changeType(FilterPB filter, FilterType type) =>
      _mutate(() async {
        final result = await _service.updateFilterType(
          filterId: filter.id,
          type: type,
        );
        return !result.isFailure;
      });

  Future<void> _delete(FilterPB filter) async {
    if (_busy || !widget.editable) return;
    if (filter.filterType != FilterType.Data) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: Text('databaseFilterTree.deleteGroup'.tr()),
          content: Text('databaseFilterTree.deleteGroupConfirm'.tr()),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: Text('databaseFilterTree.cancel'.tr()),
            ),
            TextButton(
              onPressed: () => Navigator.pop(context, true),
              child: Text('databaseFilterTree.remove'.tr()),
            ),
          ],
        ),
      );
      if (!mounted || confirmed != true) return;
    }
    await _mutate(() async {
      final result = await _service.deleteFilter(filterId: filter.id);
      return !result.isFailure;
    });
  }

  Future<void> _addCondition(FilterPB parent) async {
    if (_busy || !widget.editable) return;
    final fields = _bloc.state.fields;
    final field = await showDialog<FieldInfo>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text('databaseFilterTree.addCondition'.tr()),
        children: [
          for (final field in fields)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(context, field),
              child: Text(field.name),
            ),
        ],
      ),
    );
    if (!mounted || field == null) return;
    await _mutate(() async {
      final result = await _bloc.createChildFilter(parent.id, field);
      return !result.isFailure;
    });
  }

  @override
  Widget build(BuildContext context) {
    final roots = _controller.filterTree;
    final children = <Widget>[
      if (roots.length > 1)
        Text(
          'databaseFilterTree.rootAnd'.tr(),
          style: Theme.of(context).textTheme.bodySmall,
        ),
      for (final root in roots) _buildNode(root, 0),
      if (roots.isEmpty && widget.empty != null) widget.empty!,
      if (widget.editable && widget.trailing != null) widget.trailing!,
    ];
    if (widget.compact) {
      return Wrap(spacing: 6, runSpacing: 4, children: children);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final child in children)
          Padding(padding: const EdgeInsets.only(bottom: 8), child: child),
      ],
    );
  }

  Widget _buildNode(FilterPB node, int depth) {
    if (node.filterType == FilterType.Data) {
      final filter = _controller.getFilterByFilterId(node.id);
      final field = filter == null ? null : _controller.getField(filter.fieldId);
      return Row(
        key: ValueKey(node.id),
        mainAxisSize: MainAxisSize.min,
        children: [
          if (widget.compact)
            Flexible(child: _leaf(node, filter, field))
          else
            Expanded(child: _leaf(node, filter, field)),
          if (widget.editable && depth < 5)
            PopupMenuButton<FilterType>(
              enabled: !_busy,
              tooltip: 'databaseFilterTree.groupAs'.tr(),
              icon: const Icon(Icons.account_tree_outlined, size: 18),
              onSelected: (type) => _changeType(node, type),
              itemBuilder: (_) => [
                PopupMenuItem(
                  value: FilterType.And,
                  child: Text('databaseFilterTree.all'.tr()),
                ),
                PopupMenuItem(
                  value: FilterType.Or,
                  child: Text('databaseFilterTree.any'.tr()),
                ),
              ],
            ),
        ],
      );
    }

    return Container(
      key: ValueKey(node.id),
      padding: const EdgeInsets.all(8),
      decoration: BoxDecoration(
        border: Border.all(color: Theme.of(context).dividerColor),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Wrap(
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              DropdownButton<FilterType>(
                value: node.filterType,
                isDense: true,
                items: [
                  DropdownMenuItem(
                    value: FilterType.And,
                    child: Text('databaseFilterTree.all'.tr()),
                  ),
                  DropdownMenuItem(
                    value: FilterType.Or,
                    child: Text('databaseFilterTree.any'.tr()),
                  ),
                ],
                onChanged: _busy || !widget.editable
                    ? null
                    : (type) {
                        if (type != null && type != node.filterType) {
                          _changeType(node, type);
                        }
                      },
              ),
              IconButton(
                tooltip: 'databaseFilterTree.deleteGroup'.tr(),
                onPressed: _busy || !widget.editable ? null : () => _delete(node),
                icon: const Icon(Icons.delete_outline, size: 18),
              ),
            ],
          ),
          for (final child in node.children) ...[
            const SizedBox(height: 4),
            _buildNode(child, depth + 1),
          ],
          TextButton.icon(
            onPressed: _busy || !widget.editable || _bloc.state.fields.isEmpty
                ? null
                : () => _addCondition(node),
            icon: const Icon(Icons.add, size: 16),
            label: Text('databaseFilterTree.addCondition'.tr()),
          ),
        ],
      ),
    );
  }

  Widget _leaf(FilterPB node, DatabaseFilter? filter, FieldInfo? field) {
    if (filter != null && field != null) {
      final canEdit = _bloc.state.fields.any((candidate) => candidate.id == field.id);
      if (widget.editable && canEdit) {
        return widget.leafBuilder(filter, field);
      }
      return Wrap(
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Text(
            '${field.name}: ${filter.getContentDescription(field)}',
            overflow: TextOverflow.ellipsis,
            maxLines: 2,
          ),
          if (widget.editable)
            IconButton(
              tooltip: 'databaseFilterTree.deleteCondition'.tr(),
              onPressed: _busy ? null : () => _delete(node),
              icon: const Icon(Icons.delete_outline, size: 18),
            ),
        ],
      );
    }
    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Text('databaseFilterTree.unsupported'.tr()),
        IconButton(
          tooltip: 'databaseFilterTree.deleteCondition'.tr(),
          onPressed: _busy || !widget.editable ? null : () => _delete(node),
          icon: const Icon(Icons.delete_outline, size: 18),
        ),
      ],
    );
  }
}
