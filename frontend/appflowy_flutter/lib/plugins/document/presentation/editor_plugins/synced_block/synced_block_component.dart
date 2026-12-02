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
  return SyncedBlockReference(
    workspaceId: workspaceId,
    pageId: pageId,
    blockId: blockId,
  ).toNode();
}

/// A durable source identity shared by every mirror instance. Each instance
/// retains its own editor node ID while these fields identify the same source.
class SyncedBlockReference {
  const SyncedBlockReference({
    required this.workspaceId,
    required this.pageId,
    required this.blockId,
  });

  final String workspaceId;
  final String pageId;
  final String blockId;

  static SyncedBlockReference? fromNode(Node node) {
    if (node.type != SyncedBlockKeys.type || node.children.isNotEmpty) {
      return null;
    }
    final workspaceId = node.attributes[SyncedBlockKeys.workspaceId];
    final pageId = node.attributes[SyncedBlockKeys.pageId];
    final blockId = node.attributes[SyncedBlockKeys.blockId];
    if (workspaceId is! String || workspaceId.isEmpty ||
        pageId is! String || pageId.isEmpty ||
        blockId is! String || blockId.isEmpty) {
      return null;
    }
    return SyncedBlockReference(
      workspaceId: workspaceId,
      pageId: pageId,
      blockId: blockId,
    );
  }

  bool hasSameSource(SyncedBlockReference other) =>
      workspaceId == other.workspaceId &&
      pageId == other.pageId &&
      blockId == other.blockId;

  Node toNode() {
    if (workspaceId.isEmpty || pageId.isEmpty || blockId.isEmpty) {
      throw ArgumentError('Synced block source identity cannot be empty.');
    }
    return Node(
      type: SyncedBlockKeys.type,
      attributes: {
        SyncedBlockKeys.workspaceId: workspaceId,
        SyncedBlockKeys.pageId: pageId,
        SyncedBlockKeys.blockId: blockId,
      },
    );
  }
}

