import 'dart:async';

import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/row/subgroup_model.dart';
import 'package:appflowy/plugins/database/application/row/subgroup_service.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

String subgroupText(BuildContext context,String fa,String en) =>
    context.locale.languageCode=='fa'?fa:en;

/// Owns the secondary property configuration. Primary grouping continues
/// to be managed by the existing database controller and its Rust API.
class SubgroupView extends StatefulWidget {
  const SubgroupView({super.key,required this.controller,this.builder,this.showControls=true});
  final DatabaseController controller;
  final Widget Function(BuildContext,FieldPB?,bool)? builder;
  final bool showControls;

  @override
  State<SubgroupView> createState()=>_SubgroupViewState();
}

class _SubgroupViewState extends State<SubgroupView> {
  late final DatabaseController _controller=widget.controller;
  late final ViewListener _listener=ViewListener(viewId:_controller.viewId);
  late final DatabaseCallbacks _callbacks=DatabaseCallbacks(
    onFieldsChanged:(_){if(mounted)setState((){});},
  );
  late final GroupCallbacks _groups=GroupCallbacks(
    onGroupConfigurationChanged:(_){if(mounted)setState((){});},
    onGroupByField:(_){if(mounted)setState((){});},
  );
  SubgroupSettings? _settings;
  bool _busy=false;
  bool _canWrite=false;
  bool _error=false;
  int _revision=0;

  @override
  void initState(){
    super.initState();
    _controller.addListener(onDatabaseChanged:_callbacks,onGroupChanged:_groups);
    _listener.start(onViewUpdated:(view){
      if(!mounted||view.id!=_controller.viewId)return;
      ++_revision;
      try{
        final settings=SubgroupSettings.fromExtra(view.extra);
        setState((){_settings=settings;_error=false;});
      }catch(_){setState((){_settings=null;_error=true;});}
    },);
    unawaited(_load());
  }

  @override
  void dispose(){
    _controller.removeListener(onDatabaseChanged:_callbacks,onGroupChanged:_groups);
    unawaited(_listener.stop());
    super.dispose();
  }

  bool get _valid=>mounted&&!_controller.isDisposed&&identical(_controller,widget.controller);

  Future<void> _load() async {
    if(!_valid||_busy)return;
    final revision=++_revision;
    setState((){_busy=true;_error=false;});
    try{
      final settings=await SubgroupService.load(_controller.viewId);
      final canWrite=await canWriteView(_controller.viewId);
      if(_valid)setState((){_canWrite=canWrite;if(revision==_revision)_settings=settings;});
    }catch(_){
      if(_valid&&revision==_revision)setState((){_settings=null;_error=true;});
    }finally{if(_valid)setState(()=>_busy=false);}
  }

  List<FieldPB> get _eligible=>_controller.fieldController.fieldInfos
    .where((f)=>!f.isGroupField&&SubgroupModel.supports(f.fieldType))
    .map((f)=>f.field).toList();
  bool get _hasPrimary=>_controller.fieldController.fieldInfos.any((f)=>f.isGroupField);

  Future<void> _configure() async {
    final expected=_settings;
    if(!_valid||expected==null||_busy)return;
    final selected=await showDatabaseFeatureDialog<SubgroupSettings>(context:context,
      builder:(_)=>_SubgroupSettingsDialog(settings:expected,fields:_eligible,hasPrimary:_hasPrimary),);
    if(!_valid||selected==null||!(_settings?.same(expected)??false)||selected.same(expected))return;
    await _save(selected);
  }

