import 'dart:async';

import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/row/subgroup_model.dart';
import 'package:appflowy/plugins/database/application/row/subgroup_service.dart';
import 'package:appflowy/plugins/database/board/application/board_bloc.dart';
import 'package:appflowy/plugins/database/widgets/subgroup/subgroup_view.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_board/appflowy_board.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart';

/// Secondary groups are horizontal swimlanes aligned across the existing
/// primary board columns. Card contents and row IDs remain the native ones.
/// Drag is intentionally not exposed until both property mutations are safe.
class SubgroupBoard extends StatefulWidget {
  const SubgroupBoard({super.key,required this.bloc,required this.field,
    required this.hideEmpty,required this.cardBuilder,});
  final BoardBloc bloc;
  final FieldPB field;
  final bool hideEmpty;
  final Widget Function(BuildContext,AppFlowyGroupData,GroupItem) cardBuilder;

  @override
  State<SubgroupBoard> createState()=>_SubgroupBoardState();
}

class _SubgroupBoardState extends State<SubgroupBoard> {
  late final DatabaseController _controller=widget.bloc.databaseController;
  final _horizontal=ScrollController();
  final _vertical=ScrollController();
  late final DatabaseCallbacks _callbacks=DatabaseCallbacks(
    onRowsUpdated:(ids,_)=>_schedule(force:true,dirty:ids.toSet()),
    onRowsCreated:(_)=>_schedule(),
    onRowsDeleted:(_)=>_schedule(),
    onNumOfRowsChanged:(_,__,___)=>_schedule(),
  );
  late final GroupCallbacks _groups=GroupCallbacks(
    onGroupByField:(_)=>_schedule(),
    onUpdateGroup:(_)=>_schedule(),
    onDeleteGroup:(_)=>_schedule(),
    onInsertGroup:(_)=>_schedule(),
  );
  Timer? _timer;
  int _generation=0;
  bool _force=false;
  bool _inFlight=false;
  bool _pending=false;
  bool _busy=false;
  bool _error=false;
  Set<String> _loadedIds={};
  Map<String,Set<String>> _values={};
  final Set<String> _dirty={};

  List<AppFlowyGroupData> get _columns=>widget.bloc.boardController.groupDatas.toList();
  Set<String> get _ids=>{for(final group in _columns)for(final item in group.items)item.id};

  @override
  void initState(){
    super.initState();
    _controller.addListener(onDatabaseChanged:_callbacks,onGroupChanged:_groups);
    _schedule(force:true);
  }

  @override
  void didUpdateWidget(covariant SubgroupBoard old){
    super.didUpdateWidget(old);
    if(old.field!=widget.field){
      _loadedIds={};
      _values={};
      _schedule(force:true);
    }
  }

  void _schedule({bool force=false,Set<String> dirty=const {}}){
    if(!mounted)return;
    ++_generation;
    _pending=true;
    _force|=force;
    _dirty.addAll(dirty);
    _timer?.cancel();
    _timer=Timer(const Duration(milliseconds:80),_load);
  }

  Future<void> _load() async {
    if(!mounted||widget.bloc.isClosed||_inFlight||!_pending)return;
    _inFlight=true;
    _pending=false;
    final ids=_ids;
    final force=_force;
    final dirty=_dirty.intersection(ids);
    _force=false;
    _dirty.clear();
    final generation=_generation;
    final field=widget.field;
    final requested=force&&dirty.isEmpty?ids:
      {...ids.difference(_loadedIds),...dirty};
    bool valid()=>mounted&&!widget.bloc.isClosed&&generation==_generation&&field==widget.field;
    try{
      if(requested.isEmpty&&setEquals(ids,_loadedIds))return;
      setState((){_busy=true;_error=false;});
      final values=await SubgroupService.readRows(viewId:_controller.viewId,
        field:field,ids:requested,stillValid:valid,);
      if(valid()){
        setState((){
          _values={for(final id in ids)if(_values.containsKey(id))id:_values[id]!,...values};
          _loadedIds=ids;
        });
      }else if(mounted&&field==widget.field){
        // Retry all interrupted reads in the next serialized request.
        _dirty.addAll(requested);
        _pending=true;
      }
    }catch(_){
      if(valid()){
        setState((){_values={};_loadedIds={};_error=true;});
      }else if(mounted&&field==widget.field){
        _dirty.addAll(requested);
        _pending=true;
      }
    }finally{
      _inFlight=false;
      if(mounted&&!widget.bloc.isClosed){
        setState(()=>_busy=false);
        if(_pending){
          _timer?.cancel();
          _timer=Timer(const Duration(milliseconds:80),_load);
        }
      }
    }
  }

