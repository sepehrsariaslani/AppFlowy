import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';

import 'feed_media_source.dart';

enum FeedPlaybackKind { audio, video }

enum FeedPlaybackFailure { unavailable, forbidden, tooLarge, unsupported, cancelled }

class FeedPlaybackException implements Exception {
  const FeedPlaybackException(this.reason);
  final FeedPlaybackFailure reason;
}

/// Direct media only. Never hand a web page, manifest, playlist, arbitrary
/// filesystem path or credentials to a native decoder.
class FeedPlaybackRequest {
  const FeedPlaybackRequest({
    required this.viewId, required this.rowId, required this.name,
    required this.url, required this.uploadType, required this.kind,
    this.documentId, this.blockId, this.fieldId, this.fileId, this.profile,
    this.standaloneDocument = false,
  });
  final String viewId, rowId, name, url;
  final String? documentId, blockId, fieldId, fileId;
  final FileUploadTypePB uploadType;
  final FeedPlaybackKind kind;
  final UserProfilePB? profile;
  final bool standaloneDocument;

  static const _audio = {'.mp3', '.m4a', '.aac', '.wav', '.flac', '.ogg', '.opus'};
  static const _video = {'.mp4', '.m4v', '.mov', '.mkv', '.webm', '.avi'};

  static FeedPlaybackKind? infer(String name, String url) {
    final uri = Uri.tryParse(url);
    final path = uri?.path ?? url;
    for (final value in [name, path]) {
      final ext = p.extension(value).toLowerCase();
      if (_audio.contains(ext)) return FeedPlaybackKind.audio;
      if (_video.contains(ext)) return FeedPlaybackKind.video;
    }
    return null;
  }

  /// Refetch identity and row access before reading and during playback.
  Future<FeedPlaybackSession> authorize() async {
    final u = await UserBackendService.getCurrentUserProfile();
    final user = u.fold((value) => value, (_) => null);
    final w = await UserBackendService.getCurrentWorkspace();
    final workspace = w.fold((value) => value, (_) => null);
    if (user == null || workspace == null ||
        (profile != null && user.id != profile!.id)) {
      throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
    }
    final session = FeedPlaybackSession(user, workspace.id);
    await check(session);
    return session;
  }

  Future<void> check(FeedPlaybackSession session) async {
    final u = await UserBackendService.getCurrentUserProfile();
    final user = u.fold((value) => value, (_) => null);
    final w = await UserBackendService.getCurrentWorkspace();
    final workspace = w.fold((value) => value, (_) => null);
    if (user == null || user.id != session.profile.id ||
        workspace?.id != session.workspaceId) {
      throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
    }
    final view = await ViewBackendService.getView(viewId);
    final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
      viewId, failOnLookupError: true,
    );
    if (view.isFailure || access.isFailure) {
      throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
    }
    if (standaloneDocument) {
      if (documentId != viewId || blockId == null || rowId.isNotEmpty) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
      final dataResult = await DocumentService().getDocument(documentId: viewId);
      final data = dataResult.fold((value) => value, (_) => null);
      final block = data?.blocks[blockId];
      if (block == null || block.ty != 'video') {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
      final attributes = jsonDecode(block.data);
      if (attributes is! Map || attributes['url'] != url ||
          (attributes['url_type'] ?? 1) != 1 ||
          uploadType != FileUploadTypePB.NetworkFile ||
          kind != FeedPlaybackKind.video) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
      return;
    }
    final result = await RowBackendService(viewId: viewId).getRowMeta(rowId);
    final row = result.fold((value) => value, (_) => null);
    if (view.isFailure || access.isFailure || row == null) {
      throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
    }
    if (documentId != null) {
      if (row.documentId != documentId || row.isDocumentEmpty) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
      final doc = await ViewBackendService.getView(documentId!);
      if (doc.isFailure || blockId == null) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
      final dataResult = await DocumentService().getDocument(documentId: documentId!);
      final data = dataResult.fold((value) => value, (_) => null);
      final block = data?.blocks[blockId];
      if (block == null || !['file', 'video', 'audio'].contains(block.ty)) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
      final attributes = jsonDecode(block.data);
      if (attributes is! Map || attributes['url'] != url) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
      final type = attributes['url_type'];
      final actual = type == null && block.ty != 'file'
          ? FileUploadTypePB.NetworkFile : switch (type ?? 0) {
            0 => FileUploadTypePB.LocalFile,
            1 => FileUploadTypePB.NetworkFile,
            2 => FileUploadTypePB.CloudFile,
            _ => null,
          };
      if (actual != uploadType) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
    } else {
      if (fieldId == null || fileId == null) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
      final result = await CellBackendService.getCell(
        viewId: viewId, cellContext: CellContext(rowId: rowId, fieldId: fieldId!),
      );
      final cell = result.fold((value) => value, (_) => null);
      if (cell == null || cell.fieldType != FieldType.Media ||
          !MediaCellDataPB.fromBuffer(cell.data).files.any((file) =>
            file.id == fileId && file.url == url && file.uploadType == uploadType,)) {
        throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
      }
    }
  }
}

