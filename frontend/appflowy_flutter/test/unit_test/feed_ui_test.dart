import 'package:appflowy/plugins/database/widgets/card/feed_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('Feed controls respect desktop and mobile target sizes', (tester) async {
    for (final (platform, expected) in [(TargetPlatform.macOS, 30.0), (TargetPlatform.iOS, 44.0)]) {
      await tester.pumpWidget(MaterialApp(
        theme: ThemeData(platform: platform),
        home: Scaffold(body: Center(child: FeedIconButton(
          tooltip: 'Open', icon: Icons.open_in_new, onPressed: () {},
        ),),),
      ),);
      expect(tester.getSize(find.byType(TextButton)), Size.square(expected));
    }
  });

  testWidgets('Feed action is functional and disabled actions cannot fire', (tester) async {
    var count = 0;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: Column(children: [
      FeedAction(label: 'New', primary: true, onPressed: () => count++),
      const FeedAction(label: 'Disabled', onPressed: null),
    ],),),),);
    await tester.tap(find.text('New'));
    await tester.tap(find.text('Disabled'));
    expect(count, 1);
  });
}
