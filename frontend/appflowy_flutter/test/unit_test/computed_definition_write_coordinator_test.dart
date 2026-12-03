import 'dart:convert';

import 'package:appflowy/plugins/database/application/formula/computed_definition_write_coordinator.dart';
import 'package:appflowy/plugins/database/application/formula/computed_field_migration_plan.dart';
import 'package:appflowy/plugins/database/application/formula/related_computed_schema.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('writes a valid definition and preserves unrelated metadata', () async {
    final harness = _WriteHarness();
    final result = await harness.write(
      validate: () async => null,
      update: (extra) => extra['databaseFormulaFields'] = {'calc': '1 + 1'},
    );

    expect(result.isSuccess, isTrue);
    expect(harness.validationCount, 2);
    expect(harness.writeCount, 1);
    expect(harness.savedCount, 1);
    final saved = _readExtra(harness.extras['source']!);
    expect(saved['layout'], {'width': 320});
    expect(saved['databaseFormulaFields'], {'calc': '1 + 1'});
  });

  test('a relation change found by the final validation prevents the CAS',
      () async {
    final harness = _WriteHarness();
    var validationCalls = 0;
    final result = await harness.write(
      validate: () async =>
          ++validationCalls == 2 ? 'relation changed before save' : null,
      update: (extra) => extra['databaseFormulaFields'] = {'calc': '1 + 1'},
    );

    expect(result.isFailure, isTrue);
    expect(harness.writeCount, 0);
    expect(harness.savedCount, 0);
    expect(_readExtra(harness.extras['source']!), {
      'layout': {'width': 320},
    });
  });

  test('revoked write access after validation prevents the CAS', () async {
    final harness = _WriteHarness();
    final result = await harness.write(
      validate: () async {
        if (++harness.validationCount == 2) harness.canWrite = false;
        return null;
      },
      update: (extra) => extra['databaseFormulaFields'] = {'calc': '1 + 1'},
    );

    expect(result.isFailure, isTrue);
    expect(harness.writeCount, 0);
    expect(harness.savedCount, 0);
  });

  test('a formula conflicting with a linked view never reaches the CAS',
      () async {
    final original = jsonEncode({
      'databaseFormulaFields': {'calc': '1'},
    });
    final harness = _WriteHarness(
      extras: {
        'source': original,
        'linked': original,
      },
      formulas: {'calc': '1'},
    );
    final result = await harness.write(
      validate: () async => null,
      update: (extra) => extra['databaseFormulaFields'] = {'calc': '2'},
    );

    expect(result.isFailure, isTrue);
    expect(harness.writeCount, 0);
    expect(_readExtra(harness.extras['source']!), {
      'databaseFormulaFields': {'calc': '1'},
    });
  });

  test('a linked-view metadata change during revalidation rejects the write',
      () async {
    final harness = _WriteHarness();
    harness.onSchemaRead = (readCount) {
      if (readCount == 2) {
        harness.extras['linked'] = jsonEncode({
          'layout': {'color': 'blue'},
        });
      }
    };
    final result = await harness.write(
      validate: () async => null,
      update: (extra) => extra['databaseFormulaFields'] = {'calc': '1 + 1'},
    );

    expect(result.isFailure, isTrue);
    expect(harness.writeCount, 0);
    expect(harness.savedCount, 0);
  });

  test('a late CAS conflict never reports the definition as saved', () async {
    final harness = _WriteHarness();
    harness.beforeCas = () {
      harness.extras['source'] = jsonEncode({
        'layout': {'width': 640},
      });
    };
    final result = await harness.write(
      validate: () async => null,
      update: (extra) => extra['databaseFormulaFields'] = {'calc': '1 + 1'},
    );

    expect(result.isFailure, isTrue);
    expect(harness.writeCount, 1);
    expect(harness.savedCount, 0);
    expect(_readExtra(harness.extras['source']!), {
      'layout': {'width': 640},
    });
  });
}

class _WriteHarness {
  _WriteHarness({
    Map<String, String>? extras,
    Map<String, String>? formulas,
  })  : extras = extras ??
            {
              'source': jsonEncode({
                'layout': {'width': 320},
              }),
              'linked': jsonEncode({
                'layout': {'color': 'red'},
              }),
            },
        formulas = formulas ?? {};

  final Map<String, String> extras;
  final Map<String, String> formulas;
  final coordinator = ComputedDefinitionWriteCoordinator(
    writeQueue: ComputedDefinitionWriteQueue(),
  );

  bool canWrite = true;
  int validationCount = 0;
  int schemaReadCount = 0;
  int writeCount = 0;
  int savedCount = 0;
  void Function(int)? onSchemaRead;
  void Function()? beforeCas;

  Future<FlowyResult<void, FlowyError>> write({
    required Future<String?> Function() validate,
    required void Function(Map<String, dynamic>) update,
  }) =>
      coordinator.write(
        viewId: 'source',
        fieldId: 'calc',
        requireWritable: () async {
          if (!canWrite) throw const FormatException('write access revoked');
        },
        databaseIdForView: (_) async => 'db',
        readSchema: ({required databaseId, required anchorViewId}) async {
          final readCount = ++schemaReadCount;
          onSchemaRead?.call(readCount);
          return RelatedComputedSchema.fromViews(
            databaseId: databaseId,
            anchorViewId: anchorViewId,
            registeredViewIds: ['source', 'linked'],
            views: [
              for (final entry in extras.entries)
                ComputedFieldViewSnapshot(
                  viewId: entry.key,
                  extraJson: entry.value,
                ),
            ],
          );
        },
        readFields: (_) async => [
          FieldPB(id: 'calc', fieldType: FieldType.RichText),
        ],
        formulaForField: (id) => formulas[id],
        rollupForField: (_) => null,
        validate: () async {
          validationCount++;
          return validate();
        },
        update: update,
        updateViewExtra: ({required viewId, required update}) async {
          beforeCas?.call();
          writeCount++;
          final current = _readExtra(extras[viewId]!);
          try {
            update(current);
            extras[viewId] = jsonEncode(current);
            return FlowyResult<void, FlowyError>.success(null);
          } on FormatException catch (error) {
            return FlowyResult.failure(
                FlowyError(msg: error.message.toString()),);
          }
        },
        onSaved: () => savedCount++,
      );
}

Map<String, dynamic> _readExtra(String raw) =>
    Map<String, dynamic>.from(jsonDecode(raw) as Map);
