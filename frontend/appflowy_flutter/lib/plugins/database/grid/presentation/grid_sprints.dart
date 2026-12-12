import 'dart:async';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:appflowy/plugins/database/application/row/sprint_service.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/sprint_visible_review.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:shamsi_date/shamsi_date.dart';
import 'package:uuid/uuid.dart';

String _tr(BuildContext c,String fa,String en) => c.locale.languageCode=='fa'?fa:en;
String _day(BuildContext c,String iso) {
  final date=DateTime.parse(iso);
  if (c.locale.languageCode!='fa') return iso;
  try {
    final j=Jalali.fromDateTime(date);
    return '${j.year}/${j.month.toString().padLeft(2,'0')}/${j.day.toString().padLeft(2,'0')}';
  } catch (_) { return iso; }
}

class GridSprintsButton extends StatelessWidget {
  const GridSprintsButton({super.key});
  @override
  Widget build(BuildContext context) {
    final bloc=context.read<GridBloc>();
    final editable=context.watch<PageAccessLevelBloc?>()?.state.isEditable??false;
    return Align(
      alignment:AlignmentDirectional.centerStart,
      child:TextButton.icon(
        icon:const Icon(Icons.flag_outlined,size:18),
        label:Text(_tr(context,'اسپرینت‌ها','Sprints')),
        onPressed: () => showSprintsManager(
          context,
          bloc.databaseController,
          editable,
          openOnMobile: true,
        ),
      ),
    );
  }
}

Future<void> showSprintsManager(
  BuildContext context,
  DatabaseController controller,
  bool editable, {
  bool openOnMobile = false,
}) async {
  final viewId = controller.viewId;
  final navigation = context.read<ActionNavigationBloc?>();
  final workspaces = context.read<UserWorkspaceBloc?>();
  final workspace = workspaces?.state.currentWorkspace?.workspaceId;
  final user = workspaces?.state.userProfile.id;
  final access = RustPageAccessLevelRepositoryImpl();

  bool current(String rowId) =>
      context.mounted &&
      !controller.isDisposed &&
      controller.viewId == viewId &&
      workspaces?.state.currentWorkspace?.workspaceId == workspace &&
      workspaces?.state.userProfile.id == user &&
      controller.rowCache.rowInfos.any((row) => row.rowId == rowId);

  Future<bool> canOpen(String rowId) async {
    try {
      return current(rowId) && await access.canReadPage(viewId) && current(rowId);
    } catch (_) {
      return false;
    }
  }

  final rowId = await showDatabaseFeatureDialog<String>(
    context: context,
    builder: (_) => _SprintsDialog(
      controller: controller,
      editable: editable,
      canOpen: (openOnMobile || navigation != null) ? canOpen : null,
    ),
  );
  if (rowId == null || !context.mounted || !current(rowId)) return;
  if (openOnMobile) {
    await context.push(
      MobileRowDetailPage.routeName,
      extra: {
        MobileRowDetailPage.argRowId: rowId,
        MobileRowDetailPage.argDatabaseController: controller,
      },
    );
  } else if (navigation != null && !navigation.isClosed) {
    navigation.add(
      ActionNavigationEvent.performAction(
        action: NavigationAction(
          type: ActionType.openRow,
          objectId: viewId,
          arguments: {ActionArgumentKeys.rowId: rowId},
        ),
      ),
    );
  }
}

class _SprintsDialog extends StatefulWidget {
  const _SprintsDialog({required this.controller, required this.editable, this.canOpen});
  final DatabaseController controller;
  final bool editable;
  final Future<bool> Function(String rowId)? canOpen;
  @override
  State<_SprintsDialog> createState()=>_SprintsDialogState();
}

class _SprintsDialogState extends State<_SprintsDialog> {
  late final String _viewId=widget.controller.viewId;
  SprintPlan? _plan;
  String? _selected;
  String _query='';
  bool _reviewVisible = false;
  bool _reviewBySprintName = false;
  SprintReviewScope _reviewScope = SprintReviewScope.all;
  SprintReviewOrder _reviewOrder = SprintReviewOrder.view;
  SprintCloseOutcome _reviewOutcome = SprintCloseOutcome.all;
  int _reviewQueryEpoch = 0;
  bool _openingRow = false;
  bool _openRowError = false;
  final _titles=<String,String>{};
  Map<String,bool?> _status={};
  bool _busy=false;
  bool _error=false;
  bool _statusError=false;
  int _titlesGeneration=0;
  late final DatabaseCallbacks _callbacks = DatabaseCallbacks(
    onNumOfRowsChanged: (_, __, ___) {
      if (!_valid) return;
      setState(() {});
      if (_reviewVisible && _plan != null) _loadTitles();
    },
  );

  bool get _valid=>mounted&&!widget.controller.isDisposed&&widget.controller.viewId==_viewId;
  Set<String> get _visible=>widget.controller.rowCache.rowInfos.map((r)=>r.rowId).toSet();
  bool get _canEdit=>widget.editable&&!_busy&&_plan!=null;

