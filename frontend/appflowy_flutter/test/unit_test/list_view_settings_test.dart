import 'dart:convert';

import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('List view defaults to compact density and persists its choice', () {
    final initialExtra = listDatabaseViewExtra();
    expect(
      ListViewSettings.fromExtra(initialExtra).rowDensity,
      ListRowDensity.compact,
    );

    final extra = jsonDecode(initialExtra) as Map<String, dynamic>;
    extra[appFlowyListViewSettingsKey] = const ListViewSettings(
      rowDensity: ListRowDensity.comfortable,
    ).toJson();

    final restored = ListViewSettings.fromExtra(jsonEncode(extra));
    expect(restored.rowDensity, ListRowDensity.comfortable);
    expect(
      restored.copyWith(rowDensity: ListRowDensity.compact).toJson(),
      {'row_density': 'compact'},
    );
  });

  test('unknown List density metadata falls back to compact', () {
    final extra = jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyListViewKind,
      appFlowyListViewSettingsKey: {'row_density': 'unknown'},
    });

    expect(
      ListViewSettings.fromExtra(extra).rowDensity,
      ListRowDensity.compact,
    );
  });

  test('List color property is persisted independently and can be cleared', () {
    final settings = const ListViewSettings(
      rowDensity: ListRowDensity.comfortable,
      colorFieldId: 'priority-field',
    );
    final extra = jsonDecode(listDatabaseViewExtra()) as Map<String, dynamic>;
    extra[appFlowyListViewSettingsKey] = settings.toJson();

    final restored = ListViewSettings.fromExtra(jsonEncode(extra));
    expect(restored.rowDensity, ListRowDensity.comfortable);
    expect(restored.colorFieldId, 'priority-field');
    expect(
      restored.copyWith(clearColorFieldId: true).toJson(),
      {'row_density': 'comfortable'},
    );
  });

  test('invalid List color field metadata is ignored', () {
    final extra = jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyListViewKind,
      appFlowyListViewSettingsKey: {
        'row_density': 'comfortable',
        'color_field_id': 42,
      },
    });

    final restored = ListViewSettings.fromExtra(extra);
    expect(restored.rowDensity, ListRowDensity.comfortable);
    expect(restored.colorFieldId, isNull);
  });
}
