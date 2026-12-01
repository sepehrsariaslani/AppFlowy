import 'dart:async';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/document/application/editor_transaction_adapter.dart';
import 'package:appflowy/plugins/document/application/prelude.dart';
import 'package:appflowy/shared/markdown_to_document.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_chat_core/flutter_chat_core.dart';

enum ChatInsertResult { rejected, uncertain, accepted }

class ChatEditDocumentService {
  const ChatEditDocumentService._();

  // Serialize only chat inserts in this process. Other editors do not use this
  // queue, so the readback below still has to check the resulting position.
  static final Map<String, Future<void>> _pendingInserts = {};

  static Future<ViewPB?> saveMessagesToNewPage(
    String chatPageName,
    String parentViewId,
    List<TextMessage> messages,
  ) async {
    if (messages.isEmpty) {
      return null;
    }

    // Convert messages to markdown and trim the last empty newline.
    final completeMessage = messages.map((m) => m.text).join('\n').trimRight();
    if (completeMessage.isEmpty) {
      return null;
    }

    final document = customMarkdownToDocument(
      completeMessage,
      tableWidth: 250.0,
    );
    final initialBytes =
        DocumentDataPBFromTo.fromDocument(document)?.writeToBuffer();
    if (initialBytes == null) {
      Log.error('Failed to convert messages to document');
      return null;
    }

    return ViewBackendService.createView(
      name: LocaleKeys.chat_addToNewPageName.tr(args: [chatPageName]),
      layoutType: ViewLayoutPB.Document,
      parentViewId: parentViewId,
      initialDataBytes: initialBytes,
    ).toNullable();
  }

  static Future<ChatInsertResult> addMessagesToPage(
    String documentId,
    List<TextMessage> messages,
  ) async {
    final snapshot = List<TextMessage>.of(messages, growable: false);
    final previous = _pendingInserts[documentId];
    final completed = Completer<void>();
    _pendingInserts[documentId] = completed.future;
    try {
      if (previous != null) await previous;
      return await _addMessagesToPage(documentId, snapshot);
    } finally {
      if (identical(_pendingInserts[documentId], completed.future)) {
        _pendingInserts.remove(documentId);
      }
      completed.complete();
    }
  }

  static Future<ChatInsertResult> _addMessagesToPage(
    String documentId,
    List<TextMessage> messages,
  ) async {
    final completeMessage = messages.map((m) => m.text).join('\n').trimRight();
    if (completeMessage.isEmpty) return ChatInsertResult.rejected;

    Future<bool> canWrite() async {
      final view = await ViewBackendService.getView(documentId).toNullable();
      if (view == null || view.isLocked || !view.layout.isDocumentView) {
        return false;
      }
      final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
        documentId,
        failOnLookupError: true,
      );
      return access.fold(
        (level) => level == ShareAccessLevel.fullAccess ||
            level == ShareAccessLevel.readAndWrite,
        (_) => false,
      );
    }

    final documentService = DocumentService();
    EditorState? editorState;
    var submitted = false;
    try {
      if (!await canWrite()) return ChatInsertResult.rejected;
      final documentResult = await documentService.openDocument(
        documentId: documentId,
      );
      if (documentResult.isFailure) return ChatInsertResult.rejected;
      final messageDocument = customMarkdownToDocument(
        completeMessage,
        tableWidth: 250.0,
      );
      if (messageDocument.isEmpty || !await canWrite()) {
        return ChatInsertResult.rejected;
      }
      // Refresh after the permission lookup; the write is still not atomic
      // with this snapshot, so verify the position again after submission.
      final snapshot = await documentService.getDocument(documentId: documentId);
      final document = snapshot.toNullable()?.toDocument();
      if (document == null) return ChatInsertResult.rejected;
      editorState = EditorState(document: document);

      final lastNodeOrNull = editorState.document.root.children.lastOrNull;
      final rootIsEmpty = lastNodeOrNull == null;
      final isLastLineEmpty = lastNodeOrNull?.children.isNotEmpty == false &&
          lastNodeOrNull?.delta?.isNotEmpty == false;
      final nodes = [
        if (rootIsEmpty || !isLastLineEmpty) paragraphNode(),
        ...messageDocument.root.children,
        paragraphNode(),
      ];
      final insertPath = rootIsEmpty ? const [0] : lastNodeOrNull.path.next;
      final transaction = editorState.transaction
        ..insertNodes(insertPath, nodes);
      final adapter = TransactionAdapter(
        documentId: documentId,
        documentService: documentService,
      );
      final actions =
          adapter.transactionToBlockActions(transaction, editorState);
      if (actions.isEmpty) return ChatInsertResult.rejected;
      submitted = true;
      if (!await adapter.applyInsertChecked(actions)) {
        return ChatInsertResult.uncertain;
      }
      // This reads the open backend document, not a disk or cloud checkpoint.
      final readback = await documentService.getDocument(documentId: documentId);
      final data = readback.toNullable();
      final rootChildren = data?.toDocument()?.root.children;
      final expectedIds = nodes.map((node) => node.id).toList();
      if (data == null ||
          rootChildren == null ||
          rootChildren.length < expectedIds.length ||
          !listEquals(
            rootChildren
                .skip(rootChildren.length - expectedIds.length)
                .map((node) => node.id)
                .toList(),
            expectedIds,
          ) ||
          actions.any(
            (action) =>
                !data.blocks.containsKey(action.blockActionPB.payload.block.id),
          )) {
        return ChatInsertResult.uncertain;
      }
      return ChatInsertResult.accepted;
    } catch (_) {
      Log.error('Failed to add chat messages to document');
      return submitted ? ChatInsertResult.uncertain : ChatInsertResult.rejected;
    } finally {
      try {
        editorState?.dispose();
      } catch (_) {
        Log.error('Failed to dispose chat document state');
      }
      // Opening the Rust document does not grant exclusive ownership. A close
      // here can tear down another consumer's shared session. Retain the open
      // session, which can remain open until another caller or app shutdown.
    }
  }
}
