import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/settings/application_data_storage.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:collection/collection.dart';
import 'package:flowy_infra/uuid.dart';
import 'package:path/path.dart' as p;

enum DocumentCommentFailure {
  unavailable,
  forbidden,
  notSupported,
  invalid,
  limit,
  conflict,
}

class DocumentCommentException implements Exception {
  const DocumentCommentException(this.reason);
  final DocumentCommentFailure reason;
}

class DocumentDiscussionComment {
  const DocumentDiscussionComment({
    required this.id,
    required this.threadId,
    required this.authorId,
    required this.authorName,
    required this.body,
    required this.createdAt,
    this.replyTo,
    this.resolved = false,
    this.revision = 0,
    this.updatedAt,
    this.anchorBlockId,
  });

  factory DocumentDiscussionComment.fromJson(Map<String, dynamic> json) {
    return DocumentDiscussionComment(
      id: json['id'] as String,
      threadId: json['thread_id'] as String,
      authorId: json['author_id'] as String,
      authorName: json['author_name'] as String,
      body: json['body'] as String,
      createdAt: DateTime.parse(json['created_at'] as String).toUtc(),
      replyTo: json['reply_to'] as String?,
      anchorBlockId: json['anchor_block_id'] as String?,
      resolved: json['resolved'] == true,
      revision: (json['revision'] as num?)?.toInt() ?? 0,
      updatedAt: json['updated_at'] == null
          ? null
          : DateTime.parse(json['updated_at'] as String).toUtc(),
    );
  }

  final String id;
  final String threadId;
  final String authorId;
  final String authorName;
  final String body;
  final DateTime createdAt;
  final String? replyTo;
  /// Root-only reference to a stable block ID in this document.
  final String? anchorBlockId;
  final bool resolved;
  final int revision;
  final DateTime? updatedAt;

  Map<String, dynamic> toJson() => {
        'id': id,
        'thread_id': threadId,
        'author_id': authorId,
        'author_name': authorName,
        'body': body,
        'created_at': createdAt.toIso8601String(),
        'reply_to': replyTo,
        if (anchorBlockId != null) 'anchor_block_id': anchorBlockId,
        'resolved': resolved,
        'revision': revision,
        'updated_at': updatedAt?.toIso8601String(),
      };

  DocumentDiscussionComment withResolved(bool value) =>
      DocumentDiscussionComment(
        id: id,
        threadId: threadId,
        authorId: authorId,
        authorName: authorName,
        body: body,
        createdAt: createdAt,
        replyTo: replyTo,
        anchorBlockId: anchorBlockId,
        resolved: value,
        revision: revision + 1,
        updatedAt: updatedAt,
      );

  DocumentDiscussionComment withBody(String value) =>
      DocumentDiscussionComment(
        id: id,
        threadId: threadId,
        authorId: authorId,
        authorName: authorName,
        body: value,
        createdAt: createdAt,
        replyTo: replyTo,
        anchorBlockId: anchorBlockId,
        resolved: resolved,
        revision: revision + 1,
        updatedAt: DateTime.now().toUtc(),
      );
}

enum DocumentDiscussionAnchorStatus { attached, orphaned, unavailable }

class DocumentDiscussionPage {
  const DocumentDiscussionPage({
    required this.comments,
    required this.currentUserId,
    required this.canComment,
    required this.workspaceId,
    this.anchorStatuses = const {},
  });

  final List<DocumentDiscussionComment> comments;
  final String workspaceId;
  final Map<String, DocumentDiscussionAnchorStatus> anchorStatuses;
  final String currentUserId;
  final bool canComment;
}

/// An ID is attached only if its parent chain and child membership reach
/// this exact document root. Dangling metadata cannot claim an anchor.
bool documentDiscussionAnchorExists(DocumentDataPB document, String blockId) {
  if (blockId == document.pageId || blockId.isEmpty || document.pageId.isEmpty) {
    return false;
  }
  var id = blockId;
  final seen = <String>{};
  while (id != document.pageId) {
    if (!seen.add(id) || seen.length > 128) return false;
    final block = document.blocks[id];
    if (block == null || block.id != id || block.parentId.isEmpty) return false;
    final parent = document.blocks[block.parentId];
    if (parent == null || parent.id != block.parentId ||
        document.meta.childrenMap[parent.childrenId]?.children.contains(id) != true) {
      return false;
    }
    id = block.parentId;
  }
  return document.blocks[document.pageId]?.id == document.pageId;
}

