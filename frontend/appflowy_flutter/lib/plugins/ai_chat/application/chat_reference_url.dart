import 'package:appflowy/plugins/ai_chat/application/chat_entity.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/notion_media_url.dart';
import 'package:string_validator/string_validator.dart';

/// The label and the opened destination must use the same validated URL.
Uri? chatReferenceWebUrl(ChatMessageRefSource reference) {
  if (reference.source != 'web') return null;
  for (final candidate in [reference.id, reference.name]) {
    final text = candidate.trim();
    if (!isURL(text)) continue;
    final uri = parseNotionMediaUrl(text, allowMissingScheme: true);
    if (uri != null) return uri;
  }
  return null;
}
