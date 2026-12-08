import 'dart:async';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_sub_item_include_menu.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart' as intl;

String subItemText(BuildContext c,String fa,String en)=>c.locale.languageCode=='fa'?fa:en;

/// The previous metadata format is preserved. The inline table is a projection
/// of the real row cache, not a second list of independent tasks.
class GridInlineSubItems extends StatefulWidget {
  const GridInlineSubItems({
    super.key,
    required this.viewId,
    required this.child,
    this.allowFlat = false,
  });
  final String viewId;
  final Widget child;
  final bool allowFlat;
  @override
  State<GridInlineSubItems> createState()=>_GridInlineSubItemsState();
}

class _GridInlineSubItemsState extends State<GridInlineSubItems>{
  late final _controller=InlineSubItemsController(widget.viewId);
  @override
  void initState(){super.initState();_controller.start();}
  @override
  void dispose(){_controller.dispose();super.dispose();}
  @override
  Widget build(BuildContext context) => InlineSubItemsScope(
    controller: _controller,
    allowFlat: widget.allowFlat,
    child: widget.child,
  );
}

class InlineSubItemsScope extends InheritedNotifier<InlineSubItemsController>{
  const InlineSubItemsScope({
    super.key,
    required InlineSubItemsController controller,
    required super.child,
    this.allowFlat = false,
  }) : super(notifier: controller);

  final bool allowFlat;

  static InlineSubItemsScope? watch(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<InlineSubItemsScope>();

  static InlineSubItemsController? of(BuildContext context) =>
      watch(context)?.notifier;

  bool get isFlat => allowFlat && notifier?.hasHierarchy == true &&
      notifier?.flatRequested == true;
  SubItemInclude get include =>
      isFlat ? notifier!.include : SubItemInclude.all;

  List<SubItemEntry> project(Iterable<String> ids) =>
      notifier!.project(ids, flat: isFlat, include: include);

  @override
  bool updateShouldNotify(InlineSubItemsScope oldWidget) =>
      allowFlat != oldWidget.allowFlat || super.updateShouldNotify(oldWidget);
}

class InlineSubItemsController extends ChangeNotifier{
  InlineSubItemsController(this.viewId);
  final String viewId;
  late final ViewListener _listener=ViewListener(viewId:viewId);
  SubItemTree? _tree;
  final Set<String> _collapsed={};
  bool _flatRequested = false;
  bool get flatRequested => _flatRequested;
  SubItemInclude _include = SubItemInclude.all;
  SubItemInclude get include => _include;
  bool _disposed=false;
  bool busy=false;
  int _revision=0;
  GridState? _projectedState;
  Map<String,SubItemEntry> _entries={};
  void _invalidateProjection(){_projectedState=null;_entries={};}
  SubItemEntry? entry(GridState state,String id){
    if(!identical(_projectedState,state)){
      _projectedState=state;
      _entries={for(final item in project(state.rowInfos.map((r)=>r.rowId)))item.id:item};
    }
    return _entries[id];
  }
  String? parentOf(String id)=>_tree?.parents[id];
  bool canMove(String child,String parent)=>ready&&(_tree?.canMove(child,parent)??false)&&parentOf(child)!=parent;
  bool get ready=>_tree?.enabled==true;
  bool get hasHierarchy=>ready&&(_tree?.parents.isNotEmpty??false);

  void start(){
    _listener.start(onViewUpdated:(view){
      if(_disposed||view.id!=viewId)return;
      ++_revision;
      try{
        final extra=view.extra.isEmpty?<String,dynamic>{}:jsonDecode(view.extra);
        _tree=SubItemTree.read(extra as Map);
      }catch(_){_tree=null;}
      _invalidateProjection();
      notifyListeners();
    },);
    unawaited(_load());
  }
  Future<void> _load() async{
    final revision=++_revision;
    try{
      final tree=await SubItemService.load(viewId);
      if(!_disposed&&revision==_revision){_tree=tree;_invalidateProjection();notifyListeners();}
    }catch(_){}
  }
  List<SubItemEntry> project(
    Iterable<String> ids, {
    bool flat = false,
    SubItemInclude include = SubItemInclude.all,
  }) =>
      (_tree ?? SubItemTree.empty())
          .project(ids, _collapsed, flat: flat, include: include);

  void setInclude(
    SubItemInclude value,
    Iterable<String> ids,
    GridRowSelectionController? selection,
  ) {
    if (_disposed || !hasHierarchy || !flatRequested || _include == value) return;
    _include = value;
    selection?.retainRows(
      project(ids, flat: true, include: _include).map((entry) => entry.id).toSet(),
    );
    notifyListeners();
  }

