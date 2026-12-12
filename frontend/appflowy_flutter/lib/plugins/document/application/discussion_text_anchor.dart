import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';

enum DiscussionTextAnchorStatus { matchesSnapshot, changed, unavailable }

/// A bounded local text snapshot, NOT a CRDT relative position. Offsets are
/// UTF-16 code units. Never search for a similar quote after an edit.
class DiscussionTextAnchor {
  const DiscussionTextAnchor._(this.blockType, this.snapshot, this.start, this.end);

  factory DiscussionTextAnchor.fromJson(Map<String, dynamic> json) {
    final result = capture(blockType: json['block_type'] as String,
      text: json['snapshot'] as String, start: json['start'] as int, end: json['end'] as int,);
    if (result == null) throw const FormatException('Invalid text anchor');
    return result;
  }

  final String blockType;
  final String snapshot;
  final int start;
  final int end;
  static const maxSnapshotLength = 4096;
  static const maxQuoteLength = 512;
  static const supportedTypes = {
    'paragraph', 'heading', 'bulleted_list', 'numbered_list',
    'todo_list', 'quote', 'toggle_list',
  };

  static bool _boundary(String text, int offset) =>
      offset == 0 || offset == text.length ||
      !(text.codeUnitAt(offset) >= 0xDC00 && text.codeUnitAt(offset) <= 0xDFFF);

  static DiscussionTextAnchor? capture({
    required String blockType, required String text,
    required int start, required int end,
  }) {
    if (!supportedTypes.contains(blockType) || text.length > maxSnapshotLength ||
        start < 0 || end <= start || end > text.length ||
        end - start > maxQuoteLength || !_boundary(text, start) ||
        !_boundary(text, end) || text.substring(start, end).trim().isEmpty) {
      return null;
    }
    return DiscussionTextAnchor._(blockType, text, start, end);
  }

  String get quote => snapshot.substring(start, end);
  bool matches(String type, String? text) => blockType == type && text == snapshot;
  Map<String, dynamic> toJson() => {
    'block_type': blockType, 'snapshot': snapshot, 'start': start, 'end': end,
  };
  @override
  bool operator ==(Object other) => other is DiscussionTextAnchor &&
      blockType == other.blockType && snapshot == other.snapshot &&
      start == other.start && end == other.end;
  @override
  int get hashCode => Object.hash(blockType, snapshot, start, end);
}

/// Conservative insert-only decoder; embeds and unknown attributes fail closed.
String? discussionPlainText(Object? delta) {
  if (delta is! List || delta.length > 512) return null;
  final text = StringBuffer();
  const allowed = {
    'bold', 'italic', 'underline', 'strikethrough', 'code',
    'text_color', 'background_color', 'href', 'font_family', 'font_size',
    'textColor', 'backgroundColor', 'fontFamily', 'fontSize',
  };
  for (final op in delta) {
    if (op is! Map || op['insert'] is! String ||
        op.keys.any((key) => key != 'insert' && key != 'attributes')) {
      return null;
    }
    final attrs = op['attributes'];
    if (attrs != null && (attrs is! Map || attrs.keys.any((key) => !allowed.contains(key)))) return null;
    final part = op['insert'] as String;
    if (part.contains('\uFFFC') || part.contains('\u0000')) return null;
    text.write(part);
    if (text.length > DiscussionTextAnchor.maxSnapshotLength) return null;
  }
  return text.toString();
}

/// External text takes precedence over inline block data.
String? discussionPersistedText(DocumentDataPB document, String blockId) {
  final block = document.blocks[blockId];
  if (block == null || !DiscussionTextAnchor.supportedTypes.contains(block.ty)) return null;
  try {
    if (block.externalType.isNotEmpty || block.externalId.isNotEmpty) {
      if (block.externalType != 'text' || block.externalId.isEmpty) return null;
      final raw = document.meta.textMap[block.externalId];
      return raw == null ? null : discussionPlainText(jsonDecode(raw));
    }
    final raw = jsonDecode(block.data);
    return raw is Map ? discussionPlainText(raw['delta']) : null;
  } catch (_) {
    return null;
  }
}
