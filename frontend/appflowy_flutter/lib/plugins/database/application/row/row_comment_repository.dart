import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:appflowy/env/cloud_env.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/settings/application_data_storage.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:flowy_infra/uuid.dart';
import 'package:path/path.dart' as p;

enum RowCommentFailure { unavailable, forbidden, notSupported, invalid, limit }

class RowCommentException implements Exception {
  const RowCommentException(this.reason);
  final RowCommentFailure reason;
}

class RowComment {
  const RowComment({
    required this.id, required this.authorId, required this.authorName,
    required this.body, required this.createdAt, required this.updatedAt,
    this.replyTo, this.replyPreview, this.deleted = false,
    required this.threadId, this.resolved = false,
  });

  factory RowComment.fromJson(Map<String, dynamic> json) => RowComment(
    id: json['id'] as String,
    authorId: json['author_id'] as String?,
    authorName: json['author_name'] as String,
    body: json['body'] as String,
    createdAt: DateTime.parse(json['created_at'] as String).toUtc(),
    updatedAt: DateTime.parse(json['updated_at'] as String).toUtc(),
    replyTo: json['reply_to'] as String?,
    threadId: json['thread_id'] as String,
    resolved: json['resolved'] == true,
    replyPreview: json['reply_preview'] as String?,
    deleted: json['deleted'] == true,
  );

  final String id;
  final String? authorId;
  final String authorName;
  final String body;
  final DateTime createdAt, updatedAt;
  final String? replyTo, replyPreview;
  final bool deleted, resolved;
  final String threadId;

  Map<String, dynamic> toJson() => {
    'id': id, 'author_id': authorId, 'author_name': authorName,
    'body': body, 'created_at': createdAt.toIso8601String(),
    'updated_at': updatedAt.toIso8601String(), 'reply_to': replyTo,
    'deleted': deleted, 'thread_id': threadId, 'resolved': resolved,
  };

  RowComment change({String? body, DateTime? updatedAt, bool? deleted, String? replyPreview, bool? resolved}) =>
      RowComment(id: id, authorId: authorId, authorName: authorName,
        body: body ?? this.body, createdAt: createdAt,
        updatedAt: updatedAt ?? this.updatedAt, replyTo: replyTo,
        replyPreview: replyPreview, deleted: deleted ?? this.deleted,
        threadId: threadId, resolved: resolved ?? this.resolved,);
}

class RowCommentPage {
  const RowCommentPage({
    required this.comments, required this.currentUserId,
    required this.canComment, required this.canModerate,
    required this.localOnly, this.nextCursor,
  });

  final List<RowComment> comments;
  final String currentUserId;
  final bool canComment, canModerate, localOnly;
  final String? nextCursor;
}

/// Scope to the real workspace/database/row, not an individual linked view.
/// Never fall back to local storage after a Cloud error.
class RowCommentRepository {
  RowCommentRepository({required this.viewId, required this.rowId});
  final String viewId, rowId;
  String? _session;
  static const _pageSize = 50;
  static const _maxLocalBytes = 24 * 1024 * 1024;
  static const _maxLocalComments = 2000;
  static final _idPattern = RegExp(
    r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
  );
  static final Map<String, Future<void>> _localLocks = {};

  static String newCommentId() => uuid();

  static String _validId(String value) {
    if (!_idPattern.hasMatch(value)) {
      throw const RowCommentException(RowCommentFailure.invalid);
    }
    return value.toLowerCase();
  }

  static String _validBody(String value) {
    final body = value.trim();
    if (body.isEmpty || body.runes.length > 4000 || body.contains('\u0000')) {
      throw const RowCommentException(RowCommentFailure.invalid);
    }
    return body;
  }