  void toggleFlat(Iterable<String> ids, GridRowSelectionController? selection) {
    if (_disposed || !hasHierarchy) return;
    _flatRequested = !_flatRequested;
    selection?.retainRows(
      project(ids, flat: _flatRequested, include: _include).map((entry) => entry.id).toSet(),
    );
    notifyListeners();
  }
  Set<String> visibleBranches(Iterable<String> ids) =>
      _tree?.visibleBranches(ids) ?? const <String>{};

  void setVisibleBranchesCollapsed(
    Iterable<String> ids,
    GridRowSelectionController? selection, {
    required bool collapse,
  }) {
    if (_disposed || !hasHierarchy || flatRequested) {
      return;
    }
    final branches = visibleBranches(ids);
    if (branches.isEmpty) {
      return;
    }
    if (collapse) {
      _collapsed.addAll(branches);
    } else {
      _collapsed.removeAll(branches);
    }
    _invalidateProjection();
    selection?.retainRows(project(ids).map((entry) => entry.id).toSet());
    notifyListeners();
  }

  bool collapsed(String id)=>_collapsed.contains(id);
  void toggle(String id,Iterable<String> ids,GridRowSelectionController? selection){
    if(!_collapsed.add(id))_collapsed.remove(id);
    _invalidateProjection();
    selection?.retainRows(project(ids).map((entry)=>entry.id).toSet());
    notifyListeners();
  }

  Future<void> createChild(String parent,bool Function() valid) async{
    if(_disposed||busy||!ready)return;
    busy=true;notifyListeners();
    try{
      final child=await SubItemService.createChildRow(viewId,parent,
        stillValid:()=>!_disposed&&valid(),);
      final updated=await SubItemService.move(viewId:viewId,child:child.id,
        parent:parent,expectedParent:null,stillValid:()=>!_disposed&&valid(),);
      if(!_disposed){
        _tree=updated;
        _collapsed.remove(parent);
        _invalidateProjection();
        notifyListeners();
      }
    }finally{
      if(!_disposed){busy=false;notifyListeners();}
    }
  }

  Future<void> move(String child,String? parent,String? expectedParent,bool Function() valid) async{
    if(_disposed||busy||!ready||parentOf(child)!=expectedParent)return;
    busy=true;notifyListeners();
    try{
      final updated=await SubItemService.move(viewId:viewId,child:child,parent:parent,
        expectedParent:expectedParent,stillValid:()=>!_disposed&&ready&&valid(),);
      if(!_disposed){
        _tree=updated;
        if(parent!=null)_collapsed.remove(parent);
        _invalidateProjection();notifyListeners();
      }
    }finally{if(!_disposed){busy=false;notifyListeners();}}
  }

  @override
  void dispose(){_disposed=true;++_revision;unawaited(_listener.stop());super.dispose();}
}

class GridSubItemDisplayButton extends StatelessWidget {
  const GridSubItemDisplayButton({super.key});

  @override
  Widget build(BuildContext context) {
    final scope = InlineSubItemsScope.watch(context);
    final controller = scope?.notifier;
    if (scope == null || !scope.allowFlat || controller == null || !controller.hasHierarchy) {
      return const SizedBox.shrink();
    }
    final bloc = context.watch<GridBloc>();
    final selection = GridRowSelectionScope.maybeOf(context);
    return Padding(
      padding: const EdgeInsetsDirectional.only(start: 8, end: 8),
      child: Wrap(
        spacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          Semantics(
            toggled: scope.isFlat,
            child: TextButton(
              onPressed: () {
                if (context.read<PageAccessLevelBloc?>()?.state.isEditable != true ||
                    bloc.isClosed) {
                  return;
                }
                controller.toggleFlat(bloc.state.rowInfos.map((row) => row.rowId), selection);
              },
              child: Text('grid.flatSubItems'.tr()),
            ),
          ),
          if (!scope.isFlat)
            ValueListenableBuilder<int>(
              valueListenable: bloc.databaseController.computedGroupsRevision,
              builder: (context, _, __) {
                if (bloc.databaseController.hasComputedGrouping) {
                  return const SizedBox.shrink();
                }
                final branches = controller.visibleBranches(
                  bloc.state.rowInfos.map((row) => row.rowId),
                );
                if (branches.isEmpty) {
                  return const SizedBox.shrink();
                }
                void change(bool collapse) {
                  if (bloc.isClosed || bloc.databaseController.hasComputedGrouping ||
                      context.read<PageAccessLevelBloc?>()?.state.isEditable != true) {
                    return;
                  }
                  controller.setVisibleBranchesCollapsed(
                    bloc.state.rowInfos.map((row) => row.rowId), selection, collapse: collapse,
                  );
                }
                return GridSubItemBranchButtons(
                  expandLabel: 'grid.subItemBranches.expand'.tr(),
                  collapseLabel: 'grid.subItemBranches.collapse'.tr(),
                  canExpand: branches.any(controller.collapsed),
                  canCollapse: branches.any((id) => !controller.collapsed(id)),
                  onChanged: change,
                );
              },
            ),
          if (scope.isFlat)
            GridSubItemIncludeMenu(
              label: 'grid.subItemInclude.label'.tr(),
              labels: {
                SubItemInclude.all: 'grid.subItemInclude.all'.tr(),
                SubItemInclude.parents: 'grid.subItemInclude.parents'.tr(),
                SubItemInclude.children: 'grid.subItemInclude.children'.tr(),
              },
              value: scope.include,
              onChanged: (value) {
                if (context.read<PageAccessLevelBloc?>()?.state.isEditable != true ||
                    bloc.isClosed) {
                  return;
                }
                controller.setInclude(value, bloc.state.rowInfos.map((row) => row.rowId), selection);
              },
            ),
        ],
      ),
    );
  }
}

