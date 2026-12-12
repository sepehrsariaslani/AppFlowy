import 'package:appflowy/plugins/database/application/row/subgroup_model.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const buckets=[SubgroupBucket('option:a','Same'),SubgroupBucket('option:b','Same'),
    SubgroupBucket(SubgroupModel.empty,''),];
  test('multi-select duplicates across groups but not within one group',(){
    final groups=SubgroupModel.partition(rows:['r2','r1','r2','r3'],id:(String s)=>s,
      buckets:buckets,values:{'r2':{'option:a','option:b'},'r1':{'option:a'},'r3':{'empty'}},
      hideEmpty:false,);
    expect(groups[0].rows,['r2','r1']);
    expect(groups[1].rows,['r2']);
    expect(groups[2].rows,['r3']);
  });
  test('unknown and invalid keys do not disappear',(){
    final groups=SubgroupModel.partition(rows:['a','b'],id:(String s)=>s,buckets:buckets,
      values:{'b':{'missing','unknown'}},hideEmpty:true,);
    expect(groups.single.bucket.id,SubgroupModel.unknown);
    expect(groups.single.rows,['a','b']);
  });
  test('hide empty applies to configured groups only',(){
    final groups=SubgroupModel.partition(rows:<String>[],id:(String s)=>s,buckets:buckets,
      values:{},hideEmpty:false,);
    expect(groups.length,3);
  });
  test('checkbox decodes real protobuf value and empty as unchecked',(){
    final field=FieldPB(fieldType:FieldType.Checkbox);
    expect(SubgroupModel.decode(field,[]),{SubgroupModel.unchecked});
    expect(SubgroupModel.decode(field,CheckboxCellDataPB(isChecked:true).writeToBuffer()),
      {SubgroupModel.checked},);
  });
  test('select cell uses option id not duplicate display names',(){
    final a=SelectOptionPB(id:'a',name:'Same'),b=SelectOptionPB(id:'b',name:'Same');
    final field=FieldPB(fieldType:FieldType.MultiSelect,
      typeOptionData:MultiSelectTypeOptionPB(options:[a,b]).writeToBuffer(),);
    expect(SubgroupModel.decode(field,SelectOptionCellDataPB(selectOptions:[b]).writeToBuffer()),
      {'option:b'},);
  });
  test('board lanes align all primary columns and count unique row IDs',(){
    final lanes=buildSubgroupBoardLanes(
      columns:[const SubgroupBoardColumn('todo',['r','s']),
        const SubgroupBoardColumn('done',['r','t']),],
      rowId:(String s)=>s,buckets:buckets,
      values:{'r':{'option:a','option:b'},'s':{'option:a'},'t':{'empty'}},
      hideEmpty:true,);
    expect(lanes.map((l)=>l.bucket.id),['option:a','option:b','empty']);
    expect(lanes.first.columns['todo'],['r','s']);
    expect(lanes.first.columns['done'],['r']);
    expect(lanes.first.uniqueCount,2);
    expect(lanes[1].uniqueCount,1);
  });
  test('board column count ignores temporary and duplicate cards', () {
    const rows = ['r', 's', 'r', '', 'new_card'];
    expect(countSubgroupBoardRows(rows, (id) => id), 2);
    expect(countSubgroupBoardRows(const <String>[], (id) => id), 0);
  });

  test('board empty intersections and unknown values retain alignment',(){
    final lanes=buildSubgroupBoardLanes(
      columns:[const SubgroupBoardColumn('left',['x']),
        const SubgroupBoardColumn<String>('right',[]),],
      rowId:(String s)=>s,buckets:buckets,values:{},hideEmpty:true,);
    expect(lanes.single.bucket.id,SubgroupModel.unknown);
    expect(lanes.single.columns['left'],['x']);
    expect(lanes.single.columns['right'],isNull);
  });
  test('metadata round trip and invalid version',(){
    final extra=<String,dynamic>{'other':true};
    const settings=SubgroupSettings(fieldId:'x',hideEmpty:true);
    settings.write(extra);
    expect(SubgroupSettings.read(extra).same(settings),isTrue);
    expect(extra['other'],isTrue);
    expect(()=>SubgroupSettings.read({SubgroupSettings.key:{'version':2}}),throwsFormatException);
  });
}
