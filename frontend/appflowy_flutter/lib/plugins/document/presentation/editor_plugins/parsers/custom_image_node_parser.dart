import 'dart:io';

import 'package:appflowy/plugins/document/presentation/editor_plugins/image/multi_image_block_component/multi_image_block_component.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:archive/archive.dart';
import 'package:path/path.dart' as p;

import '../image/custom_image_block_component/custom_image_block_component.dart';
import '../image/notion_image_caption.dart';

String notionMarkdownImage(String url, String caption) {
  final alt = caption.replaceAll(r'\\', r'\\\\').replaceAll('[', r'\[')
      .replaceAll(']', r'\]').replaceAll(RegExp(r'[\r\n]+'), ' ');
  final target = url.replaceAll(' ', '%20').replaceAll('(', '%28').replaceAll(')', '%29');
  return '![$alt]($target)';
}

class CustomImageNodeParser extends NodeParser {
  const CustomImageNodeParser();

  @override
  String get id => ImageBlockKeys.type;

  @override
  String transform(Node node, DocumentMarkdownEncoder? encoder) {
    assert(node.children.isEmpty);
    final url = node.attributes[CustomImageBlockKeys.url];
    assert(url != null);
    return '${notionMarkdownImage(url, notionImageCaption(node))}\n';
  }
}

class CustomImageNodeFileParser extends NodeParser {
  const CustomImageNodeFileParser(this.files, this.dirPath);

  final List<Future<ArchiveFile>> files;
  final String dirPath;

  @override
  String get id => ImageBlockKeys.type;

  @override
  String transform(Node node, DocumentMarkdownEncoder? encoder) {
    assert(node.children.isEmpty);
    final url = node.attributes[CustomImageBlockKeys.url];
    final hasFile = File(url).existsSync();
    if (hasFile) {
      final bytes = File(url).readAsBytesSync();
      files.add(
        Future.value(
          ArchiveFile(p.join(dirPath, p.basename(url)), bytes.length, bytes),
        ),
      );
      return '${notionMarkdownImage(p.join(dirPath, p.basename(url)), notionImageCaption(node))}\n';
    }
    assert(url != null);
    return '${notionMarkdownImage(url, notionImageCaption(node))}\n';
  }
}

class CustomMultiImageNodeFileParser extends NodeParser {
  const CustomMultiImageNodeFileParser(this.files, this.dirPath);

  final List<Future<ArchiveFile>> files;
  final String dirPath;

  @override
  String get id => MultiImageBlockKeys.type;

  @override
  String transform(Node node, DocumentMarkdownEncoder? encoder) {
    assert(node.children.isEmpty);
    final images = node.attributes[MultiImageBlockKeys.images] as List;
    final List<String> markdownImages = [];
    for (final image in images) {
      final String url = image['url'] ?? '';
      final caption = image['caption'] is String ? image['caption'] as String : '';
      if (url.isEmpty) continue;
      final hasFile = File(url).existsSync();
      if (hasFile) {
        final bytes = File(url).readAsBytesSync();
        final filePath = p.join(dirPath, p.basename(url));
        files.add(
          Future.value(ArchiveFile(filePath, bytes.length, bytes)),
        );
        markdownImages.add(notionMarkdownImage(filePath, caption));
      } else {
        markdownImages.add(notionMarkdownImage(url, caption));
      }
    }
    return markdownImages.join('\n');
  }
}
