import 'package:appflowy/plugins/database/widgets/card/card_bloc.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('a view-specific property selection overrides database visibility', () {
    expect(
      isCardPropertyVisible(
        fieldId: 'hidden-property',
        isPrimary: false,
        forcePrimary: true,
        feedMode: false,
        globallyVisible: false,
        visiblePropertyIds: {'hidden-property'},
      ),
      isTrue,
    );
  });

  test('an explicit view selection hides properties omitted from that view', () {
    expect(
      isCardPropertyVisible(
        fieldId: 'other-property',
        isPrimary: false,
        forcePrimary: true,
        feedMode: false,
        globallyVisible: true,
        visiblePropertyIds: {'selected-property'},
      ),
      isFalse,
    );
  });

  test('cards without a view selection keep database visibility', () {
    expect(
      isCardPropertyVisible(
        fieldId: 'property',
        isPrimary: false,
        forcePrimary: true,
        feedMode: false,
        globallyVisible: false,
      ),
      isFalse,
    );
    expect(
      isCardPropertyVisible(
        fieldId: 'property',
        isPrimary: false,
        forcePrimary: true,
        feedMode: false,
        globallyVisible: true,
      ),
      isTrue,
    );
  });

  test('primary properties stay visible for gallery and feed cards', () {
    for (final feedMode in [false, true]) {
      expect(
        isCardPropertyVisible(
          fieldId: 'title',
          isPrimary: true,
          forcePrimary: !feedMode,
          feedMode: feedMode,
          globallyVisible: false,
          visiblePropertyIds: const {},
        ),
        isTrue,
      );
    }
  });
}