  Future<_CommentIdentity> _identity() async {
    _validId(viewId);
    _validId(rowId);
    final userResult = await UserBackendService.getCurrentUserProfile();
    final user = userResult.fold((value) => value, (_) => null);
    final workspaceResult = await UserBackendService.getCurrentWorkspace();
    final workspace = workspaceResult.fold((value) => value, (_) => null);
    if (user == null || workspace == null) {
      throw const RowCommentException(RowCommentFailure.forbidden);
    }
    final viewResult = await ViewBackendService.getView(viewId);
    final view = viewResult.fold((value) => value, (_) => null);
    final rowResult = await RowBackendService(viewId: viewId).getRowMeta(rowId);
    final row = rowResult.fold((value) => value, (_) => null);
    if (view == null || row == null || row.id != rowId) {
      throw const RowCommentException(RowCommentFailure.forbidden);
    }
    final local = user.userAuthType == AuthTypePB.Local ||
        user.workspaceType == WorkspaceTypePB.LocalW;
    final id = user.id.toString();
    final workspaceId = _validId(workspace.id);
    final origin = local ? '' : getIt<AppFlowyCloudSharedEnv>().appflowyCloudConfig.base_url;
    final identityKey = '$id:$workspaceId:$local:$origin';
    if (_session != null && _session != identityKey) {
      throw const RowCommentException(RowCommentFailure.forbidden);
    }
    _session = identityKey;
    String? databaseId;
    if (local) {
      final result = await DatabaseViewBackendService(viewId: viewId).getDatabaseId();
      final value = result.fold((value) => value, (_) => null);
      if (value == null || !RegExp(r'^-?[0-9]+$').hasMatch(id)) {
        throw const RowCommentException(RowCommentFailure.unavailable);
      }
      databaseId = _validId(value);
    }
    return _CommentIdentity(user, workspaceId, databaseId, local, !view.isLocked);
  }

  Future<RowCommentPage> list({String? before, bool includeResolved = false}) async {
    if (before != null) before = _validId(before);
    final identity = await _identity();
    if (!identity.local) {
      final data = await _cloud(identity, 'GET', before: before, includeResolved: includeResolved);
      if (data is! Map || data['comments'] is! List ||
          data['current_user_id'] != identity.user.id.toString()) {
        throw const RowCommentException(RowCommentFailure.unavailable);
      }
      return RowCommentPage(
        comments: (data['comments'] as List).map((value) =>
            RowComment.fromJson(Map<String, dynamic>.from(value as Map)),).toList(),
        currentUserId: data['current_user_id'] as String,
        canComment: data['can_comment'] == true && identity.unlocked,
        canModerate: data['can_moderate'] == true && identity.unlocked,
        nextCursor: data['next_cursor'] as String?,
        localOnly: false,
      );
    }
    return _localTransaction(identity, (comments) async {
      final byId = {for (final comment in comments) comment.id: comment};
      comments.sort((a, b) {
        final time = b.createdAt.compareTo(a.createdAt);
        return time != 0 ? time : b.id.compareTo(a.id);
      });
      var start = 0;
      if (before != null) {
        final index = comments.indexWhere((comment) => comment.id == before);
        if (index < 0) throw const RowCommentException(RowCommentFailure.invalid);
        start = index + 1;
      }
      final eligible = comments.skip(start).where((comment) =>
        includeResolved || byId[comment.threadId]?.resolved != true,).toList();
      final values = eligible.take(_pageSize).map((comment) {
        final parent = byId[comment.replyTo];
        return comment.change(replyPreview: parent == null || parent.deleted
            ? null : String.fromCharCodes(parent.body.runes.take(160)),
            resolved: byId[comment.threadId]?.resolved == true,);
      }).toList();
      return RowCommentPage(
        comments: values, currentUserId: identity.user.id.toString(),
        canComment: identity.unlocked, canModerate: false, localOnly: true,
        nextCursor: eligible.length > values.length ? values.last.id : null,
      );
    });
  }

  Future<void> create({required String id, required String body, String? replyTo}) async {
    id = _validId(id);
    body = _validBody(body);
    if (replyTo != null) replyTo = _validId(replyTo);
    final identity = await _identity();
    if (!identity.unlocked) throw const RowCommentException(RowCommentFailure.forbidden);
    if (!identity.local) {
      await _cloud(identity, 'POST', payload: {'id': id, 'body': body, 'reply_to': replyTo});
      return;
    }
    await _localTransaction<void>(identity, (comments) async {
      final index = comments.indexWhere((comment) => comment.id == id);
      if (index >= 0) {
        final old = comments[index];
        if (!old.deleted && old.authorId == identity.user.id.toString() &&
            old.body == body && old.replyTo == replyTo) {
          return;
        }
        throw const RowCommentException(RowCommentFailure.invalid);
      }
      if (comments.length >= _maxLocalComments) {
        throw const RowCommentException(RowCommentFailure.limit);
      }
      var threadId = id;
      if (replyTo != null) {
        final parentIndex = comments.indexWhere((c) => c.id == replyTo && !c.deleted);
        if (parentIndex < 0) throw const RowCommentException(RowCommentFailure.invalid);
        threadId = comments[parentIndex].threadId;
        if (!comments.any((c) => c.id == threadId && c.threadId == threadId && !c.resolved)) {
          throw const RowCommentException(RowCommentFailure.invalid);
        }
      }
      final now = DateTime.now().toUtc();
      comments.add(RowComment(id: id, authorId: identity.user.id.toString(),
        authorName: String.fromCharCodes(identity.user.name.runes.take(200)),
        body: body, createdAt: now, updatedAt: now, replyTo: replyTo, threadId: threadId,),);
    }, write: true,);
  }

