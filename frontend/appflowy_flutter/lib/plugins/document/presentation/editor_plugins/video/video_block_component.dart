import 'package:appflowy/core/helpers/url_launcher.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/widgets/card/feed_playback_dialog.dart';
import 'package:appflowy/plugins/database/widgets/card/feed_playback_source.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../link_preview/default_selectable_mixin.dart';
import '../link_preview/notion_media_url.dart';

class VideoBlockKeys {
  const VideoBlockKeys._();
  static const String type = 'video';
  static const String url = 'url';
}

Node notionVideoNode() => Node(type: VideoBlockKeys.type, attributes: {
  VideoBlockKeys.url: '',
  'url_type': 1,
},);

class NotionVideoBlockBuilder extends BlockComponentBuilder {
  NotionVideoBlockBuilder({super.configuration});

  @override
  BlockComponentValidate get validate => (node) =>
      node.children.isEmpty && node.attributes[VideoBlockKeys.url] is String;

  @override
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return NotionVideoBlock(
      key: node.key,
      node: node,
      configuration: configuration,
      showActions: showActions(node),
      actionBuilder: (_, state) => actionBuilder(blockComponentContext, state),
    );
  }
}

class NotionVideoBlock extends BlockComponentStatefulWidget {
  const NotionVideoBlock({super.key, required super.node,
    super.configuration = const BlockComponentConfiguration(),
    super.showActions, super.actionBuilder,});

  @override
  State<NotionVideoBlock> createState() => _NotionVideoBlockState();
}

class _NotionVideoBlockState extends DefaultSelectableMixinState<NotionVideoBlock>
    with BlockComponentConfigurable {
  @override
  Node get node => widget.node;
  @override
  Node get currentNode => node;
  @override
  BlockComponentConfiguration get configuration => widget.configuration;
  @override
  EdgeInsets get boxPadding => padding;

  String get _url => node.attributes[VideoBlockKeys.url] as String? ?? '';
  bool _dialogOpen = false;

  Future<void> _edit(EditorState editor) async {
    if (_dialogOpen || editor.isDisposed || !editor.editable) return;
    final original = _url;
    final id = node.id;
    _dialogOpen = true;
    try {
      final result = await showDialog<String>(
        context: context,
        builder: (_) => _VideoUrlDialog(initial: original),
      );
      if (!mounted || editor.isDisposed || !editor.editable || result == null) return;
      final current = editor.getNodeAtPath(node.path);
      if (current == null || current.id != id ||
          current.attributes[VideoBlockKeys.url] != original) {
        return;
      }
      await editor.apply(editor.transaction..updateNode(current, {
        VideoBlockKeys.url: result,
        'url_type': 1,
      }),);
    } finally {
      _dialogOpen = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final editor = context.read<EditorState>();
    final document = context.read<DocumentBloc>();
    final uri = parseNotionMediaUrl(_url);
    final colors = Theme.of(context).colorScheme;
    final direct = uri != null && FeedPlaybackRequest.infer('', _url) == FeedPlaybackKind.video &&
        (node.attributes['url_type'] ?? 1) == 1;
    final editable = !editor.isDisposed && editor.editable;
    Widget child = Container(
      key: widgetKey,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        border: Border.all(color: colors.outlineVariant),
        borderRadius: BorderRadius.circular(8),
        color: colors.surfaceContainerLow,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.movie_outlined, size: 36, color: colors.onSurfaceVariant),
          const SizedBox(height: 8),
          Text('notionUi.videoBlock'.tr(), style: Theme.of(context).textTheme.titleSmall),
          if (uri != null) ...[
            const SizedBox(height: 6),
            Text(uri.host, textDirection: TextDirection.ltr,
              maxLines: 1, overflow: TextOverflow.ellipsis,),
          ],
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            alignment: WrapAlignment.center,
            children: [
              if (direct) FilledButton.icon(
                icon: const Icon(Icons.play_arrow),
                label: Text('feedPlayback.play'.tr()),
                onPressed: () {
                  if (editor.isDisposed) return;
                  final current = editor.getNodeAtPath(node.path);
                  if (current?.id != node.id ||
                      current?.attributes[VideoBlockKeys.url] != _url) {
                    return;
                  }
                  FeedPlaybackDialog.show(context, FeedPlaybackRequest(
                    viewId: document.documentId,
                    rowId: '',
                    documentId: document.documentId,
                    blockId: node.id,
                    name: uri.pathSegments.lastOrNull ?? uri.host,
                    url: _url,
                    uploadType: FileUploadTypePB.NetworkFile,
                    kind: FeedPlaybackKind.video,
                    profile: document.state.userProfilePB,
                    standaloneDocument: true,
                  ),);
                },
              ),
              if (uri != null) OutlinedButton(
                onPressed: () => afLaunchUrlString(uri.toString()),
                child: Text('notionUi.videoOpenLink'.tr()),
              ),
              if (editable) TextButton(
                onPressed: () => _edit(editor),
                child: Text((_url.isEmpty ? 'notionUi.videoAddLink' : 'notionUi.videoEditLink').tr()),
              ),
            ],
          ),
          if (uri != null && !direct)
            Text('notionUi.videoExternalHint'.tr(),
              style: Theme.of(context).textTheme.bodySmall,
              textAlign: TextAlign.center,),
        ],
      ),
    );
    if (widget.showActions && widget.actionBuilder != null) {
      child = BlockComponentActionWrapper(node: node,
        actionBuilder: widget.actionBuilder!, child: child,);
    }
    return Padding(padding: padding, child: child);
  }
}

class _VideoUrlDialog extends StatefulWidget {
  const _VideoUrlDialog({required this.initial});
  final String initial;
  @override
  State<_VideoUrlDialog> createState() => _VideoUrlDialogState();
}

class _VideoUrlDialogState extends State<_VideoUrlDialog> {
  late final TextEditingController controller;
  @override
  void initState() {
    super.initState();
    controller = TextEditingController(text: widget.initial);
  }
  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }
  @override
  Widget build(BuildContext context) {
    final uri = parseNotionMediaUrl(controller.text);
    return AlertDialog(
      scrollable: true,
      title: Text('notionUi.videoAddLink'.tr()),
      content: SizedBox(width: 380, child: TextField(
        controller: controller,
        autofocus: true,
        textDirection: TextDirection.ltr,
        keyboardType: TextInputType.url,
        decoration: InputDecoration(hintText: 'https://…/video.mp4',
          errorText: controller.text.isNotEmpty && uri == null
              ? LocaleKeys.document_plugins_file_networkUrlInvalid.tr() : null,),
        onChanged: (_) => setState(() {}),
        onSubmitted: (_) { if (uri != null) Navigator.pop(context, uri.toString()); },
      ),),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context),
          child: Text(LocaleKeys.button_cancel.tr()),),
        FilledButton(onPressed: uri == null ? null : () => Navigator.pop(context, uri.toString()),
          child: Text(LocaleKeys.button_done.tr()),),
      ],
    );
  }
}
