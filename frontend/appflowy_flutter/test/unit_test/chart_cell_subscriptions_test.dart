import 'package:appflowy/plugins/database/grid/presentation/chart_cell_subscriptions.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('chartCellSubscriptions', () {
    test('dashboard charts rely on the shared source snapshot', () {
      final subscriptions = chartCellSubscriptions(
        usesSharedGridBloc: true,
        rowIds: const ['row-1', 'row-2'],
        fieldIds: const ['group', 'value'],
      );

      expect(subscriptions, isEmpty);
    });

    test('standalone charts keep one subscription per row and field', () {
      final subscriptions = chartCellSubscriptions(
        usesSharedGridBloc: false,
        rowIds: const ['row-1', 'row-2'],
        fieldIds: const ['group', 'value'],
      );

      expect(
        subscriptions.map((subscription) => subscription.key).toSet(),
        {'row-1:group', 'row-1:value', 'row-2:group', 'row-2:value'},
      );
    });
  });
}
