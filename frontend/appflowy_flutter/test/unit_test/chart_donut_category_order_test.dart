import 'package:appflowy/plugins/database/domain/chart_donut_category_order.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('donut category order', () {
    test('keeps saved visible labels first and appends new categories', () {
      expect(
        orderDonutCategoryLabels(
          visibleLabels: ['Backlog', 'Active', 'Done'],
          savedOrder: ['Done', 'Active'],
        ),
        ['Done', 'Active', 'Backlog'],
      );
    });

    test('moves a visible label and preserves saved hidden labels', () {
      expect(
        moveDonutCategory(
          visibleLabels: ['Active', 'Done', 'Backlog'],
          savedOrder: ['Active', 'Done', 'Archived'],
          fromIndex: 2,
          toIndex: 0,
        ),
        ['Backlog', 'Active', 'Done', 'Archived'],
      );
    });

    test('ignores invalid move indexes and removes duplicate metadata', () {
      expect(
        moveDonutCategory(
          visibleLabels: ['Active', 'Done'],
          savedOrder: ['Done', 'Done', 'Archived'],
          fromIndex: 4,
          toIndex: 0,
        ),
        ['Done', 'Archived'],
      );
    });
  });
}
