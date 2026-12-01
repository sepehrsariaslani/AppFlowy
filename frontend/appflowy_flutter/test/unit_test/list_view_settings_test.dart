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
}
