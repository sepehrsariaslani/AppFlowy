import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/plugins/database/forms/presentation/create_standalone_form_dialog.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/database/database_view_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mobile_page_selector_sheet.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/base/selectable_svg_widget.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/undo_redo/notion_history.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

enum MobileDatabaseKind {
  table,
  board,
  calendar,
  list,
  gallery,
  timeline,
  feed,
  chart,
  dashboard,
  map,
  form;

  ViewLayoutPB get layout => switch (this) {
        board => ViewLayoutPB.Board,
        calendar => ViewLayoutPB.Calendar,
        _ => ViewLayoutPB.Grid,
      };

  String get label => switch (this) {
        table => 'notionUi.databaseTable'.tr(),
        board => LocaleKeys.board_menuName.tr(),
        calendar => LocaleKeys.calendar_menuName.tr(),
        list => 'databaseList.name'.tr(),
        gallery => 'databaseGallery.name'.tr(),
        timeline => 'databaseTimeline.name'.tr(),
        feed => 'databaseFeed.name'.tr(),
        chart => 'databaseChart.name'.tr(),
        dashboard => 'databaseDashboard.name'.tr(),
        map => 'databaseMap.name'.tr(),
        form => 'databaseForm.formViewName'.tr(),
      };

  String? get extra => switch (this) {
        list => listDatabaseViewExtra(),
        gallery => galleryDatabaseViewExtra(),
        timeline => timelineDatabaseViewExtra(),
        feed => feedDatabaseViewExtra(),
        chart => chartDatabaseViewExtra(),
        dashboard => dashboardDatabaseViewExtra(),
        map => mapDatabaseViewExtra(),
        form => standaloneFormViewExtra(),
        _ => null,
      };

  FlowySvgData get icon => switch (this) {
        board => FlowySvgs.slash_menu_icon_kanban_s,
        calendar => FlowySvgs.slash_menu_icon_calendar_s,
        _ => FlowySvgs.slash_menu_icon_grid_s,
      };
}

bool isDatabaseLayout(ViewLayoutPB layout) =>
    layout == ViewLayoutPB.Grid ||
    layout == ViewLayoutPB.Board ||
    layout == ViewLayoutPB.Calendar;

/// An insert request is anchored to the original top-level node. Never
/// insert into a table cell, nor into another page after an async create.
class MobileDatabaseInsertion {
  MobileDatabaseInsertion._(this.state, this.parentId, this.path, this.nodeId);
  final EditorState state;
  final String parentId;
  final Path path;
  final String nodeId;

  static MobileDatabaseInsertion? capture(
    EditorState state,
    Selection selection,
    String parentId,
  ) {
    if (state.isDisposed ||
        !state.editable ||
        parentId.isEmpty ||
        !selection.isCollapsed ||
        selection.end.path.length != 1) {
      return null;
    }
    final node = state.getNodeAtPath(selection.end.path);
    if (node == null || node.delta == null) return null;
    return MobileDatabaseInsertion._(
      state,
      parentId,
      List<int>.of(node.path),
      node.id,
    );
  }

  static MobileDatabaseInsertion? fromEditor(
      EditorState state, Selection selection,) {
    if (state.isDisposed) return null;
    final context = state.document.root.context;
    if (context == null || !context.mounted) return null;
    final document = context.read<DocumentBloc?>();
    if (document == null) return null;
    return capture(state, selection, document.documentId);
  }

  bool get isCurrent =>
      !state.isDisposed &&
      state.editable &&
      state.getNodeAtPath(path)?.id == nodeId;

  Transaction? buildTransaction(ViewPB view, {String? referenceParentId}) {
    if (!isCurrent || view.id.isEmpty || !isDatabaseLayout(view.layout)) {
      return null;
    }
    final node = state.getNodeAtPath(path)!;
    final empty = node.type == ParagraphBlockKeys.type &&
        node.delta?.isEmpty == true &&
        node.children.isEmpty;
    final slot = empty ? path : path.next;
    final type = switch (view.layout) {
      ViewLayoutPB.Grid => DatabaseBlockKeys.gridType,
      ViewLayoutPB.Board => DatabaseBlockKeys.boardType,
      ViewLayoutPB.Calendar => DatabaseBlockKeys.calendarType,
      _ => throw StateError('Unsupported layout'),
    };
    final block = Node(type: type, attributes: {
      DatabaseBlockKeys.parentID: referenceParentId ?? parentId,
      DatabaseBlockKeys.viewID: view.id,
    },);
    final transaction = state.transaction;
    // Keep an editable paragraph after the database, including at the end.
    transaction.insertNode(slot, block);
    if (empty) {
      transaction.afterSelection =
          Selection.collapsed(Position(path: slot.next));
    } else if (node.next == null) {
      transaction.insertNode(slot, paragraphNode());
      transaction.afterSelection =
          Selection.collapsed(Position(path: slot.next));
    } else {
      transaction.afterSelection = Selection.collapsed(Position(
        path: path,
        offset: node.delta?.length ?? 0,
      ),);
    }
    return transaction;
  }

