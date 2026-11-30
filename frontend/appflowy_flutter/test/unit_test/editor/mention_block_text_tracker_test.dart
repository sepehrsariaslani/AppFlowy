import 'dart:async';

import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_block_text_tracker.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('composes successive edits before out-of-order rendering finishes',
      () async {
    final renders = <String, Completer<String>>{};
    final published = <String>[];
    final errors = <Object>[];
    final tracker = MentionBlockTextTracker(
      initialDelta: Delta()..insert('A'),
      render: (delta) {
        final text = delta.toPlainText();
        return (renders[text] = Completer<String>()).future;
      },
      onContent: published.add,
      onError: errors.add,
    );

    final first =
        tracker.handle(DeltaTypePB.Updated, '[{"retain":1},{"insert":"B"}]');
    final second =
        tracker.handle(DeltaTypePB.Updated, '[{"retain":2},{"insert":"C"}]');
    expect(renders.keys, ['AB', 'ABC']);
    renders['ABC']!.complete('ABC resolved');
    await second;
    renders['AB']!.complete('AB stale');
    await first;
    expect(published, ['ABC resolved']);
    expect(errors, isEmpty);
  });

  test('deletion invalidates pending render and inserted text resumes updates',
      () async {
    final firstRender = Completer<String>();
    final published = <String>[];
    final tracker = MentionBlockTextTracker(
      initialDelta: Delta()..insert('old'),
      render: (delta) => delta.toPlainText() == 'old!'
          ? firstRender.future
          : Future.value(delta.toPlainText()),
      onContent: published.add,
      onError: (error) => fail('Unexpected error: $error'),
    );

    final pending =
        tracker.handle(DeltaTypePB.Updated, '[{"retain":3},{"insert":"!"}]');
    await tracker.handle(DeltaTypePB.Removed, '');
    await tracker.handle(DeltaTypePB.Updated, '[{"insert":"ignored"}]');
    await tracker.handle(DeltaTypePB.Inserted, '[{"insert":"restored"}]');
    await tracker.handle(DeltaTypePB.Updated, '[{"retain":8},{"insert":"!"}]');
    firstRender.complete('stale');
    await pending;
    expect(published, ['', 'restored', 'restored!']);
  });

  test('malformed update keeps the previous base and disposal cancels delivery',
      () async {
    final pendingRender = Completer<String>();
    final published = <String>[];
    final errors = <Object>[];
    final tracker = MentionBlockTextTracker(
      initialDelta: Delta()..insert('A'),
      render: (delta) {
        expect(delta.toPlainText(), 'AB');
        return pendingRender.future;
      },
      onContent: published.add,
      onError: errors.add,
    );
    await tracker.handle(DeltaTypePB.Updated, 'invalid json');
    final pending =
        tracker.handle(DeltaTypePB.Updated, '[{"retain":1},{"insert":"B"}]');
    tracker.dispose();
    pendingRender.complete('AB');
    await pending;
    await tracker.handle(DeltaTypePB.Removed, '');
    expect(errors, hasLength(1));
    expect(published, isEmpty);
  });
}
