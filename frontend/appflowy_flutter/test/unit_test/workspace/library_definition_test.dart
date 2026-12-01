import 'package:appflowy/workspace/presentation/library/workspace_library.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('library definitions are versioned metadata on real pages', () {
    for (final kind in LibraryKind.values) {
      final view = ViewPB(id: 'page', extra: LibraryDefinition.extra(kind));
      expect(LibraryDefinition.kind(view), kind);
    }
  });

  test('ordinary and malformed pages are not classified as definitions', () {
    for (final extra in [
      '',
      '{',
      '{"is_space":true}',
      '{"appflowyLibraryDefinition":{"version":2,"kind":"agent"}}',
      '{"appflowyLibraryDefinition":{"version":1,"kind":"unknown"}}',
    ]) {
      expect(LibraryDefinition.kind(ViewPB(extra: extra)), isNull);
    }
  });
}
