import 'package:appflowy/plugins/database/application/row/sub_item_tree.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('nested rows retain order and can be collapsed', () {
    final tree = SubItemTree.empty().move('b', 'a').move('c', 'b');
    final entries = tree.project(['c', 'b', 'a', 'd'], {});
    expect(entries.map((e) => e.id), ['a', 'b', 'c', 'd']);
    expect(entries.map((e) => e.depth), [0, 1, 2, 0]);
    expect(tree.project(['a', 'b', 'c', 'd'], {'b'}).map((e) => e.id), ['a','b','d']);
  });

  test('self and descendant moves are rejected', () {
    final tree = SubItemTree.empty().move('b','a').move('c','b');
    expect(tree.canMove('a','c'), isFalse);
    expect(() => tree.move('a','a'), throwsFormatException);
    expect(tree.move('b', null).parents, {'c':'b'});
  });

  test('filtered parent promotes child without changing stored links', () {
    final tree = SubItemTree.empty().move('b','a').move('c','b');
    expect(tree.project(['b','c'], {}).map((e) => e.depth), [0,1]);
    expect(tree.parents['b'], 'a');
  });

  test('round trip preserves unrelated metadata and rejects corrupt data', () {
    final extra = <String,dynamic>{'unrelated': true};
    SubItemTree.empty().move('b','a').write(extra);
    expect(SubItemTree.read(extra).parents, {'b':'a'});
    expect(extra['unrelated'], isTrue);
    expect(() => SubItemTree.read({SubItemTree.metadataKey: {
      'version':1, 'parents': {'a':'b','b':'a'},
    },}), throwsFormatException,);
    expect(() => SubItemTree.read({SubItemTree.metadataKey: {
      'version':2, 'parents': {},
    },}), throwsFormatException,);
  });

  test('sub-items enable state preserves existing relationships and flat projection', () {
    final tree=SubItemTree.empty().move('b','a');
    final disabled=tree.setEnabled(false);
    final extra=<String,dynamic>{};
    disabled.write(extra);
    final loaded=SubItemTree.read(extra);
    expect(loaded.enabled,isFalse);
    expect(loaded.parents,{'b':'a'});
    expect(loaded.project(['b','a'],{}).map((e)=>e.depth),[0,0]);
    expect(loaded.setEnabled(true).project(['b','a'],{}).map((e)=>e.id),['a','b']);
  });
  test('legacy hierarchy metadata remains enabled', () {
    final tree=SubItemTree.read({SubItemTree.metadataKey:{
      'version':1,'parents':{'child':'parent'},
    },});
    expect(tree.enabled,isTrue);
  });
  test('deep nesting projects iteratively', () {
    final extra = {SubItemTree.metadataKey: {
      'version': 1, 'parents': {for(var i=1;i<2000;i++) '$i':'${i-1}'},
    },};
    final tree = SubItemTree.read(extra);
    final rows = List.generate(2000, (i) => '$i');
    expect(tree.project(rows, {}).last.depth, 1999);
  });
}