  bool _protectsTitle(FieldInfo field) =>
      field.fieldType == FieldType.RichText &&
      widget.controller.shouldProtectRichTextField(field.id);

  void _onComputedFieldsChanged() {
    if (!_valid) return;
    _titlesGeneration++;
    _titles.clear();
    setState(() {});
    if (_plan != null) unawaited(_loadTitles());
  }

  @override
  void initState(){
    super.initState();
    widget.controller.addListener(onDatabaseChanged:_callbacks);
    widget.controller.computedFieldsRevision.addListener(_onComputedFieldsChanged);
    _reload();
  }
  @override
  void dispose(){
    _titlesGeneration++;
    widget.controller.removeListener(onDatabaseChanged:_callbacks);
    widget.controller.computedFieldsRevision.removeListener(_onComputedFieldsChanged);
    super.dispose();
  }

  Future<void> _reload() async {
    if (!_valid||_busy) return;
    setState((){_busy=true;_error=false;_statusError=false;});
    try {
      final plan=await SprintService.load(_viewId);
      if (!_valid) return;
      setState(() {
        _plan=plan;
        if (plan.find(_selected)==null) _selected=plan.active?.id;
        _titles.clear();
        _status={};
      });
      await _refreshProgress();
    } catch (_) {
      if (_valid) setState((){_plan=null;_titles.clear();_status={};_error=true;});
    } finally {if (_valid) setState(()=>_busy=false);}
    if (_valid&&_plan!=null) await _loadTitles();
  }

  Future<void> _loadTitles() async {
    final generation=++_titlesGeneration;
    final primary=widget.controller.fieldController.fieldInfos.where((f)=>f.isPrimary).firstOrNull;
    if (primary==null) return;
    final ids = _visible.where((id) => !_titles.containsKey(id)).toList();
    for(var i=0;i<ids.length;i+=12){
      if (!_valid||generation!=_titlesGeneration) return;
      final results=await Future.wait(ids.skip(i).take(12).map((id) async {
        try {
          final cell=(await CellBackendService.getCell(viewId:_viewId,
            cellContext:CellContext(rowId:id,fieldId:primary.id),)).getOrThrow();
          return MapEntry(id,utf8.decode(cell.data,allowMalformed:true));
        } catch (_){return MapEntry(id,'');}
      }),);
      if (!_valid||generation!=_titlesGeneration) return;
      if (_protectsTitle(primary)) {
        setState(() => _titles.clear());
        return;
      }
      setState(()=>_titles.addEntries(results));
    }
  }

  Future<void> _refreshProgress() async {
    final plan=_plan;
    final id=_selected;
    if (plan==null||id==null||plan.find(id)?.phase==SprintPhase.closed){
      if (_valid) setState(()=>_status={});
      return;
    }
    try {
      final status=await SprintService.completion(_viewId,plan,plan.rows(id));
      if (_valid&&identical(plan,_plan)&&id==_selected) {
        setState((){_status=status;_statusError=false;});
      }
    } catch (_){
      if (_valid) setState((){_status={};_statusError=true;});
    }
  }

  Future<void> _select(String? id) async {
    if (_busy||!_valid) return;
    setState(() {
      _openRowError = false;
      _leaveReview();
      _selected = id;
      _status = {};
      _busy = true;
      _statusError = false;
    });
    try {await _refreshProgress();}
    finally {if (_valid) setState(()=>_busy=false);}
  }

  void _leaveReview() {
    _reviewVisible = false;
    _reviewScope = SprintReviewScope.all;
    _reviewOrder = SprintReviewOrder.view;
    _reviewOutcome = SprintCloseOutcome.all;
    if (_reviewBySprintName) _query = '';
    _reviewBySprintName = false;
    _reviewQueryEpoch++;
  }

  Future<void> _run(Future<SprintPlan> Function(SprintPlan) action,
      {String? selectAfter,bool selectNew=false,}) async {
    final current=_plan;
    if (!_canEdit||current==null||!_valid) return;
    setState((){_busy=true;_error=false;_statusError=false;});
    try {
      final next=await action(current);
      if (!_valid) return;
      setState(() {
        _plan=next;
        if(selectNew) {
          _leaveReview();
          _selected=selectAfter;
        }
        _status={};
      });
      await _refreshProgress();
    } catch (_) {if (_valid) setState(()=>_error=true);}
    finally {if (_valid) setState(()=>_busy=false);}
  }

  bool _reviewContains(String rowId) {
    final plan = _plan;
    if (plan == null || !_visible.contains(rowId) || !sprintReviewIncludes(plan, rowId, _reviewScope)) {
      return false;
    }
    final sprintId = plan.assignments[rowId];
    return sprintCloseOutcomeIncludes(sprintId == null ? null : plan.find(sprintId), rowId, _reviewOutcome);
  }

