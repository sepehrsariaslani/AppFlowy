import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_service.dart';
import 'package:appflowy/plugins/database/application/row/subgroup_model.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/field_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';

class SubgroupService {
  static Future<SubgroupSettings> load(String viewId) async {
    await SubItemService.checkRead(viewId);
    return SubgroupSettings.fromExtra((await ViewBackendService.getView(viewId)).getOrThrow().extra);
  }

  static Future<SubgroupSettings> save({
    required String viewId,
    required SubgroupSettings expected,
    required SubgroupSettings next,
    required bool Function() stillValid,
  }) async {
    await SubItemService.checkWrite(viewId);
    if (next.fieldId != null) {
      final fields=(await FieldBackendService.getFields(viewId:viewId)).getOrThrow();
      if(!fields.any((f)=>f.id==next.fieldId && SubgroupModel.supports(f.fieldType))) {
        throw StateError('Subgroup property unavailable');
      }
    }
    if(!stillValid()) throw StateError('View or primary group changed');
    final result=await ViewBackendService.updateViewExtra(viewId:viewId,update:(extra){
      if(!stillValid() || !SubgroupSettings.read(extra).same(expected)) {
        throw StateError('Subgroup configuration changed');
      }
      next.write(extra);
    });
    return SubgroupSettings.fromExtra(result.getOrThrow().extra);
  }

  static Future<Map<String,Set<String>>> readRows({
    required String viewId,
    required FieldPB field,
    required Iterable<String> ids,
    required bool Function() stillValid,
  }) async {
    await SubItemService.checkRead(viewId);
    final rows=ids.toSet().toList();
    final result=<String,Set<String>>{};
    for(var i=0;i<rows.length;i+=12) {
      if(!stillValid()) return result;
      final entries=await Future.wait(rows.skip(i).take(12).map((id) async {
        try {
          final cell=(await CellBackendService.getCell(viewId:viewId,
            cellContext:CellContext(rowId:id,fieldId:field.id))).getOrThrow();
          return MapEntry(id,SubgroupModel.decode(field,cell.data));
        } catch (_) {
          return MapEntry(id,<String>{SubgroupModel.unknown});
        }
      }));
      result.addEntries(entries);
    }
    return result;
  }
}
