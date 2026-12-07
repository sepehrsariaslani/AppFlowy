import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-document/entities.pb.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_math_fork/flutter_math.dart';

/// Bounded, inert document preview. No editor, network requests, nested
/// reference resolution, file operations or template execution.
class FeedDocumentItem {
  const FeedDocumentItem(this.type, this.text, this.depth, {this.level = 2,
    this.checked = false, this.unsupported = false, this.runs = const [],});
  final String type, text;
  final int depth, level;
  final bool checked;
  final bool unsupported;
  final List<FeedDocumentRun> runs;
}

/// A bounded text fragment and the safe inline styles persisted with it.
/// Link targets are intentionally discarded: a feed snapshot can show link
/// styling, but cannot open a URL without going through the normal link flow.
class FeedDocumentRun {
  const FeedDocumentRun(this.text, {
    this.bold = false,
    this.italic = false,
    this.underline = false,
    this.strike = false,
    this.code = false,
    this.link = false,
  });

  final String text;
  final bool bold, italic, underline, strike, code, link;
}

class FeedDocumentSnapshot {
  const FeedDocumentSnapshot(this.items, this.truncated);
  final List<FeedDocumentItem> items;
  final bool truncated;
}

String feedBoundedText(Object? delta, int limit) {
  return feedBoundedRuns(delta, limit).map((run) => run.text).join();
}

List<FeedDocumentRun> feedBoundedRuns(Object? delta, int limit) {
  if (limit <= 0) return const [];
  if (delta is String) delta = jsonDecode(delta);
  if (delta is! List) return const [];
  final output = <FeedDocumentRun>[];
  var remaining = limit;
  for (final operation in delta.take(4096).whereType<Map>()) {
    final insert = operation['insert'];
    if (insert is! String) continue;
    final runes = insert.runes.take(remaining).toList();
    final text = String.fromCharCodes(runes);
    if (text.isNotEmpty) {
      final attributes = operation['attributes'];
      output.add(FeedDocumentRun(
        text,
        bold: attributes is Map && attributes['bold'] == true,
        italic: attributes is Map && attributes['italic'] == true,
        underline: attributes is Map && attributes['underline'] == true,
        strike: attributes is Map && attributes['strikethrough'] == true,
        code: attributes is Map && attributes['code'] == true,
        link: attributes is Map &&
            (attributes['href'] is String || attributes['link'] is String),
      ),);
    }
    remaining -= runes.length;
    if (remaining <= 0) break;
  }
  return List.unmodifiable(output);
}

FeedDocumentSnapshot extractFeedDocumentSnapshot(DocumentDataPB document) {
  const maxItems = 200, maxVisited = 800, maxText = 24000;
  final items = <FeedDocumentItem>[];
  final seen = <String>{};
  final pending = <(String, int)>[(document.pageId, -1)];
  var characters = 0;
  var truncated = false;
  while (pending.isNotEmpty && seen.length < maxVisited &&
      items.length < maxItems && characters < maxText) {
    final (id, depth) = pending.removeLast();
    if (!seen.add(id)) continue;
    final block = document.blocks[id];
    if (block == null) continue;
    final children = document.meta.childrenMap[block.childrenId]?.children;
    if (children != null) {
      final room = (maxVisited - seen.length - pending.length).clamp(0, maxVisited).toInt();
      if (children.length > room) truncated = true;
      pending.addAll(children.take(room).toList().reversed.map((id) => (id, depth + 1)));
    }
    if (id == document.pageId) continue;
    try {
      final raw = jsonDecode(block.data);
      final data = raw is Map ? raw : const {};
      dynamic delta = data['delta'];
      if (block.externalType == 'text') {
        final external = document.meta.textMap[block.externalId];
        if (external != null) delta = jsonDecode(external);
      }
      final limit = (maxText - characters).clamp(0, 4000).toInt();
      var runs = feedBoundedRuns(delta, limit);
      String text = runs.map((run) => run.text).join();
      if (block.ty == 'math_equation' && data['formula'] is String) {
        text = String.fromCharCodes((data['formula'] as String).runes.take(limit));
        runs = const [];
      } else if (block.ty == 'template_button' && data['label'] is String) {
        text = String.fromCharCodes((data['label'] as String).runes.take(limit));
        runs = const [];
      }
      if (text.runes.length == limit) truncated = true;
      final marker = const {
        'divider', 'image', 'multi_image', 'file', 'video', 'audio',
        'link_preview', 'sub_page', 'grid', 'board', 'calendar',
        'outline', 'template_button', 'toggle_list',
      }.contains(block.ty);
      final unsupported = feedBlockNeedsFallback(block.ty);
      if (!feedSnapshotShouldRetainBlock(
        type: block.ty,
        text: text,
        hasMarker: marker,
      )) {
        continue;
      }
      characters += text.runes.length;
      final level = data['level'];
      items.add(FeedDocumentItem(block.ty, text, depth,
        level: level is int ? level : 2,
        checked: data['checked'] == true,
        unsupported: unsupported,
        runs: runs,),);
    } catch (_) {
      // Malformed attributes are never rendered verbatim.
    }
  }
  return FeedDocumentSnapshot(List.unmodifiable(items), truncated || pending.isNotEmpty);
}

