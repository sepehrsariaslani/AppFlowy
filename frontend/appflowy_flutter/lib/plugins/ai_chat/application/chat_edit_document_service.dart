import 'dart:async';

import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/document/application/prelude.dart';
import 'package:appflowy/shared/markdown_to_document.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_chat_core/flutter_chat_core.dart';

class ChatEditDocumentService {
  const ChatEditDocumentService._();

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

  static Future<bool> addMessagesToPage(
    String documentId,
    List<TextMessage> messages,
  ) async {
    final completeMessage = messages.map((m) => m.text).join('\n').trimRight();
    if (completeMessage.isEmpty) return false;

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

    DocumentBloc? bloc;
    try {
      if (!await canWrite()) return false;
      bloc = DocumentBloc(documentId: documentId, saveToBlocMap: false)
        ..add(const DocumentEvent.initial());
      if (bloc.state.isLoading) {
        await bloc.stream.firstWhere((state) => !state.isLoading);
      }
      final editorState = bloc.state.editorState;
      if (editorState == null || bloc.state.error != null) return false;

      final messageDocument = customMarkdownToDocument(
        completeMessage,
        tableWidth: 250.0,
      );
      if (messageDocument.isEmpty || !await canWrite()) return false;

      final lastNodeOrNull = editorState.document.root.children.lastOrNull;
      final rootIsEmpty = lastNodeOrNull == null;
      final isLastLineEmpty = lastNodeOrNull?.children.isNotEmpty == false &&
          lastNodeOrNull?.delta?.isNotEmpty == false;
      final nodes = [
        if (rootIsEmpty || !isLastLineEmpty) paragraphNode(),
        ...messageDocument.root.children,
        paragraphNode(),
      ];
      final insertPath = rootIsEmpty ||
              listEquals(lastNodeOrNull.path, const [0]) && isLastLineEmpty
          ? const [0]
          : lastNodeOrNull.path.next;
      final transaction = editorState.transaction..insertNodes(insertPath, nodes);
      await editorState.apply(transaction);
      return true;
    } catch (_) {
      Log.error('Failed to add chat messages to document');
      return false;
    } finally {
      try {
        await bloc?.close();
      } catch (_) {
        Log.error('Failed to close chat document session');
      }
    }
  }
}
