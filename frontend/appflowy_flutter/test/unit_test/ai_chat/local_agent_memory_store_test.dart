import 'package:appflowy/plugins/ai_chat/application/local_agent_memory_store.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const store = LocalAgentMemoryStore();
  const scope = LocalAgentMemoryScope(accountId: 'u1', workspaceId: 'w1', agentId: 'a1');
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<bool> write(String before, String after, {bool allowed = true}) =>
      store.replace(scope: scope, expected: before, note: after,
        stillValid: () => allowed);

  test('scope includes account, workspace and agent without key collisions', () async {
    expect(await write('', 'فارسی'), isTrue);
    expect(await store.load(scope), 'فارسی');
    for (final other in [
      const LocalAgentMemoryScope(accountId: 'u2', workspaceId: 'w1', agentId: 'a1'),
      const LocalAgentMemoryScope(accountId: 'u1', workspaceId: 'w2', agentId: 'a1'),
      const LocalAgentMemoryScope(accountId: 'u1', workspaceId: 'w1', agentId: 'a2'),
    ]) {
      expect(await store.load(other), isEmpty);
    }
    expect(await write('فارسی', ''), isTrue);
    expect(await store.load(scope), isEmpty);
  });

  test('stale or invalidated write is rejected', () async {
    expect(await write('', 'first'), isTrue);
    expect(await write('', 'stale'), isFalse);
    expect(await write('first', 'denied', allowed: false), isFalse);
    expect(await store.load(scope), 'first');
  });

  test('concurrent writes with the same snapshot do not overwrite each other', () async {
    final results = await Future.wait([write('', 'a'), write('', 'b')]);
    expect(results.where((ok) => ok).length, 1);
    expect(await store.load(scope), anyOf('a', 'b'));
  });

  test('bounded Unicode notes and invalid NUL', () {
    expect(isValidLocalAgentMemory(List.filled(4000, '😀').join()), isTrue);
    expect(isValidLocalAgentMemory(List.filled(4001, 'الف').join()), isFalse);
    expect(isValidLocalAgentMemory(String.fromCharCode(0)), isFalse);
  });
}
