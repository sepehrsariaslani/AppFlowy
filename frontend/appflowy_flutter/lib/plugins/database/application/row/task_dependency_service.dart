import 'dart:convert';

import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_service.dart';
import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_result/appflowy_result.dart';

class TaskDependencyService {
  static TaskDependencyGraph decode(String raw) {
    final extra = raw.isEmpty ? <String, dynamic>{} : jsonDecode(raw);
    if (extra is! Map) throw const FormatException('Invalid view metadata');
    return TaskDependencyGraph.read(extra);
  }

  static Future<TaskDependencyGraph> load(String viewId) async {
    await SubItemService.checkRead(viewId);
    final view = (await ViewBackendService.getView(viewId)).getOrThrow();
    return decode(view.extra);
  }

  static Future<TaskDependencyGraph> setEnabled(String viewId, bool expected, bool enabled,
      bool Function() stillValid) async {
    await SubItemService.checkWrite(viewId);
    if (!stillValid()) throw StateError('View changed');
    final result = await ViewBackendService.updateViewExtra(viewId: viewId, update: (extra) {
      final current = TaskDependencyGraph.read(extra);
      if (!stillValid() || current.enabled != expected) throw StateError('Setting changed');
      current.setEnabled(enabled).write(extra);
    });
    return decode(result.getOrThrow().extra);
  }

  static Future<TaskDependencyGraph> change({
    required String viewId,
    required String task,
    required String prerequisite,
    required bool add,
    required bool Function() stillValid,
  }) async {
    if (task.isEmpty || prerequisite.isEmpty || task == prerequisite) {
      throw ArgumentError('Invalid dependency endpoints');
    }
    await SubItemService.checkWrite(viewId);
    final row = (await RowBackendService.getRow(viewId: viewId, rowId: task)).getOrThrow();
    if (row.id != task) throw StateError('Task is unavailable');
    // Removal may repair a stale edge to a deleted prerequisite.
    if (add) {
      final parent = (await RowBackendService.getRow(viewId: viewId, rowId: prerequisite)).getOrThrow();
      if (parent.id != prerequisite) throw StateError('Prerequisite is unavailable');
    }
    await SubItemService.checkWrite(viewId);
    if (!stillValid()) throw StateError('View changed');
    final result = await ViewBackendService.updateViewExtra(
      viewId: viewId,
      update: (extra) {
        if (!stillValid()) throw StateError('View changed');
        final graph = TaskDependencyGraph.read(extra);
        if (!graph.enabled) throw StateError('Dependencies are disabled');
        if (graph.has(task, prerequisite) == add) {
          throw StateError('Dependency already changed');
        }
        graph.change(task, prerequisite, add: add).write(extra);
      },
    );
    return decode(result.getOrThrow().extra);
  }
}
