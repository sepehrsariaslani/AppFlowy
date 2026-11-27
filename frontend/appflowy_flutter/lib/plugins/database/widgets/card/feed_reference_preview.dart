import 'dart:async';
import 'dart:convert';

import 'package:appflowy/plugins/document/application/document_listener.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'feed_document_snapshot.dart';

import 'package:appflowy/core/notification/grid_notification.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/url_entities.pb.dart';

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
  FeedDocumentSnapshot? _document;
  DocumentListener? _documentListener;
  List<String> _columns = const [];
  List<List<String>> _rows = const [];
  (String, String)? _session;
  ViewListener? _listener;
  DatabaseNotificationListener? _databaseListener;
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
    _document = null;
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
      final database = _databaseListener;
      if (database != null) unawaited(database.stop());
      _databaseListener = null;
      final doc = _documentListener;
      if (doc != null) unawaited(doc.stop());
      _documentListener = null;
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
    _databaseListener = DatabaseNotificationListener(
      objectId: widget.targetId,
      handler: (type, _) {
        switch (type) {
          case DatabaseNotification.DidDeleteDatabaseView:
          case DatabaseNotification.DidMoveDatabaseViewToTrash:
            _invalidate();
            break;
          case DatabaseNotification.DidUpdateRow:
          case DatabaseNotification.DidUpdateViewRowsVisibility:
          case DatabaseNotification.DidUpdateFields:
          case DatabaseNotification.DidUpdateFilter:
          case DatabaseNotification.DidUpdateSort:
          case DatabaseNotification.DidReorderRows:
          case DatabaseNotification.DidReorderSingleRow:
          case DatabaseNotification.DidUpdateSettings:
          case DatabaseNotification.DidUpdateDatabaseLayout:
            _changed();
            break;
          default:
            break;
        }
      },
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

  static bool _supports(FieldType type) => [
    FieldType.RichText, FieldType.Number, FieldType.SingleSelect,
    FieldType.MultiSelect, FieldType.Checkbox, FieldType.DateTime, FieldType.URL,
  ].contains(type);

  String _formatCell(FieldType type, List<int> data) {
    if (data.isEmpty) return '';
    if (data.length > 65536) return '…';
    final value = switch (type) {
      FieldType.SingleSelect || FieldType.MultiSelect =>
        SelectOptionCellDataPB.fromBuffer(data).selectOptions
          .map((option) => option.name).join('، '),
      FieldType.Checkbox => CheckboxCellDataPB.fromBuffer(data).isChecked
          ? 'databaseChart.checked'.tr() : 'databaseChart.unchecked'.tr(),
      FieldType.DateTime => _formatDate(DateCellDataPB.fromBuffer(data)),
      FieldType.URL => URLCellDataPB.fromBuffer(data).content,
      FieldType.RichText || FieldType.Number => utf8.decode(data),
      _ => '',
    };
    return String.fromCharCodes(value.runes.take(250));
  }

  String _formatDate(DateCellDataPB date) {
    if (!date.hasTimestamp()) return '';
    final start = DateTime.fromMillisecondsSinceEpoch(date.timestamp.toInt() * 1000);
    return formatAppFlowyDate(context, start);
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
      FeedDocumentSnapshot? document;
      if (view.layout == ViewLayoutPB.Document) {
        _documentListener ??= DocumentListener(id: view.id)
          ..start(onDocEventUpdate: (_) => _changed());
        final result = await DocumentService().getDocument(documentId: view.id);
        if (!current()) return;
        final data = result.fold((value) => value, (_) => null);
        if (data == null) throw StateError('document unavailable');
        document = extractFeedDocumentSnapshot(data);
        final lastPage = document.items.isEmpty ? 0 : (document.items.length - 1) ~/ _pageSize;
        page = page.clamp(0, lastPage).toInt();
      } else {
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
          _supports(field.fieldType)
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
            if (!current()) return;
            values.add(_formatCell(field.fieldType, cell.getOrThrow().data));
          }
          rows.add(values);
        }
        // Confirm visible field settings did not change while cells were read.
        // Never publish a previously visible field after it becomes hidden.
        final freshSettings = await FieldSettingsBackendService(viewId: view.id)
            .getAllFieldSettings();
        if (!current()) return;
        if (freshSettings.isFailure) throw StateError('settings unavailable');
        final freshVisibility = {
          for (final setting in freshSettings.getOrThrow())
            setting.fieldId: setting.visibility,
        };
        if (selected.any((field) =>
            freshVisibility[field.id] != FieldVisibility.AlwaysShown)) {
          throw StateError('visibility changed');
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
        _document = document;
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
    final database = _databaseListener;
    if (database != null) unawaited(database.stop());
    final doc = _documentListener;
    if (doc != null) unawaited(doc.stop());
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
                if (_document != null) ...[
                  if (_document!.items.isEmpty)
                    Text('databaseFeed.childContentEmpty'.tr()),
                  FeedDocumentSnapshotPage(items: _document!.items
                    .skip(_page * _pageSize).take(_pageSize).toList()),
                  if (_document!.items.length > _pageSize)
                    Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
                      IconButton(
                        tooltip: 'databaseFeed.previousPage'.tr(),
                        onPressed: _page == 0 ? null : () => setState(() => _page--),
                        icon: const Icon(Icons.arrow_back),
                      ),
                      Text('databaseFeed.readerPage'.tr(args: ['${_page + 1}'])),
                      IconButton(
                        tooltip: 'databaseFeed.nextPage'.tr(),
                        onPressed: (_page + 1) * _pageSize >= _document!.items.length
                          ? null : () => setState(() => _page++),
                        icon: const Icon(Icons.arrow_forward),
                      ),
                    ]),
                  if (_document!.truncated)
                    Text('databaseFeed.childContentLimit'.tr()),
                ],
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