class InlineSubItemCount extends InheritedWidget {
  const InlineSubItemCount({super.key, required this.count, required super.child});
  final int count;

  static int? of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<InlineSubItemCount>()?.count;

  @override
  bool updateShouldNotify(InlineSubItemCount oldWidget) => count != oldWidget.count;
}

/// Placed inside the primary/title cell, so indentation never moves other
/// columns or changes their widths.
class InlineSubItemLeading extends StatelessWidget{
  const InlineSubItemLeading({super.key,required this.rowId});
  final String rowId;
  @override
  Widget build(BuildContext context){
    final scope = InlineSubItemsScope.watch(context);
    final controller = scope?.notifier;
    if (scope?.include == SubItemInclude.parents) {
      final count = InlineSubItemCount.of(context) ?? 0;
      if (count == 0) return const SizedBox.shrink();
      final displayCount = intl.NumberFormat.decimalPattern(context.locale.toLanguageTag()).format(count);
      return Padding(
        padding: const EdgeInsetsDirectional.only(end: 5),
        child: Semantics(
          label: 'grid.subItemInclude.count'.tr(namedArgs: {'count': displayCount}),
          excludeSemantics: true,
          child: Text(displayCount, style: Theme.of(context).textTheme.labelSmall),
        ),
      );
    }
    if (controller == null || !controller.ready || scope?.isFlat == true) {
      return const SizedBox.shrink();
    }
    final state=context.watch<GridBloc>().state;
    final ids=state.rowInfos.map((r)=>r.rowId);
    final entry=controller.entry(state,rowId);
    if(entry==null)return const SizedBox.shrink();
    final selection=GridRowSelectionScope.maybeOf(context);
    final closed=controller.collapsed(rowId);
    final rtl=Directionality.of(context)==TextDirection.rtl;
    return Padding(
      padding:EdgeInsetsDirectional.only(start:(entry.depth.clamp(0,5)*12).toDouble()),
      child:SizedBox(width:22,child:entry.childCount==0?null:
        IconButton(
          tooltip:subItemText(context,closed?'نمایش زیرمجموعه‌ها':'جمع کردن زیرمجموعه‌ها',
            closed?'Expand sub-items':'Collapse sub-items',),
          padding:EdgeInsets.zero,
          constraints:const BoxConstraints.tightFor(width:22,height:32),
          iconSize:16,
          icon:Icon(closed?(rtl?Icons.chevron_left:Icons.chevron_right):Icons.expand_more),
          onPressed:()=>controller.toggle(rowId,ids,selection),
        ),),
    );
  }
}

class InlineAddSubItem extends StatelessWidget{
  const InlineAddSubItem({super.key,required this.rowId});
  final String rowId;
  @override
  Widget build(BuildContext context){
    final controller=InlineSubItemsScope.of(context);
    final editable=context.watch<PageAccessLevelBloc?>()?.state.isEditable??false;
    if(controller==null||!controller.ready||!editable)return const SizedBox.shrink();
    final bloc=context.read<GridBloc>();
    return IconButton(
      tooltip:subItemText(context,'افزودن زیرمجموعه','Add sub-item'),
      padding:EdgeInsets.zero,
      constraints:const BoxConstraints.tightFor(width:22,height:28),
      iconSize:15,
      icon:const Icon(Icons.add),
      onPressed:controller.busy?null:()async{
        try{
          await controller.createChild(rowId,()=>!bloc.isClosed&&
            bloc.state.rowInfos.any((r)=>r.rowId==rowId),);
        }catch(_){
          if (context.mounted) {
            ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
              content:Text(subItemText(context,
                'اتصال زیرمجموعه تأیید نشد؛ ردیف جدید در صورت ایجاد حفظ می‌شود.',
                'Sub-item attachment was not confirmed; any created row is retained.',),),),);
          }
        }
      },
    );
  }
}

