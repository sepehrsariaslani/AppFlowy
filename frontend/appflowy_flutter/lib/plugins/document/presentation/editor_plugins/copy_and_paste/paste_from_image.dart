import 'dart:io';
import 'dart:typed_data';

import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/image/common.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/image/custom_image_block_component/custom_image_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/image/image_util.dart';
import 'package:appflowy/shared/patterns/file_type_patterns.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/util/default_extensions.dart';
import 'package:appflowy/workspace/application/settings/application_data_storage.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:cross_file/cross_file.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/uuid.dart';
import 'package:path/path.dart' as p;
import 'package:provider/provider.dart';
import 'package:universal_platform/universal_platform.dart';

import '../undo_redo/notion_history.dart';
import 'clipboard_selection_snapshot.dart';

extension PasteFromImage on EditorState {
  Future<void> dropImages(
    List<int> dropPath,
    List<XFile> files,
    String documentId,
    bool isLocalMode,
  ) async {
    final imageFiles = files.where(
      (file) =>
          file.mimeType?.startsWith('image/') ??
          false || imgExtensionRegex.hasMatch(file.name.toLowerCase()),
    );

    for (final file in imageFiles) {
      String? path;
      CustomImageType? type;
      if (isLocalMode) {
        path = await saveImageToLocalStorage(file.path);
        type = CustomImageType.local;
      } else {
        (path, _) = await saveImageToCloudStorage(file.path, documentId);
        type = CustomImageType.internal;
      }

      if (path == null) {
        continue;
      }

      final t = transaction
        ..insertNode(
          dropPath,
          customImageNode(url: path, type: type),
        );
      await apply(t);
    }
  }

  Future<bool> pasteImage(
    String format,
    Uint8List imageBytes,
    String documentId, {
    Selection? selection,
  }) async {
    final context = document.root.context;
    final snapshot = ClipboardSelectionSnapshot.capture(this);

    if (context == null || !context.mounted || snapshot == null ||
        !snapshot.selection.isCollapsed || !snapshot.isCurrent(this) ||
        (selection != null && selection != snapshot.selection)) {
      return false;
    }

    final bloc = context.read<DocumentBloc>();
    if (bloc.documentId != documentId) return false;
    bool targetIsCurrent() => context.mounted &&
        snapshot.isCurrent(this) &&
        identical(context.read<DocumentBloc>(), bloc) &&
        bloc.documentId == documentId;

    if (!defaultImageExtensions.contains(format)) {
      Log.info('unsupported format: $format');
      if (UniversalPlatform.isMobile) {
        showToastNotification(
          message: LocaleKeys.document_imageBlock_error_invalidImageFormat.tr(),
        );
      }
      return false;
    }

    final isLocalMode = bloc.isLocalMode;

    final path = await getIt<ApplicationDataStorage>().getPath();
    if (!targetIsCurrent()) return false;
    final imagePath = p.join(
      path,
      'images',
    );

    try {
      // create the directory if not exists
      final directory = Directory(imagePath);
      if (!directory.existsSync()) {
        await directory.create(recursive: true);
      }
      final copyToPath = p.join(
        imagePath,
        'tmp_${uuid()}.$format',
      );
      await File(copyToPath).writeAsBytes(imageBytes);
      if (!targetIsCurrent()) return false;
      final String? path;

      CustomImageType type;
      if (isLocalMode) {
        path = await saveImageToLocalStorage(copyToPath);
        type = CustomImageType.local;
      } else {
        final result = await saveImageToCloudStorage(copyToPath, documentId);

        final errorMessage = result.$2;

        if (errorMessage != null && context.mounted) {
          showToastNotification(
            message: errorMessage,
          );
          return false;
        }

        path = result.$1;
        type = CustomImageType.internal;
      }

      if (path == null || !targetIsCurrent()) return false;
      return insertImageNode(path, selection: snapshot.selection, type: type);
    } catch (e) {
      Log.error('cannot copy image file', e);
      if (context.mounted) {
        showToastNotification(
          message: LocaleKeys.document_imageBlock_error_invalidImage.tr(),
        );
      }
    }

    return false;
  }

  Future<bool> insertImageNode(
    String src, {
    Selection? selection,
    required CustomImageType type,
  }) async {
    selection ??= this.selection;
    if (isDisposed || !editable || selection == null ||
        !selection.isCollapsed || selection != this.selection) {
      return false;
    }
    final node = getNodeAtPath(selection.end.path);
    if (node == null) {
      return false;
    }
    final transaction = this.transaction;
    // A paragraph with descendants is not empty structure.
    final replace = node.type == ParagraphBlockKeys.type &&
        (node.delta?.isEmpty ?? false) && node.children.isEmpty;
    final insertedPath = replace ? node.path : node.path.next;
    if (replace) {
      transaction
        ..insertNode(
          node.path,
          customImageNode(
            url: src,
            type: type,
          ),
        )
        ..deleteNode(node);
    } else {
      transaction.insertNode(
        node.path.next,
        customImageNode(
          url: src,
          type: type,
        ),
      );
    }

    transaction.afterSelection = Selection.collapsed(
      Position(
        path: insertedPath,
      ),
    );

    sealEditorHistory(this);
    await apply(transaction, skipHistoryDebounce: true);
    sealEditorHistory(this);
    return true;
  }
}
