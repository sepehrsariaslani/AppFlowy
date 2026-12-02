import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/link_preview/default_selectable_mixin.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_page_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/mention/mention_page_block.dart';
import 'package:appflowy/workspace/application/view/prelude.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class SyncedBlockKeys {
  const SyncedBlockKeys._();

  static const type = 'synced_block_reference';
  static const workspaceId = 'workspace_id';
  static const pageId = 'source_page_id';
  static const blockId = 'source_block_id';
}

Node syncedBlockNode({
  required String workspaceId,
  required String pageId,
  required String blockId,
}) {
  return Node(
    type: SyncedBlockKeys.type,
    attributes: {
      SyncedBlockKeys.workspaceId: workspaceId,
      SyncedBlockKeys.pageId: pageId,
      SyncedBlockKeys.blockId: blockId,
    },
  );
}

class SyncedBlockComponentBuilder extends BlockComponentBuilder {
  SyncedBlockComponentBuilder({super.configuration});

  @override
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return SyncedBlockComponent(
      key: node.key,
      node: node,
      configuration: configuration,
      showActions: showActions(node),
      actionBuilder: (context, state) =>
          actionBuilder(blockComponentContext, state),
    );
  }

  @override
  BlockComponentValidate get validate => (node) =>
      node.children.isEmpty &&
      node.attributes[SyncedBlockKeys.workspaceId] is String &&
      (node.attributes[SyncedBlockKeys.workspaceId] as String).isNotEmpty &&
      node.attributes[SyncedBlockKeys.pageId] is String &&
      (node.attributes[SyncedBlockKeys.pageId] as String).isNotEmpty &&
      node.attributes[SyncedBlockKeys.blockId] is String &&
      (node.attributes[SyncedBlockKeys.blockId] as String).isNotEmpty;
}

class SyncedBlockComponent extends BlockComponentStatefulWidget {
  const SyncedBlockComponent({
    super.key,
    required super.node,
    super.showActions,
    super.actionBuilder,
    super.configuration = const BlockComponentConfiguration(),
  });

  @override
  DefaultSelectableMixinState<SyncedBlockComponent> createState() =>
      _SyncedBlockComponentState();
}

