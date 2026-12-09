import 'dart:async';
import 'dart:convert';

import 'package:appflowy/plugins/document/application/document_listener.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'feed_document_snapshot.dart';
import 'feed_reference_layout.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';

import 'package:appflowy/core/notification/grid_notification.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/url_entities.pb.dart';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/computed_group_metadata.dart';
import 'package:appflowy/plugins/database/application/formula/computed_query_metadata.dart';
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
  FeedReferenceLayout _layout = FeedReferenceLayout.table;
  List<FeedReferenceSection> _sections = const [];
  bool _limitedGroups = false;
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
            user.id.toString() != widget.expectedUserId)) {
      return null;
    }
    return (user.id.toString(), workspace.id);
  }

  void _clear() {
    _name = null;
    _document = null;
    _columns = const [];
    _rows = const [];
    _layout = FeedReferenceLayout.table;
    _sections = const [];
    _limitedGroups = false;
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

  String _groupLabel(GroupPB group, FieldPB? field, int index) {
    if (field == null) {
      return 'databaseFeed.referenceAnonymousGroup'.tr(args: ['${index + 1}']);
    }
    if (group.isDefault) return 'databaseFeed.referenceUngrouped'.tr();
    try {
      final options = switch (field.fieldType) {
        FieldType.SingleSelect => SingleSelectTypeOptionPB.fromBuffer(field.typeOptionData).options,
        FieldType.MultiSelect => MultiSelectTypeOptionPB.fromBuffer(field.typeOptionData).options,
        _ => null,
      };
      if (options != null) {
        for (final option in options) {
          if (option.id == group.groupId) {
            return String.fromCharCodes(option.name.runes.take(100));
          }
        }
      }
      if (field.fieldType == FieldType.Checkbox) {
        if (group.groupId.toLowerCase() == 'yes' ||
            group.groupId.toLowerCase() == 'true') {
          return 'databaseChart.checked'.tr();
        }
        if (group.groupId.toLowerCase() == 'no' ||
            group.groupId.toLowerCase() == 'false') {
          return 'databaseChart.unchecked'.tr();
        }
      }
      if (field.fieldType == FieldType.DateTime) {
        final parts = group.groupId.split('/');
        if (parts.length == 3) {
          final y = int.tryParse(parts[0]), m = int.tryParse(parts[1]), d = int.tryParse(parts[2]);
          if (y != null && m != null && d != null) {
            final date = DateTime(y, m, d);
            if (date.year == y && date.month == m && date.day == d) {
              return formatAppFlowyDate(context, date);
            }
          }
        }
      }
    } catch (_) {
      // Unknown or malformed grouping data receives an anonymous label.
    }
    return 'databaseFeed.referenceAnonymousGroup'.tr(args: ['${index + 1}']);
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
      var previewLayout = FeedReferenceLayout.table;
      final sections = <FeedReferenceSection>[];
      var limitedGroups = false;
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
        final computed = view.extra.isEmpty
            ? <String>{}
            : ComputedFieldMetadata.computedFieldIds(
                jsonDecode(view.extra),
              );
        final computedQueries = ComputedQueryMetadata.read(view.extra);
        final computedGrouping = ComputedGroupMetadata.read(view.extra);
        if (computedQueries.filters.isNotEmpty ||
            computedQueries.sorts.isNotEmpty ||
            computedGrouping.fieldId != null) {
          throw StateError(
            'Computed query or grouping is unsupported in a reference preview',
          );
        }
        final visibility = {
          for (final setting in settingsResult.getOrThrow())
            setting.fieldId: setting.visibility,
        };
        final fields = fieldsResult.getOrThrow().where((field) =>
          !computed.contains(field.id) &&
          visibility[field.id] == FieldVisibility.AlwaysShown &&
          _supports(field.fieldType)
        ,).toList();
        // Keep the primary field first, then the native field order.
        final selected = [
          ...fields.where((field) => field.isPrimary),
          ...fields.where((field) => !field.isPrimary),
        ].take(4).toList();
        columns.addAll(selected.map((field) =>
          String.fromCharCodes(field.name.runes.take(100)),),);
        final result = await backend.getReportRows();
        if (!current()) return;
        if (result.isFailure) throw StateError('rows unavailable');
        final rawRows = result.getOrThrow().items;
        var all = rawRows.toList();
        List<GroupPB> visibleGroups = const [];
        final dates = <String, int>{};
        String? calendarFieldId;
        String? groupingFieldId;
        bool? hideUngrouped;
        if (view.layout == ViewLayoutPB.Board) {
          final layoutResult = await backend.getLayoutSetting(DatabaseLayoutPB.Board);
          final groupResult = await backend.loadGroups();
          if (!current()) return;
          if (layoutResult.isFailure || groupResult.isFailure) {
            throw StateError('board unavailable');
          }
          final settings = layoutResult.getOrThrow();
          hideUngrouped = settings.hasBoard() && settings.board.hideUngroupedColumn;
          final groups = groupResult.getOrThrow().items;
          if (groups.any((group) => computed.contains(group.fieldId))) {
            throw StateError('A computed property cannot group this view');
          }
          final fieldById = {for (final field in fieldsResult.getOrThrow()) field.id: field};
          visibleGroups = groups.where((group) {
            final field = fieldById[group.fieldId];
            if (field == null) return false;
            return group.isDefault
              ? !hideUngrouped! && field.fieldType != FieldType.Checkbox
              : group.isVisible;
          }).toList();
          groupingFieldId = visibleGroups.isEmpty ? null : visibleGroups.first.fieldId;
          final visibleIds = <String>{};
          for (final group in visibleGroups) {
            visibleIds.addAll(group.rows.map((row) => row.id));
          }
          all = all.where((row) => visibleIds.contains(row.id)).toList();
          previewLayout = FeedReferenceLayout.board;
        } else if (view.layout == ViewLayoutPB.Calendar) {
          final settingsResult = await backend.getLayoutSetting(DatabaseLayoutPB.Calendar);
          if (!current()) return;
          if (settingsResult.isFailure) throw StateError('calendar settings unavailable');
          final settings = settingsResult.getOrThrow();
          if (settings.hasCalendar() &&
              visibility[settings.calendar.fieldId] == FieldVisibility.AlwaysShown &&
              !computed.contains(settings.calendar.fieldId)) {
            calendarFieldId = settings.calendar.fieldId;
            final eventResult = await DatabaseEventGetAllCalendarEvents(
              CalendarEventRequestPB(viewId: view.id),
            ).send();
            if (!current()) return;
            if (eventResult.isFailure) throw StateError('calendar unavailable');
            final allowedIds = all.map((row) => row.id).toSet();
            for (final event in eventResult.getOrThrow().items) {
              if (event.dateFieldId == calendarFieldId && event.hasTimestamp() &&
                  allowedIds.contains(event.rowMeta.id)) {
                dates[event.rowMeta.id] = event.timestamp.toInt();
              }
            }
            final order = {for (var i = 0; i < all.length; i++) all[i].id: i};
            all.sort((a, b) {
              final aDate = dates[a.id], bDate = dates[b.id];
              if (aDate == null && bDate != null) return 1;
              if (bDate == null && aDate != null) return -1;
              final comparison = aDate == null ? 0 : aDate.compareTo(bDate!);
              return comparison != 0 ? comparison : order[a.id]!.compareTo(order[b.id]!);
            });
            previewLayout = FeedReferenceLayout.agenda;
          }
        }
        total = all.length;
        final bounded = all.take(_maxRows).toList();
        final lastPage = bounded.isEmpty ? 0 : (bounded.length - 1) ~/ _pageSize;
        page = page.clamp(0, lastPage).toInt();
        final pageRows = bounded.skip(page * _pageSize).take(_pageSize).toList();
        final rowIndexes = {for (var i = 0; i < pageRows.length; i++) pageRows[i].id: i};
        if (previewLayout == FeedReferenceLayout.board) {
          for (var i = 0; i < visibleGroups.length; i++) {
            final group = visibleGroups[i];
            final indexes = group.rows.map((row) => rowIndexes[row.id])
              .whereType<int>().toSet().toList();
            if (indexes.isEmpty) continue;
            if (sections.length >= 24) { limitedGroups = true; break; }
            FieldPB? groupField;
            if (visibility[group.fieldId] == FieldVisibility.AlwaysShown &&
                !computed.contains(group.fieldId)) {
              for (final field in fieldsResult.getOrThrow()) {
                if (field.id == group.fieldId) { groupField = field; break; }
              }
            }
            sections.add(FeedReferenceSection(_groupLabel(group, groupField, i), indexes));
          }
        } else if (previewLayout == FeedReferenceLayout.agenda) {
          final byDay = <String, List<int>>{};
          for (var i = 0; i < pageRows.length; i++) {
            final timestamp = dates[pageRows[i].id];
            final label = timestamp == null ? 'databaseFeed.referenceUnscheduled'.tr() :
                formatAppFlowyDate(context, DateTime.fromMillisecondsSinceEpoch(timestamp * 1000));
            (byDay[label] ??= []).add(i);
          }
          for (final entry in byDay.entries) {
            sections.add(FeedReferenceSection(entry.key, entry.value));
          }
        }
        for (final row in pageRows) {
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
            freshVisibility[field.id] != FieldVisibility.AlwaysShown,) ||
            (calendarFieldId != null &&
              freshVisibility[calendarFieldId] != FieldVisibility.AlwaysShown) ||
            (groupingFieldId != null &&
              freshVisibility[groupingFieldId] != visibility[groupingFieldId])) {
          throw StateError('visibility changed');
        }
        if (previewLayout == FeedReferenceLayout.board) {
          final latest = await backend.getLayoutSetting(DatabaseLayoutPB.Board);
          final latestGroups = await backend.loadGroups();
          if (!current()) return;
          if (latest.isFailure || latestGroups.isFailure) throw StateError('board changed');
          final newSettings = latest.getOrThrow();
          if ((newSettings.hasBoard() && newSettings.board.hideUngroupedColumn) != hideUngrouped) {
            throw StateError('board settings changed');
          }
          // Verify membership/visibility for the page before showing cards.
          String signature(Iterable<GroupPB> groups) => jsonEncode([
            for (final g in groups)
              [g.groupId, g.fieldId, g.isVisible, g.isDefault,
                g.rows.where((row) => rowIndexes.containsKey(row.id)).map((row) => row.id).toList(),],
          ]);
          final latestAll = latestGroups.getOrThrow().items;
          final visibleGroupIds = visibleGroups.map((g) => g.groupId).toSet();
          if (signature(latestAll.where((g) => visibleGroupIds.contains(g.groupId))) !=
              signature(visibleGroups)) {
            throw StateError('groups changed');
          }
        } else if (calendarFieldId != null) {
          final latest = await backend.getLayoutSetting(DatabaseLayoutPB.Calendar);
          if (!current()) return;
          if (latest.isFailure || !latest.getOrThrow().hasCalendar() ||
              latest.getOrThrow().calendar.fieldId != calendarFieldId) {
            throw StateError('calendar settings changed');
          }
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
        _layout = previewLayout;
        _sections = sections;
        _limitedGroups = limitedGroups;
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
                    'databaseFeed.showReferencePreview').tr(),),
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
                  style: theme.textTheme.titleSmall,),
                if (_document != null) ...[
                  if (_document!.items.isEmpty)
                    Text('databaseFeed.childContentEmpty'.tr()),
                  FeedDocumentSnapshotPage(items: _document!.items
                    .skip(_page * _pageSize).take(_pageSize).toList(),),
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
                    ],),
                  if (_document!.truncated)
                    Text('databaseFeed.childContentLimit'.tr()),
                ],
                if (_columns.isNotEmpty && _rows.isNotEmpty &&
                    _layout != FeedReferenceLayout.table)
                  FeedReferenceLayoutPreview(layout: _layout, sections: _sections,
                    columns: _columns, rows: _rows, limited: _limitedGroups,),
                if (_columns.isNotEmpty && _rows.isNotEmpty &&
                    _layout == FeedReferenceLayout.table)
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: DataTable(
                      columnSpacing: 20,
                      columns: [
                        for (final column in _columns)
                          DataColumn(label: SizedBox(width: 132, child: Text(
                            column, maxLines: 1, overflow: TextOverflow.ellipsis,
                          ),),),
                      ],
                      rows: [
                        for (final row in _rows)
                          DataRow(cells: [
                            for (final value in row)
                              DataCell(SizedBox(width: 132, child: Text(
                                value, maxLines: 2, overflow: TextOverflow.ellipsis,
                              ),),),
                          ],),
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