  Future<void> edit(String id, String body) async {
    id = _validId(id);
    body = _validBody(body);
    final identity = await _identity();
    if (!identity.unlocked) throw const RowCommentException(RowCommentFailure.forbidden);
    if (!identity.local) {
      await _cloud(identity, 'PATCH', commentId: id, payload: {'body': body});
      return;
    }
    await _localTransaction<void>(identity, (comments) async {
      final index = comments.indexWhere((c) => c.id == id && !c.deleted &&
          c.authorId == identity.user.id.toString(),);
      if (index < 0) throw const RowCommentException(RowCommentFailure.forbidden);
      comments[index] = comments[index].change(body: body, updatedAt: DateTime.now().toUtc());
    }, write: true,);
  }

  Future<void> remove(String id) async {
    id = _validId(id);
    final identity = await _identity();
    if (!identity.unlocked) throw const RowCommentException(RowCommentFailure.forbidden);
    if (!identity.local) {
      await _cloud(identity, 'DELETE', commentId: id);
      return;
    }
    await _localTransaction<void>(identity, (comments) async {
      final index = comments.indexWhere((c) =>
          c.id == id && c.authorId == identity.user.id.toString(),);
      if (index < 0) throw const RowCommentException(RowCommentFailure.forbidden);
      if (!comments[index].deleted) {
        comments[index] = comments[index].change(body: '', deleted: true,
          updatedAt: DateTime.now().toUtc(),);
      }
    }, write: true,);
  }

  Future<void> resolve(String id, bool resolved) async {
    id = _validId(id);
    final identity = await _identity();
    if (!identity.unlocked) throw const RowCommentException(RowCommentFailure.forbidden);
    if (!identity.local) {
      await _cloud(identity, 'PUT', commentId: id, resolution: true,
        payload: {'resolved': resolved},);
      return;
    }
    await _localTransaction<void>(identity, (comments) async {
      final index = comments.indexWhere((c) => c.id == id && c.threadId == id &&
        c.authorId == identity.user.id.toString(),);
      if (index < 0) throw const RowCommentException(RowCommentFailure.forbidden);
      comments[index] = comments[index].change(resolved: resolved);
    }, write: true,);
  }

  /// Durable per-account/workspace/database storage for local workspaces only.
  /// File locks + process queue; atomically replace after a successful write.
  Future<T> _localTransaction<T>(
    _CommentIdentity identity, Future<T> Function(List<RowComment>) action,
    {bool write = false,}
  ) async {
    final root = await getIt<ApplicationDataStorage>().getPath();
    final rootPath = await Directory(root).resolveSymbolicLinks();
    final directory = Directory(p.join(rootPath, 'row-comments-v1',
        identity.user.id.toString(), identity.workspaceId, identity.databaseId!,),);
    await directory.create(recursive: true);
    final resolved = await directory.resolveSymbolicLinks();
    final expectedPath = p.normalize(directory.path);
    final resolvedPath = p.normalize(resolved);
    // Staying under the application root is not enough: a symlink to another
    // account/workspace/database directory could expose that scope's comments.
    if (resolvedPath != expectedPath || !p.isWithin(rootPath, resolvedPath)) {
      throw const RowCommentException(RowCommentFailure.forbidden);
    }
    final path = p.join(resolvedPath, '${_validId(rowId)}.json');
    final previous = _localLocks[path] ?? Future<void>.value();
    final done = Completer<void>();
    _localLocks[path] = done.future;
    await previous;
    RandomAccessFile? lock;
    try {
      final lockFile = File('$path.lock');
      if (await FileSystemEntity.type(lockFile.path, followLinks: false) ==
          FileSystemEntityType.link) {
        throw const RowCommentException(RowCommentFailure.forbidden);
      }
      lock = await lockFile.open(mode: FileMode.append);
      await lock.lock(FileLock.blockingExclusive);
      final file = File(path);
      final type = await FileSystemEntity.type(path, followLinks: false);
      if (type != FileSystemEntityType.notFound && type != FileSystemEntityType.file) {
        throw const RowCommentException(RowCommentFailure.forbidden);
      }
      final comments = <RowComment>[];
      if (type == FileSystemEntityType.file) {
        if (await file.length() > _maxLocalBytes) {
          throw const RowCommentException(RowCommentFailure.limit);
        }
        final raw = jsonDecode(await file.readAsString());
        if (raw is! Map || raw['version'] != 1 || raw['comments'] is! List) {
          throw const RowCommentException(RowCommentFailure.unavailable);
        }
        comments.addAll((raw['comments'] as List).map((value) =>
            RowComment.fromJson(Map<String, dynamic>.from(value as Map)),),);
      }
      final result = await action(comments);
      final current = await _identity();
      if (!current.local || current.databaseId != identity.databaseId) {
        throw const RowCommentException(RowCommentFailure.forbidden);
      }
      if (write) {
        if (!current.unlocked) {
          throw const RowCommentException(RowCommentFailure.forbidden);
        }
        final bytes = utf8.encode(jsonEncode({
          'version': 1, 'comments': comments.map((comment) => comment.toJson()).toList(),
        }),);
        if (bytes.length > _maxLocalBytes) {
          throw const RowCommentException(RowCommentFailure.limit);
        }
        final temp = File('$path.${uuid()}.tmp');
        try {
          await temp.writeAsBytes(bytes, flush: true);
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
          unawaited(_localLocks.remove(path));
        }
      }
    }
  }