bool isValidDiscussionBlockId(String value) =>
    RegExp(r'^[A-Za-z0-9_-]{1,128} that a confirmed deletion would remove.
Map<String, int> documentDiscussionDeletionRevisions(
  List<DocumentDiscussionComment> comments,
  String commentId,
) {
  final ids = <String>{commentId};
  var changed = true;
  while (changed) {
    changed = false;
    for (final comment in comments) {
      if (comment.replyTo != null &&
          ids.contains(comment.replyTo) &&
          ids.add(comment.id)) {
        changed = true;
      }
    }
  }
  return {
    for (final comment in comments)
      if (ids.contains(comment.id)) comment.id: comment.revision,
  };
}

/// Reject a corrupt graph without rewriting or deleting its stored data.
void validateDocumentDiscussionGraph(List<DocumentDiscussionComment> comments) {
  final byId = {for (final comment in comments) comment.id: comment};
  if (byId.length != comments.length) {
    throw const DocumentCommentException(DocumentCommentFailure.unavailable);
  }
  for (final comment in comments) {
    final root = byId[comment.threadId];
    if (root == null || root.threadId != root.id || root.replyTo != null) {
      throw const DocumentCommentException(DocumentCommentFailure.unavailable);
    }
    var cursor = comment;
    final seen = <String>{};
    while (cursor.id != root.id) {
      if (!seen.add(cursor.id) || cursor.resolved || cursor.anchorBlockId != null) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
      final parent = byId[cursor.replyTo];
      if (parent == null || parent.threadId != root.id) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
      cursor = parent;
    }
  }
}

/// Local page-level discussions. Cloud document comments stay unavailable until
/// a server endpoint enforces the document's current comment ACL.
class DocumentCommentRepository {
  DocumentCommentRepository({required this.documentId});

  final String documentId;
  // The dialog/repository instance must never silently migrate its drafts.
  String? _sessionAccountId;
  String? _sessionWorkspaceId;

  static const _maxLocalBytes = 8 * 1024 * 1024;
  static const _maxComments = 1000;
  static final _idPattern = RegExp(
    r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
  );
  static final Map<String, Future<void>> _localLocks = {};

  static String newCommentId() => uuid();

  static String _validId(String value) {
    if (!_idPattern.hasMatch(value)) {
      throw const DocumentCommentException(DocumentCommentFailure.invalid);
    }
    return value.toLowerCase();
  }

  static String _validBody(String value) {
    final body = value.trim();
    if (body.isEmpty || body.runes.length > 4000 || body.contains('\u0000')) {
      throw const DocumentCommentException(DocumentCommentFailure.invalid);
    }
    return body;
  }

  Future<_DocumentCommentIdentity> _identity() async {
    _validId(documentId);
    final userResult = await UserBackendService.getCurrentUserProfile();
    final user = userResult.fold((value) => value, (_) => null);
    final workspaceResult = await UserBackendService.getCurrentWorkspace();
    final workspace = workspaceResult.fold((value) => value, (_) => null);
    if (user == null || workspace == null) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    if (workspace.workspaceType != WorkspaceTypePB.LocalW) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }

    final viewResult = await ViewBackendService.getView(documentId);
    final view = viewResult.fold((value) => value, (_) => null);
    if (view == null ||
        view.id != documentId ||
        view.layout != ViewLayoutPB.Document) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }

    final workspaceId = _validId(workspace.id);
    final ancestorsResult =
        await ViewBackendService.getViewAncestors(documentId);
    final belongsToWorkspace = ancestorsResult.fold(
      (value) => value.items.any((ancestor) => ancestor.id == workspaceId),
      (_) => false,
    );
    if (!belongsToWorkspace) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    // Re-read both scopes after the view/ancestor awaits. A stale dialog
    // must not write under a newly selected account or workspace.
    final latestUserResult = await UserBackendService.getCurrentUserProfile();
    final latestUser = latestUserResult.fold((value) => value, (_) => null);
    final latestWorkspaceResult = await UserBackendService.getCurrentWorkspace();
    final latestWorkspace = latestWorkspaceResult.fold((value) => value, (_) => null);
    final accountId = user.id.toString();
    if (latestUser?.id.toString() != accountId ||
        latestWorkspace?.id.toLowerCase() != workspaceId ||
        latestWorkspace?.workspaceType != WorkspaceTypePB.LocalW ||
        (_sessionAccountId != null && _sessionAccountId != accountId) ||
        (_sessionWorkspaceId != null && _sessionWorkspaceId != workspaceId)) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    _sessionAccountId ??= accountId;
    _sessionWorkspaceId ??= workspaceId;
    return _DocumentCommentIdentity(
      accountId: accountId,
      authorName: String.fromCharCodes(user.name.runes.take(200)),
      workspaceId: workspaceId,
      local: true,
      canComment: !view.isLocked,
    );
  }

  Future<DocumentDiscussionPage> list() async {
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    final page = await _localTransaction(identity, (comments) {
      comments.sort((a, b) {
        final time = a.createdAt.compareTo(b.createdAt);
        return time != 0 ? time : a.id.compareTo(b.id);
      });
      return DocumentDiscussionPage(
        comments: List.unmodifiable(comments),
        currentUserId: identity.accountId,
        canComment: identity.canComment,
        workspaceId: identity.workspaceId,
      );
    });
    final anchors = page.comments.map((comment) => comment.anchorBlockId).nonNulls.toSet();
    if (anchors.isEmpty) return page;
    final result = await DocumentService().getDocument(documentId: documentId);
    final document = result.fold((value) => value, (_) => null);
    final current = await _identity();
    return DocumentDiscussionPage(
      comments: page.comments,
      currentUserId: current.accountId,
      canComment: current.canComment,
      workspaceId: current.workspaceId,
      anchorStatuses: Map.unmodifiable({
        for (final id in anchors)
          id: document == null
              ? DocumentDiscussionAnchorStatus.unavailable
              : documentDiscussionAnchorExists(document, id)
                  ? DocumentDiscussionAnchorStatus.attached
                  : DocumentDiscussionAnchorStatus.orphaned,
      }),
    );
  }

  Future<void> create({required String id, required String body, String? replyTo, String? anchorBlockId}) async {
    id = _validId(id);
    body = _validBody(body);
    if (replyTo != null) replyTo = _validId(replyTo);
    if (anchorBlockId != null &&
        (replyTo != null || !isValidDiscussionBlockId(anchorBlockId))) {
      throw const DocumentCommentException(DocumentCommentFailure.invalid);
    }
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    if (!identity.canComment) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }

    if (anchorBlockId != null) {
      final result = await DocumentService().getDocument(documentId: documentId);
      final document = result.fold((value) => value, (_) => null);
      if (document == null) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
      if (!documentDiscussionAnchorExists(document, anchorBlockId)) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
    }

    await _localTransaction<void>(identity, (comments) {
      final existing = comments.firstWhereOrNull((comment) => comment.id == id);
      if (existing != null) {
        if (existing.authorId == identity.accountId &&
            existing.body == body &&
            existing.replyTo == replyTo &&
            existing.anchorBlockId == anchorBlockId &&
            existing.revision == 0) {
          return; // Safe replay of an already committed create.
        }
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
      if (comments.length >= _maxComments) {
        throw const DocumentCommentException(DocumentCommentFailure.limit);
      }

      var threadId = id;
      if (replyTo != null) {
        final parent = comments.firstWhere(
          (comment) => comment.id == replyTo,
          orElse: () => throw const DocumentCommentException(
            DocumentCommentFailure.invalid,
          ),
        );
        threadId = parent.threadId;
        final root = comments.where((comment) => comment.id == threadId).firstOrNull;
        if (root == null || root.resolved) {
          throw const DocumentCommentException(DocumentCommentFailure.invalid);
        }
      }

      comments.add(DocumentDiscussionComment(
        id: id,
        threadId: threadId,
        authorId: identity.accountId,
        authorName: identity.authorName,
        body: body,
        createdAt: DateTime.now().toUtc(),
        replyTo: replyTo,
        anchorBlockId: anchorBlockId,
      ));
    }, write: true);
  }

  Future<void> resolve(
    String threadId,
    bool resolved, {
    required int expectedRevision,
  }) async {
    threadId = _validId(threadId);
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    if (!identity.canComment) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    await _localTransaction<void>(identity, (comments) {
      final index = comments.indexWhere((comment) =>
          comment.id == threadId && comment.threadId == threadId);
      if (index < 0 || comments[index].authorId != identity.accountId) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      if (comments[index].revision != expectedRevision) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
      comments[index] = comments[index].withResolved(resolved);
    }, write: true);
  }

  Future<void> edit({
    required String commentId,
    required String body,
    required int expectedRevision,
  }) async {
    commentId = _validId(commentId);
    body = _validBody(body);
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    if (!identity.canComment) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    await _localTransaction<void>(identity, (comments) {
      final index = comments.indexWhere((comment) => comment.id == commentId);
      if (index < 0 || comments[index].authorId != identity.accountId) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      if (comments[index].revision != expectedRevision) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
      comments[index] = comments[index].withBody(body);
    }, write: true);
  }

  Future<void> delete({
    required String commentId,
    required int expectedRevision,
    required Map<String, int> expectedSubtree,
  }) async {
    final confirmedSubtree = Map<String, int>.unmodifiable(expectedSubtree);
    commentId = _validId(commentId);
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    if (!identity.canComment) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    await _localTransaction<void>(identity, (comments) {
      final target = comments.firstWhere(
        (comment) => comment.id == commentId,
        orElse: () => throw const DocumentCommentException(
          DocumentCommentFailure.forbidden,
        ),
      );
      if (target.authorId != identity.accountId) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      if (target.revision != expectedRevision) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }

      final actual = documentDiscussionDeletionRevisions(comments, commentId);
      if (!const MapEquality<String, int>().equals(actual, confirmedSubtree)) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
      // Never cascade-delete a message authored by another account.
      if (comments.any((comment) =>
          actual.containsKey(comment.id) && comment.authorId != identity.accountId)) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      comments.removeWhere((comment) => actual.containsKey(comment.id));
    }, write: true);
  }

  Future<T> _localTransaction<T>(
    _DocumentCommentIdentity identity,
    T Function(List<DocumentDiscussionComment>) action, {
    bool write = false,
  }) async {
    final root = await getIt<ApplicationDataStorage>().getPath();
    final rootPath = await Directory(root).resolveSymbolicLinks();
    var directoryPath = rootPath;
    for (final segment in [
      'document-comments-v1',
      identity.accountId,
      identity.workspaceId,
    ]) {
      directoryPath = p.join(directoryPath, segment);
      final type = await FileSystemEntity.type(
        directoryPath,
        followLinks: false,
      );
      if (type == FileSystemEntityType.notFound) {
        await Directory(directoryPath).create();
      } else if (type != FileSystemEntityType.directory) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      final resolved = await Directory(directoryPath).resolveSymbolicLinks();
      if (p.normalize(resolved) != p.normalize(directoryPath) ||
          !p.isWithin(rootPath, resolved)) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
    }

    final path = p.join(directoryPath, '${_validId(documentId)}.json');
    final previous = _localLocks[path] ?? Future<void>.value();
    final done = Completer<void>();
    _localLocks[path] = done.future;
    await previous;
    RandomAccessFile? lock;
    try {
      final lockFile = File('$path.lock');
      if (await FileSystemEntity.type(lockFile.path, followLinks: false) ==
          FileSystemEntityType.link) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      lock = await lockFile.open(mode: FileMode.append);
      await lock.lock(FileLock.blockingExclusive);
      final file = File(path);
      final type = await FileSystemEntity.type(path, followLinks: false);
      if (type != FileSystemEntityType.notFound &&
          type != FileSystemEntityType.file) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }

      final comments = <DocumentDiscussionComment>[];
      var formatVersion = 1;
      if (type == FileSystemEntityType.file) {
        if (await file.length() > _maxLocalBytes) {
          throw const DocumentCommentException(DocumentCommentFailure.limit);
        }
        final raw = jsonDecode(await file.readAsString());
        if (raw is! Map ||
            (raw['version'] != 1 && raw['version'] != 2) ||
            raw['account_id'] != identity.accountId ||
            raw['workspace_id'] != identity.workspaceId ||
            raw['document_id'] != documentId ||
            raw['comments'] is! List) {
          throw const DocumentCommentException(DocumentCommentFailure.unavailable);
        }
        formatVersion = raw['version'] as int;
        comments.addAll((raw['comments'] as List).map((value) =>
            DocumentDiscussionComment.fromJson(
              Map<String, dynamic>.from(value as Map),
            )));
        if (formatVersion == 1 && comments.any((comment) => comment.anchorBlockId != null)) {
          throw const DocumentCommentException(DocumentCommentFailure.unavailable);
        }
        _validateComments(comments);
      }

      final result = action(comments);
      final current = await _identity();
      if (!current.local ||
          current.accountId != identity.accountId ||
          current.workspaceId != identity.workspaceId ||
          (write && !current.canComment)) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      if (write) {
        _validateComments(comments);
        if (comments.any((comment) => comment.anchorBlockId != null)) formatVersion = 2;
        final bytes = utf8.encode(jsonEncode({
          'version': formatVersion,
          'account_id': identity.accountId,
          'workspace_id': identity.workspaceId,
          'document_id': documentId,
          'comments': comments.map((comment) => comment.toJson()).toList(),
        }));
        if (bytes.length > _maxLocalBytes) {
          throw const DocumentCommentException(DocumentCommentFailure.limit);
        }
        final temp = File('$path.${uuid()}.tmp');
        try {
          await temp.writeAsBytes(bytes, flush: true);
          final beforeCommit = await _identity();
          if (!beforeCommit.canComment ||
              beforeCommit.accountId != identity.accountId ||
              beforeCommit.workspaceId != identity.workspaceId) {
            throw const DocumentCommentException(DocumentCommentFailure.forbidden);
          }
          await temp.rename(file.path);
        } finally {
          if (await temp.exists()) await temp.delete();
        }
      }
      return result;
    } finally {
      try {
        if (lock != null) await lock.close();
      } finally {
        done.complete();
        if (identical(_localLocks[path], done.future)) {
          _localLocks.remove(path);
        }
      }
    }
  }

  void _validateComments(List<DocumentDiscussionComment> comments) {
    if (comments.length > _maxComments) {
      throw const DocumentCommentException(DocumentCommentFailure.limit);
    }
    validateDocumentDiscussionGraph(comments);
    final byId = {for (final comment in comments) comment.id: comment};
    if (byId.length != comments.length) {
      throw const DocumentCommentException(DocumentCommentFailure.unavailable);
    }
    for (final comment in comments) {
      if (_validId(comment.id) != comment.id ||
          _validId(comment.threadId) != comment.threadId ||
          comment.body != _validBody(comment.body) ||
          comment.authorId.isEmpty ||
          comment.authorName.runes.length > 200 ||
          comment.revision < 0 ||
          (comment.anchorBlockId != null && !isValidDiscussionBlockId(comment.anchorBlockId!))) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
      if (comment.id == comment.threadId) {
        if (comment.replyTo != null) {
          throw const DocumentCommentException(DocumentCommentFailure.unavailable);
        }
        continue;
      }
      if (comment.replyTo == null ||
          _validId(comment.replyTo!) != comment.replyTo ||
          byId[comment.threadId]?.threadId != comment.threadId ||
          byId[comment.replyTo]?.threadId != comment.threadId) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
    }
  }
}

