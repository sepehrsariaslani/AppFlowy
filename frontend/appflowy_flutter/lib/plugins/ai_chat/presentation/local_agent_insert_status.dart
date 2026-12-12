import 'package:appflowy/plugins/ai_chat/application/chat_insert_guard.dart';

String localAgentInsertStatusKey(ChatInsertResult result) => switch (result) {
      ChatInsertResult.rejected => 'agentRunner.insertRejected',
      ChatInsertResult.unavailable => 'notionUi.chatAppendUnavailable',
    };