  /// Private Cloud route, same configured origin, no redirects and no public
  /// page fallback. An unpatched server returns an explicit unavailable state.
  Future<dynamic> _cloud(
    _CommentIdentity identity, String method, {
    String? commentId, String? before, Map<String, dynamic>? payload,
    bool includeResolved = false, bool resolution = false,
  }) async {
    final base = Uri.tryParse(getIt<AppFlowyCloudSharedEnv>().appflowyCloudConfig.base_url);
    if (base == null || !['https', 'http'].contains(base.scheme) ||
        base.host.isEmpty || base.userInfo.isNotEmpty || base.hasQuery || base.hasFragment ||
        (base.scheme != 'https' && !['localhost', '127.0.0.1', '::1'].contains(base.host))) {
      throw const RowCommentException(RowCommentFailure.notSupported);
    }
    final uri = base.replace(pathSegments: [
      ...base.pathSegments.where((segment) => segment.isNotEmpty),
      'api', 'workspace', identity.workspaceId, 'private-row-comments',
      _validId(viewId), _validId(rowId), if (commentId != null) _validId(commentId),
      if (resolution) 'resolution',
    ], queryParameters: method == 'GET' ? {
      if (before != null) 'before': before,
      'include_resolved': includeResolved.toString(),
    } : null,);
    final rawToken = jsonDecode(identity.user.token);
    if (rawToken is! Map || rawToken['access_token'] is! String ||
        (rawToken['access_token'] as String).isEmpty) {
      throw const RowCommentException(RowCommentFailure.forbidden);
    }
    final token = rawToken['access_token'] as String;
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 12);
    try {
      return await (() async {
        final request = await client.openUrl(method, uri);
        request.followRedirects = false;
        request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
        request.headers.set(HttpHeaders.acceptHeader, 'application/json');
        if (payload != null) {
          request.headers.contentType = ContentType.json;
          request.write(jsonEncode(payload));
        }
        final response = await request.close();
        if (response.statusCode == 404 || response.statusCode == 501) {
          throw const RowCommentException(RowCommentFailure.notSupported);
        }
        if (response.statusCode == 401 || response.statusCode == 403) {
          throw const RowCommentException(RowCommentFailure.forbidden);
        }
        if (response.statusCode != 200) {
          throw const RowCommentException(RowCommentFailure.unavailable);
        }
        final bytes = BytesBuilder(copy: false);
        await for (final chunk in response) {
          if (bytes.length + chunk.length > 2 * 1024 * 1024) {
            throw const RowCommentException(RowCommentFailure.limit);
          }
          bytes.add(chunk);
        }
        final raw = jsonDecode(utf8.decode(bytes.takeBytes()));
        if (raw is! Map || raw['code'] != 0) {
          throw RowCommentException(raw is Map && raw['code'] == 1012
              ? RowCommentFailure.forbidden : RowCommentFailure.unavailable,);
        }
        return raw['data'];
      })().timeout(const Duration(seconds: 25));
    } on RowCommentException {
      rethrow;
    } catch (_) {
      throw const RowCommentException(RowCommentFailure.unavailable);
    } finally {
      client.close(force: true);
    }
  }
}

class _CommentIdentity {
  const _CommentIdentity(this.user, this.workspaceId, this.databaseId,
    this.local, this.unlocked,);
  final UserProfilePB user;
  final String workspaceId;
  final String? databaseId;
  final bool local, unlocked;
}