  Future<bool> insert(ViewPB view, {String? referenceParentId}) async {
    final transaction =
        buildTransaction(view, referenceParentId: referenceParentId);
    if (transaction == null) return false;
    sealEditorHistory(state);
    await state.apply(transaction, skipHistoryDebounce: true);
    return true;
  }

  Future<void> create(MobileDatabaseKind kind) async {
    if (!isCurrent) return;
    if (kind == MobileDatabaseKind.form) {
      final context = state.document.root.context;
      if (context == null || !context.mounted) return;
      final created = await showDatabaseFeatureDialog<ViewPB>(
        context: context,
        builder: (_) => CreateStandaloneFormDialog(parentViewId: parentId, initialName: kind.label),
      );
      if (created != null && !await insert(created)) {
        _message('notionUi.databaseCreatedInSidebar'.tr());
      }
      return;
    }
    try {
      final result = await ViewBackendService.createView(
        layoutType: kind.layout,
        parentViewId: parentId,
        name: kind.label,
        extra: kind.extra,
      );
      final view = result.toNullable();
      if (view == null) {
        _message('notionUi.databaseCreateFailed'.tr());
      } else if (!await insert(view)) {
        // The created page still exists in the sidebar. Never delete it
        // automatically or write into a stale selection.
        _message('notionUi.databaseCreatedInSidebar'.tr());
      }
    } catch (_) {
      _message('notionUi.databaseCreateFailed'.tr());
    }
  }

  Future<void> link(BuildContext context) async {
    if (!isCurrent || !context.mounted) return;
    final source = await showPageSelectorSheet(
      context,
      currentViewId: parentId,
      filter: (view) => !view.isSpace && isDatabaseLayout(view.layout),
    );
    if (source == null || !isCurrent) return;
    try {
      final databaseId =
          (await DatabaseViewBackendService(viewId: source.id).getDatabaseId())
              .toNullable();
      if (databaseId == null || !isCurrent) {
        _message('notionUi.databaseCreateFailed'.tr());
        return;
      }
      final linked = (await ViewBackendService.createDatabaseLinkedView(
        parentViewId: source.id,
        databaseId: databaseId,
        layoutType: source.layout,
        name: source.nameOrDefault,
        extra: source.extra.isEmpty ? null : source.extra,
      ))
          .toNullable();
      if (linked == null) {
        _message('notionUi.databaseCreateFailed'.tr());
      } else if (!await insert(linked, referenceParentId: source.id)) {
        _message('notionUi.databaseCreatedInSidebar'.tr());
      }
    } catch (_) {
      _message('notionUi.databaseCreateFailed'.tr());
    }
  }

  void _message(String message) {
    if (state.isDisposed) return;
    final context = state.document.root.context;
    if (context != null && context.mounted) {
      ScaffoldMessenger.maybeOf(context)
          ?.showSnackBar(SnackBar(content: Text(message)));
    }
  }
}

List<SelectionMenuItem> mobileDatabaseSlashItems(String parentId) => [
      for (final kind in MobileDatabaseKind.values)
        SelectionMenuItem(
          getName: () => kind.label,
          keywords: ['database', 'دیتابیس', 'پایگاه داده', kind.name],
          icon: (_, selected, style) => SelectableSvgWidget(
            data: kind.icon,
            isSelected: selected,
            style: style,
          ),
          handler: (state, menu, _) async {
            final selection = state.selection;
            if (selection == null) return;
            final request =
                MobileDatabaseInsertion.capture(state, selection, parentId);
            menu.dismiss();
            await request?.create(kind);
          },
        ),
      SelectionMenuItem(
        getName: () => 'notionUi.linkDatabase'.tr(),
        keywords: ['linked database', 'دیتابیس', 'دیتابیس مرتبط'],
        icon: (_, selected, style) => SelectableSvgWidget(
          data: FlowySvgs.slash_menu_icon_grid_s,
          isSelected: selected,
          style: style,
        ),
        handler: (state, menu, _) async {
          final selection = state.selection;
          final context = state.document.root.context;
          if (selection == null || context == null || !context.mounted) return;
          final request =
              MobileDatabaseInsertion.capture(state, selection, parentId);
          menu.dismiss();
          await request?.link(context);
        },
      ),
    ];
