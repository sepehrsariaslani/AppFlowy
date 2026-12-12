import 'package:appflowy/plugins/ai_chat/application/chat_edit_document_service.dart';
import 'package:appflowy/plugins/ai_chat/presentation/local_agent_insert_status.dart';
import 'package:flutter_chat_core/flutter_chat_core.dart';
import 'package:flutter_test/flutter_test.dart';

TextMessage message(String id, String text) => TextMessage(
      id: id,
      author: User(id: 'user'),
      createdAt: DateTime.utc(2026),
      text: text,
    );

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('the gated append API exposes no success outcome', () {
    expect(
      ChatInsertResult.values,
      [ChatInsertResult.rejected, ChatInsertResult.unavailable],
    );
  });

  test('concurrent appends to the same document stay unavailable', () async {
    // No Rust backend is initialized: an attempted document open or dispatch
    // cannot satisfy these requests. Neither request may claim success.
    final results = await Future.wait([
      ChatEditDocumentService.addMessagesToPage(
        'document', [message('1', 'A')],
      ),
      ChatEditDocumentService.addMessagesToPage(
        'document', [message('2', 'B')],
      ),
    ]);
    expect(results, [ChatInsertResult.unavailable, ChatInsertResult.unavailable]);
  });

  test('the runner distinguishes an unavailable append from rejection', () async {
    final result = await ChatEditDocumentService.addMessagesToPage(
      'document',
      [message('1', 'Keep this output available for copying.')],
    );
    expect(localAgentInsertStatusKey(result), 'notionUi.chatAppendUnavailable');
    expect(
      localAgentInsertStatusKey(ChatInsertResult.rejected),
      'agentRunner.insertRejected',
    );
  });

  test('requests with no insertable text are rejected', () async {
    expect(
      await ChatEditDocumentService.addMessagesToPage('document', []),
      ChatInsertResult.rejected,
    );
    expect(
      await ChatEditDocumentService.addMessagesToPage(
        'document', [message('1', '  ')],
      ),
      ChatInsertResult.rejected,
    );
  });

  test('an unsafe request cannot make a later request appear successful', () async {
    expect(
      await ChatEditDocumentService.addMessagesToPage(
        'document', [message('1', 'A')],
      ),
      ChatInsertResult.unavailable,
    );
    expect(
      await ChatEditDocumentService.addMessagesToPage(
        'document', [message('2', 'B')],
      ),
      ChatInsertResult.unavailable,
    );
  });
}
