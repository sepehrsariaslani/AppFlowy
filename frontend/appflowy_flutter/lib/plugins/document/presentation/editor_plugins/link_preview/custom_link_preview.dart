import 'package:appflowy/core/helpers/url_launcher.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/widgets/widgets.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/mobile_block_action_buttons.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/shared.dart';
import 'package:appflowy/shared/appflowy_network_image.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:universal_platform/universal_platform.dart';

import 'custom_link_parser.dart';
import 'notion_media_url.dart';

class CustomLinkPreviewWidget extends StatelessWidget {
  const CustomLinkPreviewWidget({
    super.key,
    required this.node,
    required this.url,
    this.title,
    this.description,
    this.imageUrl,
    this.isHovering = false,
    this.status = LinkLoadingStatus.loading,
  });

  final Node node;
  final String? title;
  final String? description;
  final String? imageUrl;
  final String url;
  final bool isHovering;
  final LinkLoadingStatus status;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final theme = AppFlowyTheme.of(context);
    final target = parseNotionMediaUrl(url, allowMissingScheme: true);
    final headline = title?.trim().isNotEmpty == true
        ? title!.trim()
        : target?.host ?? url;
    final Widget child = Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        border: Border.all(
          color: isHovering ? theme.borderColorScheme.primaryHover : colors.outlineVariant,
        ),
        borderRadius: BorderRadius.circular(8),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final showImage = constraints.maxWidth >= 360 &&
              parseNotionMediaUrl(imageUrl ?? '') != null;
          return Row(
            children: [
              Expanded(
                child: Padding(
                  padding: const EdgeInsetsDirectional.fromSTEB(12, 12, 44, 12),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(headline,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                          fontWeight: FontWeight.w600,
                        )),
                      if (status == LinkLoadingStatus.idle &&
                          description?.trim().isNotEmpty == true) ...[
                        const SizedBox(height: 4),
                        Text(description!,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: colors.onSurfaceVariant,
                          )),
                      ],
                      if (status != LinkLoadingStatus.idle) ...[
                        const SizedBox(height: 6),
                        buildLoadingOrErrorWidget(context),
                      ],
                      const SizedBox(height: 6),
                      Text(url,
                        textDirection: TextDirection.ltr,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                          color: colors.onSurfaceVariant,
                        )),
                    ],
                  ),
                ),
              ),
              if (showImage) buildImage(context),
            ],
          );
        },
      ),
    );

    if (UniversalPlatform.isDesktopOrWeb) {
      return MouseRegion(
        cursor: SystemMouseCursors.click,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: target == null ? null : () => afLaunchUrlString(target.toString()),
          child: child,
        ),
      );
    }

    return MobileBlockActionButtons(
      node: node,
      editorState: context.read<EditorState>(),
      extendActionWidgets: _buildExtendActionWidgets(context),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: target == null ? null : () => afLaunchUrlString(target.toString()),
        child: child,
      ),
    );
  }

  // only used on mobile platform
  List<Widget> _buildExtendActionWidgets(BuildContext context) {
    return [
      FlowyOptionTile.text(
        showTopBorder: false,
        text: LocaleKeys.document_plugins_urlPreview_convertToLink.tr(),
        leftIcon: const FlowySvg(
          FlowySvgs.m_toolbar_link_m,
          size: Size.square(18),
        ),
        onTap: () {
          final editor = context.read<EditorState>();
          if (editor.isDisposed || !editor.editable) return;
          context.pop();
          convertUrlPreviewNodeToLink(
            editor,
            node,
          );
        },
      ),
    ];
  }

  Widget buildImage(BuildContext context) {
    if (imageUrl?.isEmpty ?? true) {
      return SizedBox.shrink();
    }
    final theme = AppFlowyTheme.of(context),
        fillScheme = theme.fillColorScheme,
        iconScheme = theme.iconColorScheme;
    const width = 112.0;
    return ClipRRect(
      borderRadius: const BorderRadius.all(Radius.circular(6)),
      child: Container(
        width: width,
        height: 96,
        color: fillScheme.quaternary,
        child: FlowyNetworkImage(
          url: imageUrl!,
          width: width,
          errorWidgetBuilder: (_, __, ___) => Center(
            child: FlowySvg(
              FlowySvgs.toolbar_link_earth_m,
              color: iconScheme.secondary,
              size: Size.square(30),
            ),
          ),
        ),
      ),
    );
  }

  Widget buildLoadingOrErrorWidget(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    if (status == LinkLoadingStatus.loading) {
      return const SizedBox(
        height: 16,
        width: 16,
        child: CircularProgressIndicator.adaptive(strokeWidth: 2),
      );
    }
    return Text(
      LocaleKeys.document_plugins_linkPreview_linkPreviewMenu_unableToDisplay.tr(),
      style: Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.error),
    );
  }
}
