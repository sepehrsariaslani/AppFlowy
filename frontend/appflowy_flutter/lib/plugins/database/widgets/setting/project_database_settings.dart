import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_service.dart';
import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:appflowy/plugins/database/application/row/task_dependency_service.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_sub_items.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_task_dependencies.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_sprints.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

String _label(BuildContext c,String fa,String en)=>c.locale.languageCode=='fa'?fa:en;

/// Entry point in the actual database settings menu; no extra per-view toolbar.
class ProjectDatabaseSettings extends StatefulWidget{
  const ProjectDatabaseSettings({super.key,required this.controller});
  final DatabaseController controller;
  @override
  State<ProjectDatabaseSettings> createState()=>_ProjectDatabaseSettingsState();
}
class _ProjectDatabaseSettingsState extends State<ProjectDatabaseSettings>{
  SubItemTree? _tree;
  TaskDependencyGraph? _dependencies;
  bool _editable=false;
  bool _busy=false;
  bool _error=false;
  bool get _valid=>mounted&&!widget.controller.isDisposed;
  @override
  void initState(){super.initState();_load();}
  Future<void> _load() async{
    if(!_valid||_busy)return;
    setState((){_busy=true;_error=false;});
    try{
      final tree=await SubItemService.load(widget.controller.viewId);
      final dependencies=await TaskDependencyService.load(widget.controller.viewId);
      final editable=await canWriteView(widget.controller.viewId);
      if(_valid)setState((){_tree=tree;_dependencies=dependencies;_editable=editable;});
    }catch(_){if(_valid)setState(()=>_error=true);}
    finally{if(_valid)setState(()=>_busy=false);}
  }
  Future<void> _toggle(bool enabled)async{
    final before=_tree;
    if(!_valid||_busy||before==null||!_editable)return;
    setState((){_busy=true;_error=false;});
    try{
      final tree=await SubItemService.setEnabled(widget.controller.viewId,before.enabled,
        enabled,()=>_valid,);
      if(_valid)setState(()=>_tree=tree);
    }catch(_){if(_valid)setState(()=>_error=true);}
    finally{if(_valid)setState(()=>_busy=false);}
  }
  Future<void> _toggleDependencies(bool enabled)async{
    final before=_dependencies;
    if(!_valid||_busy||before==null||!_editable)return;
    setState((){_busy=true;_error=false;});
    try{
      final graph=await TaskDependencyService.setEnabled(widget.controller.viewId,before.enabled,
        enabled,()=>_valid,);
      if(_valid)setState(()=>_dependencies=graph);
    }catch(_){if(_valid)setState(()=>_error=true);}
    finally{if(_valid)setState(()=>_busy=false);}
  }
  Future<void> _manageSubItems()async{
    final navigation=context.read<ActionNavigationBloc?>();
    final row=await showSubItemsManager(context,widget.controller,_editable);
    if(_valid&&row!=null&&navigation!=null&&!navigation.isClosed){
      navigation.add(ActionNavigationEvent.performAction(action:NavigationAction(
        type:ActionType.openRow,objectId:widget.controller.viewId,
        arguments:{ActionArgumentKeys.rowId:row},),),);
    }
    if(_valid)await _load();
  }
  @override
  Widget build(BuildContext context) => Theme(
    data: databaseFeatureTheme(context),
    child: Builder(builder: _buildSettings),
  );

  Widget _buildSettings(BuildContext context){
    final tree=_tree;
    return SizedBox(width:280,child:SingleChildScrollView(child:Padding(
      padding:const EdgeInsets.all(8),child:Column(mainAxisSize:MainAxisSize.min,
        crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Text(_label(context,'تنظیمات بیشتر','More settings'),
          style:Theme.of(context).textTheme.labelLarge,),
        if(_busy)const LinearProgressIndicator(minHeight:2),
        if(_error)TextButton(onPressed:_busy?null:_load,
          child:Text(_label(context,'خطا؛ تلاش مجدد','Error; retry')),),
        SwitchListTile(contentPadding:EdgeInsets.zero,
          title:Text(_label(context,'زیرمجموعه‌ها','Sub-items')),
          subtitle:Text(_label(context,'نمایش تودرتوی ردیف‌ها در جدول','Nest rows in the table')),
          value:tree?.enabled??false,
          onChanged:_editable&&!_busy&&tree!=null?_toggle:null,),
        if(tree?.enabled==true)
          ListTile(dense:true,contentPadding:EdgeInsets.zero,
            leading:const Icon(Icons.account_tree_outlined,size:18),
            title:Text(_label(context,'مدیریت روابط والد و فرزند','Manage parent and child links')),
            onTap:_busy?null:_manageSubItems,),
        const Divider(),
        SwitchListTile(contentPadding:EdgeInsets.zero,
          title:Text(_label(context,'وابستگی‌ها','Dependencies')),
          subtitle:Text(_label(context,'اتصال وظایف روی تایم‌لاین؛ بدون جابه‌جایی خودکار تاریخ','Connect tasks on timeline; no automatic date shifting')),
          value:_dependencies?.enabled??false,
          onChanged:_editable&&!_busy&&_dependencies!=null?_toggleDependencies:null,),
        if(_dependencies?.enabled==true)
          ListTile(dense:true,contentPadding:EdgeInsets.zero,
            leading:const Icon(Icons.link,size:18),
            title:Text(_label(context,'مدیریت وابستگی‌ها','Manage dependencies')),
            onTap:_busy?null:()=>showDependenciesManager(context,widget.controller,_editable),),
        ListTile(dense:true,contentPadding:EdgeInsets.zero,
          leading:const Icon(Icons.flag_outlined,size:18),
          title:Text(_label(context,'اسپرینت‌ها','Sprints')),
          onTap:tree==null||_busy?null:()=>showSprintsManager(context,widget.controller,_editable),),
      ],),
    ),),);
  }
}