  Future<void> _openReviewRow(String rowId) async {
    final canOpen = widget.canOpen;
    if (canOpen == null || _openingRow || _busy || !_valid ||
        !_reviewVisible || !_reviewContains(rowId)) {
      return;
    }
    setState(() {
      _openingRow = true;
      _openRowError = false;
    });
    final initialQueryEpoch = _reviewQueryEpoch;
    final allowed = await canOpen(rowId);
    if (!mounted || !_valid) return;
    setState(() => _openingRow = false);
    if (!_reviewVisible || initialQueryEpoch != _reviewQueryEpoch) return;
    if (!allowed || !_reviewContains(rowId)) {
      setState(() => _openRowError = true);
      return;
    }
    if (ModalRoute.of(context)?.isCurrent == true) Navigator.of(context).pop(rowId);
  }

  String _title(String id){
    final primary=widget.controller.fieldController.fieldInfos.where((f)=>f.isPrimary).firstOrNull;
    final title=_titles[id]?.trim()??'';
    return primary != null && !_protectsTitle(primary) && title.isNotEmpty
        ? title
        : '${_tr(context,'ردیف','Row')} · ${id.length>8?id.substring(0,8):id}';
  }

  Future<void> _create() async {
    final plan=_plan;
    final draft=await showDatabaseFeatureDialog<Sprint>(context:context,builder:(_)=>const _SprintDraftDialog());
    if (!_valid||draft==null||!identical(plan,_plan)) return;
    await _run((p)=>SprintService.create(_viewId,p,draft,()=>_valid),
      selectAfter:draft.id,selectNew:true,);
  }

  Future<void> _edit(Sprint sprint) async {
    final plan=_plan;
    final draft=await showDatabaseFeatureDialog<Sprint>(context:context,
      builder:(_)=>_SprintDraftDialog(existing:sprint),);
    if (!_valid||draft==null||!identical(plan,_plan)) return;
    await _run((p)=>SprintService.edit(_viewId,p,draft,()=>_valid));
  }

  Future<void> _setDone(String row,bool checked) async {
    final plan=_plan;
    if (!_canEdit||plan==null||!_visible.contains(row)) return;
    setState((){_busy=true;_error=false;});
    try {
      await SprintService.setDone(_viewId,plan,row,checked,
        ()=>_valid&&_visible.contains(row),);
      await _refreshProgress();
    } catch (_) {if (_valid) setState(()=>_error=true);}
    finally {if (_valid) setState(()=>_busy=false);}
  }