  @override
  void dispose(){
    ++_generation;_timer?.cancel();
    _controller.removeListener(onDatabaseChanged:_callbacks,onGroupChanged:_groups);
    _horizontal.dispose();_vertical.dispose();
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
    final colors=Theme.of(context).colorScheme;
    final number = NumberFormat.decimalPattern(
      Localizations.localeOf(context).toLanguageTag(),
    );
    return BlocConsumer<BoardBloc,BoardState>(bloc:widget.bloc,
      listener:(_,__)=>_schedule(),
      builder:(context,state){
        final columns=_columns;
        final counts = {
          for (final group in columns)
            group.id: number.format(
              countSubgroupBoardRows(group.items.whereType<GroupItem>(), (item) => item.id),
            ),
        };
        if(columns.isEmpty)return Center(child:Text(subgroupText(context,'گروهی برای نمایش نیست','No groups to show')));
        List<SubgroupBucket> buckets;
        try{buckets=SubgroupModel.buckets(widget.field);}catch(_){buckets=[];}
        final lanes=buildSubgroupBoardLanes(
          columns:[for(final group in columns)SubgroupBoardColumn(
            group.id,group.items.whereType<GroupItem>().toList(),),],
          rowId:(GroupItem item)=>item.id,buckets:buckets,values:_values,
          hideEmpty:widget.hideEmpty,
        );
        return Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
          Padding(padding:const EdgeInsetsDirectional.fromSTEB(12,4,12,8),
            child:Text(subgroupText(context,
              'زیرگروه‌ها به شکل ردیف افقی نمایش داده می‌شوند. برای کشیدن کارت، زیرگروه‌بندی را خاموش کنید.',
              'Subgroups are horizontal swimlanes. Disable sub-grouping to drag cards.',),
              style:Theme.of(context).textTheme.bodySmall,),),
          if(_busy)const LinearProgressIndicator(minHeight:2),
          if(_error)TextButton(onPressed:()=>_schedule(force:true),
            child:Text(subgroupText(context,'خطا در خواندن؛ تلاش مجدد','Read failed; retry')),),
          Expanded(child:LayoutBuilder(builder:(context,constraints){
            final columnWidth=constraints.maxWidth.isFinite&&constraints.maxWidth<360
              ?(constraints.maxWidth-24).clamp(180.0,320.0).toDouble():280.0;
            final totalWidth=columns.length*(columnWidth+8);
            Widget columnBox(Widget child)=>SizedBox(width:columnWidth+8,
              child:Padding(padding:const EdgeInsetsDirectional.only(end:8),child:child),);
            return Scrollbar(controller:_horizontal,child:SingleChildScrollView(
              controller:_horizontal,scrollDirection:Axis.horizontal,
              padding:const EdgeInsetsDirectional.fromSTEB(8,0,8,12),
              child:SizedBox(width:totalWidth,height:constraints.maxHeight,
                child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
                  Row(children:[
                    for(final group in columns)columnBox(
                      Container(padding:const EdgeInsets.all(10),
                        decoration:BoxDecoration(
                          color:colors.surfaceContainerLow,
                          border:Border.all(color:colors.outlineVariant),
                          borderRadius:BorderRadius.circular(8),),
                        child:Row(children:[
                          Expanded(child:Text(group.headerData.groupName,maxLines:1,overflow:TextOverflow.ellipsis,
                            style:Theme.of(context).textTheme.titleSmall,),),
                          Semantics(
                            label: subgroupText(
                              context,
                              'تعداد کارت‌های ستون: ${counts[group.id]}',
                              'Cards in this column: ${counts[group.id]}',
                            ),
                            excludeSemantics: true,
                            child: Text(counts[group.id]!),
                          ),
                        ],),),),
                  ],),
                  const SizedBox(height:8),
                  Expanded(child:Scrollbar(controller:_vertical,
                    child:SingleChildScrollView(controller:_vertical,child:Column(children:[
                      for(final lane in lanes)
                        ExpansionTile(
                          key:PageStorageKey<String>('board_lane_${widget.field.id}_${lane.bucket.id}'),
                          initiallyExpanded:true,
                          tilePadding:const EdgeInsetsDirectional.fromSTEB(8,0,8,0),
                          title:Text('${_name(lane.bucket)} · ${lane.uniqueCount}',
                            style:Theme.of(context).textTheme.labelLarge,),
                          children:[
                            Row(crossAxisAlignment:CrossAxisAlignment.start,children:[
                              for(final group in columns)
                                columnBox(Container(
                                  constraints:const BoxConstraints(minHeight:52),
                                  decoration:BoxDecoration(
                                    border:Border.all(color:colors.outlineVariant),
                                    borderRadius:BorderRadius.circular(6),),
                                  child:Column(mainAxisSize:MainAxisSize.min,children:[
                                    for(final item in lane.columns[group.id]??const <GroupItem>[])
                                      widget.cardBuilder(context,group,item),
                                  ],),
                                ),),
                            ],),
                            const SizedBox(height:8),
                          ],
                        ),
                    ],),),
                  ),),
                ],),),
            ),);
          },),),
        ],);
      },);
  }
}