class _DocumentCommentIdentity {
  const _DocumentCommentIdentity({
    required this.accountId,
    required this.authorName,
    required this.workspaceId,
    required this.local,
    required this.canComment,
  });

  final String accountId;
  final String authorName;
  final String workspaceId;
  final bool local;
  final bool canComment;
}
).hasMatch(value);

/// Returns exactly the descendants that a confirmed deletion would remove.
Map<String, int> documentDiscussionDeletionRevisions(
  List<DocumentDiscussionComment> comments,
  String commentId,
) {
  final ids = <String>{commentId};
  var changed = true;
  while (changed) {
    changed = false;
    for (final comment in comments) {
      if (comment.replyTo != null &&
          ids.contains(comment.replyTo) &&
          ids.add(comment.id)) {
        changed = true;
      }
    }
  }
  return {
    for (final comment in comments)
      if (ids.contains(comment.id)) comment.id: comment.revision,
  };
}

/// Reject a corrupt graph without rewriting or deleting its stored data.
void validateDocumentDiscussionGraph(List<DocumentDiscussionComment> comments) {
  final byId = {for (final comment in comments) comment.id: comment};
  if (byId.length != comments.length) {
    throw const DocumentCommentException(DocumentCommentFailure.unavailable);
  }
  for (final comment in comments) {
    final root = byId[comment.threadId];
    if (root == null || root.threadId != root.id || root.replyTo != null) {
      throw const DocumentCommentException(DocumentCommentFailure.unavailable);
    }
    var cursor = comment;
    final seen = <String>{};
    while (cursor.id != root.id) {
      if (!seen.add(cursor.id) || cursor.resolved) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
      final parent = byId[cursor.replyTo];
      if (parent == null || parent.threadId != root.id) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
      cursor = parent;
    }
  }
}