  Future<void> _configure() async {
    final plan=_plan;
    final fields=widget.controller.fieldController.fieldInfos.where((f)=>f.fieldType==FieldType.Checkbox).toList();
    final selected=await showDatabaseFeatureDialog<String>(context:context,builder:(c)=>AlertDialog(
      title:Text(_tr(c,'ویژگی تکمیل وظایف','Completion property')),
      content:SizedBox(width:400,child:fields.isEmpty
        ?Text(_tr(c,'ابتدا یک ویژگی چک‌باکس در دیتابیس بسازید.','Create a checkbox property in the database first.'))
        :SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
          for(final f in fields) ListTile(
            title:Text(f.name),leading:Icon(f.id==plan?.doneField?Icons.check_box:Icons.check_box_outline_blank),
            onTap:()=>Navigator.pop(c,f.id),),
        ],),),),
      actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr(c,'بستن','Close')))],
    ),);
    if (!_valid||selected==null||!identical(plan,_plan)) return;
    await _run((p)=>SprintService.configure(_viewId,p,selected,()=>_valid));
  }

  Future<void> _assign(String row) async {
    final plan=_plan;
    if (plan==null||!_canEdit) return;
    final target=await showDatabaseFeatureDialog<_SprintDestination>(context:context,builder:(c)=>AlertDialog(
      title:Text(_tr(c,'انتقال وظیفه','Move task')),
      content:SizedBox(width:400,child:SingleChildScrollView(child:Column(mainAxisSize:MainAxisSize.min,children:[
        ListTile(title:Text(_tr(c,'بک‌لاگ','Backlog')),
          onTap:()=>Navigator.pop(c,const _SprintDestination(null)),),
        for(final sprint in plan.sprints.where((s)=>s.phase!=SprintPhase.closed))
          ListTile(title:Text(sprint.name),subtitle:Text(_phase(c,sprint.phase)),
            onTap:()=>Navigator.pop(c,_SprintDestination(sprint.id)),),
      ],),),),
      actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr(c,'انصراف','Cancel')))],
    ),);
    if (!_valid||target==null||!identical(plan,_plan)||
        plan.assignments[row]==target.id) {
      return;
    }
    await _run((p)=>SprintService.assign(_viewId,p,row,target.id,
      ()=>_valid&&(target.id==null||_visible.contains(row)),),);
  }

  Future<void> _finish(Sprint sprint) async {
    final plan=_plan;
    if(plan==null||!_canEdit||plan.active?.id!=sprint.id) return;
    setState(()=>_busy=true);
    Map<String,bool?> snapshot;
    try {
      snapshot=await SprintService.completion(_viewId,plan,plan.rows(sprint.id));
    } catch (_) {
      if (_valid) setState((){_busy=false;_statusError=true;});
      return;
    }
    if (!mounted || !_valid) return;
    setState((){_busy=false;_status=snapshot;});
    if(plan.doneField==null||snapshot.values.any((v)=>v==null)){
      setState(()=>_statusError=true);
      return;
    }
    final done=snapshot.values.where((v)=>v==true).length;
    final startDate=DateTime.parse(sprint.start);
    final endDate=DateTime.parse(sprint.end);
    final duration=DateTime.utc(endDate.year,endDate.month,endDate.day)
      .difference(DateTime.utc(startDate.year,startDate.month,startDate.day)).inDays+1;
    final nextStart=DateTime(endDate.year,endDate.month,endDate.day+1);
    final planned=plan.upcoming.firstOrNull;
    final proposed=planned??Sprint(id:const Uuid().v4(),name:_tr(context,'اسپرینت بعدی','Next sprint'),
      start:Sprint.day(nextStart),end:Sprint.day(DateTime(nextStart.year,nextStart.month,nextStart.day+duration-1)),);
    final next=await showDatabaseFeatureDialog<Sprint>(context:context,
      builder:(_)=>_SprintDraftDialog(existing:proposed,confirmNext:true),);
    if(!mounted||!_valid||next==null||!identical(plan,_plan))return;
    if(next.start.compareTo(sprint.end)<=0){
      setState(()=>_error=true);
      return;
    }
    final destination=await showDatabaseFeatureDialog<String>(context:context,builder:(c)=>AlertDialog(
      title:Text(_tr(c,'پایان اسپرینت','Complete sprint')),
      content:SizedBox(width:420,child:SingleChildScrollView(child:Column(
        mainAxisSize:MainAxisSize.min,crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Text(_tr(c,'${snapshot.length} وظیفه، $done انجام‌شده، ${snapshot.length-done} ناتمام.',
          '${snapshot.length} tasks, $done completed, ${snapshot.length-done} unfinished.',),),
        Text(_tr(c,'اسپرینت بعدی: ${next.name}','Next sprint: ${next.name}')),
        Text('${_day(c,next.start)} — ${_day(c,next.end)}'),
        const SizedBox(height:8),
        ListTile(title:Text(_tr(c,'انتقال ناتمام‌ها به اسپرینت بعدی','Move unfinished to next sprint')),
          onTap:()=>Navigator.pop(c,'next'),),
        ListTile(title:Text(_tr(c,'انتقال ناتمام‌ها به بک‌لاگ','Move unfinished to backlog')),
          onTap:()=>Navigator.pop(c,'backlog'),),
        ListTile(title:Text(_tr(c,'حفظ ناتمام‌ها در اسپرینت فعلی','Keep unfinished in current sprint')),
          onTap:()=>Navigator.pop(c,'keep'),),
      ],),),),
      actions:[TextButton(onPressed:()=>Navigator.pop(c),child:Text(_tr(c,'انصراف','Cancel')))],
    ),);
    if(!mounted||!_valid||destination==null||!identical(plan,_plan))return;
    final confirmed=await showDatabaseFeatureDialog<bool>(context:context,builder:(c)=>AlertDialog(
      title:Text(_tr(c,'پایان اسپرینت و شروع بعدی','Complete and start next sprint')),
      content:Text(_tr(c,'اسپرینت فعلی بسته و اسپرینت بعدی فعال می‌شود.','The current sprint closes and the next becomes active.')),
      actions:[
        TextButton(onPressed:()=>Navigator.pop(c,false),child:Text(_tr(c,'انصراف','Cancel'))),
        FilledButton(onPressed:()=>Navigator.pop(c,true),child:Text(_tr(c,'پایان اسپرینت','Complete sprint'))),
      ],
    ),);
    if(!mounted||!_valid||confirmed!=true||!identical(plan,_plan))return;
    final nextEnd=DateTime.parse(next.end);
    final nextBegin=DateTime.parse(next.start);
    final nextDuration=DateTime.utc(nextEnd.year,nextEnd.month,nextEnd.day)
      .difference(DateTime.utc(nextBegin.year,nextBegin.month,nextBegin.day)).inDays+1;
    final futureStart=DateTime(nextEnd.year,nextEnd.month,nextEnd.day+1);
    final future=Sprint(id:const Uuid().v4(),name:_tr(context,'اسپرینت آینده','Upcoming sprint'),
      start:Sprint.day(futureStart),
      end:Sprint.day(DateTime(futureStart.year,futureStart.month,futureStart.day+nextDuration-1)),);
    await _run((p)=>SprintService.finishAndAdvance(_viewId,p,sprint.id,snapshot,
      next,destination,future,()=>_valid,),selectAfter:next.id,selectNew:true,);
  }

  String _phase(BuildContext c,SprintPhase phase)=>switch(phase){
    SprintPhase.planned=>_tr(c,'آینده','Planned'),
    SprintPhase.active=>_tr(c,'جاری','Active'),
    SprintPhase.closed=>_tr(c,'پایان‌یافته','Closed'),
  };

  @override
  Widget build(BuildContext context){
    final plan=_plan;
    final selected=plan?.find(_selected);
    final scopeCounts = _reviewVisible && plan != null
        ? countSprintReviewRows(plan, _visible)
        : const <SprintReviewScope, int>{};
    final countFormat = NumberFormat.decimalPattern(context.locale.toLanguageTag());
    final field=widget.controller.fieldController.fieldInfos.where((f)=>f.id==plan?.doneField&&f.fieldType==FieldType.Checkbox).firstOrNull;
    final members=selected==null?<String>{}:plan!.rows(selected.id);
    final done=selected?.closedDone??_status.values.where((v)=>v==true).length;
    final total=selected?.closedTotal??members.length;
    final unknown=selected?.phase==SprintPhase.closed?0:members.where((id)=>_status[id]==null).length;
    return AlertDialog(
      title:Text(_tr(context,'مدیریت اسپرینت‌ها','Manage sprints')),
      content:SizedBox(width:620,height:460,child:Column(
        crossAxisAlignment:CrossAxisAlignment.stretch,children:[
        Text(_tr(context,'وظایف به ردیف‌های واقعی این نما متصل‌اند. پیشرفت از چک‌باکس انتخابی محاسبه می‌شود.',
          'Tasks are real rows in this view. Progress uses the chosen checkbox property.',),
          style:Theme.of(context).textTheme.bodySmall,),
        if(_busy) const LinearProgressIndicator(),
        if(_error) Text(_tr(context,'عملیات تأیید نشد؛ دسترسی یا تغییر هم‌زمان را بررسی و تازه‌سازی کنید.',
          'Operation not confirmed. Refresh and check access or concurrent changes.',),
          style:TextStyle(color:Theme.of(context).colorScheme.error),),
        if(plan!=null)...[
          SingleChildScrollView(scrollDirection:Axis.horizontal,child:Row(children:[
            ChoiceChip(
              label: Text('sprintVisibleReview.all'.tr()),
              selected: _reviewVisible,
              onSelected: _busy ? null : (_) {
                setState(() => _reviewVisible = true);
                _loadTitles();
              },
            ),
            ChoiceChip(label:Text(_tr(context,'بک‌لاگ','Backlog')),selected:!_reviewVisible&&selected==null,
              onSelected:_busy?null:(_)=>_select(null),),
            for(final sprint in plan.sprints)
              ChoiceChip(label:Text('${sprint.name} · ${_phase(context,sprint.phase)}'),
                selected:!_reviewVisible&&selected?.id==sprint.id,onSelected:_busy?null:(_)=>_select(sprint.id),),
            if(widget.editable) TextButton.icon(onPressed:_canEdit?_create:null,
              icon:const Icon(Icons.add,size:16),label:Text(_tr(context,'اسپرینت جدید','New sprint')),),
          ],),),
          if(widget.editable) TextButton.icon(onPressed:_canEdit?_configure:null,
            icon:const Icon(Icons.check_box_outlined,size:16),
            label:Text(field==null?_tr(context,'انتخاب ویژگی تکمیل','Choose completion property'):
              _tr(context,'تکمیل: ${field.name}','Done: ${field.name}'),),),
          if(selected!=null && !_reviewVisible)...[
            Text('${_day(context,selected.start)} — ${_day(context,selected.end)}'),
            Text(_tr(context,'$done از $total انجام شده${unknown>0?' · $unknown نامشخص':''}',
              '$done of $total completed${unknown>0?' · $unknown unknown':''}',),),
            LinearProgressIndicator(value:total==0?0.0:done/total),
            if(_statusError) Text(_tr(context,'وضعیت همه وظایف مشخص نیست؛ چک‌باکس و ردیف‌ها را بررسی کنید.',
              'Some task statuses are unknown. Check the completion field and rows.',),),
            if(widget.editable) Wrap(children:[
              if(selected.phase!=SprintPhase.closed)
                TextButton(onPressed:_canEdit?()=>_edit(selected):null,
                  child:Text(_tr(context,'ویرایش اسپرینت','Edit sprint')),),
              if(selected.phase==SprintPhase.planned)
                TextButton(onPressed:_canEdit&&plan.active==null?
                  ()=>_run((p)=>SprintService.start(_viewId,p,selected.id,()=>_valid)):null,
                  child:Text(_tr(context,'شروع اسپرینت','Start sprint')),),
              if(selected.phase==SprintPhase.active)
                TextButton(onPressed:_canEdit?()=>_finish(selected):null,
                  child:Text(_tr(context,'پایان اسپرینت','Complete sprint')),),
            ],),
          ],
          if (_reviewVisible && _openRowError)
            Text('sprintVisibleReview.openFailed'.tr(),
              style: TextStyle(color: Theme.of(context).colorScheme.error),),
          if (_reviewVisible)
            Wrap(
              spacing: 6,
              children: [
                for (final scope in SprintReviewScope.values)
                  ChoiceChip(
                    label: Text(
                      '${'sprintVisibleReview.scope.${scope.name}'.tr()} · ${countFormat.format(scopeCounts[scope] ?? 0)}',
                      semanticsLabel: 'sprintVisibleReview.scopeCount'.tr(
                        namedArgs: {
                          'scope': 'sprintVisibleReview.scope.${scope.name}'.tr(),
                          'count': countFormat.format(scopeCounts[scope] ?? 0),
                        },
                      ),
                    ),
                    selected: _reviewScope == scope,
                    onSelected: _busy ? null : (_) => setState(() {
                      if (_reviewScope == scope) return;
                      _reviewScope = scope;
                      _reviewOutcome = SprintCloseOutcome.all;
                      _openRowError = false;
                      if (scope == SprintReviewScope.backlog && _reviewBySprintName) {
                        _reviewBySprintName = false;
                        _query = '';
                      }
                      _reviewQueryEpoch++;
                    }),
                  ),
              ],
            ),
          if (_reviewVisible &&
              (_reviewScope == SprintReviewScope.all ||
                  _reviewScope == SprintReviewScope.closed) &&
              (_reviewOutcome != SprintCloseOutcome.all || _visible.any((id) {
                final sprintId = plan.assignments[id];
                return sprintId != null && plan.find(sprintId)?.phase == SprintPhase.closed;
              })))
            InputDecorator(
              decoration: InputDecoration(labelText: 'sprintVisibleReview.outcomeLabel'.tr()),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<SprintCloseOutcome>(
                  value: _reviewOutcome,
                  isExpanded: true,
                  isDense: true,
                  items: SprintCloseOutcome.values.map((outcome) => DropdownMenuItem(
                    value: outcome,
                    child: Text('sprintVisibleReview.outcome.${outcome.name}'.tr()),
                  ),).toList(growable: false),
                  onChanged: _busy ? null : (outcome) {
                    if (outcome == null || _reviewOutcome == outcome) return;
                    setState(() {
                      _reviewOutcome = outcome;
                      _openRowError = false;
                      _reviewQueryEpoch++;
                    });
                  },
                ),
              ),
            ),
          if (_reviewVisible &&
              _reviewScope != SprintReviewScope.backlog &&
              _reviewScope != SprintReviewScope.active)
            InputDecorator(
              decoration: InputDecoration(
                labelText: 'sprintVisibleReview.orderLabel'.tr(),
              ),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<SprintReviewOrder>(
                  value: _reviewOrder,
                  isExpanded: true,
                  items: [
                    for (final order in SprintReviewOrder.values)
                      DropdownMenuItem(
                        value: order,
                        child: Text(
                          _reviewScope == SprintReviewScope.planning &&
                                  order == SprintReviewOrder.view
                              ? 'sprintVisibleReview.planningOrder'.tr()
                              : 'sprintVisibleReview.order.${order.name}'.tr(),
                        ),
                      ),
                  ],
                  onChanged: _busy ? null : (order) {
                    if (order != null) {
                      setState(() => _reviewOrder = order);
                    }
                  },
                ),
              ),
            ),
          if (_reviewVisible && _reviewScope != SprintReviewScope.backlog)
            SwitchListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text('sprintVisibleReview.searchBySprintName'.tr()),
              value: _reviewBySprintName,
              onChanged: _busy ? null : (value) => setState(() {
                _reviewBySprintName = value;
                _query = '';
                _reviewQueryEpoch++;
              }),
            ),
          SprintReviewSearchField(
            key: ValueKey(_reviewVisible),
            query: _query,
            label: _reviewBySprintName
                ? 'sprintVisibleReview.searchBySprintName'.tr()
                : _tr(context, 'جست‌وجوی وظایف', 'Search tasks'),
            clearLabel: 'sprintVisibleReview.clearSearch'.tr(),
            resetReviewLabel: 'sprintVisibleReview.resetTaskReview'.tr(),
            onResetReview: _reviewVisible && !_busy &&
                    (_query.isNotEmpty || _reviewBySprintName ||
                     _reviewOrder != SprintReviewOrder.view ||
                     _reviewOutcome != SprintCloseOutcome.all)
                ? () => setState(() {
                    _query = '';
                    _reviewBySprintName = false;
                    _reviewOrder = SprintReviewOrder.view;
                    _reviewOutcome = SprintCloseOutcome.all;
                    _reviewQueryEpoch++;
                  })
                : null,
            onChanged: (value) => setState(() {
              _query = value;
              _reviewQueryEpoch++;
            }),
          ),
        ],
        Expanded(child:plan==null
          ?Center(child:Text(_tr(context,'اسپرینت‌ها در دسترس نیستند','Sprints unavailable')))
          :_reviewVisible
          ? SprintVisibleReview(
              plan: plan,
              visibleIds: _visible,
              titles: _titles,
              query: _query,
              scope: _reviewScope,
              order: _reviewOrder,
              outcome: _reviewOutcome,
              outcomeEmptyLabel: 'sprintVisibleReview.outcomeEmpty'.tr(),
              scopeEmptyLabel: switch (_reviewScope) {
                SprintReviewScope.planning => 'sprintVisibleReview.scopeEmpty.planning'.tr(),
                SprintReviewScope.active => 'sprintVisibleReview.scopeEmpty.active'.tr(),
                SprintReviewScope.planned =>
                  'sprintVisibleReview.scopeEmpty.planned'.tr(),
                SprintReviewScope.closed =>
                  'sprintVisibleReview.scopeEmpty.closed'.tr(),
                SprintReviewScope.backlog => 'sprintVisibleReview.scopeEmpty.backlog'.tr(),
                SprintReviewScope.all => null,
              },
              backlogLabel: 'sprintVisibleReview.backlog'.tr(),
              untitledLabel: 'sprintVisibleReview.untitled'.tr(),
              emptyLabel: 'sprintVisibleReview.empty'.tr(),
              noMatchLabel: 'sprintVisibleReview.noMatch'.tr(),
              searchBySprintName: _reviewBySprintName,
              persianCalendar: context.locale.languageCode == 'fa',
              noSprintMatchLabel: 'sprintVisibleReview.noSprintMatch'.tr(),
              formatSearchCounts: (sprints, tasks) =>
                  'sprintVisibleReview.searchResultCount'.tr(
                    namedArgs: {
                      'sprints': countFormat.format(sprints),
                      'tasks': countFormat.format(tasks),
                    },
                  ),
              formatCloseCounts: (counts) =>
                  'sprintVisibleReview.closeCounts'.tr(
                    namedArgs: {
                      'finished': countFormat.format(counts.finished),
                      'unfinished': countFormat.format(counts.unfinished),
                      'unknown': countFormat.format(counts.unknown),
                    },
                  ),
              copyLabels: (
                action: 'sprintVisibleReview.copyReview'.tr(),
                heading: 'sprintVisibleReview.copyReviewHeading'.tr(),
                success: 'sprintVisibleReview.copyReviewSuccess'.tr(),
                failure: 'sprintVisibleReview.copyReviewFailed'.tr(),
              ),
              planningLabels: (
                next: 'sprintVisibleReview.planningNext'.tr(),
                lastClosed: 'sprintVisibleReview.planningLastClosed'.tr(),
              ),
              formatCopyGroup: (sprint, count, planningLabel) {
                final label = sprint?.name.replaceAll(RegExp(r'\s+'), ' ').trim() ??
                    'sprintVisibleReview.backlog'.tr();
                final scope = sprint == null ? label :
                    '$label · ${planningLabel ?? _phase(context, sprint.phase)}';
                return 'sprintVisibleReview.scopeCount'.tr(
                  namedArgs: {'scope': scope, 'count': countFormat.format(count)},
                );
              },
              closedResultLabels: (
                done: 'sprintVisibleReview.doneAtClose'.tr(),
                unfinished: 'sprintVisibleReview.unfinishedAtClose'.tr(),
                unknown: 'sprintVisibleReview.unknownAtClose'.tr(),
              ),
              onOpen: widget.canOpen == null || _busy || _openingRow ? null : _openReviewRow,
            )
          :Builder(builder:(c){
            final visible=_visible;
            final rows=(selected==null?visible.where((id)=>!plan.assignments.containsKey(id)):
                members).where((id)=>PersianSearch.compact(_query).isEmpty||
                  PersianSearch.matches(_title(id),_query),).toList();
            if(rows.isEmpty) return Center(child:Text(_tr(c,'وظیفه‌ای وجود ندارد','No tasks')));
            return ListView.builder(itemCount:rows.length,itemBuilder:(c,index){
              final id=rows[index];
              final closed = selected?.phase == SprintPhase.closed;
              final status = closed ? sprintCompletionAtClose(selected, id) : _status[id];
              final notes = [
                if (closed) switch (status) {
                  true => 'sprintVisibleReview.doneAtClose'.tr(),
                  false => 'sprintVisibleReview.unfinishedAtClose'.tr(),
                  null => 'sprintVisibleReview.unknownAtClose'.tr(),
                },
                if (!visible.contains(id)) _tr(c,'خارج از فیلتر جاری یا حذف‌شده','Outside current filter or deleted'),
              ];
              return ListTile(dense:true,
                leading:selected!=null&&selected.phase!=SprintPhase.closed&&status!=null&&
                  widget.editable&&visible.contains(id)
                    ?Checkbox(value:status,onChanged:_canEdit?(checked){
                      if(checked!=null) _setDone(id,checked);
                    }:null,)
                    :Icon(status==true?Icons.check_circle_outline:
                      status==false?Icons.radio_button_unchecked:Icons.help_outline,),
                title:Text(_title(id),maxLines:1,overflow:TextOverflow.ellipsis),
                subtitle: notes.isEmpty ? null : Text(notes.join('\n')),
                isThreeLine: notes.length > 1,
                trailing:widget.editable&&selected?.phase!=SprintPhase.closed?IconButton(
                  tooltip:_tr(c,'انتقال وظیفه','Move task'),
                  onPressed:_canEdit?()=>_assign(id):null,icon:const Icon(Icons.swap_horiz),):null,
              );
            },);
          },),),
      ],),),
      actions:[
        TextButton(onPressed:_busy?null:_reload,child:Text(_tr(context,'تازه‌سازی','Refresh'))),
        TextButton(onPressed:()=>Navigator.pop(context),child:Text(_tr(context,'بستن','Close'))),
      ],
    );
  }
}

