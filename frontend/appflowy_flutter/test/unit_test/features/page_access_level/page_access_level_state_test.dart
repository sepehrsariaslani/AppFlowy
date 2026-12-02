import 'package:appflowy/features/page_access_level/logic/page_access_level_state.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('section remains unknown until the backend confirms visibility', () {
    final state = PageAccessLevelState.initial(ViewPB(id: 'page'));

    expect(state.sectionType, SharedSectionType.unknown);
    expect(state.isPublic, isFalse);
  });
}
