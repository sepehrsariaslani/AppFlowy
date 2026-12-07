import 'dart:convert';

import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/domain/row_page_layout.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('legacy chart metadata keeps the existing vertical chart orientation', () {
    final chart = ChartViewSettings.fromJson({'chart_type': 'bar'});
    expect(chart.horizontal, isFalse);
    expect(chart.omitZero, isFalse);
    expect(chart.sort, 'value_desc');
    final changed = chart.copyWith(horizontal: true, omitZero: true, sort: 'label_asc');
    final restored = ChartViewSettings.fromJson(changed.toJson());
    expect(restored.horizontal, isTrue);
    expect(restored.omitZero, isTrue);
    expect(restored.sort, 'label_asc');
  });

  test('axis bounds, reference lines and chart styles round trip', () {
    const original = ChartViewSettings(axisMin: -10, axisMax: 100,
      referenceLines: [20, 50], showValues: true, showLegend: false,);
    final restored = ChartViewSettings.fromJson(original.toJson());
    expect(restored.axisMin, -10);
    expect(restored.axisMax, 100);
    expect(restored.referenceLines, [20, 50]);
    expect(restored.showValues, isTrue);
    expect(restored.showLegend, isFalse);
    expect(restored.copyWith(clearAxisMin: true).axisMin, isNull);
  });

  test('full width is persisted with the database-wide layout', () {
    final layout = RowPageLayout.fromExtra(jsonEncode({
      rowPageLayoutKey: const RowPageLayout(fullWidth: true).toJson(),
    }),);
    expect(layout.fullWidth, isTrue);
    expect(layout.isDefault, isFalse);
  });

  test('dashboard widgets persist dimensions, identity, chart and linked source', () {
    const original = DashboardCardSettings(id: 'widget', title: 'Board',
      chart: ChartViewSettings(), sourceViewId: 'source', linkedView: true,
      wide: true, height: 480,);
    final restored = DashboardCardSettings.fromJson(original.toJson())!;
    expect(restored.id, 'widget');
    expect(restored.sourceViewId, 'source');
    expect(restored.linkedView, isTrue);
    expect(restored.height, 480);
    expect(restored.copyWith(height: 320).wide, isTrue);
    expect(DashboardViewSettings.maxCards, 12);
  });

  test('old dashboard cards have safe default size and type', () {
    final card = DashboardCardSettings.fromJson({
      'id': 'legacy', 'title': 'Chart', 'chart': {'chart_type': 'bar'},
    })!;
    expect(card.height, 380);
    expect(card.linkedView, isFalse);
    expect(DashboardCardSettings.fromJson({...card.toJson(), 'height': 9000})!.height, 720);
  });

  test('one property cannot occupy multiple layout regions', () {
    const layout = RowPageLayout(groups: [
      RowPagePropertyGroup(id: 'group', name: 'گروه'),
    ],);
    final next = layout.place('price', 'pinned').place('price', 'group')
      .place('status', 'details').copyWith(structure: RowPageStructure.tabbed);
    expect(next.pinned, isEmpty);
    expect(next.groups.single.fields, ['price']);
    expect(next.details, ['status']);
    final loaded = RowPageLayout.fromExtra(jsonEncode({rowPageLayoutKey: next.toJson()}));
    expect(loaded.structure, RowPageStructure.tabbed);
    expect(loaded.assigned, {'price', 'status'});
    expect(loaded.place('price', 'properties').assigned, {'status'});
  });

  test('legacy pages retain default layout and invalid versions are rejected', () {
    expect(RowPageLayout.fromExtra('{}').isDefault, isTrue);
    expect(() => RowPageLayout.fromJson({'version': 2}), throwsFormatException);
    final layout = RowPageLayout.fromJson({
      'version': 1, 'pinned': ['a', 'a'], 'details': ['a', 'b'],
      'groups': [{'id': 'g', 'name': 'Group', 'fields': ['b', 'c']}],
    });
    expect(layout.pinned, ['a']);
    expect(layout.details, ['b']);
    expect(layout.groups.single.fields, ['c']);
  });
}