class _SprintDestination {
  const _SprintDestination(this.id);
  final String? id;
}

class _SprintDraftDialog extends StatefulWidget {
  const _SprintDraftDialog({this.existing,this.confirmNext=false});
  final Sprint? existing;
  final bool confirmNext;
  @override
  State<_SprintDraftDialog> createState()=>_SprintDraftDialogState();
}

class _SprintDraftDialogState extends State<_SprintDraftDialog>{
  final _name=TextEditingController();
  final _start=TextEditingController();
  final _end=TextEditingController();
  bool _initialized=false;

  @override
  void didChangeDependencies(){
    super.didChangeDependencies();
    if(_initialized) return;
    _initialized=true;
    final now=DateTime.now();
    _name.text=widget.existing?.name??'';
    _start.text=_day(context,widget.existing?.start??Sprint.day(now));
    _end.text=_day(context,widget.existing?.end??Sprint.day(DateTime(now.year,now.month,now.day+13)));
  }
  @override
  void dispose(){_name.dispose();_start.dispose();_end.dispose();super.dispose();}

  String? _parse(String value){
    final normalized=PersianSearch.normalize(value).replaceAll('/','-');
    final parts=normalized.split('-');
    if(parts.length!=3||parts.any((p)=>!RegExp(r'^\d+$').hasMatch(p))) return null;
    final y=int.tryParse(parts[0]),m=int.tryParse(parts[1]),d=int.tryParse(parts[2]);
    if(y==null||m==null||d==null||y<1||y>9999||m<1||m>12||d<1||d>31) return null;
    try{
      if(context.locale.languageCode=='fa'){
        final j=Jalali(y,m,d);
        final date=j.toDateTime();
        final round=Jalali.fromDateTime(date);
        if(round.year!=y||round.month!=m||round.day!=d) return null;
        return Sprint.day(date);
      }
      final date=DateTime(y,m,d);
      return date.year==y&&date.month==m&&date.day==d?Sprint.day(date):null;
    } catch (_){return null;}
  }