bool feedBlockNeedsFallback(String type) => !const {
      'paragraph',
      'page',
      'text',
      'heading',
      'bulleted_list',
      'numbered_list',
      'todo_list',
      'toggle_list',
      'quote',
      'callout',
      'code',
      'code_block',
      'math_equation',
      'divider',
      'image',
      'multi_image',
      'file',
      'video',
      'audio',
      'link_preview',
      'sub_page',
      'grid',
      'board',
      'calendar',
      'outline',
      'template_button',
      'simple_column',
      'simple_columns',
      'simple_table',
      'simple_table_row',
      'simple_table_cell',
    }.contains(type);

bool feedSnapshotShouldRetainBlock({
  required String type,
  required String text,
  required bool hasMarker,
}) =>
    text.trim().isNotEmpty || hasMarker || feedBlockNeedsFallback(type);

class FeedDocumentSnapshotPage extends StatelessWidget {
  const FeedDocumentSnapshotPage({super.key, required this.items});
  final List<FeedDocumentItem> items;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tokens = AppFlowyTheme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final item in items)
          Padding(
            padding: EdgeInsetsDirectional.only(
              start: item.depth.clamp(0, 4).toDouble() * tokens.spacing.l,
              bottom: tokens.spacing.m,
            ),
            child: _item(context, theme, tokens, item),
          ),
      ],
    );
  }

  Widget _item(
    BuildContext context,
    ThemeData theme,
    AppFlowyThemeData tokens,
    FeedDocumentItem item,
  ) {
    if (item.unsupported) {
      return Container(
        padding: EdgeInsets.all(tokens.spacing.m),
        decoration: BoxDecoration(
          color: tokens.surfaceContainerColorScheme.layer01,
          borderRadius: BorderRadius.circular(tokens.borderRadius.s),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'databaseFeed.unsupportedBlock'.tr(),
              style: theme.textTheme.labelSmall?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
            if (item.text.trim().isNotEmpty) ...[
              const SizedBox(height: 4),
              SelectableText.rich(_textSpan(item, theme, theme.textTheme.bodyMedium)),
            ],
          ],
        ),
      );
    }
    if (item.type == 'divider') return const Divider();
    if (item.type == 'math_equation') {
      return SingleChildScrollView(scrollDirection: Axis.horizontal,
        child: Math.tex(item.text, onErrorFallback: (_) => Text(item.text)),);
    }
    final marker = switch (item.type) {
      'image' || 'multi_image' => 'databaseFeed.imageAttachment',
      'file' || 'video' || 'audio' => 'databaseFeed.attachment',
      'link_preview' => 'databaseFeed.embedLabel',
      'sub_page' => 'databaseFeed.childPage',
      'grid' || 'board' || 'calendar' => 'databaseFeed.linkedDatabase',
      'outline' => 'databaseFeed.outlineTitle',
      'template_button' => 'databaseFeed.templateReadOnly',
      _ => null,
    };
    if (marker != null) {
      return Row(children: [
        const Icon(Icons.info_outline, size: 16),
        const SizedBox(width: 8),
        Expanded(child: Text(item.text.trim().isEmpty ? marker.tr() :
          '${marker.tr()} — ${item.text}', style: theme.textTheme.bodySmall,),),
      ],);
    }
    final prefix = switch (item.type) {
      'bulleted_list' => '• ',
      'numbered_list' => '– ',
      'todo_list' => item.checked ? '☑ ' : '☐ ',
      'toggle_list' => '▾ ',
      'quote' => '❝ ',
      'callout' => '◆ ',
      _ => '',
    };
    final isHeading = item.type == 'heading';
    final isCode = item.type == 'code' || item.type == 'code_block';
    final style = isHeading
        ? (item.level == 1 ? theme.textTheme.titleLarge : theme.textTheme.titleMedium)
        : isCode ? theme.textTheme.bodySmall?.copyWith(fontFamily: 'monospace')
        : theme.textTheme.bodyMedium;
    final text = SelectableText.rich(_textSpan(item, theme, style, prefix: prefix));
    if (isCode || item.type == 'callout' || item.type == 'quote') {
      return Container(
        padding: EdgeInsets.all(tokens.spacing.m),
        decoration: BoxDecoration(
          color: tokens.surfaceContainerColorScheme.layer01,
          borderRadius: BorderRadius.circular(tokens.borderRadius.s),
        ),
        child: text,
      );
    }
    return text;
  }

  TextSpan _textSpan(FeedDocumentItem item, ThemeData theme, TextStyle? style,
      {String prefix = '',}) {
    return TextSpan(
      style: style,
      children: [
        if (prefix.isNotEmpty) TextSpan(text: prefix),
        if (item.runs.isEmpty)
          TextSpan(text: item.text)
        else
          for (final run in item.runs)
            TextSpan(
              text: run.text,
              style: TextStyle(
                fontWeight: run.bold ? FontWeight.bold : null,
                fontStyle: run.italic ? FontStyle.italic : null,
                decoration: TextDecoration.combine([
                  if (run.underline || run.link) TextDecoration.underline,
                  if (run.strike) TextDecoration.lineThrough,
                ]),
                color: run.link ? theme.colorScheme.primary : null,
                backgroundColor: run.code
                    ? theme.colorScheme.surfaceContainerHighest
                    : null,
                fontFamily: run.code ? 'monospace' : null,
              ),
            ),
      ],
    );
  }
}
