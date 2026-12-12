import 'package:appflowy/plugins/ai_chat/application/chat_edit_document_service.dart';

String localAgentInsertStatusKey(ChatInsertResult result) => switch (result) {
      ChatInsertResult.rejected => 'agentRunner.insertRejected',
      ChatInsertResult.unavailable => 'notionUi.chatAppendUnavailable',
    };
