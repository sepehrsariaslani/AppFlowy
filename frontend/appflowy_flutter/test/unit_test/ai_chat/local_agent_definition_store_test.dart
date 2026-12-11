import 'package:appflowy/plugins/ai_chat/application/local_agent_runtime.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const store = LocalAgentDefinitionStore();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  LocalAgentDefinition agent(String name, {String id = 'a'}) =>
      LocalAgentDefinition(id: id, name: name, instructions: 'test', model: 'test');

  Future<bool> write(List<LocalAgentDefinition> expected,
      List<LocalAgentDefinition> next, {bool allowed = true, String workspace = 'w',}) =>
      store.replace(workspaceId: workspace, expected: expected,
        definitions: next, stillValid: () => allowed,);

  test('stale editors cannot overwrite saved definitions', () async {
    final original = [agent('first')];
    expect(await write([], original), isTrue);
    expect(await write([], [agent('stale')]), isFalse);
    expect(await write(original, [agent('denied')], allowed: false), isFalse);
    expect((await store.load('w')).single.name, 'first');
  });

  test('only one concurrent write with an empty snapshot succeeds', () async {
    final results = await Future.wait([
      write([], [agent('one')]), write([], [agent('two')]),
    ]);
    expect(results.where((ok) => ok).length, 1);
    expect((await store.load('w')).single.name, anyOf('one', 'two'));
  });

  test('duplicate identifiers are rejected before storage', () async {
    await expectLater(write([], [agent('first'), agent('second')]),
      throwsArgumentError,);
    expect(await store.load('w'), isEmpty);
  });

  test('deletion preserves other workspace definitions', () async {
    final original = [agent('first')];
    expect(await write([], original), isTrue);
    expect(await write([], [agent('other')], workspace: 'other'), isTrue);
    expect(await write(original, []), isTrue);
    expect(await store.load('w'), isEmpty);
    expect((await store.load('other')).single.name, 'other');
  });
}
