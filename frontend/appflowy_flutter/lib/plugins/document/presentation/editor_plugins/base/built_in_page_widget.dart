import 'package:appflowy/plugins/database/tab_bar/tab_bar_view.dart';
import 'package:appflowy/mobile/application/mobile_router.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:universal_platform/universal_platform.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pbserver.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

class BuiltInPageWidget extends StatefulWidget {
  const BuiltInPageWidget({
    super.key,
    required this.node,
    required this.editorState,
    required this.builder,
  });

  final Node node;
  final EditorState editorState;
  final Widget Function(ViewPB viewPB) builder;

  @override
  State<BuiltInPageWidget> createState() => _BuiltInPageWidgetState();
}

class _BuiltInPageWidgetState extends State<BuiltInPageWidget> {
  late Future<FlowyResult<ViewPB, FlowyError>> future;

  final focusNode = FocusNode();

  String get parentViewId => widget.node.attributes[DatabaseBlockKeys.parentID];
  String get childViewId => widget.node.attributes[DatabaseBlockKeys.viewID];

  @override
  void initState() {
    super.initState();
    _reload();
  }

  void _reload() {
    future = ViewBackendService().getChildView(
      parentViewId: parentViewId,
      childViewId: childViewId,
    );
  }

  @override
  void dispose() {
    focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<FlowyResult<ViewPB, FlowyError>>(
      builder: (context, snapshot) {
        final page = snapshot.data?.toNullable();
        if (snapshot.connectionState == ConnectionState.done) {
          if (page != null && page.id == childViewId) {
            return _build(context, page);
          }
          // Failed lookup is not permission to delete the document block.
          final colors = Theme.of(context).colorScheme;
          return Container(
            margin: const EdgeInsets.symmetric(vertical: 6),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              border: Border.all(color: colors.outlineVariant),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text('notionUi.inlineDatabaseLoadFailed'.tr(),
                  style: TextStyle(color: colors.onSurfaceVariant),),
                TextButton.icon(
                  onPressed: () => setState(_reload),
                  icon: const Icon(Icons.refresh, size: 18),
                  label: Text('notionUi.inlineDatabaseRetry'.tr()),
                ),
              ],
            ),
          );
        }

        return const Center(child: CircularProgressIndicator());
      },
      future: future,
    );
  }

  Widget _build(BuildContext context, ViewPB viewPB) {
    if (UniversalPlatform.isMobile) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: TextButton.icon(
              onPressed: () {
                if (widget.editorState.isDisposed) return;
                widget.editorState.service.keyboardService?.closeKeyboard();
                context.pushView(viewPB);
              },
              icon: const Icon(Icons.open_in_full, size: 16),
              label: Text('notionUi.inlineDatabaseOpen'.tr()),
              style: TextButton.styleFrom(minimumSize: const Size(44, 44)),
            ),
          ),
          _buildPage(context, viewPB),
        ],
      );
    }
    return MouseRegion(
      onEnter: (_) {
        if (!widget.editorState.isDisposed) widget.editorState.service.scrollService?.disable();
      },
      onExit: (_) {
        if (!widget.editorState.isDisposed) widget.editorState.service.scrollService?.enable();
      },
      child: _buildPage(context, viewPB),
    );
  }

  Widget _buildPage(BuildContext context, ViewPB view) {
    final verticalPadding =
        context.read<DatabasePluginWidgetBuilderSize?>()?.verticalPadding ??
            0.0;
    return Focus(
      focusNode: focusNode,
      onFocusChange: (value) {
        if (value) {
          widget.editorState.service.selectionService.clearSelection();
        }
      },
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: verticalPadding),
        child: widget.builder(view),
      ),
    );
  }

}
