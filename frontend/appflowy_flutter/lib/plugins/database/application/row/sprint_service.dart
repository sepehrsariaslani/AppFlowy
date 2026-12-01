import 'dart:convert';

import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';

class SprintService {
  static SprintPlan decode(String raw) {
    final extra = raw.isEmpty ? <String,dynamic>{} : jsonDecode(raw);
    if (extra is! Map) throw const FormatException('Invalid view metadata');
    return SprintPlan.read(extra);
  }

  static Future<SprintPlan> load(String viewId) async {
    await SubItemService.checkRead(viewId);
    return decode((await ViewBackendService.getView(viewId)).getOrThrow().extra);
  }

  static Future<void> _checkField(String viewId,String fieldId) async {
    final fields = (await FieldBackendService.getFields(viewId:viewId)).getOrThrow();
    if (!fields.any((f)=>f.id==fieldId && f.fieldType==FieldType.Checkbox)) {
      throw StateError('Completion property is no longer a checkbox');
    }
  }

  static Future<void> _checkRow(String viewId,String rowId) async {
    final row = (await RowBackendService.getRow(viewId:viewId,rowId:rowId)).getOrThrow();
    if (row.id!=rowId) throw StateError('Row unavailable');
  }

  /// Use the actual checkbox cells; failed reads stay unknown rather than
  /// being misclassified as unfinished. Include assignments outside filters.
  static Future<Map<String,bool?>> completion(String viewId,SprintPlan plan,
      Iterable<String> ids) async {
    await SubItemService.checkRead(viewId);
    final field = plan.doneField;
    final rows = ids.toSet().toList();
    if (field==null) return {for(final id in rows) id:null};
    await _checkField(viewId,field);
    final result = <String,bool?>{};
    for (var i=0;i<rows.length;i+=12) {
      final entries = await Future.wait(rows.skip(i).take(12).map((id) async {
        try {
          await _checkRow(viewId,id);
          final cell = (await CellBackendService.getCell(viewId:viewId,
            cellContext:CellContext(rowId:id,fieldId:field))).getOrThrow();
          return MapEntry<String,bool?>(id,cell.data.isNotEmpty &&
              CheckboxCellDataPB.fromBuffer(cell.data).isChecked);
        } catch (_) {
          return MapEntry<String,bool?>(id,null);
        }
      }));
      result.addEntries(entries);
    }
    return result;
  }

  static Future<SprintPlan> _save(String viewId,SprintPlan expected,
      SprintPlan Function(SprintPlan) update,bool Function() valid) async {
    await SubItemService.checkWrite(viewId);
    if (!valid()) throw StateError('View changed');
    final result = await ViewBackendService.updateViewExtra(viewId:viewId,
      update:(extra) {
        if (!valid()) throw StateError('View changed');
        final current = SprintPlan.read(extra);
        if (current.fingerprint != expected.fingerprint) throw StateError('Sprint changed');
        update(current).write(extra);
      });
    return decode(result.getOrThrow().extra);
  }

  static Future<SprintPlan> create(String viewId,SprintPlan expected,Sprint draft,
    bool Function() valid) => _save(viewId,expected,(p)=>p.create(draft),valid);

  static Future<SprintPlan> edit(String viewId,SprintPlan expected,Sprint draft,
    bool Function() valid) => _save(viewId,expected,(p)=>p.edit(draft),valid);

  /// Writes the same checkbox property shown by the normal database editor.
  static Future<void> setDone(String viewId,SprintPlan expected,String row,
      bool done,bool Function() valid) async {
    await SubItemService.checkWrite(viewId);
    final field=expected.doneField;
    final id=expected.assignments[row];
    if (field==null || id==null || expected.find(id)?.phase==SprintPhase.closed) {
      throw StateError('Task is not editable');
    }
    await _checkField(viewId,field);
    await _checkRow(viewId,row);
    final fresh=await load(viewId);
    if (fresh.fingerprint!=expected.fingerprint || !valid()) {
      throw StateError('Sprint changed');
    }
    await SubItemService.checkWrite(viewId);
    if (!valid()) throw StateError('View changed');
    (await CellBackendService.updateCell(viewId:viewId,
      cellContext:CellContext(rowId:row,fieldId:field),
      data:done?'Yes':'No')).getOrThrow();
  }

  static Future<SprintPlan> start(String viewId,SprintPlan expected,String sprintId,
    bool Function() valid) => _save(viewId,expected,(p)=>p.start(sprintId),valid);

  static Future<SprintPlan> configure(String viewId,SprintPlan expected,String field,
    bool Function() valid) async {
    await SubItemService.checkWrite(viewId);
    await _checkField(viewId,field);
    return _save(viewId,expected,(p)=>p.configure(field),valid);
  }

  static Future<SprintPlan> assign(String viewId,SprintPlan expected,String row,
    String? sprintId,bool Function() valid) async {
    await SubItemService.checkWrite(viewId);
    // Moving to backlog only removes metadata. This also repairs a stale
    // assignment to a deleted row without deleting or changing any cell.
    if (sprintId != null) await _checkRow(viewId,row);
    return _save(viewId,expected,(p)=>p.assign(row,sprintId),valid);
  }

  static Future<SprintPlan> finishAndAdvance(String viewId,SprintPlan expected,String sprintId,
      Map<String,bool?> confirmed,Sprint nextDraft,String destination,Sprint futureDraft,
      bool Function() valid) async {
    await SubItemService.checkWrite(viewId);
    final fresh = await completion(viewId,expected,expected.rows(sprintId));
    if (fresh.length != confirmed.length ||
        fresh.entries.any((e)=>!confirmed.containsKey(e.key)||confirmed[e.key]!=e.value)) {
      throw StateError('Completion changed; confirm again');
    }
    return _save(viewId,expected,(p)=>p.finishAndAdvance(sprintId,fresh,
      nextDraft:nextDraft,unfinishedDestination:destination,futureDraft:futureDraft),valid);
  }

  static Future<SprintPlan> finish(String viewId,SprintPlan expected,String sprintId,
      Map<String,bool?> confirmed,String? rollover,bool Function() valid) async {
    await SubItemService.checkWrite(viewId);
    final fresh = await completion(viewId,expected,expected.rows(sprintId));
    if (fresh.length != confirmed.length ||
        fresh.entries.any((e)=>!confirmed.containsKey(e.key)||confirmed[e.key]!=e.value)) {
      throw StateError('Completion changed; confirm again');
    }
    return _save(viewId,expected,(p)=>p.finish(sprintId,fresh,rollover),valid);
  }
}
