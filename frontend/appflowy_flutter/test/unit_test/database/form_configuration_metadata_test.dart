import 'dart:convert';

import 'package:appflowy/plugins/database/forms/form_configuration_metadata.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('absent form is distinct from malformed form', () {
    expect(readDatabaseFormMetadata(''), isNull);
    expect(readDatabaseFormMetadata('{"other":1}'), isNull);
    for (final raw in ['[]', '{"database_form":null}', '{"database_form":[]}']) {
      expect(() => readDatabaseFormMetadata(raw), throwsFormatException);
    }
  });

  test('legacy and v1 forms preserve valid conditional metadata', () {
    final field = {
      'id': 'target',
      'visible': true,
      'condition': {'field_id': 'source', 'value': 'old-option'},
    };
    for (final version in [null, 1]) {
      final form = {
        if (version != null) 'version': version,
        'fields': [field],
      };
      expect(readDatabaseFormMetadata(jsonEncode({'database_form': form})), form);
    }
  });

  test('unknown versions and invalid question shapes fail closed', () {
    for (final form in [
      {'version': 2, 'fields': []},
      {'version': 1},
      {'fields': [{'id': 'a'}, {'id': 'a'}]},
      {'fields': [{'id': 'a', 'visible': 'false'}]},
      {'fields': [{'id': 'a', 'conditions': [{'field_id': 'b'}]}]},
      {'fields': [{'id': 'a', 'condition_operator': 'xor'}]},
    ]) {
      expect(
        () => readDatabaseFormMetadata(jsonEncode({'database_form': form})),
        throwsFormatException,
      );
    }
  });
}
