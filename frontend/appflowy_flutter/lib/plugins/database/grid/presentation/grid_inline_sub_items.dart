import 'dart:async';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

String subItemText(BuildContext c,String fa,String en)=>c.locale.languageCode=='fa'?fa:en;

/// The previous metadata format is preserved. The inline table is a projection
/// of the real row cache, not a second list of independent tasks.
class GridInlineSubItems extends StatefulWidget {
  const GridInlineSubItems({super.key,required this.viewId,required this.child});
  final String viewId;
  final Widget child;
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
  Widget build(BuildContext context)=>InlineSubItemsScope(controller:_controller,child:widget.child);
}

class InlineSubItemsScope extends InheritedNotifier<InlineSubItemsController>{
  const InlineSubItemsScope({super.key,required InlineSubItemsController controller,required super.child})
    :super(notifier:controller);
  static InlineSubItemsController? of(BuildContext context)=>
    context.dependOnInheritedWidgetOfExactType<InlineSubItemsScope>()?.notifier;
}

class InlineSubItemsController extends ChangeNotifier{
  InlineSubItemsController(this.viewId);
  final String viewId;
  late final ViewListener _listener=ViewListener(viewId:viewId);
  SubItemTree? _tree;
  final Set<String> _collapsed={};
  bool _disposed=false;
  bool busy=false;
  int _revision=0;
  bool get ready=>_tree!=null;
  bool get hasHierarchy=>_tree?.parents.isNotEmpty??false;

  void start(){
    _listener.start(onViewUpdated:(view){
      if(_disposed||view.id!=viewId)return;
      ++_revision;
      try{
        final extra=view.extra.isEmpty?<String,dynamic>{}:jsonDecode(view.extra);
        _tree=SubItemTree.read(extra as Map);
      }catch(_){_tree=null;}
      notifyListeners();
    });
    unawaited(_load());
  }
  Future<void> _load() async{
    final revision=++_revision;
    try{
      final tree=await SubItemService.load(viewId);
      if(!_disposed&&revision==_revision){_tree=tree;notifyListeners();}
    }catch(_){}
  }
  List<SubItemEntry> project(Iterable<String> ids)=>
    (_tree??SubItemTree.empty()).project(ids,_collapsed);
  bool collapsed(String id)=>_collapsed.contains(id);
  void toggle(String id,Iterable<String> ids,GridRowSelectionController? selection){
    if(!_collapsed.add(id))_collapsed.remove(id);
    selection?.retainRows(project(ids).map((entry)=>entry.id).toSet());
    notifyListeners();
  }

  Future<void> createChild(String parent,bool Function() valid) async{
    if(_disposed||busy||_tree==null)return;
    busy=true;notifyListeners();
    try{
      final child=await SubItemService.createChildRow(viewId,parent,
        stillValid:()=>!_disposed&&valid());
      final updated=await SubItemService.move(viewId:viewId,child:child.id,
        parent:parent,expectedParent:null,stillValid:()=>!_disposed&&valid());
      if(!_disposed){
        _tree=updated;
        _collapsed.remove(parent);
        notifyListeners();
      }
    }finally{
      if(!_disposed){busy=false;notifyListeners();}
    }
  }

  @override
  void dispose(){_disposed=true;++_revision;unawaited(_listener.stop());super.dispose();}
}

/// Placed inside the primary/title cell, so indentation never moves other
/// columns or changes their widths.
class InlineSubItemLeading extends StatelessWidget{
  const InlineSubItemLeading({super.key,required this.rowId});
  final String rowId;
  @override
  Widget build(BuildContext context){
    final controller=InlineSubItemsScope.of(context);
    if(controller==null||!controller.ready||!controller.hasHierarchy)return const SizedBox.shrink();
    final ids=context.watch<GridBloc>().state.rowInfos.map((r)=>r.rowId).toList();
    final entries=controller.project(ids);
    SubItemEntry? entry;
    for(final item in entries){if(item.id==rowId){entry=item;break;}}
    if(entry==null)return const SizedBox.shrink();
    final selection=GridRowSelectionScope.maybeOf(context);
    final closed=controller.collapsed(rowId);
    final rtl=Directionality.of(context)==TextDirection.rtl;
    return Padding(
      padding:EdgeInsetsDirectional.only(start:(entry.depth.clamp(0,5)*12).toDouble()),
      child:SizedBox(width:22,child:entry.childCount==0?null:
        IconButton(
          tooltip:subItemText(context,closed?'نمایش زیرمجموعه‌ها':'جمع کردن زیرمجموعه‌ها',
            closed?'Expand sub-items':'Collapse sub-items'),
          padding:EdgeInsets.zero,
          constraints:const BoxConstraints.tightFor(width:22,height:32),
          iconSize:16,
          icon:Icon(closed?(rtl?Icons.chevron_left:Icons.chevron_right):Icons.expand_more),
          onPressed:()=>controller.toggle(rowId,ids,selection),
        )),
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
            bloc.state.rowInfos.any((r)=>r.rowId==rowId));
        }catch(_){
          if(context.mounted)ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
            content:Text(subItemText(context,
              'اتصال زیرمجموعه تأیید نشد؛ ردیف جدید در صورت ایجاد حفظ می‌شود.',
              'Sub-item attachment was not confirmed; any created row is retained.'))));
        }
      },
    );
  }
}
