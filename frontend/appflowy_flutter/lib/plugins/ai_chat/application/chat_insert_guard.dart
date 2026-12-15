enum ChatInsertResult { rejected, unavailable }

/// Without an atomic append contract, no input can authorize a write.
/// This policy sees only text and has no access to the document or backend.
ChatInsertResult evaluateChatInsertGuard(Iterable<String> messages) {
  final text = messages.join('\n').trimRight();
  return text.isEmpty ? ChatInsertResult.rejected : ChatInsertResult.unavailable;
}
