import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/page_archive.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/library/workspace_library.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart' show WorkspaceTypePB;
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_result/appflowy_result.dart';

const maxLocalAgentSkillCharacters = 8000;

bool isValidLocalAgentSkill(String text) =>
    text.trim().isNotEmpty && text.runes.length <= maxLocalAgentSkillCharacters &&
    !text.contains(String.fromCharCode(0));

class LocalAgentSkillSnapshot {
  const LocalAgentSkillSnapshot({required this.id, required this.name, required this.instructions});
  final String id, name, instructions;

  bool matches(LocalAgentSkillSnapshot other) =>
      id == other.id && name == other.name && instructions == other.instructions;
}

/// Extract only inline text, never follow referenced pages, embeds or files.
/// A page exceeding the limit is rejected rather than silently truncated.
String extractLocalAgentSkillText(Document document) {
  final chunks = <String>[];
  var length = 0;
  var count = 0;
  final seen = <String>{};
  final pending = <Node>[...document.root.children.reversed];
  while (pending.isNotEmpty) {
    final node = pending.removeLast();
    if (!seen.add(node.id) || ++count > 512) {
      throw const FormatException('Unsupported skill document');
    }
    final text = node.delta?.toPlainText();
    if (text != null && text.isNotEmpty) {
      length += text.runes.length + (chunks.isEmpty ? 0 : 1);
      if (length > maxLocalAgentSkillCharacters) {
        throw const FormatException('Skill too large');
      }
      chunks.add(text);
    }
    pending.addAll(node.children.reversed);
  }
  final result = chunks.join('\n');
  if (!isValidLocalAgentSkill(result)) throw const FormatException('Invalid skill text');
  return result;
}

class LocalAgentSkillService {
  const LocalAgentSkillService({required this.accountId, required this.workspaceId, required this.stillValid});
  final String accountId, workspaceId;
  final bool Function() stillValid;

  Future<bool> _scopeConfirmed() async {
    if (!stillValid()) return false;
    final user = (await UserBackendService.getCurrentUserProfile()).toNullable();
    final workspace = (await UserBackendService.getCurrentWorkspace()).toNullable();
    return stillValid() && user?.id.toString() == accountId &&
        workspace?.id == workspaceId && user?.workspaceType == WorkspaceTypePB.LocalW;
  }

  Future<List<ViewPB>> list() async {
    if (!await _scopeConfirmed()) throw StateError('Skill scope unavailable');
    final views = (await ViewBackendService.getAllViews()).getOrThrow().items;
    final hidden = PageArchiveIndex.hidden(views);
    final byId = {for (final view in views) view.id: view};
    bool inWorkspace(ViewPB view) {
      final seen = <String>{};
      ViewPB? node = view;
      while (node != null && seen.add(node.id)) {
        if (node.parentViewId == workspaceId) return true;
        node = byId[node.parentViewId];
      }
      return false;
    }
    final candidates = views.where((view) => view.layout == ViewLayoutPB.Document &&
        !view.isSpace && !hidden.contains(view.id) && inWorkspace(view) &&
        LibraryDefinition.kind(view) == LibraryKind.skill).toList();
    if (!await _scopeConfirmed()) throw StateError('Skill scope unavailable');
    return candidates;
  }

  Future<LocalAgentSkillSnapshot> read(String id) async {
    if (!(await list()).any((view) => view.id == id) ||
        !await RustPageAccessLevelRepositoryImpl().canReadPage(id) ||
        !await _scopeConfirmed()) throw StateError('Skill read denied');
    final view = (await ViewBackendService.getView(id)).getOrThrow();
    if (LibraryDefinition.kind(view) != LibraryKind.skill ||
        view.layout != ViewLayoutPB.Document || PageArchiveIndex.archived(view)) {
      throw StateError('Skill changed');
    }
    final data = (await DocumentService().getDocument(documentId: id)).getOrThrow();
    // Bound the tree before using the existing document converter.
    if (data.blocks.length > 513) throw const FormatException('Skill too large');
    final seen = <String>{};
    final pending = <String>[data.pageId];
    while (pending.isNotEmpty) {
      final id = pending.removeLast();
      final block = data.blocks[id];
      if (block == null || !seen.add(id) || seen.length > 513) {
        throw const FormatException('Invalid skill tree');
      }
      pending.addAll(data.meta.childrenMap[block.childrenId]?.children ?? const <String>[]);
      if (pending.length > 513) throw const FormatException('Invalid skill tree');
    }
    final document = data.toDocument();
    if (document == null) throw const FormatException('Skill unavailable');
    final text = extractLocalAgentSkillText(document);
    if (!(await list()).any((entry) => entry.id == id && entry.nameOrDefault == view.nameOrDefault) ||
        !await RustPageAccessLevelRepositoryImpl().canReadPage(id) ||
        !await _scopeConfirmed()) throw StateError('Skill read denied');
    return LocalAgentSkillSnapshot(id: id, name: view.nameOrDefault, instructions: text);
  }
}
