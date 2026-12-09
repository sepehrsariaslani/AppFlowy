import 'dart:async';

import 'package:appflowy/plugins/document/application/local_page_index_refresh.dart';
import 'package:appflowy_backend/protobuf/flowy-document/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-notification/subject.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('only relevant notifications invalidate the local index', () {
    final update = SubscribeObject(
      source: 'Document',
      ty: DocumentNotification.DidReceiveUpdate.value,
    );
    expect(invalidatesLocalPageIndex(update, documents: true), isTrue);
    expect(invalidatesLocalPageIndex(update, documents: false), isFalse);
    expect(
      invalidatesLocalPageIndex(
        SubscribeObject(
          source: 'Workspace',
          ty: FolderNotification.DidUpdateChildViews.value,
        ),
        documents: false,
      ),
      isTrue,
    );
    expect(
      invalidatesLocalPageIndex(
        SubscribeObject(
          source: 'Workspace',
          ty: FolderNotification.DidUpdateRecentViews.value,
        ),
        documents: true,
      ),
      isFalse,
    );
    expect(
      invalidatesLocalPageIndex(
        SubscribeObject(
          source: 'User',
          ty: UserNotification.DidOpenWorkspace.value,
        ),
        documents: true,
      ),
      isTrue,
    );
  });

  testWidgets('invalidates immediately and coalesces while a scan drains',
      (tester) async {
    final events = StreamController<SubscribeObject>.broadcast(sync: true);
    final first = Completer<void>();
    var invalidations = 0;
    var loads = 0;
    final refresh = LocalPageIndexRefresh(
      events: events.stream,
      documents: true,
      onInvalidate: () => invalidations++,
      reload: () async {
        loads++;
        if (loads == 1) await first.future;
      },
    );
    refresh.start();
    expect(loads, 1);
    final event = SubscribeObject(
      source: 'Workspace',
      ty: FolderNotification.DidUpdateView.value,
    );
    events.add(event);
    events.add(event);
    expect(invalidations, 3);
    await tester.pump(const Duration(milliseconds: 400));
    expect(loads, 1);
    first.complete();
    await tester.pump();
    expect(loads, 2);
    refresh.stop();
    events.add(event);
    await tester.pump(const Duration(milliseconds: 400));
    expect(loads, 2);
    await events.close();
  });
}
