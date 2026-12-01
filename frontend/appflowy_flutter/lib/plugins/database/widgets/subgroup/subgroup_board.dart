import 'dart:async';

import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/board/application/board_bloc.dart';
import 'package:appflowy/plugins/database/widgets/subgroup/subgroup_view.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_board/appflowy_board.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

/// Uses the existing primary board groups and cards. When secondary grouping
/// is enabled, the projection is not a native draggable AppFlowyBoard: a
/// drop must never accidentally modify only one of two grouping properties.
class SubgroupBoard extends StatefulWidget {
  const SubgroupBoard({super.key,required this.bloc,required this.field,
    required this.hideEmpty,required this.cardBuilder});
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
  late final DatabaseCallbacks _callbacks=DatabaseCallbacks(
    onRowsUpdated:(_,__)=>_refresh(),
    onRowsCreated:(_)=>_refresh(),
    onRowsDeleted:(_)=>_refresh(),
    onNumOfRowsChanged:(_,__,___)=>_refresh(),
  );
  late final GroupCallbacks _groups=GroupCallbacks(
    onGroupByField:(_)=>_refresh(),
    onUpdateGroup:(_)=>_refresh(),
    onDeleteGroup:(_)=>_refresh(),
    onInsertGroup:(_)=>_refresh(),
  );
  bool _scheduled=false;

  @override
  void initState(){
    super.initState();
    _controller.addListener(onDatabaseChanged:_callbacks,onGroupChanged:_groups);
  }

  void _refresh(){
    if(!mounted||_scheduled)return;
    _scheduled=true;
    WidgetsBinding.instance.addPostFrameCallback((_){
      _scheduled=false;
      if(mounted)setState((){});
    });
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  @override
  void dispose(){
    _controller.removeListener(onDatabaseChanged:_callbacks,onGroupChanged:_groups);
    _horizontal.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context){
    final colors=Theme.of(context).colorScheme;
    return BlocBuilder<BoardBloc,BoardState>(bloc:widget.bloc,builder:(context,state){
      final columns=widget.bloc.boardController.groupDatas.toList();
      if(columns.isEmpty)return Center(child:Text(subgroupText(context,'گروهی برای نمایش نیست','No groups to show')));
      return Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Padding(padding:const EdgeInsetsDirectional.fromSTEB(12,4,12,8),
          child:Text(subgroupText(context,
            'زیرگروه‌بندی فعال است؛ برای جابه‌جایی با کشیدن کارت، زیرگروه‌بندی را خاموش کنید.',
            'Sub-grouping is active; disable it to drag cards between groups.'),
            style:Theme.of(context).textTheme.bodySmall)),
        Expanded(child:LayoutBuilder(builder:(context,constraints){
          final width=constraints.maxWidth.isFinite&&constraints.maxWidth<360
            ?(constraints.maxWidth-24).clamp(180.0,320.0).toDouble():280.0;
          return Scrollbar(controller:_horizontal,child:SingleChildScrollView(
            controller:_horizontal,scrollDirection:Axis.horizontal,
            padding:const EdgeInsetsDirectional.fromSTEB(8,0,8,12),
            child:Row(crossAxisAlignment:CrossAxisAlignment.start,children:[
              for(final group in columns)
                Container(
                  key:ValueKey('subgroup_board_column_${group.id}'),
                  width:width,height:constraints.maxHeight,
                  margin:const EdgeInsetsDirectional.only(end:8),
                  decoration:BoxDecoration(
                    border:Border.all(color:colors.outlineVariant),
                    borderRadius:BorderRadius.circular(8),
                  ),
                  child:Column(crossAxisAlignment:CrossAxisAlignment.stretch,children:[
                    Padding(padding:const EdgeInsets.all(10),child:Row(children:[
                      Expanded(child:Text(group.name,maxLines:1,overflow:TextOverflow.ellipsis,
                        style:Theme.of(context).textTheme.titleSmall)),
                      Text('${group.items.length}'),
                    ])),
                    const Divider(height:1),
                    Expanded(child:SingleChildScrollView(
                      key:PageStorageKey<String>('subgroup_board_scroll_${group.id}'),
                      child:SubgroupSections<GroupItem>(
                        key:ValueKey('board_subgroup_${group.id}'),
                        controller:_controller,field:widget.field,
                        rows:group.items.whereType<GroupItem>().toList(),
                        rowId:(item)=>item.id,hideEmpty:widget.hideEmpty,
                        buildRows:(context,items)=>Column(mainAxisSize:MainAxisSize.min,children:[
                          for(final item in items)widget.cardBuilder(context,group,item),
                        ]),
                      ),
                    )),
                  ]),
                ),
            ]),
          ));
        })),
      ]);
    });
  }
}
