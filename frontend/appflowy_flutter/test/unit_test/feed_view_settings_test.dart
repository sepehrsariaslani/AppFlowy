import 'dart:convert';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('legacy feed metadata preserves visibility and uses safe defaults', () {
    final value = FeedViewSettings.fromExtra(jsonEncode({
      appFlowyFeedViewSettingsKey: {'show_content': false},
    }),);
    expect(value.showContent, isFalse);
    expect(value.showCover, isTrue);
    expect(value.openMode, FeedOpenMode.center);
    expect(value.propertyLayout, FeedPropertyLayout.compact);
  });

  test('feed presentation settings round trip and ignore unknown values', () {
    const settings = FeedViewSettings(
      openMode: FeedOpenMode.side,
      cardWidth: FeedCardWidth.wide,
      propertyLayout: FeedPropertyLayout.stacked,
    );
    final value = FeedViewSettings.fromExtra(jsonEncode({
      appFlowyFeedViewSettingsKey: settings.toJson(),
    }),);
    expect(value.openMode, settings.openMode);
    expect(value.cardWidth, settings.cardWidth);
    expect(value.propertyLayout, settings.propertyLayout);
    final invalid = FeedViewSettings.fromExtra(jsonEncode({
      appFlowyFeedViewSettingsKey: {'open_mode': 'unknown'},
    }),);
    expect(invalid.openMode, FeedOpenMode.center);
  });
}