/// Local page-level discussions. Cloud document comments stay unavailable until
/// a server endpoint enforces the document's current comment ACL.
class DocumentCommentRepository {
  DocumentCommentRepository({required this.documentId});

  final String documentId;
  // The dialog/repository instance must never silently migrate its drafts.
  String? _sessionAccountId;
  String? _sessionWorkspaceId;

  static const _maxLocalBytes = 8 * 1024 * 1024;
  static const _maxComments = 1000;
  static final _idPattern = RegExp(
    r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
  );
  static final Map<String, Future<void>> _localLocks = {};

  static String newCommentId() => uuid();

  static String _validId(String value) {
    if (!_idPattern.hasMatch(value)) {
      throw const DocumentCommentException(DocumentCommentFailure.invalid);
    }
    return value.toLowerCase();
  }

  static String _validBody(String value) {
    final body = value.trim();
    if (body.isEmpty || body.runes.length > 4000 || body.contains('\u0000')) {
      throw const DocumentCommentException(DocumentCommentFailure.invalid);
    }
    return body;
  }

  Future<_DocumentCommentIdentity> _identity() async {
    _validId(documentId);
    final userResult = await UserBackendService.getCurrentUserProfile();
    final user = userResult.fold((value) => value, (_) => null);
    final workspaceResult = await UserBackendService.getCurrentWorkspace();
    final workspace = workspaceResult.fold((value) => value, (_) => null);
    if (user == null || workspace == null) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    if (workspace.workspaceType != WorkspaceTypePB.LocalW) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }

    final viewResult = await ViewBackendService.getView(documentId);
    final view = viewResult.fold((value) => value, (_) => null);
    if (view == null ||
        view.id != documentId ||
        view.layout != ViewLayoutPB.Document) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }

    final workspaceId = _validId(workspace.id);
    final ancestorsResult =
        await ViewBackendService.getViewAncestors(documentId);
    final belongsToWorkspace = ancestorsResult.fold(
      (value) => value.items.any((ancestor) => ancestor.id == workspaceId),
      (_) => false,
    );
    if (!belongsToWorkspace) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    // Re-read both scopes after the view/ancestor awaits. A stale dialog
    // must not write under a newly selected account or workspace.
    final latestUserResult = await UserBackendService.getCurrentUserProfile();
    final latestUser = latestUserResult.fold((value) => value, (_) => null);
    final latestWorkspaceResult = await UserBackendService.getCurrentWorkspace();
    final latestWorkspace = latestWorkspaceResult.fold((value) => value, (_) => null);
    final accountId = user.id.toString();
    if (latestUser?.id.toString() != accountId ||
        latestWorkspace?.id.toLowerCase() != workspaceId ||
        latestWorkspace?.workspaceType != WorkspaceTypePB.LocalW ||
        (_sessionAccountId != null && _sessionAccountId != accountId) ||
        (_sessionWorkspaceId != null && _sessionWorkspaceId != workspaceId)) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    _sessionAccountId ??= accountId;
    _sessionWorkspaceId ??= workspaceId;
    return _DocumentCommentIdentity(
      accountId: accountId,
      authorName: String.fromCharCodes(user.name.runes.take(200)),
      workspaceId: workspaceId,
      local: true,
      canComment: !view.isLocked,
    );
  }

  Future<DocumentDiscussionPage> list() async {
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    return _localTransaction(identity, (comments) {
      comments.sort((a, b) {
        final time = a.createdAt.compareTo(b.createdAt);
        return time != 0 ? time : a.id.compareTo(b.id);
      });
      return DocumentDiscussionPage(
        comments: List.unmodifiable(comments),
        currentUserId: identity.accountId,
        canComment: identity.canComment,
      );
    });
  }

  Future<void> create({required String id, required String body, String? replyTo}) async {
    id = _validId(id);
    body = _validBody(body);
    if (replyTo != null) replyTo = _validId(replyTo);
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    if (!identity.canComment) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }

    await _localTransaction<void>(identity, (comments) {
      final existing = comments.firstWhereOrNull((comment) => comment.id == id);
      if (existing != null) {
        if (existing.authorId == identity.accountId &&
            existing.body == body &&
            existing.replyTo == replyTo &&
            existing.revision == 0) {
          return; // Safe replay of an already committed create.
        }
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
      if (comments.length >= _maxComments) {
        throw const DocumentCommentException(DocumentCommentFailure.limit);
      }

      var threadId = id;
      if (replyTo != null) {
        final parent = comments.firstWhere(
          (comment) => comment.id == replyTo,
          orElse: () => throw const DocumentCommentException(
            DocumentCommentFailure.invalid,
          ),
        );
        threadId = parent.threadId;
        final root = comments.where((comment) => comment.id == threadId).firstOrNull;
        if (root == null || root.resolved) {
          throw const DocumentCommentException(DocumentCommentFailure.invalid);
        }
      }

      comments.add(DocumentDiscussionComment(
        id: id,
        threadId: threadId,
        authorId: identity.accountId,
        authorName: identity.authorName,
        body: body,
        createdAt: DateTime.now().toUtc(),
        replyTo: replyTo,
      ));
    }, write: true);
  }

  Future<void> resolve(
    String threadId,
    bool resolved, {
    required int expectedRevision,
  }) async {
    threadId = _validId(threadId);
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    if (!identity.canComment) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    await _localTransaction<void>(identity, (comments) {
      final index = comments.indexWhere((comment) =>
          comment.id == threadId && comment.threadId == threadId);
      if (index < 0 || comments[index].authorId != identity.accountId) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      if (comments[index].revision != expectedRevision) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
      comments[index] = comments[index].withResolved(resolved);
    }, write: true);
  }

  Future<void> edit({
    required String commentId,
    required String body,
    required int expectedRevision,
  }) async {
    commentId = _validId(commentId);
    body = _validBody(body);
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    if (!identity.canComment) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    await _localTransaction<void>(identity, (comments) {
      final index = comments.indexWhere((comment) => comment.id == commentId);
      if (index < 0 || comments[index].authorId != identity.accountId) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      if (comments[index].revision != expectedRevision) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
      comments[index] = comments[index].withBody(body);
    }, write: true);
  }

  Future<void> delete({
    required String commentId,
    required int expectedRevision,
    required Map<String, int> expectedSubtree,
  }) async {
    final confirmedSubtree = Map<String, int>.unmodifiable(expectedSubtree);
    commentId = _validId(commentId);
    final identity = await _identity();
    if (!identity.local) {
      throw const DocumentCommentException(DocumentCommentFailure.notSupported);
    }
    if (!identity.canComment) {
      throw const DocumentCommentException(DocumentCommentFailure.forbidden);
    }
    await _localTransaction<void>(identity, (comments) {
      final target = comments.firstWhere(
        (comment) => comment.id == commentId,
        orElse: () => throw const DocumentCommentException(
          DocumentCommentFailure.forbidden,
        ),
      );
      if (target.authorId != identity.accountId) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      if (target.revision != expectedRevision) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }

      final actual = documentDiscussionDeletionRevisions(comments, commentId);
      if (!const MapEquality<String, int>().equals(actual, confirmedSubtree)) {
        throw const DocumentCommentException(DocumentCommentFailure.conflict);
      }
      // Never cascade-delete a message authored by another account.
      if (comments.any((comment) =>
          actual.containsKey(comment.id) && comment.authorId != identity.accountId)) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      comments.removeWhere((comment) => actual.containsKey(comment.id));
    }, write: true);
  }

  Future<T> _localTransaction<T>(
    _DocumentCommentIdentity identity,
    T Function(List<DocumentDiscussionComment>) action, {
    bool write = false,
  }) async {
    final root = await getIt<ApplicationDataStorage>().getPath();
    final rootPath = await Directory(root).resolveSymbolicLinks();
    var directoryPath = rootPath;
    for (final segment in [
      'document-comments-v1',
      identity.accountId,
      identity.workspaceId,
    ]) {
      directoryPath = p.join(directoryPath, segment);
      final type = await FileSystemEntity.type(
        directoryPath,
        followLinks: false,
      );
      if (type == FileSystemEntityType.notFound) {
        await Directory(directoryPath).create();
      } else if (type != FileSystemEntityType.directory) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      final resolved = await Directory(directoryPath).resolveSymbolicLinks();
      if (p.normalize(resolved) != p.normalize(directoryPath) ||
          !p.isWithin(rootPath, resolved)) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
    }

    final path = p.join(directoryPath, '${_validId(documentId)}.json');
    final previous = _localLocks[path] ?? Future<void>.value();
    final done = Completer<void>();
    _localLocks[path] = done.future;
    await previous;
    RandomAccessFile? lock;
    try {
      final lockFile = File('$path.lock');
      if (await FileSystemEntity.type(lockFile.path, followLinks: false) ==
          FileSystemEntityType.link) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      lock = await lockFile.open(mode: FileMode.append);
      await lock.lock(FileLock.blockingExclusive);
      final file = File(path);
      final type = await FileSystemEntity.type(path, followLinks: false);
      if (type != FileSystemEntityType.notFound &&
          type != FileSystemEntityType.file) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }

      final comments = <DocumentDiscussionComment>[];
      if (type == FileSystemEntityType.file) {
        if (await file.length() > _maxLocalBytes) {
          throw const DocumentCommentException(DocumentCommentFailure.limit);
        }
        final raw = jsonDecode(await file.readAsString());
        if (raw is! Map ||
            raw['version'] != 1 ||
            raw['account_id'] != identity.accountId ||
            raw['workspace_id'] != identity.workspaceId ||
            raw['document_id'] != documentId ||
            raw['comments'] is! List) {
          throw const DocumentCommentException(DocumentCommentFailure.unavailable);
        }
        comments.addAll((raw['comments'] as List).map((value) =>
            DocumentDiscussionComment.fromJson(
              Map<String, dynamic>.from(value as Map),
            )));
        _validateComments(comments);
      }

      final result = action(comments);
      final current = await _identity();
      if (!current.local ||
          current.accountId != identity.accountId ||
          current.workspaceId != identity.workspaceId ||
          (write && !current.canComment)) {
        throw const DocumentCommentException(DocumentCommentFailure.forbidden);
      }
      if (write) {
        _validateComments(comments);
        final bytes = utf8.encode(jsonEncode({
          'version': 1,
          'account_id': identity.accountId,
          'workspace_id': identity.workspaceId,
          'document_id': documentId,
          'comments': comments.map((comment) => comment.toJson()).toList(),
        }));
        if (bytes.length > _maxLocalBytes) {
          throw const DocumentCommentException(DocumentCommentFailure.limit);
        }
        final temp = File('$path.${uuid()}.tmp');
        try {
          await temp.writeAsBytes(bytes, flush: true);
          final beforeCommit = await _identity();
          if (!beforeCommit.canComment ||
              beforeCommit.accountId != identity.accountId ||
              beforeCommit.workspaceId != identity.workspaceId) {
            throw const DocumentCommentException(DocumentCommentFailure.forbidden);
          }
          await temp.rename(file.path);
        } finally {
          if (await temp.exists()) await temp.delete();
        }
      }
      return result;
    } finally {
      try {
        if (lock != null) await lock.close();
      } finally {
        done.complete();
        if (identical(_localLocks[path], done.future)) {
          _localLocks.remove(path);
        }
      }
    }
  }

  void _validateComments(List<DocumentDiscussionComment> comments) {
    if (comments.length > _maxComments) {
      throw const DocumentCommentException(DocumentCommentFailure.limit);
    }
    validateDocumentDiscussionGraph(comments);
    final byId = {for (final comment in comments) comment.id: comment};
    if (byId.length != comments.length) {
      throw const DocumentCommentException(DocumentCommentFailure.unavailable);
    }
    for (final comment in comments) {
      if (_validId(comment.id) != comment.id ||
          _validId(comment.threadId) != comment.threadId ||
          comment.body != _validBody(comment.body) ||
          comment.authorId.isEmpty ||
          comment.authorName.runes.length > 200 ||
          comment.revision < 0) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
      if (comment.id == comment.threadId) {
        if (comment.replyTo != null) {
          throw const DocumentCommentException(DocumentCommentFailure.unavailable);
        }
        continue;
      }
      if (comment.replyTo == null ||
          _validId(comment.replyTo!) != comment.replyTo ||
          byId[comment.threadId]?.threadId != comment.threadId ||
          byId[comment.replyTo]?.threadId != comment.threadId) {
        throw const DocumentCommentException(DocumentCommentFailure.unavailable);
      }
    }
  }
}

class _DocumentCommentIdentity {
  const _DocumentCommentIdentity({
    required this.accountId,
    required this.authorName,
    required this.workspaceId,
    required this.local,
    required this.canComment,
  });

  final String accountId;
  final String authorName;
  final String workspaceId;
  final bool local;
  final bool canComment;
}