  Future<void> _save(SubgroupSettings selected) async {
    final expected=_settings;
    if(!_valid||!_canWrite||_busy||expected==null||selected.same(expected))return;
    final primary=_controller.fieldController.fieldInfos.where((f)=>f.isGroupField).map((f)=>f.id).toSet();
    bool valid(){
      if(!_valid)return false;
      final now=_controller.fieldController.fieldInfos.where((f)=>f.isGroupField).map((f)=>f.id).toSet();
      return setEquals(primary,now)&&(selected.fieldId==null||
        (now.isNotEmpty&&_eligible.any((f)=>f.id==selected.fieldId)));
    }
    setState((){_busy=true;_error=false;});
    try{
      final updated=await SubgroupService.save(viewId:_controller.viewId,expected:expected,
        next:selected,stillValid:valid,);
      if(_valid&&(_settings?.same(expected)==true||_settings?.same(updated)==true)){
        setState(()=>_settings=updated);
      }
    }catch(_){if(_valid)setState(()=>_error=true);}
    finally{if(_valid)setState(()=>_busy=false);}
  }

  @override
  Widget build(BuildContext context){
    final access=context.watch<PageAccessLevelBloc?>()?.state;
    final editable=_canWrite&&(access?.isEditable??true);
    final settings=_settings;
    final eligible=_eligible;
    final fieldId=settings?.fieldId;
    FieldPB? field;
    if(_hasPrimary){
      for(final f in eligible){if(f.id==fieldId){field=f;break;}}
    }
    final invalid=fieldId!=null&&field==null;
    if(widget.builder==null){
      return SizedBox(width:280,child:Padding(
        padding:const EdgeInsets.all(10),
        child:Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Text(subgroupText(context,'زیرگروه‌ها','Sub-groups'),style:Theme.of(context).textTheme.labelLarge),
          const SizedBox(height:8),
          if(_busy)const LinearProgressIndicator(minHeight:2),
          if(_error)TextButton(onPressed:_busy?null:_load,
            child:Text(subgroupText(context,'خطا؛ تازه‌سازی','Error; refresh')),),
          DropdownButtonFormField<String>(
            isExpanded:true,value:field?.id??'',
            decoration:InputDecoration(labelText:subgroupText(context,'گروه‌بندی بر اساس','Group by')),
            items:[
              DropdownMenuItem(value:'',child:Text(subgroupText(context,'بدون زیرگروه','None'))),
              if(_hasPrimary)for(final item in eligible)
                DropdownMenuItem(value:item.id,child:Text(item.name,overflow:TextOverflow.ellipsis)),
            ],
            onChanged:!editable||_busy||settings==null?null:(id)=>_save(
              SubgroupSettings(fieldId:id==''?null:id,hideEmpty:settings.hideEmpty),),
          ),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:settings?.hideEmpty??false,
            title:Text(subgroupText(context,'مخفی کردن گروه‌های خالی','Hide empty groups')),
            onChanged:!editable||_busy||field==null||settings==null?null:(hide)=>_save(
              SubgroupSettings(fieldId:fieldId,hideEmpty:hide),),),
          if(!_hasPrimary)Text(subgroupText(context,'ابتدا گروه اصلی را انتخاب کنید.','Choose a primary group first.')),
          if(invalid)Text(subgroupText(context,'ویژگی ذخیره‌شده دیگر معتبر نیست.','Saved property is no longer available.')),
        ],),
      ),);
    }
    if(!widget.showControls && !invalid && !_error){
      return widget.builder!(context,field,settings?.hideEmpty??false);
    }
    return Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
      if(_hasPrimary||fieldId!=null||_error)
        Padding(padding:const EdgeInsetsDirectional.fromSTEB(8,0,8,4),
          child:Wrap(spacing:8,crossAxisAlignment:WrapCrossAlignment.center,children:[
            TextButton.icon(
              onPressed:editable&&!_busy&&settings!=null?_configure:null,
              icon:const Icon(Icons.account_tree_outlined,size:16),
              label:Text(field==null?subgroupText(context,'زیرگروه‌بندی','Sub-group'):
                subgroupText(context,'زیرگروه: ${field.name}','Sub-group: ${field.name}'),),
            ),
            if(_busy)const SizedBox.square(dimension:16,child:CircularProgressIndicator(strokeWidth:2)),
            if(invalid)Text(subgroupText(context,'ویژگی زیرگروه نامعتبر است','Subgroup property is unavailable')),
            if(_error)TextButton(onPressed:_busy?null:_load,
              child:Text(subgroupText(context,'خطا؛ تازه‌سازی','Error; refresh')),),
          ],),),
      Expanded(child:widget.builder!(context,field,settings?.hideEmpty??false)),
    ],);
  }
}