class FeedPlaybackSession {
  const FeedPlaybackSession(this.profile, this.workspaceId);
  final UserProfilePB profile;
  final String workspaceId;
}

class FeedStagedMedia {
  const FeedStagedMedia(this.file, this.format);
  final File file;
  final String format;
}

/// Bounded, cancellable streaming-to-disk. The decoder only receives a private
/// staged file, with network protocols disabled. No entire-file byte buffer.
class FeedPlaybackStage {
  FeedPlaybackStage(this.request, this.session);
  final FeedPlaybackRequest request;
  final FeedPlaybackSession session;
  static const maxBytes = 256 * 1024 * 1024;
  HttpClient? _client;
  Directory? _directory;
  bool _cancelled = false;

  void cancel() {
    _cancelled = true;
    _client?.close(force: true);
  }

  void _active() {
    if (_cancelled) {
      throw const FeedPlaybackException(FeedPlaybackFailure.cancelled);
    }
  }

  Future<void> dispose() async {
    cancel();
    final directory = _directory;
    _directory = null;
    if (directory != null) {
      try { await directory.delete(recursive: true); } catch (_) {}
    }
  }

  Future<FeedStagedMedia> prepare(void Function(int bytes, int? total) progress) async {
    final source = FeedMediaSource(request.url, request.uploadType, session.profile);
    Stream<List<int>> stream;
    int? total;
    RandomAccessFile? writer;
    try {
      _active();
      if (request.uploadType == FileUploadTypePB.LocalFile) {
        final file = await source.localFile();
        if (file == null) throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
        total = await file.length();
        stream = file.openRead();
      } else {
        final uri = FeedMediaSource.webUri(request.url);
        if (uri == null) throw const FeedPlaybackException(FeedPlaybackFailure.unsupported);
        String? token;
        if (request.uploadType == FileUploadTypePB.CloudFile) {
          token = await source.cloudToken(uri);
          if (token == null || (uri.scheme != 'https' &&
              !['localhost', '127.0.0.1', '::1'].contains(uri.host))) {
            throw const FeedPlaybackException(FeedPlaybackFailure.forbidden);
          }
        } else if (request.uploadType != FileUploadTypePB.NetworkFile) {
          throw const FeedPlaybackException(FeedPlaybackFailure.unsupported);
        }
        _active();
        final client = HttpClient()
          ..connectionTimeout = const Duration(seconds: 15)
          ..autoUncompress = false;
        _client = client;
        final http = await client.getUrl(uri).timeout(const Duration(seconds: 20));
        http.followRedirects = false;
        http.headers.set(HttpHeaders.acceptHeader, 'video/*, audio/*, application/octet-stream');
        http.headers.set(HttpHeaders.acceptEncodingHeader, 'identity');
        if (token != null) {
          http.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
        }
        final response = await http.close().timeout(const Duration(seconds: 20));
        if (response.statusCode != 200) {
          throw const FeedPlaybackException(FeedPlaybackFailure.unavailable);
        }
        final mime = response.headers.contentType?.mimeType.toLowerCase();
        if (mime != null && !(mime.startsWith('video/') || mime.startsWith('audio/') ||
            ['application/octet-stream', 'application/ogg', 'application/mp4', 'binary/octet-stream'].contains(mime))) {
          throw const FeedPlaybackException(FeedPlaybackFailure.unsupported);
        }
        total = response.contentLength >= 0 ? response.contentLength : null;
        stream = response;
      }
      _active();
      if (total != null && total > maxBytes) {
        throw const FeedPlaybackException(FeedPlaybackFailure.tooLarge);
      }
      final root = await getTemporaryDirectory();
      final directory = await root.createTemp('af-feed-playback-');
      _directory = directory;
      _active();
      final file = File(p.join(directory.path, 'media.bin'));
      writer = await file.open(mode: FileMode.writeOnly);
      final header = BytesBuilder(copy: true);
      var received = 0;
      final elapsed = Stopwatch()..start();
      var lastUpdate = -500;
      await for (final chunk in stream.timeout(const Duration(seconds: 25))) {
        _active();
        if (elapsed.elapsed > const Duration(minutes: 5)) {
          throw const FeedPlaybackException(FeedPlaybackFailure.unavailable);
        }
        received += chunk.length;
        if (received > maxBytes) {
          throw const FeedPlaybackException(FeedPlaybackFailure.tooLarge);
        }
        if (header.length < 64) {
          header.add(chunk.take(64 - header.length).toList());
        }
        await writer.writeFrom(chunk);
        if (elapsed.elapsedMilliseconds - lastUpdate >= 250) {
          lastUpdate = elapsed.elapsedMilliseconds;
          progress(received, total);
        }
      }
      await writer.close();
      writer = null;
      _active();
      if (received == 0 || (total != null && received != total)) {
        throw const FeedPlaybackException(FeedPlaybackFailure.unavailable);
      }
      final format = _format(header.takeBytes());
      if (format == null) throw const FeedPlaybackException(FeedPlaybackFailure.unsupported);
      await request.check(session);
      _active();
      progress(received, total);
      return FeedStagedMedia(file, format);
    } on FeedPlaybackException {
      rethrow;
    } catch (_) {
      throw const FeedPlaybackException(FeedPlaybackFailure.unavailable);
    } finally {
      try { await writer?.close(); } catch (_) {}
      _client?.close(force: true);
      _client = null;
    }
  }

  /// Identify known self-contained binary containers. Reject HTML, HLS, DASH,
  /// playlists and unrecognized bytes even if the filename claims to be media.
  static String? _format(Uint8List bytes) {
    bool at(int offset, List<int> value) =>
      bytes.length >= offset + value.length &&
      List.generate(value.length, (i) => bytes[offset + i] == value[i]).every((v) => v);
    bool ascii(int offset, String value) => at(offset, value.codeUnits);
    if (ascii(4, 'ftyp')) return 'mov';
    if (at(0, [0x1a, 0x45, 0xdf, 0xa3])) return 'matroska';
    if (ascii(0, 'OggS')) return 'ogg';
    if (ascii(0, 'fLaC')) return 'flac';
    if (ascii(0, 'RIFF') && ascii(8, 'WAVE')) return 'wav';
    if (ascii(0, 'RIFF') && ascii(8, 'AVI ')) return 'avi';
    if (ascii(0, 'ID3')) return 'mp3';
    if (bytes.length >= 4 && bytes[0] == 0xff) {
      if ((bytes[1] & 0xf6) == 0xf0) return 'aac';
      if ((bytes[1] & 0xe0) == 0xe0 && (bytes[1] & 0x06) != 0) return 'mp3';
    }
    return null;
  }
}
