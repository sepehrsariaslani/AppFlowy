import 'package:appflowy/plugins/database/application/row/task_dependency_graph.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('multiple prerequisites are supported and ordered before dependent', () {
    final graph = TaskDependencyGraph.empty()
        .change('c','a',add:true).change('c','b',add:true)
        .change('d','c',add:true);
    expect(graph.before('c'), {'a','b'});
    expect(graph.after('c'), {'d'});
    final order = graph.topologicalOrder();
    expect(order.indexOf('a'), lessThan(order.indexOf('c')));
    expect(order.indexOf('b'), lessThan(order.indexOf('c')));
    expect(order.indexOf('c'), lessThan(order.indexOf('d')));
  });
  test('self, duplicate and transitive cycles are rejected', () {
    final graph = TaskDependencyGraph.empty().change('b','a',add:true)
        .change('c','b',add:true);
    expect(graph.canAdd('a','c'), isFalse);
    expect(graph.canAdd('a','a'), isFalse);
    expect(graph.canAdd('b','a'), isFalse);
    expect(() => graph.change('a','c',add:true), throwsFormatException);
  });
  test('remove affects only the requested edge', () {
    final graph = TaskDependencyGraph.empty().change('c','a',add:true)
        .change('c','b',add:true);
    expect(graph.change('c','a',add:false).before('c'), {'b'});
    expect(graph.before('c'), {'a','b'});
  });
  test('round trip preserves unrelated metadata and rejects corrupt graph', () {
    final extra = <String,dynamic>{'unrelated': true};
    final graph = TaskDependencyGraph.empty().change('b','a',add:true);
    graph.write(extra);
    expect(TaskDependencyGraph.read(extra).before('b'), {'a'});
    expect(extra['unrelated'], isTrue);
    expect(() => TaskDependencyGraph.read({TaskDependencyGraph.metadataKey:{
      'version':1,'prerequisites':{'a':['b'],'b':['a']},
    },}), throwsFormatException,);
    expect(() => TaskDependencyGraph.read({TaskDependencyGraph.metadataKey:{
      'version':2,'prerequisites':{},
    },}), throwsFormatException,);
  });
  test('disabling dependencies preserves saved edges', () {
    final graph = TaskDependencyGraph.empty().change('b','a',add:true).setEnabled(false);
    final extra = <String,dynamic>{};
    graph.write(extra);
    final loaded = TaskDependencyGraph.read(extra);
    expect(loaded.enabled, isFalse);
    expect(loaded.setEnabled(true).before('b'), {'a'});
  });
  test('deep graph traversal is iterative', () {
    final graph = TaskDependencyGraph.read({TaskDependencyGraph.metadataKey:{
      'version':1,'prerequisites':{for(var i=1;i<2000;i++) '$i':['${i-1}']},
    },});
    expect(graph.topologicalOrder().length, 2000);
    expect(graph.canAdd('0','1999'), isFalse);
  });
  test('date-only end is inclusive; timed equality is allowed', () {
    final end = DateTime(2026,12,1,10);
    expect(TaskDependencyGraph.overlaps(DateTime(2026,12,1,11),end,timed:false), isTrue);
    expect(TaskDependencyGraph.overlaps(DateTime(2026,12,2),end,timed:false), isFalse);
    expect(TaskDependencyGraph.overlaps(end,end,timed:true), isFalse);
    expect(TaskDependencyGraph.overlaps(DateTime(2026,12,1,9),end,timed:true), isTrue);
  });
}
