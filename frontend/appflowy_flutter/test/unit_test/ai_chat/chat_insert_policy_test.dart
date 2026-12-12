import 'package:appflowy/plugins/ai_chat/application/chat_insert_guard.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_insert_status.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('nonempty output stays unavailable and can be copied', () {
    final result = evaluateChatInsertGuard(['First line', 'Second line']);
    expect(result, ChatInsertResult.unavailable);
    expect(localAgentInsertStatusKey(result), 'notionUi.chatAppendUnavailable');
  });

  test('empty output is rejected separately', () {
    for (final messages in [<String>[], ['  ', '']]) {
      final result = evaluateChatInsertGuard(messages);
      expect(result, ChatInsertResult.rejected);
      expect(localAgentInsertStatusKey(result), 'agentRunner.insertRejected');
    }
  });
}
