import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';

class SubItemService {
  static Future<void> checkRead(String viewId) async {
    if (!await RustPageAccessLevelRepositoryImpl().canReadPage(viewId)) {
      throw StateError('View cannot be read');
    }
  }

  static Future<SubItemTree> load(String viewId) async {
    await checkRead(viewId);
    final view = (await ViewBackendService.getView(viewId)).getOrThrow();
    final extra = view.extra.isEmpty ? <String, dynamic>{} : jsonDecode(view.extra);
    if (extra is! Map) throw const FormatException('Invalid view metadata');
    return SubItemTree.read(extra);
  }

  static Future<void> checkWrite(String viewId) async {
    await checkRead(viewId);
    final view = (await ViewBackendService.getView(viewId)).getOrThrow();
    final access = (await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      viewId, failOnLookupError: true,
    )).getOrThrow();
    if (view.isLocked ||
        (access != ShareAccessLevel.fullAccess && access != ShareAccessLevel.readAndWrite)) {
      throw StateError('View is read-only');
    }
  }

  static Future<SubItemTree> setEnabled(String viewId, bool expected, bool enabled,
      bool Function() stillValid) async {
    await checkWrite(viewId);
    if (!stillValid()) throw StateError('View changed');
    final result = await ViewBackendService.updateViewExtra(viewId: viewId, update: (extra) {
      final current = SubItemTree.read(extra);
      if (!stillValid() || current.enabled != expected) throw StateError('Setting changed');
      current.setEnabled(enabled).write(extra);
    });
    return SubItemTree.read(jsonDecode(result.getOrThrow().extra) as Map);
  }

  static Future<void> _checkRow(String viewId, String id) async {
    if (id.isEmpty) throw ArgumentError('Empty row ID');
    final row = (await RowBackendService.getRow(viewId: viewId, rowId: id)).getOrThrow();
    if (row.id != id) throw StateError('Row no longer available');
  }

  static Future<SubItemTree> move({
    required String viewId,
    required String child,
    required String? parent,
    required String? expectedParent,
    required bool Function() stillValid,
  }) async {
    await checkWrite(viewId);
    await _checkRow(viewId, child);
    if (parent != null) await _checkRow(viewId, parent);
    await checkWrite(viewId);
    if (!stillValid()) throw StateError('View changed');
    final result = await ViewBackendService.updateViewExtra(
      viewId: viewId,
      update: (extra) {
        if (!stillValid()) throw StateError('View changed');
        final current = SubItemTree.read(extra);
        if (current.parents[child] != expectedParent) {
          throw StateError('Parent changed');
        }
        current.move(child, parent).write(extra);
      },
    );
    final view = result.getOrThrow();
    return SubItemTree.read(jsonDecode(view.extra) as Map);
  }

  /// Creation is deliberately separate from attachment. If metadata fails,
  /// the real newly created row remains available; never delete it on failure.
  static Future<RowMetaPB> createChildRow(String viewId, String parent, {
    required bool Function() stillValid,
  }) async {
    await checkWrite(viewId);
    await _checkRow(viewId, parent);
    if (!stillValid()) throw StateError('View changed');
    return (await RowBackendService.createRow(
      viewId: viewId, position: OrderObjectPositionTypePB.After,
      targetRowId: parent,
    )).getOrThrow();
  }
}
