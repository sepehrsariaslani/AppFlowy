import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:flutter_test/flutter_test.dart';

void main(){
  test('direct checkbox starts selection and last toggle exits selection',(){
    final c=GridRowSelectionController();
    addTearDown(c.dispose);
    c.toggle('a');
    expect(c.isSelecting,isTrue);
    expect(c.selectedRowIds,{'a'});
    c.toggle('a');
    expect(c.isSelecting,isFalse);
    expect(c.selectedRowIds,isEmpty);
  });
  test('shift extends in current visible order only',(){
    final c=GridRowSelectionController();
    addTearDown(c.dispose);
    c.toggle('a');
    c.toggle('d',orderedRows:['a','c','d'],extend:true);
    expect(c.selectedRowIds,{'a','c','d'});
    c.retainRows({'a','d'});
    expect(c.selectedRowIds,{'a','d'});
  });
  test('header toggle all selects and clears the projected rows',(){
    final c=GridRowSelectionController();
    addTearDown(c.dispose);
    c.toggleAll(['a','c']);
    expect(c.selectedRowIds,{'a','c'});
    c.toggleAll(['a','c']);
    expect(c.isSelecting,isFalse);
    expect(c.selectedRowIds,isEmpty);
  });
  test('explicit deletion removes only the deleted row selection',(){
    final c=GridRowSelectionController();
    addTearDown(c.dispose);
    c.toggle('filtered-out');
    c.toggle('deleted');

    c.removeDeletedRows(['deleted']);

    expect(c.selectedRowIds,{'filtered-out'});
    expect(c.isSelecting,isTrue);
  });
}
