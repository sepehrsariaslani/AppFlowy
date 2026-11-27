import 'dart:async';
import 'dart:convert';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/domain/field_settings_service.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

/// Explicitly expanded, bounded, non-editable database snapshot. Do not mount
/// a database controller or interactive editor inside a read-only feed.
class FeedReferencePreview extends StatefulWidget {
  const FeedReferencePreview({
    super.key,
    required this.targetId,
    required this.expectedUserId,
    required this.label,
    required this.icon,
    required this.authorize,
    required this.onOpen,
  });

  final String targetId;
  final String? expectedUserId;
  final String label;
  final IconData icon;
  final Future<ViewPB?> Function() authorize;
  final VoidCallback? onOpen;

  @override
  State<FeedReferencePreview> createState() => _FeedReferencePreviewState();
}

class _FeedReferencePreviewState extends State<FeedReferencePreview> {
  static const _pageSize = 10;
  static const _maxRows = 100;
  static int _active = 0;
  bool _expanded = false, _loading = false, _failed = false;
  int _revision = 0, _page = 0, _total = 0;
  String? _name;
  List<String> _columns = const [];
  List<List<String>> _rows = const [];
  (String, String)? _session;
  ViewListener? _listener;
  Timer? _timer;
  bool _pending = false;

  Future<(String, String)?> _identity() async {
    final userResult = await UserBackendService.getCurrentUserProfile();
    final workspaceResult = await UserBackendService.getCurrentWorkspace();
    final user = userResult.fold((value) => value, (_) => null);
    final workspace = workspaceResult.fold((value) => value, (_) => null);
    if (user == null || workspace == null ||
        (widget.expectedUserId != null &&
            user.id.toString() != widget.expectedUserId)) return null;
    return (user.id.toString(), workspace.id);
  }

  void _clear() {
    _name = null;
    _columns = const [];
    _rows = const [];
    _total = 0;
  }

  void _invalidate() {
    if (!mounted) return;
    setState(() {
      _revision++;
      _pending = false;
      _loading = false;
      _failed = true;
      _clear();
    });
  }

