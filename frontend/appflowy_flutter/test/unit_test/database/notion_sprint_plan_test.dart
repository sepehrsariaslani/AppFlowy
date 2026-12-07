import 'package:appflowy/plugins/database/application/row/sprint_plan.dart';
import 'package:flutter_test/flutter_test.dart';

Sprint sprint(String id) => Sprint(id:id,name:id,start:'2026-12-01',end:'2026-12-14');
SprintPlan plan() => SprintPlan.empty().create(sprint('a')).create(sprint('b')).configure('done');

void main() {
  test('backlog and unique assignment', () {
    final p = plan().assign('r','a').assign('r','b');
    expect(p.rows('a'),isEmpty);
    expect(p.rows('b'),{'r'});
    expect(p.assign('r',null).assignments,isEmpty);
  });
  test('only one active sprint', () {
    final p = plan().start('a');
    expect(p.active?.id,'a');
    expect(()=>p.start('b'),throwsStateError);
  });
  test('finish retains done rows and rolls unfinished to planned sprint', () {
    final p = plan().start('a').assign('x','a').assign('y','a');
    final next = p.finish('a',{'x':true,'y':false},'b');
    expect(next.find('a')?.closedTotal,2);
    expect(next.find('a')?.closedDone,1);
    expect(next.assignments,{'x':'a','y':'b'});
    expect(next.active,isNull);
    expect(()=>next.assign('x','b'),throwsStateError);
  });
  test('unknown or changed snapshot cannot close', () {
    final p=plan().start('a').assign('r','a');
    expect(()=>p.finish('a',{'r':null},null),throwsStateError);
    expect(()=>p.finish('a',{},null),throwsStateError);
    expect(p.finish('a',{'r':false},null).assignments,isEmpty);
  });
  test('editing dates and name preserves active state and row assignments', () {
    final p=plan().start('a').assign('r','a');
    final edited=p.edit(const Sprint(id:'a',name:'Updated',start:'2026-12-02',end:'2026-12-20'));
    expect(edited.active?.name,'Updated');
    expect(edited.active?.start,'2026-12-02');
    expect(edited.assignments,p.assignments);
    final closed=edited.finish('a',{'r':true},null);
    expect(()=>closed.edit(sprint('a')),throwsStateError);
  });
  test('complete activates next and creates successor while preserving unfinished history', () {
    final p=plan().start('a').assign('x','a').assign('y','a');
    const next=Sprint(id:'b',name:'b',start:'2026-12-15',end:'2026-12-28');
    const future=Sprint(id:'c',name:'c',start:'2026-12-29',end:'2027-01-11');
    final updated=p.finishAndAdvance('a',{'x':true,'y':false},nextDraft:next,
      unfinishedDestination:'keep',futureDraft:future,);
    expect(updated.active?.id,'b');
    expect(updated.upcoming.single.id,'c');
    expect(updated.last?.id,'a');
    expect(updated.last?.closedCompletion,{'x':true,'y':false});
    expect(updated.rows('a'),{'x','y'});
  });
  test('complete rolls incomplete to next and preserves original snapshot', () {
    final p=plan().start('a').assign('x','a').assign('y','a');
    const next=Sprint(id:'b',name:'b',start:'2026-12-15',end:'2026-12-28');
    const future=Sprint(id:'c',name:'c',start:'2026-12-29',end:'2027-01-11');
    final updated=p.finishAndAdvance('a',{'x':true,'y':false},nextDraft:next,
      unfinishedDestination:'next',futureDraft:future,);
    expect(updated.assignments,{'x':'a','y':'b'});
    expect(updated.find('a')?.closedCompletion,{'x':true,'y':false});
  });
  test('versioned persistence preserves other metadata', () {
    final p=plan().assign('r','b');
    final extra=<String,dynamic>{'unrelated':true};
    p.write(extra);
    expect(SprintPlan.read(extra).fingerprint,p.fingerprint);
    expect(extra['unrelated'],isTrue);
    expect(()=>SprintPlan.read({SprintPlan.metadataKey:{'version':2}}),throwsFormatException);
  });
  test('invalid calendar dates and backwards ranges rejected', () {
    expect(Sprint.validDay('2026-02-30'),isFalse);
    expect(Sprint.validDay('2024-02-29'),isTrue);
    expect(()=>plan().create(const Sprint(id:'c',name:'c',start:'2026-12-14',end:'2026-12-01')),
      throwsFormatException,);
  });
}
