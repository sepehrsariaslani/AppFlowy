import 'package:appflowy/workspace/application/view_title/breadcrumb_path.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('guest retains first accessible page after workspace and space filtering', () {
    final pages = [
      ViewPB(id:'root', parentViewId:'root'),
      ViewPB(id:'space', parentViewId:'root', extra:'{"is_space":true}'),
      ViewPB(id:'a', parentViewId:'space'),
      ViewPB(id:'b', parentViewId:'a'),
    ];
    expect(BreadcrumbPath.visible(pages, workspaceId:'root', guest:true).map((v)=>v.id), ['a','b']);
    expect(BreadcrumbPath.visible(pages, workspaceId:'root', guest:false).map((v)=>v.id), ['space','a','b']);
  });
  test('compact hides every parent but never current page', () {
    expect(BreadcrumbPath.hiddenIndices(6, compact:true), [0,1,2,3,4]);
    expect(BreadcrumbPath.hiddenIndices(6, compact:false), [1,2,3]);
    expect(BreadcrumbPath.hiddenIndices(1, compact:true), isEmpty);
  });
}