class _SubgroupSettingsDialog extends StatefulWidget {
  const _SubgroupSettingsDialog({required this.settings,required this.fields,required this.hasPrimary});
  final SubgroupSettings settings;
  final List<FieldPB> fields;
  final bool hasPrimary;
  @override
  State<_SubgroupSettingsDialog> createState()=>_SubgroupSettingsDialogState();
}
class _SubgroupSettingsDialogState extends State<_SubgroupSettingsDialog>{
  late String? _field=widget.hasPrimary&&widget.fields.any((f)=>f.id==widget.settings.fieldId)?
    widget.settings.fieldId:null;
  late bool _hideEmpty=widget.settings.hideEmpty;
  @override
  Widget build(BuildContext context){
    return AlertDialog(scrollable:true,title:Text(subgroupText(context,'گروه‌بندی ثانویه','Secondary grouping')),
      content:SizedBox(width:400,child:Column(mainAxisSize:MainAxisSize.min,
        crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Text(subgroupText(context,'ردیف‌ها در هر گروه اصلی بر اساس ویژگی دوم دسته‌بندی می‌شوند.',
            'Rows in each primary group are split by a second property.',),),
          const SizedBox(height:12),
          DropdownButtonFormField<String>(isExpanded:true,value:_field??'',
            decoration:InputDecoration(labelText:subgroupText(context,'ویژگی دوم','Second property')),
            items:[
              DropdownMenuItem(value:'',child:Text(subgroupText(context,'بدون زیرگروه','None'))),
              if(widget.hasPrimary)for(final field in widget.fields)
                DropdownMenuItem(value:field.id,child:Text(field.name,overflow:TextOverflow.ellipsis)),
            ],
            onChanged:(id)=>setState(()=>_field=id==''?null:id),),
          SwitchListTile(contentPadding:EdgeInsets.zero,value:_hideEmpty,
            title:Text(subgroupText(context,'مخفی کردن زیرگروه‌های خالی','Hide empty subgroups')),
            onChanged:_field==null?null:(value)=>setState(()=>_hideEmpty=value),),
          if(widget.fields.isEmpty)Text(subgroupText(context,
            'یک ویژگی انتخابی یا چک‌باکس متفاوت از گروه اصلی لازم است.',
            'A select or checkbox property different from the primary group is required.',),),
        ],),),
      actions:[
        TextButton(onPressed:()=>Navigator.pop(context),child:Text(subgroupText(context,'انصراف','Cancel'))),
        FilledButton(onPressed:()=>Navigator.pop(context,SubgroupSettings(fieldId:_field,hideEmpty:_hideEmpty)),
          child:Text(subgroupText(context,'ذخیره','Save')),),
      ],);
  }
}

/// One partition of the current primary group. Fetches only the rows passed in
/// (e.g. loaded Gallery pages), never fetches the whole database just to group.
class SubgroupSections<T> extends StatefulWidget{
  const SubgroupSections({super.key,required this.controller,required this.field,
    required this.rows,required this.rowId,required this.hideEmpty,
    required this.buildRows,this.buildScopedRows,});
  final DatabaseController controller;
  final FieldPB field;
  final List<T> rows;
  final String Function(T) rowId;
  final bool hideEmpty;
  final Widget Function(BuildContext,List<T>) buildRows;
  final Widget Function(BuildContext,List<T>,String?)? buildScopedRows;
  @override
  State<SubgroupSections<T>> createState()=>_SubgroupSectionsState<T>();
}
class _SubgroupSectionsState<T> extends State<SubgroupSections<T>>{
  Map<String,Set<String>> _values={};
  bool _loading=false;
  bool _error=false;
  bool _membershipReady=false;
  int _generation=0;
  Timer? _timer;
  late final DatabaseCallbacks _callbacks=DatabaseCallbacks(
    onRowsUpdated:(ids,_){
      final current=widget.rows.map(widget.rowId).toSet();
      if(ids.any(current.contains)){
        if(_membershipReady)setState(()=>_membershipReady=false);
        _schedule();
      }
    },
  );

