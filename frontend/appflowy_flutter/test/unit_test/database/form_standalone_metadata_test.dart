import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('linked form marker is scoped to the parent database view', () {
    final extra = standaloneFormViewExtra(linkedSourceId: 'source');
    final view = ViewPB(id: 'form', parentViewId: 'source', layout: ViewLayoutPB.Grid, extra: extra);
    expect(isStandaloneFormView(view), isTrue);
    expect(linkedFormSourceId(view), 'source');
    expect(isStandaloneFormView(ViewPB(id: 'form', parentViewId: 'other', layout: ViewLayoutPB.Grid, extra: extra)), isFalse);
    expect(linkedFormSourceId(ViewPB(id: 'independent', layout: ViewLayoutPB.Grid, extra: standaloneFormViewExtra())), isNull);
  });

  test('native Grid with explicit version is a standalone form', () {
    final view = ViewPB(layout: ViewLayoutPB.Grid, extra: standaloneFormViewExtra());
    expect(isStandaloneFormView(view), isTrue);
    expect(isStandaloneFormView(ViewPB(layout: ViewLayoutPB.Grid)), isFalse);
  });
  test('ordinary form configuration and unknown versions are not standalone', () {
    for (final extra in [
      '{"database_form":{"version":1,"fields":[]}}',
      '{"database_form_standalone":{"version":2}}',
      '{"database_form_standalone":true}',
      'not json',
    ]) {
      expect(isStandaloneFormView(ViewPB(layout: ViewLayoutPB.Grid, extra: extra)), isFalse);
    }
    expect(isStandaloneFormView(ViewPB(layout: ViewLayoutPB.Document, extra: standaloneFormViewExtra())), isFalse);
  });
}