  @override
  Widget build(BuildContext context){
    final start=_parse(_start.text),end=_parse(_end.text);
    final valid=_name.text.trim().isNotEmpty&&start!=null&&end!=null&&start.compareTo(end)<=0;
    final hint=_tr(context,'۱۴۰۵/۰۹/۱۰','2026-12-01');
    return AlertDialog(
      scrollable:true,title:Text(widget.confirmNext?_tr(context,'تأیید تاریخ اسپرینت بعدی','Confirm next sprint dates'):widget.existing==null?_tr(context,'اسپرینت جدید','New sprint'):
        _tr(context,'ویرایش اسپرینت','Edit sprint'),),
      content:SizedBox(width:420,child:Column(mainAxisSize:MainAxisSize.min,children:[
        TextField(controller:_name,onChanged:(_)=>setState((){}),
          decoration:InputDecoration(labelText:_tr(context,'عنوان','Name')),),
        TextField(controller:_start,onChanged:(_)=>setState((){}),
          decoration:InputDecoration(labelText:_tr(context,'تاریخ شروع','Start date'),hintText:hint,
            errorText:start==null?_tr(context,'تاریخ نامعتبر','Invalid date'):null,),),
        TextField(controller:_end,onChanged:(_)=>setState((){}),
          decoration:InputDecoration(labelText:_tr(context,'تاریخ پایان','End date'),hintText:hint,
            errorText:end==null||(start!=null&&start.compareTo(end)>0)?
              _tr(context,'تاریخ پایان نامعتبر','Invalid end date'):null,),),
      ],),),
      actions:[
        TextButton(onPressed:()=>Navigator.pop(context),child:Text(_tr(context,'انصراف','Cancel'))),
        FilledButton(onPressed:valid?()=>Navigator.pop(context,Sprint(id:widget.existing?.id??const Uuid().v4(),
          name:_name.text.trim(),start:start,end:end,),):null,child:Text(widget.existing==null?
            _tr(context,'ایجاد','Create'):_tr(context,'ذخیره','Save'),),),
      ],
    );
  }
}