class _SyncedBlockComponentState
    extends DefaultSelectableMixinState<SyncedBlockComponent>
    with BlockComponentConfigurable {
  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  Node get node => widget.node;

  @override
  Node get currentNode => node;

  String get workspaceId =>
      node.attributes[SyncedBlockKeys.workspaceId] as String? ?? '';
  String get pageId => node.attributes[SyncedBlockKeys.pageId] as String? ?? '';
  String get blockId => node.attributes[SyncedBlockKeys.blockId] as String? ?? '';

  Future<bool> _sourceAccessFuture = Future<bool>.value(false);
  ViewListener? _viewListener;

  @override
  void initState() {
    super.initState();
    _sourceAccessFuture = _verifySourceAccess();
    _listenToSourcePage();
  }

  @override
  void didUpdateWidget(covariant SyncedBlockComponent oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.node.attributes[SyncedBlockKeys.workspaceId] !=
            node.attributes[SyncedBlockKeys.workspaceId] ||
        oldWidget.node.attributes[SyncedBlockKeys.pageId] !=
            node.attributes[SyncedBlockKeys.pageId] ||
        oldWidget.node.attributes[SyncedBlockKeys.blockId] !=
            node.attributes[SyncedBlockKeys.blockId]) {
      _viewListener?.stop();
      _sourceAccessFuture = _verifySourceAccess();
      _listenToSourcePage();
    }
  }

  void _listenToSourcePage() {
    if (pageId.isEmpty) return;
    try {
      if (context.read<DocumentBloc>().state.userProfilePB?.workspaceType !=
          WorkspaceTypePB.LocalW) {
        return;
      }
    } catch (_) {
      return;
    }
    _viewListener = ViewListener(viewId: pageId)
      ..start(
        onViewUpdated: (_) => _refreshSourceAccess(),
        onViewDeleted: (_) {
          if (mounted) {
            setState(() => _sourceAccessFuture = Future<bool>.value(false));
          }
        },
        onViewRestored: (_) => _refreshSourceAccess(),
      );
  }

  void _refreshSourceAccess() {
    if (mounted) setState(() => _sourceAccessFuture = _verifySourceAccess());
  }

  Future<bool> _verifySourceAccess() async {
    try {
      final documentBloc = context.read<DocumentBloc>();
      if (documentBloc.state.userProfilePB?.workspaceType !=
          WorkspaceTypePB.LocalW) {
        return false;
      }
      final result = await FolderEventReadCurrentWorkspace().send();
      final activeWorkspaceId = result.fold(
        (workspace) => workspace.id,
        (_) => null,
      );
      if (activeWorkspaceId == null || activeWorkspaceId != workspaceId) {
        return false;
      }
      return RustPageAccessLevelRepositoryImpl().canReadPage(pageId);
    } catch (_) {
      return false;
    }
  }

  @override
  void dispose() {
    _viewListener?.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final documentBloc = context.read<DocumentBloc>();
    if (documentBloc.state.userProfilePB?.workspaceType !=
        WorkspaceTypePB.LocalW) {
      return _buildUnavailable(context, 'notionUi.syncedBlockLocalOnly');
    }

    return FutureBuilder<bool>(
      future: _sourceAccessFuture,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return _wrapSelectable(context, const SizedBox(height: 52));
        }
        if (snapshot.data != true) {
          return _buildUnavailable(
            context,
            'notionUi.syncedBlockWorkspaceUnavailable',
          );
        }

        return BlocProvider(
          create: (_) => MentionPageBloc(pageId: pageId, blockId: blockId)
            ..add(const MentionPageEvent.initial()),
          child: BlocBuilder<MentionPageBloc, MentionPageState>(
            builder: (context, state) {
              if (state.isLoading) {
                return _wrapSelectable(context, const SizedBox(height: 52));
              }
              final view = state.view;
              if (view == null || state.isDeleted || state.isInTrash) {
                return _buildUnavailable(
                  context,
                  'notionUi.syncedBlockSourceUnavailable',
                );
              }

              final editorState = context.read<EditorState>();
              final theme = Theme.of(context);
              final spacing = AppFlowyTheme.of(context).spacing;
              Widget child = Semantics(
                button: true,
                label: 'notionUi.openSyncedBlockSource'.tr(),
                hint: 'notionUi.syncedBlockLocalOnly'.tr(),
                child: Material(
                  color: Colors.transparent,
                  child: InkWell(
                    onTap: () => handleMentionBlockTap(
                      context,
                      editorState,
                      view,
                      blockId: blockId,
                    ),
                    borderRadius: BorderRadius.circular(spacing.s),
                    child: Container(
                      key: widgetKey,
                      padding: EdgeInsetsDirectional.all(spacing.m),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.surfaceContainerLow,
                        border: Border.all(color: theme.colorScheme.outlineVariant),
                        borderRadius: BorderRadius.circular(spacing.s),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Icon(
                                Icons.sync_alt_rounded,
                                size: 16,
                                color: theme.colorScheme.secondary,
                              ),
                              SizedBox(width: spacing.s),
                              Text(
                                'notionUi.syncedBlockLabel'.tr(),
                                style: theme.textTheme.labelMedium?.copyWith(
                                  color: theme.colorScheme.secondary,
                                ),
                              ),
                              SizedBox(width: spacing.s),
                              Tooltip(
                                message: 'notionUi.syncedBlockLocalOnly'.tr(),
                                child: Container(
                                  padding: EdgeInsetsDirectional.symmetric(
                                    horizontal: spacing.s,
                                    vertical: 2,
                                  ),
                                  decoration: BoxDecoration(
                                    color: theme.colorScheme.secondaryContainer,
                                    borderRadius:
                                        BorderRadius.circular(spacing.s),
                                  ),
                                  child: Text(
                                    'notionUi.syncedBlockLocalOnlyLabel'.tr(),
                                    style: theme.textTheme.labelSmall?.copyWith(
                                      color:
                                          theme.colorScheme.onSecondaryContainer,
                                    ),
                                  ),
                                ),
                              ),
                              SizedBox(width: spacing.s),
                              Expanded(
                                child: Text(
                                  view.name,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: theme.textTheme.labelMedium,
                                ),
                              ),
                              Icon(
                                Icons.open_in_new_rounded,
                                size: 16,
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ],
                          ),
                          SizedBox(height: spacing.s),
                          Text(
                            state.blockContent.isEmpty
                                ? 'notionUi.syncedBlockEmptyOrUnavailable'.tr()
                                : state.blockContent,
                            maxLines: 8,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: state.blockContent.isEmpty
                                  ? theme.colorScheme.onSurfaceVariant
                                  : theme.colorScheme.onSurface,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              );
              return _wrapSelectable(context, child);
            },
          ),
        );
      },
    );
  }

  Widget _buildUnavailable(BuildContext context, String key) {
    final theme = Theme.of(context);
    final spacing = AppFlowyTheme.of(context).spacing;
    final child = Container(
      key: widgetKey,
      padding: EdgeInsetsDirectional.all(spacing.m),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        border: Border.all(color: theme.colorScheme.outlineVariant),
        borderRadius: BorderRadius.circular(spacing.s),
      ),
      child: Row(
        children: [
          Icon(Icons.sync_disabled_rounded, color: theme.colorScheme.onSurfaceVariant),
          SizedBox(width: spacing.s),
          Expanded(
            child: Text(
              key.tr(),
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
        ],
      ),
    );
    return _wrapSelectable(context, child);
  }

  Widget _wrapSelectable(BuildContext context, Widget child) {
    final editorState = context.read<EditorState>();
    child = BlockSelectionContainer(
      node: node,
      delegate: this,
      listenable: editorState.selectionNotifier,
      remoteSelection: editorState.remoteSelections,
      blockColor: editorState.editorStyle.selectionColor,
      cursorColor: editorState.editorStyle.cursorColor,
      selectionColor: editorState.editorStyle.selectionColor,
      supportTypes: const [
        BlockSelectionType.block,
        BlockSelectionType.cursor,
        BlockSelectionType.selection,
      ],
      child: child,
    );
    if (widget.showActions && widget.actionBuilder != null) {
      child = BlockComponentActionWrapper(
        node: node,
        actionBuilder: widget.actionBuilder!,
        child: child,
      );
    }
    return child;
  }
}