/// Replaces a live mirror with an independent plain-text paragraph.
/// The caller must recheck workspace and source access before calling.
Future<bool> unlinkSyncedBlockReference(
  EditorState editorState,
  Node referenceNode,
  String currentText,
) async {
  if (editorState.isDisposed ||
      !editorState.editable ||
      referenceNode.path.isEmpty) {
    return false;
  }
  final reference = SyncedBlockReference.fromNode(referenceNode);
  final current = editorState.getNodeAtPath(referenceNode.path);
  final currentReference = current == null
      ? null
      : SyncedBlockReference.fromNode(current);
  if (current?.id != referenceNode.id ||
      reference == null ||
      currentReference == null ||
      !reference.hasSameSource(currentReference)) {
    return false;
  }

  final transaction = editorState.transaction
    ..insertNode(current.path, paragraphNode(text: currentText))
    ..deleteNode(current)
    ..afterSelection = Selection.collapsed(
      Position(path: current.path, offset: currentText.length),
    );
  await editorState.apply(transaction);
  return true;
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
  BlockComponentValidate get validate =>
      (node) => SyncedBlockReference.fromNode(node) != null;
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
  String _lastKnownSourceText = '';
  bool _sourceUnavailable = false;
  bool _isDetaching = false;
  bool _unlinkFailed = false;
  int _sourceGeneration = 0;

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
      _sourceGeneration++;
      _lastKnownSourceText = '';
      _sourceUnavailable = false;
      _isDetaching = false;
      _unlinkFailed = false;
      _viewListener?.stop();
      _sourceAccessFuture = _verifySourceAccess();
      _listenToSourcePage();
    }
  }

  void _listenToSourcePage() {
    if (pageId.isEmpty) return;
    final listenerGeneration = _sourceGeneration;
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
        onViewUpdated: (_) {
          if (listenerGeneration == _sourceGeneration) _refreshSourceAccess();
        },
        onViewDeleted: (_) {
          if (mounted && listenerGeneration == _sourceGeneration) {
            setState(() => _sourceAccessFuture = Future<bool>.value(false));
          }
        },
        onViewRestored: (_) {
          if (listenerGeneration == _sourceGeneration) _refreshSourceAccess();
        },
      );
  }

  void _refreshSourceAccess() {
    if (mounted) setState(() => _sourceAccessFuture = _verifySourceAccess());
  }

  Future<bool> _verifySourceAccess() async {
    try {
      final reference = SyncedBlockReference.fromNode(node);
      if (reference == null) return false;
      final requestGeneration = _sourceGeneration;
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
      if (activeWorkspaceId == null ||
          activeWorkspaceId != reference.workspaceId) {
        return false;
      }
      final canRead = await RustPageAccessLevelRepositoryImpl()
          .canReadPage(reference.pageId);
      final currentWorkspaceResult =
          await FolderEventReadCurrentWorkspace().send();
      final currentWorkspaceId = currentWorkspaceResult.fold(
        (workspace) => workspace.id,
        (_) => null,
      );
      final currentWorkspaceType = context
          .read<DocumentBloc>()
          .state
          .userProfilePB
          ?.workspaceType;
      final currentReference = SyncedBlockReference.fromNode(node);
      return mounted &&
          requestGeneration == _sourceGeneration &&
          currentWorkspaceId == reference.workspaceId &&
          currentWorkspaceType == WorkspaceTypePB.LocalW &&
          currentReference != null &&
          reference.hasSameSource(currentReference) &&
          canRead;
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

        final sourceGeneration = _sourceGeneration;
        return BlocProvider(
          key: ValueKey((node.id, workspaceId, pageId, blockId)),
          create: (_) => MentionPageBloc(
            pageId: pageId,
            blockId: blockId,
            requireParagraphBlock: true,
            onBlockUnavailable: () =>
                _onSourceBlockUnavailable(sourceGeneration),
            onBlockRestored: () => _onSourceBlockRestored(sourceGeneration),
          )..add(const MentionPageEvent.initial()),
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

              if (_sourceUnavailable && _lastKnownSourceText.isEmpty) {
                return _buildUnavailable(
                  context,
                  'notionUi.syncedBlockSourceUnavailable',
                );
              }

              if (state.blockContent.isNotEmpty) {
                _lastKnownSourceText = state.blockContent;
              }
              final displayedText = _sourceUnavailable
                  ? _lastKnownSourceText
                  : state.blockContent;

              final editorState = context.read<EditorState>();
              final theme = Theme.of(context);
              final spacing = AppFlowyTheme.of(context).spacing;
              Widget child = Material(
                color: Colors.transparent,
                child: Ink(
                  key: widgetKey,
                  decoration: BoxDecoration(
                    color: theme.colorScheme.surfaceContainerLow,
                    border: Border.all(color: theme.colorScheme.outlineVariant),
                    borderRadius: BorderRadius.circular(spacing.s),
                  ),
                  child: Padding(
                    padding: EdgeInsetsDirectional.all(spacing.m),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Semantics(
                          label: 'notionUi.openSyncedBlockSource'.tr(),
                          hint: 'notionUi.syncedBlockLocalOnly'.tr(),
                          child: InkWell(
                            onTap: () => handleMentionBlockTap(
                              context,
                              editorState,
                              view,
                              blockId: blockId,
                            ),
                            borderRadius: BorderRadius.circular(spacing.s),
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
                                      style: theme.textTheme.labelMedium
                                          ?.copyWith(
                                        color: theme.colorScheme.secondary,
                                      ),
                                    ),
                                    SizedBox(width: spacing.s),
                                    Tooltip(
                                      message:
                                          'notionUi.syncedBlockLocalOnly'.tr(),
                                      child: Container(
                                        padding:
                                            EdgeInsetsDirectional.symmetric(
                                          horizontal: spacing.s,
                                          vertical: 2,
                                        ),
                                        decoration: BoxDecoration(
                                          color: theme
                                              .colorScheme.secondaryContainer,
                                          borderRadius:
                                              BorderRadius.circular(spacing.s),
                                        ),
                                        child: Text(
                                          'notionUi.syncedBlockLocalOnlyLabel'
                                              .tr(),
                                          style: theme.textTheme.labelSmall
                                              ?.copyWith(
                                            color: theme.colorScheme
                                                .onSecondaryContainer,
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
                                      color:
                                          theme.colorScheme.onSurfaceVariant,
                                    ),
                                  ],
                                ),
                                SizedBox(height: spacing.s),
                                if (_sourceUnavailable) ...[
                                  Text(
                                    'notionUi.syncedBlockSourceChanged'.tr(),
                                    style:
                                        theme.textTheme.bodySmall?.copyWith(
                                      color: theme.colorScheme.error,
                                    ),
                                  ),
                                  SizedBox(height: spacing.s),
                                ],
                                Text(
                                  displayedText.isEmpty
                                      ? 'notionUi.syncedBlockEmptyOrUnavailable'
                                          .tr()
                                      : displayedText,
                                  maxLines: 8,
                                  overflow: TextOverflow.ellipsis,
                                  style: theme.textTheme.bodyMedium?.copyWith(
                                    color: displayedText.isEmpty
                                        ? theme.colorScheme.onSurfaceVariant
                                        : theme.colorScheme.onSurface,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                        if (displayedText.isNotEmpty &&
                            editorState.editable) ...[
                          SizedBox(height: spacing.s),
                          Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: Tooltip(
                              message: 'notionUi.unlinkSyncedBlockHelp'.tr(),
                              child: TextButton.icon(
                                onPressed: _isDetaching
                                    ? null
                                    : () => _detachFromSource(
                                        editorState,
                                        displayedText,
                                      ),
                                icon: const Icon(Icons.link_off_rounded),
                                label: Text('notionUi.unlinkSyncedBlock'.tr()),
                              ),
                            ),
                          ),
                        ],
                        if (_unlinkFailed) ...[
                          SizedBox(height: spacing.xs),
                          Text(
                            'notionUi.syncedBlockUnlinkFailed'.tr(),
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.colorScheme.error,
                            ),
                          ),
                        ],
                      ],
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

  void _onSourceBlockUnavailable(int generation) {
    if (!mounted || generation != _sourceGeneration) return;
    setState(() {
      _sourceUnavailable = true;
    });
  }

  void _onSourceBlockRestored(int generation) {
    if (!mounted || generation != _sourceGeneration) return;
    setState(() {
      _sourceUnavailable = false;
      _unlinkFailed = false;
    });
  }

  Future<void> _detachFromSource(
    EditorState editorState,
    String displayedText,
  ) async {
    if (_isDetaching) return;
    setState(() {
      _isDetaching = true;
      _unlinkFailed = false;
    });

    try {
      final canReadSource = await _verifySourceAccess();
      if (!mounted) return;
      if (!canReadSource) {
        setState(() {
          _sourceAccessFuture = Future<bool>.value(false);
          _unlinkFailed = true;
        });
        return;
      }

      final current = editorState.getNodeAtPath(node.path);
      if (editorState.isDisposed ||
          !editorState.editable ||
          current?.id != node.id ||
          current?.type != SyncedBlockKeys.type ||
          current?.attributes[SyncedBlockKeys.workspaceId] != workspaceId ||
          current?.attributes[SyncedBlockKeys.pageId] != pageId ||
          current?.attributes[SyncedBlockKeys.blockId] != blockId) {
        setState(() => _unlinkFailed = true);
        return;
      }

      final currentText = _sourceUnavailable
          ? _lastKnownSourceText
          : displayedText;
      final detached = await unlinkSyncedBlockReference(
        editorState,
        current,
        currentText,
      );
      if (!detached && mounted) setState(() => _unlinkFailed = true);
    } catch (_) {
      if (mounted) setState(() => _unlinkFailed = true);
    } finally {
      if (mounted) setState(() => _isDetaching = false);
    }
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
