import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/callout/callout_block_component.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/custom_link_parser.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/default_selectable_mixin.dart';
import 'package:appflowy/shared/appflowy_network_image.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_editor_plugins/appflowy_editor_plugins.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:universal_platform/universal_platform.dart';
import 'package:url_launcher/url_launcher.dart' as launcher;
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';

import 'link_embed_menu.dart';
import '../link_preview/notion_media_url.dart';

class LinkEmbedKeys {
  const LinkEmbedKeys._();
  static const String previewType = 'preview_type';
  static const String embed = 'embed';
  static const String align = 'align';
}

Node linkEmbedNode({required String url}) => Node(
      type: LinkPreviewBlockKeys.type,
      attributes: {
        LinkPreviewBlockKeys.url: url,
        LinkEmbedKeys.previewType: LinkEmbedKeys.embed,
      },
    );

class LinkEmbedBlockComponent extends BlockComponentStatefulWidget {
  const LinkEmbedBlockComponent({
    super.key,
    super.showActions,
    super.actionBuilder,
    super.configuration = const BlockComponentConfiguration(),
    required super.node,
  });

  @override
  DefaultSelectableMixinState<LinkEmbedBlockComponent> createState() =>
      LinkEmbedBlockComponentState();
}

class LinkEmbedBlockComponentState
    extends DefaultSelectableMixinState<LinkEmbedBlockComponent>
    with BlockComponentConfigurable {
  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  Node get node => widget.node;

  String get url => widget.node.attributes[LinkPreviewBlockKeys.url] ?? '';

  LinkLoadingStatus status = LinkLoadingStatus.loading;
  final parser = LinkParser();
  late LinkInfo linkInfo = LinkInfo(url: url);
  late String _loadedUrl = url;

  final showActionsNotifier = ValueNotifier<bool>(false);
  bool isMenuShowing = false, isHovering = false;
  bool _editingUrl = false;

  Future<void> _editUrl() async {
    final editor = context.read<EditorState>();
    if (_editingUrl || editor.isDisposed || !editor.editable) return;
    final original = url;
    final id = node.id;
    _editingUrl = true;
    try {
      final result = await showDialog<String>(context: context,
        builder: (_) => _EmbedUrlDialog(initial: original),);
      if (!mounted || result == null || editor.isDisposed || !editor.editable) return;
      final current = editor.getNodeAtPath(node.path);
      if (current == null || current.id != id ||
          current.attributes[LinkPreviewBlockKeys.url] != original ||
          current.attributes[LinkEmbedKeys.previewType] != LinkEmbedKeys.embed) {
        return;
      }
      await editor.apply(editor.transaction..updateNode(current, {LinkPreviewBlockKeys.url: result}));
    } finally {
      _editingUrl = false;
    }
  }

  Future<void> _open(Uri target) async {
    // Only explicit activation opens a native browser; no automatic webview or injected JS.
    bool opened = false;
    try {
      if (UniversalPlatform.isMobile && target.scheme == 'https' &&
          await launcher.supportsLaunchMode(launcher.LaunchMode.inAppWebView)) {
        opened = await launcher.launchUrl(target, mode: launcher.LaunchMode.inAppWebView);
      }
      if (!opened) opened = await launcher.launchUrl(target, mode: launcher.LaunchMode.externalApplication);
    } catch (_) {}
    if (!opened && mounted) {
      showToastNotification(message: 'notionUi.embedOpenFailed'.tr());
    }
  }

  @override
  void initState() {
    super.initState();
    parser.addLinkInfoListener((v) {
      final hasNewInfo = !v.isEmpty(), hasOldInfo = !linkInfo.isEmpty();
      if (mounted) {
        setState(() {
          if (hasNewInfo) {
            linkInfo = v;
            status = LinkLoadingStatus.idle;
          } else {
            status = hasOldInfo ? LinkLoadingStatus.idle : LinkLoadingStatus.error;
          }
        });
      }
    });
    _loadedUrl = url;
    if (url.isNotEmpty) parser.start(url);
  }

  @override
  void didUpdateWidget(covariant LinkEmbedBlockComponent oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (_loadedUrl != url) {
      _loadedUrl = url;
      linkInfo = LinkInfo(url: url);
      status = LinkLoadingStatus.loading;
      if (url.isNotEmpty) parser.start(url);
    }
  }

  @override
  void dispose() {
    parser.dispose();
    showActionsNotifier.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    Widget result = MouseRegion(
      onEnter: (_) {
        isHovering = true;
        showActionsNotifier.value = true;
      },
      onExit: (_) {
        isHovering = false;
        Future.delayed(const Duration(milliseconds: 200), () {
          if (isMenuShowing || isHovering) return;
          if (mounted) showActionsNotifier.value = false;
        });
      },
      child: buildChild(context),
    );
    final parent = node.parent;
    EdgeInsets newPadding = padding;
    if (parent?.type == CalloutBlockKeys.type) {
      newPadding = padding.copyWith(right: padding.right + 10);
    }

    result = Padding(padding: newPadding, child: result);

    if (widget.showActions && widget.actionBuilder != null) {
      result = BlockComponentActionWrapper(
        node: node,
        actionBuilder: widget.actionBuilder!,
        child: result,
      );
    }
    return result;
  }

  Widget buildChild(BuildContext context) {
    final theme = AppFlowyTheme.of(context),
        fillScheme = theme.fillColorScheme,
        borderScheme = theme.borderColorScheme;
    final editor = context.read<EditorState>();
    final editable = !editor.isDisposed && editor.editable;
    final target = parseNotionMediaUrl(url, allowMissingScheme: true);
    if (url.isEmpty) {
      return Container(
        key: widgetKey,
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(8),
          border: Border.all(color: borderScheme.primary),),
        child: editable ? OutlinedButton.icon(onPressed: _editUrl,
          icon: const Icon(Icons.link), label: Text('notionUi.embedAddLink'.tr()),)
          : Text('notionUi.embedAddLink'.tr()),
      );
    }
    Widget child;
    final isIdle = status == LinkLoadingStatus.idle;
    if (isIdle) {
      child = buildContent(context);
    } else {
      child = buildErrorLoadingWidget(context);
    }
    return Container(
      height: (MediaQuery.sizeOf(context).width * .65).clamp(240.0, 420.0).toDouble(),
      key: widgetKey,
      decoration: BoxDecoration(
        color: fillScheme.content,
        borderRadius: BorderRadius.all(Radius.circular(8)),
        border: Border.all(color: borderScheme.primary),
      ),
      child: Stack(
        children: [
          Column(children: [
            Expanded(child: child),
            Padding(padding: const EdgeInsets.all(8), child: Wrap(
              spacing: 8, runSpacing: 4, alignment: WrapAlignment.center,
              children: [
                if (target != null) OutlinedButton.icon(onPressed: () => _open(target),
                  icon: const Icon(Icons.open_in_new, size: 16),
                  label: Text('notionUi.embedOpen'.tr()),),
                if (editable) TextButton(onPressed: _editUrl,
                  child: Text('notionUi.embedEditLink'.tr()),),
              ],
            ),),
          ],),
          buildMenu(context),
        ],
      ),
    );
  }

  Widget buildMenu(BuildContext context) {
    return PositionedDirectional(
      top: 12,
      end: 8,
      child: ValueListenableBuilder<bool>(
        valueListenable: showActionsNotifier,
        builder: (context, showActions, child) {
          if (!showActions || UniversalPlatform.isMobile) {
            return SizedBox.shrink();
          }
          return LinkEmbedMenu(
            editorState: context.read<EditorState>(),
            node: node,
            onReload: () {
              setState(() {
                status = LinkLoadingStatus.loading;
              });
              parser.start(url);
            },
            onMenuShowed: () {
              isMenuShowing = true;
            },
            onMenuHided: () {
              isMenuShowing = false;
              if (!isHovering && mounted) {
                showActionsNotifier.value = false;
              }
            },
          );
        },
      ),
    );
  }

  Widget buildContent(BuildContext context) {
    final theme = AppFlowyTheme.of(context), textScheme = theme.textColorScheme;
    final title = linkInfo.title ?? linkInfo.siteName;
    final hasSiteName = title?.isNotEmpty ?? false;
    final target = parseNotionMediaUrl(url, allowMissingScheme: true);
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: target == null ? null : () => _open(target),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: ClipRRect(
                borderRadius:
                    const BorderRadius.vertical(top: Radius.circular(16)),
                child: FlowyNetworkImage(
                  url: linkInfo.imageUrl ?? '',
                  width: MediaQuery.of(context).size.width,
                ),
              ),
            ),
            Container(
              height: 64,
              padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 20),
              child: Row(
                children: [
                  SizedBox.square(
                    dimension: 40,
                    child: Center(
                      child: linkInfo.buildIconWidget(size: Size.square(32)),
                    ),
                  ),
                  HSpace(12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        if (hasSiteName) ...[
                          FlowyText(
                            title ?? '',
                            color: textScheme.primary,
                            fontSize: 14,
                            figmaLineHeight: 20,
                            fontWeight: FontWeight.w600,
                            overflow: TextOverflow.ellipsis,
                          ),
                          VSpace(4),
                        ],
                        FlowyText.regular(
                          url,
                          color: textScheme.secondary,
                          fontSize: 12,
                          figmaLineHeight: 16,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget buildErrorLoadingWidget(BuildContext context) {
    final theme = AppFlowyTheme.of(context), textScheme = theme.textColorScheme;
    final isLoading = status == LinkLoadingStatus.loading;
    final target = parseNotionMediaUrl(url, allowMissingScheme: true);
    return isLoading
        ? Center(
            child: SizedBox.square(
              dimension: 64,
              child: CircularProgressIndicator.adaptive(),
            ),
          )
        : GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: target == null ? null : () => _open(target),
            child: Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SvgPicture.asset(
                    FlowySvgs.embed_error_xl.path,
                  ),
                  VSpace(4),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 24),
                    child: RichText(
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      text: TextSpan(
                        children: [
                          TextSpan(
                            text: '$url ',
                            style: TextStyle(
                              color: textScheme.secondary,
                              fontSize: 14,
                              height: 20 / 14,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          TextSpan(
                            text: LocaleKeys
                                .document_plugins_linkPreview_linkPreviewMenu_unableToDisplay
                                .tr(),
                            style: TextStyle(
                              color: textScheme.secondary,
                              fontSize: 14,
                              height: 20 / 14,
                              fontWeight: FontWeight.w400,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
  }

  @override
  Node get currentNode => node;

  @override
  EdgeInsets get boxPadding => padding;
}

class _EmbedUrlDialog extends StatefulWidget {
  const _EmbedUrlDialog({required this.initial});
  final String initial;
  @override
  State<_EmbedUrlDialog> createState() => _EmbedUrlDialogState();
}

class _EmbedUrlDialogState extends State<_EmbedUrlDialog> {
  late final TextEditingController _controller;
  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initial);
  }
  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }
  @override
  Widget build(BuildContext context) {
    final uri = parseNotionMediaUrl(_controller.text);
    return AlertDialog(
      scrollable: true,
      title: Text('notionUi.embedAddLink'.tr()),
      content: SizedBox(width: 380, child: TextField(
        autofocus: true,
        controller: _controller,
        textDirection: TextDirection.ltr,
        keyboardType: TextInputType.url,
        decoration: InputDecoration(hintText: 'https://example.com',
          errorText: _controller.text.isNotEmpty && uri == null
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