  @override
  void initState(){
    super.initState();
    widget.controller.addListener(onDatabaseChanged:_callbacks);
    _schedule();
  }
  @override
  void didUpdateWidget(covariant SubgroupSections<T> old){
    super.didUpdateWidget(old);
    if(old.controller!=widget.controller){
      old.controller.removeListener(onDatabaseChanged:_callbacks);
      widget.controller.addListener(onDatabaseChanged:_callbacks);
    }
    if(old.controller!=widget.controller||old.field!=widget.field||
      !listEquals(old.rows.map(old.rowId).toList(),widget.rows.map(widget.rowId).toList())){
      _values={};
      _membershipReady=false;
      _schedule();
    }
  }
  void _schedule(){
    ++_generation;
    _timer?.cancel();
    _timer=Timer(const Duration(milliseconds:80),_load);
  }
  Future<void> _load() async{
    if(!mounted)return;
    final generation=++_generation;
    final field=widget.field;
    final controller=widget.controller;
    final ids=widget.rows.map(widget.rowId).toList();
    bool valid()=>mounted&&generation==_generation&&controller==widget.controller&&field==widget.field;
    setState((){_loading=true;_error=false;_membershipReady=false;});
    try{
      final values=await SubgroupService.readRows(viewId:controller.viewId,field:field,ids:ids,stillValid:valid);
      if(valid())setState((){_values=values;_membershipReady=true;});
    }catch(_){if(valid())setState((){_values={};_error=true;});}
    finally{if(valid())setState(()=>_loading=false);}
  }
  @override
  void dispose(){
    ++_generation;_timer?.cancel();
    widget.controller.removeListener(onDatabaseChanged:_callbacks);
    super.dispose();
  }

  String _name(SubgroupBucket bucket)=>switch(bucket.id){
    SubgroupModel.empty=>subgroupText(context,'بدون مقدار','No value'),
    SubgroupModel.unknown=>subgroupText(context,'نامشخص','Unknown'),
    SubgroupModel.checked=>subgroupText(context,'انجام‌شده','Checked'),
    SubgroupModel.unchecked=>subgroupText(context,'انجام‌نشده','Unchecked'),
    _=>bucket.label,
  };

  @override
  Widget build(BuildContext context){
    List<SubgroupBucket> buckets;
    try{buckets=SubgroupModel.buckets(widget.field);}catch(_){buckets=[];}
    final groups=SubgroupModel.partition(rows:widget.rows,id:widget.rowId,buckets:buckets,
      values:_values,hideEmpty:widget.hideEmpty,);
    return Column(mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
      if(_loading)const LinearProgressIndicator(minHeight:2),
      if(_error)TextButton(onPressed:_load,child:Text(subgroupText(context,'خطا در خواندن؛ تلاش مجدد','Read failed; retry'))),
      for(final group in groups)
        ExpansionTile(
          key:PageStorageKey<String>('subgroup_${widget.key}_${widget.field.id}_${group.bucket.id}'),
          initiallyExpanded:true,
          tilePadding:const EdgeInsetsDirectional.fromSTEB(20,0,8,0),
          title:Text(_name(group.bucket),style:Theme.of(context).textTheme.labelLarge),
          trailing:null,
          subtitle:Text(subgroupText(context,'${group.rows.length} ردیف بارگیری‌شده','${group.rows.length} loaded rows')),
          children:[if(group.rows.isNotEmpty)
            widget.buildScopedRows?.call(context,group.rows,_membershipReady?group.bucket.id:null)
              ?? widget.buildRows(context,group.rows),],
        ),
    ],);
  }
}