Future<void> performInlineSubItemAction(BuildContext context,
    InlineSubItemsController controller, GridBloc bloc, String rowId, String action,) async {
  bool valid()=>context.mounted&&!bloc.isClosed&&controller.ready&&
    bloc.state.rowInfos.any((r)=>r.rowId==rowId);
  if(!valid()||controller.busy)return;
  final expected=controller.parentOf(rowId);
  try{
    if(action=='create'){
      await controller.createChild(rowId,valid);
    }else if(action=='detach'){
      await controller.move(rowId,null,expected,valid);
    }else if(action=='move'){
      final candidates=bloc.state.rowInfos.map((r)=>r.rowId)
        .where((id)=>controller.canMove(rowId,id)).toList();
      final parent=await showDatabaseFeatureDialog<String>(context:context,
        builder:(_)=>_InlineParentPicker(bloc:bloc,ids:candidates),);
      if(parent==null||!valid()||!controller.canMove(rowId,parent))return;
      await controller.move(rowId,parent,expected,()=>valid()&&
        bloc.state.rowInfos.any((r)=>r.rowId==parent),);
    }
  }catch(_){
    if (context.mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
        content:Text(subItemText(context,'تغییر زیرمجموعه تأیید نشد','Sub-item change was not confirmed')),),);
    }
  }
}

class _InlineParentPicker extends StatefulWidget{
  const _InlineParentPicker({required this.bloc,required this.ids});
  final GridBloc bloc;
  final List<String> ids;
  @override
  State<_InlineParentPicker> createState()=>_InlineParentPickerState();
}
class _InlineParentPickerState extends State<_InlineParentPicker>{
  final _titles=<String,String>{};
  String _query='';
  bool _loading=true;
  bool _protectsTitle(FieldInfo field) =>
      field.fieldType == FieldType.RichText &&
      widget.bloc.databaseController.shouldProtectRichTextField(field.id);
  bool get _protectPrimaryTitle {
    final primary=widget.bloc.state.fields.where((f)=>f.isPrimary).firstOrNull;
    return primary != null && _protectsTitle(primary);
  }
  String _fallbackTitle(String id)=>
    '${subItemText(context,'بدون عنوان','Untitled')} · ${id.length>8?id.substring(0,8):id}';
  @override
  void initState(){super.initState();_load();}
  Future<void> _load()async{
    try{
      await SubItemService.checkRead(widget.bloc.viewId);
      final primary=widget.bloc.state.fields.where((f)=>f.isPrimary).firstOrNull;
      if(primary==null)return;
      if(_protectsTitle(primary)){
        if(mounted)setState(()=>_loading=false);
        return;
      }
      for(var i=0;i<widget.ids.length;i+=12){
        if(!mounted||widget.bloc.isClosed)return;
        final results=await Future.wait(widget.ids.skip(i).take(12).map((id)async{
          try{
            final cell=(await CellBackendService.getCell(viewId:widget.bloc.viewId,
              cellContext:CellContext(rowId:id,fieldId:primary.id),)).getOrThrow();
            return MapEntry(id,utf8.decode(cell.data,allowMalformed:true));
          }catch(_){return MapEntry(id,'');}
        }),);
        if(!mounted)return;
        if(_protectsTitle(primary)){
          setState(()=>_titles.clear());
          return;
        }
        setState(()=>_titles.addEntries(results));
      }
    }catch(_){}finally{if(mounted)setState(()=>_loading=false);}
  }
  String _title(String id) =>
      !_protectPrimaryTitle && _titles[id]?.trim().isNotEmpty == true
          ? _titles[id]!
          : _fallbackTitle(id);
  @override
  Widget build(BuildContext context){
    return ValueListenableBuilder<int>(
      valueListenable:widget.bloc.databaseController.computedFieldsRevision,
      builder:(context,_,__)=>_buildPicker(context),
    );
  }
  Widget _buildPicker(BuildContext context){
    final ids=widget.ids.where((id)=>PersianSearch.compact(_query).isEmpty||
      PersianSearch.matches(_title(id),_query),).toList();
    return AlertDialog(title:Text(subItemText(context,'انتخاب والد','Select parent')),
      content:SizedBox(width:400,height:320,child:Column(children:[
        TextField(autofocus:true,onChanged:(value)=>setState(()=>_query=value),
          decoration:InputDecoration(prefixIcon:const Icon(Icons.search),
            hintText:subItemText(context,'جست‌وجوی ردیف','Search rows'),),),
        if(_loading)const LinearProgressIndicator(minHeight:2),
        Expanded(child:ListView.builder(itemCount:ids.length,itemBuilder:(context,index){
          final id=ids[index];
          return ListTile(dense:true,title:Text(_title(id)),onTap:()=>Navigator.pop(context,id));
        },),),
      ],),),
      actions:[TextButton(onPressed:()=>Navigator.pop(context),
        child:Text(subItemText(context,'انصراف','Cancel')),),],);
  }
}
