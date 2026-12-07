import 'package:appflowy/plugins/database/widgets/card/feed_document_snapshot.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Widget _host(Brightness brightness, TextDirection direction) {
  final tokens = brightness == Brightness.dark
      ? AppFlowyDefaultTheme().dark()
      : AppFlowyDefaultTheme().light();
  return MaterialApp(
    theme: ThemeData(brightness: brightness),
    home: AppFlowyTheme(
      data: tokens,
      child: Directionality(
        textDirection: direction,
        child: const Scaffold(
          body: FeedDocumentSnapshotPage(
            items: [
              FeedDocumentItem('quote', 'Quoted content', 1),
            ],
          ),
        ),
      ),
    ),
  );
}

void main() {
  testWidgets('snapshot block uses semantic surface and radius tokens',
      (tester) async {
    for (final brightness in [Brightness.light, Brightness.dark]) {
      for (final direction in [TextDirection.ltr, TextDirection.rtl]) {
        await tester.pumpWidget(_host(brightness, direction));

        final tokens = brightness == Brightness.dark
            ? AppFlowyDefaultTheme().dark()
            : AppFlowyDefaultTheme().light();
        final selectableText = find.byType(SelectableText);
        final block = tester.widget<Container>(find
            .ancestor(of: selectableText, matching: find.byType(Container))
            .first,);
        final decoration = block.decoration! as BoxDecoration;
        expect(decoration.color, tokens.surfaceContainerColorScheme.layer01);
        expect(decoration.borderRadius,
            BorderRadius.circular(tokens.borderRadius.s),);
        expect(block.padding, EdgeInsets.all(tokens.spacing.m));

        final directionalPadding = tester.widget<Padding>(find.ancestor(
          of: selectableText,
          matching: find.byWidgetPredicate((widget) =>
              widget is Padding && widget.padding is EdgeInsetsDirectional,),
        ).first,);
        expect(
          directionalPadding.padding.resolve(direction).left,
          direction == TextDirection.ltr ? tokens.spacing.l : 0,
        );
        expect(
          directionalPadding.padding.resolve(direction).right,
          direction == TextDirection.rtl ? tokens.spacing.l : 0,
        );
      }
    }
  });
}