  void _toggle() {
    if (_expanded) {
      _timer?.cancel();
      final listener = _listener;
      if (listener != null) unawaited(listener.stop());
      _listener = null;
      setState(() {
        _revision++;
        _expanded = false;
        _loading = false;
        _pending = false;
        _failed = false;
        _page = 0;
        _session = null;
        _clear();
      });
      return;
    }
    setState(() => _expanded = true);
    _listener = ViewListener(viewId: widget.targetId)
      ..start(
        onViewUpdated: (_) => _changed(),
        onViewDeleted: (_) => _invalidate(),
        onViewMoveToTrash: (_) => _invalidate(),
        onViewRestored: (_) => _changed(),
      );
    _timer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (!_loading) unawaited(_load());
    });
    unawaited(_load());
  }

  void _changed() {
    if (!_expanded || !mounted) return;
    if (_loading) {
      _pending = true;
    } else {
      unawaited(_load());
    }
  }

  Future<void> _load() async {
    if (!mounted || !_expanded || _loading) return;
    final revision = ++_revision;
    bool current() => mounted && _expanded && _revision == revision;
    setState(() {
      _loading = true;
      _failed = false;
      _clear();
    });
    if (_active >= 2) {
      if (current()) setState(() { _loading = false; _failed = true; });
      return;
    }
    _active++;
    try {
      final identity = await _identity();
      if (!current() || identity == null ||
          (_session != null && _session != identity)) {
        throw StateError('session changed');
      }
      _session = identity;
      final view = await widget.authorize();
      if (!current() || view == null || view.id != widget.targetId) {
        throw StateError('reference unavailable');
      }
      final columns = <String>[];
      final rows = <List<String>>[];
      var total = 0;
      var page = _page;
      if (view.layout != ViewLayoutPB.Document) {
        final backend = DatabaseViewBackendService(viewId: view.id);
        final fieldsResult = await backend.getFields();
        final settingsResult = await FieldSettingsBackendService(viewId: view.id)
            .getAllFieldSettings();
        if (!current()) return;
        if (fieldsResult.isFailure || settingsResult.isFailure) {
          throw StateError('fields unavailable');
        }
        // Never show raw RichText placeholders for computed properties.
        final computed = <String>{};
        if (view.extra.isNotEmpty) {
          final metadata = jsonDecode(view.extra);
          if (metadata is! Map) throw const FormatException('view metadata');
          for (final key in ['databaseFormulaFields', 'databaseRollupFields']) {
            final value = metadata[key];
            if (value == null) continue;
            if (value is! Map) throw const FormatException('computed fields');
            computed.addAll(value.keys.whereType<String>());
          }
        }
        final visibility = {
          for (final setting in settingsResult.getOrThrow())
            setting.fieldId: setting.visibility,
        };
        final fields = fieldsResult.getOrThrow().where((field) =>
          !computed.contains(field.id) &&
          visibility[field.id] == FieldVisibility.AlwaysShown &&
          (field.fieldType == FieldType.RichText || field.fieldType == FieldType.Number)
        ).toList();
        // Keep the primary field first, then the native field order.
        final selected = [
          ...fields.where((field) => field.isPrimary),
          ...fields.where((field) => !field.isPrimary),
        ].take(4).toList();
        columns.addAll(selected.map((field) =>
          String.fromCharCodes(field.name.runes.take(100))));
        final result = await backend.getReportRows();
        if (!current()) return;
        if (result.isFailure) throw StateError('rows unavailable');
        final all = result.getOrThrow().items;
        total = all.length;
        final bounded = all.take(_maxRows).toList();
        final lastPage = bounded.isEmpty ? 0 : (bounded.length - 1) ~/ _pageSize;
        page = page.clamp(0, lastPage).toInt();
        for (final row in bounded.skip(page * _pageSize).take(_pageSize)) {
          if (!current()) return;
          final values = <String>[];
          for (final field in selected) {
            if (!current()) return;
            final cell = await CellBackendService.getCell(
              viewId: view.id,
              cellContext: CellContext(fieldId: field.id, rowId: row.id),
            );
            if (cell.isFailure) throw StateError('cell unavailable');
            final data = cell.getOrThrow().data;
            if (data.length > 65536) {
              values.add('…');
            } else {
              values.add(String.fromCharCodes(
                utf8.decode(data).runes.take(250),
              ));
            }
          }
          rows.add(values);
        }
      }
      // Discard the whole snapshot if the source reference or target access
      // changed; never display results from a previous user/workspace.
      final fresh = await widget.authorize();
      if (!current() || fresh == null || fresh.id != view.id ||
          fresh.layout != view.layout || fresh.extra != view.extra ||
          await _identity() != identity || !current()) {
        throw StateError('stale snapshot');
      }
      if (_pending) return;
      setState(() {
        _name = String.fromCharCodes(fresh.name.runes.take(160));
        _columns = columns;
        _rows = rows;
        _page = page;
        _total = total;
      });
    } catch (_) {
      if (current()) setState(() { _failed = true; _clear(); });
    } finally {
      _active--;
      if (current()) {
        setState(() => _loading = false);
        if (_pending) {
          _pending = false;
          unawaited(_load());
        }
      }
    }
  }

  @override
  void dispose() {
    _revision++;
    _timer?.cancel();
    final listener = _listener;
    if (listener != null) unawaited(listener.stop());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        border: Border.all(color: theme.dividerColor),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                TextButton.icon(
                  onPressed: _toggle,
                  icon: Icon(_expanded ? Icons.expand_less : Icons.expand_more),
                  label: Text((_expanded ? 'databaseFeed.hideReferencePreview' :
                    'databaseFeed.showReferencePreview').tr()),
                ),
                OutlinedButton.icon(
                  onPressed: widget.onOpen,
                  icon: Icon(widget.icon, size: 18),
                  label: Text(widget.label),
                ),
              ],
            ),
            if (_expanded) ...[
              if (_loading) const LinearProgressIndicator(),
              if (_failed)
                TextButton.icon(
                  onPressed: _load,
                  icon: const Icon(Icons.refresh),
                  label: Text('databaseFeed.referenceUnavailable'.tr()),
                ),
              if (!_loading && !_failed && _name != null) ...[
                Text(_name!.isEmpty ? widget.label : _name!,
                  style: theme.textTheme.titleSmall),
                if (_columns.isNotEmpty && _rows.isNotEmpty)
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: DataTable(
                      columnSpacing: 20,
                      columns: [
                        for (final column in _columns)
                          DataColumn(label: SizedBox(width: 132, child: Text(
                            column, maxLines: 1, overflow: TextOverflow.ellipsis,
                          ))),
                      ],
                      rows: [
                        for (final row in _rows)
                          DataRow(cells: [
                            for (final value in row)
                              DataCell(SizedBox(width: 132, child: Text(
                                value, maxLines: 2, overflow: TextOverflow.ellipsis,
                              ))),
                          ]),
                      ],
                    ),
                  ),
                if (_columns.isEmpty && _total > 0)
                  Text('databaseFeed.referenceNoSupportedFields'.tr()),
                if (_columns.isNotEmpty && _total == 0)
                  Text('databaseFeed.referenceEmpty'.tr()),
                if (_total > 0 && _columns.isNotEmpty)
                  Wrap(
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 4,
                    children: [
                      IconButton(
                        tooltip: 'databaseFeed.previousPage'.tr(),
                        onPressed: _page == 0 ? null : () {
                          setState(() => _page--);
                          unawaited(_load());
                        },
                        icon: const Icon(Icons.arrow_back),
                      ),
                      Text('databaseFeed.readerPage'.tr(args: ['${_page + 1}'])),
                      IconButton(
                        tooltip: 'databaseFeed.nextPage'.tr(),
                        onPressed: (_page + 1) * _pageSize >= _total ||
                            (_page + 1) * _pageSize >= _maxRows ? null : () {
                          setState(() => _page++);
                          unawaited(_load());
                        },
                        icon: const Icon(Icons.arrow_forward),
                      ),
                      if (_total > _maxRows)
                        Text('databaseFeed.referenceLimit'.tr()),
                    ],
                  ),
              ],
            ],
          ],
        ),
      ),
    );
  }
}
