import 'dart:async';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_listener.dart';
import 'package:appflowy/plugins/document/application/document_service.dart';
import 'package:appflowy/plugins/document/presentation/editor_configuration.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/synced_block/synced_block_source_snapshot.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/synced_block/synced_block_snapshot_cache.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/user/application/user_settings_service.dart';
import 'package:appflowy/plugins/document/presentation/editor_style.dart';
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

/// Replaces a live mirror with an independent deep copy of its source tree.
/// The caller must recheck workspace and source access before calling.
Future<bool> unlinkSyncedBlockReference(
  EditorState editorState,
  Node referenceNode,
  Node sourceSnapshot,
) async {
  if (editorState.isDisposed ||
      !editorState.editable ||
      referenceNode.path.isEmpty ||
      !isSupportedSyncedBlockSnapshot(sourceSnapshot)) {
    return false;
  }
  final reference = SyncedBlockReference.fromNode(referenceNode);
  final current = editorState.getNodeAtPath(referenceNode.path);
  final currentReference = current == null
      ? null
      : SyncedBlockReference.fromNode(current);
  if (current == null || current.id != referenceNode.id ||
      reference == null ||
      currentReference == null ||
      !reference.hasSameSource(currentReference)) {
    return false;
  }

  final detached = independentSyncedSnapshot(sourceSnapshot);
  if (detached == null) return false;
  final path = current.path;
  final transaction = editorState.transaction
    ..insertNode(path, detached, deepCopy: false)
    ..deleteNode(current);
  await editorState.apply(transaction);
  return editorState.getNodeAtPath(path)?.id == detached.id;
}

class _SyncedBlockSnapshotView extends StatefulWidget {
  const _SyncedBlockSnapshotView({
    super.key,
    required this.sourceNode,
  });

  final Node sourceNode;

  @override
  State<_SyncedBlockSnapshotView> createState() =>
      _SyncedBlockSnapshotViewState();
}

class _SyncedBlockSnapshotViewState extends State<_SyncedBlockSnapshotView> {
  late final EditorState _editorState;
  late final EditorScrollController _scrollController;

  @override
  void initState() {
    super.initState();
    _editorState = EditorState(
      document: Document(
        root: pageNode(children: [widget.sourceNode.deepCopy()]),
      ),
    );
    _scrollController = EditorScrollController(
      editorState: _editorState,
      shrinkWrap: true,
    );
  }

  @override
  void dispose() {
    _scrollController.dispose();
    _editorState.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final styleCustomizer = EditorStyleCustomizer(
      context: context,
      padding: EdgeInsets.zero,
      editorState: _editorState,
    );
    final editorStyle = styleCustomizer.style().copyWith(
          cursorColor: Colors.transparent,
          cursorWidth: 0,
        );
    final blockBuilders = buildBlockComponentBuilders(
      context: context,
      editorState: _editorState,
      styleCustomizer: styleCustomizer,
      editable: false,
      customPadding: (_) => EdgeInsets.zero,
    );

    return IgnorePointer(
      child: IntrinsicHeight(
        child: AppFlowyEditor(
          editorState: _editorState,
          editorStyle: editorStyle,
          editorScrollController: _scrollController,
          blockComponentBuilders: blockBuilders,
          editable: false,
          disableKeyboardService: true,
          disableSelectionService: true,
          shrinkWrap: true,
        ),
      ),
    );
  }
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
  DocumentListener? _documentListener;
  Timer? _sourceRefreshTimer;
  Node? _sourceSnapshot;
  bool _sourceLoading = true;
  bool _sourceUnavailable = true;
  bool _isDetaching = false;
  bool _unlinkFailed = false;
  int _sourceGeneration = 0;
  int _sourceAccessEpoch = 0;
  int _snapshotGeneration = 0;
  int _snapshotRequestGeneration = 0;

  @override
  void initState() {
    super.initState();
    _sourceAccessFuture = _verifySourceAccess();
    _listenToSourcePage();
    unawaited(_startSourceTracking(_sourceGeneration));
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
      _sourceAccessEpoch++;
      _snapshotRequestGeneration++;
      _stopSourceDocumentListener();
      _sourceSnapshot = null;
      _sourceLoading = true;
      _sourceUnavailable = true;
      _isDetaching = false;
      _unlinkFailed = false;
      _viewListener?.stop();
      _viewListener = null;
      _sourceAccessFuture = _verifySourceAccess();
      _listenToSourcePage();
      unawaited(_startSourceTracking(_sourceGeneration));
    }
  }

  Future<void> _startSourceTracking(int generation) async {
    final accessEpoch = _sourceAccessEpoch;
    final canRead = await _sourceAccessFuture;
    if (!_isCurrentSource(generation, accessEpoch)) return;
    if (!canRead) {
      _snapshotRequestGeneration++;
      setState(() {
        _sourceSnapshot = null;
        _sourceLoading = false;
        _sourceUnavailable = true;
      });
      return;
    }
    _listenToSourcePage();
    _listenToSourceDocument();
    await _refreshSourceSnapshot(generation);
  }

  void _listenToSourcePage() {
    if (pageId.isEmpty || _viewListener != null) return;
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
          if (listenerGeneration == _sourceGeneration) {
            unawaited(_refreshSourceAccessAndSnapshot(listenerGeneration));
          }
        },
        onViewDeleted: (_) {
          if (mounted && listenerGeneration == _sourceGeneration) {
            _sourceAccessEpoch++;
            _snapshotRequestGeneration++;
            _stopSourceDocumentListener();
            setState(() {
              _sourceAccessFuture = Future<bool>.value(false);
              _sourceSnapshot = null;
              _sourceLoading = false;
              _sourceUnavailable = true;
            });
          }
        },
        onViewRestored: (_) {
          if (listenerGeneration == _sourceGeneration) {
            unawaited(_refreshSourceAccessAndSnapshot(listenerGeneration));
          }
        },
      );
  }

  void _listenToSourceDocument() {
    if (pageId.isEmpty || _documentListener != null) return;
    final listenerGeneration = _sourceGeneration;
    final accessEpoch = _sourceAccessEpoch;
    _documentListener = DocumentListener(id: pageId)
      ..start(
        onDocEventUpdate: (_) {
          if (_isCurrentSource(listenerGeneration, accessEpoch)) {
            _scheduleSourceSnapshotRefresh(listenerGeneration);
          }
        },
      );
  }

  void _stopSourceDocumentListener() {
    _sourceRefreshTimer?.cancel();
    unawaited(_documentListener?.stop());
    _documentListener = null;
  }

  bool _isCurrentSource(int generation, int accessEpoch) =>
      mounted &&
      generation == _sourceGeneration &&
      accessEpoch == _sourceAccessEpoch;

  Future<void> _refreshSourceAccessAndSnapshot(int generation) async {
    if (!mounted || generation != _sourceGeneration) return;
    // Invalidate reads and detach attempts started before this access event.
    // A later restore/update/delete must win over an older lookup result.
    final accessEpoch = ++_sourceAccessEpoch;
    _snapshotRequestGeneration++;
    _stopSourceDocumentListener();
    final access = _verifySourceAccess();
    setState(() => _sourceAccessFuture = access);
    final canRead = await access;
    if (!_isCurrentSource(generation, accessEpoch)) return;
    if (!canRead) {
      _snapshotRequestGeneration++;
      _stopSourceDocumentListener();
      setState(() {
        _sourceSnapshot = null;
        _sourceLoading = false;
        _sourceUnavailable = true;
      });
      return;
    }
    _listenToSourceDocument();
    await _refreshSourceSnapshot(generation);
  }

  void _scheduleSourceSnapshotRefresh(int generation) {
    _sourceRefreshTimer?.cancel();
    _sourceRefreshTimer = Timer(const Duration(milliseconds: 180), () {
      if (mounted && generation == _sourceGeneration) {
        unawaited(_refreshSourceSnapshot(generation));
      }
    });
  }

  Future<({Node? snapshot, bool missing})> _readAllowedSourceSnapshot(
    int generation,
  ) async {
    final accessEpoch = _sourceAccessEpoch;
    try {
      if (!await _verifySourceAccess() ||
          !_isCurrentSource(generation, accessEpoch)) {
        return (snapshot: null, missing: false);
      }

      final result = await DocumentService().getDocument(documentId: pageId);
      final document = result.toNullable();
      final canStillRead = await _verifySourceAccess();
      if (!canStillRead ||
          !_isCurrentSource(generation, accessEpoch) ||
          document == null) {
        return (snapshot: null, missing: false);
      }
      if (document.pageId.isEmpty ||
          document.blocks[document.pageId]?.id != document.pageId) {
        return (snapshot: null, missing: false);
      }
      if (!document.blocks.containsKey(blockId)) {
        return (snapshot: null, missing: true);
      }
      final source = buildSyncedSourceSnapshot(document, blockId);
      return (
        snapshot: source == null ? null : independentSyncedSnapshot(source),
        missing: false,
      );
    } catch (_) {
      return (snapshot: null, missing: false);
    }
  }

  /// Persist only for a native, locally authenticated account. The Rust
  /// user directory is account-scoped; no View.extra, clipboard or collab
  /// payload is used for the cache.
  Future<SyncedSnapshotCacheScope?> _cacheScope(
    int generation, int epoch,
  ) async {
    try {
      if (!_isCurrentSource(generation, epoch)) return null;
      final reference = SyncedBlockReference.fromNode(node);
      final bloc = context.read<DocumentBloc>();
      final profile = bloc.state.userProfilePB;
      if (reference == null || profile == null ||
          profile.userAuthType != AuthTypePB.Local ||
          profile.workspaceType != WorkspaceTypePB.LocalW) return null;
      final actual =
          (await UserBackendService.getCurrentUserProfile()).toNullable();
      final setting = (await const UserSettingsBackendService()
              .getUserSetting())
          .toNullable();
      if (actual == null || setting == null || setting.userFolder.isEmpty ||
          actual.id != profile.id || actual.userAuthType != AuthTypePB.Local ||
          actual.workspaceType != WorkspaceTypePB.LocalW ||
          !await _verifySourceAccess() ||
          !_isCurrentSource(generation, epoch)) return null;
      final current =
          (await UserBackendService.getCurrentUserProfile()).toNullable();
      final currentSetting = (await const UserSettingsBackendService()
              .getUserSetting())
          .toNullable();
      if (!_isCurrentSource(generation, epoch) || current == null ||
          current.id != actual.id || current.userAuthType != AuthTypePB.Local ||
          current.workspaceType != WorkspaceTypePB.LocalW ||
          currentSetting?.userFolder != setting.userFolder ||
          !await _verifySourceAccess() ||
          !_isCurrentSource(generation, epoch)) return null;
      return (
        userFolder: setting.userFolder,
        userId: actual.id.toString(),
        workspaceId: reference.workspaceId,
        pageId: reference.pageId,
        blockId: reference.blockId,
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> _refreshSourceSnapshot(int generation) async {
    if (!mounted || generation != _sourceGeneration) return;
    final accessEpoch = _sourceAccessEpoch;
    final request = ++_snapshotRequestGeneration;
    if (_sourceSnapshot == null && mounted) {
      setState(() => _sourceLoading = true);
    }
    final read = await _readAllowedSourceSnapshot(generation);
    final snapshot = read.snapshot;
    if (!_isCurrentSource(generation, accessEpoch) ||
        request != _snapshotRequestGeneration) {
      return;
    }

    if (snapshot != null) {
      setState(() {
        _sourceSnapshot = snapshot;
        _sourceLoading = false;
        _sourceUnavailable = false;
        _snapshotGeneration++;
      });
      final scope = await _cacheScope(generation, accessEpoch);
      if (scope != null && request == _snapshotRequestGeneration) {
        await writeSyncedSnapshotCache(scope, snapshot, canCommit: () async =>
            _isCurrentSource(generation, accessEpoch) &&
            request == _snapshotRequestGeneration &&
            await _cacheScope(generation, accessEpoch) == scope &&
            request == _snapshotRequestGeneration);
      }
      return;
    }

    final canStillRead = await _verifySourceAccess();
    if (!_isCurrentSource(generation, accessEpoch) ||
        request != _snapshotRequestGeneration) {
      return;
    }
    if (!canStillRead) {
      _snapshotRequestGeneration++;
      _stopSourceDocumentListener();
      setState(() {
        _sourceAccessFuture = Future<bool>.value(false);
        _sourceSnapshot = null;
        _sourceLoading = false;
        _sourceUnavailable = true;
      });
      return;
    }

    // A persisted fallback is only used when a fresh document read
    // positively confirms a missing block, not on permission/read failure.
    Node? cached;
    if (_sourceSnapshot == null && read.missing) {
      final scope = await _cacheScope(generation, accessEpoch);
      if (scope != null && request == _snapshotRequestGeneration) {
        cached = await readSyncedSnapshotCache(scope);
        if (await _cacheScope(generation, accessEpoch) != scope) cached = null;
      }
    }
    if (!_isCurrentSource(generation, accessEpoch) ||
        request != _snapshotRequestGeneration) return;
    if (!await _verifySourceAccess() ||
        !_isCurrentSource(generation, accessEpoch) ||
        request != _snapshotRequestGeneration) {
      if (_isCurrentSource(generation, accessEpoch) &&
          request == _snapshotRequestGeneration) {
        setState(() {
          _sourceSnapshot = null;
          _sourceLoading = false;
          _sourceUnavailable = true;
          _sourceAccessFuture = Future<bool>.value(false);
        });
      }
      return;
    }
    setState(() {
      if (cached != null) {
        _sourceSnapshot = cached;
        _snapshotGeneration++;
      }
      _sourceLoading = false;
      _sourceUnavailable = true;
    });
  }

  Future<bool> _verifySourceAccess() async {
    try {
      final reference = SyncedBlockReference.fromNode(node);
      if (reference == null) return false;
      final requestGeneration = _sourceGeneration;
      final accessEpoch = _sourceAccessEpoch;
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
      final access = RustPageAccessLevelRepositoryImpl();
      final canRead = await access.canReadPage(reference.pageId) &&
          await access.canReadPage(documentBloc.documentId);
      final currentWorkspaceResult =
          await FolderEventReadCurrentWorkspace().send();
      final currentWorkspaceId = currentWorkspaceResult.fold(
        (workspace) => workspace.id,
        (_) => null,
      );
      final currentProfile = context.read<DocumentBloc>().state.userProfilePB;
      final actualProfile =
          (await UserBackendService.getCurrentUserProfile()).toNullable();
      final currentWorkspaceType = currentProfile?.workspaceType;
      final currentReference = SyncedBlockReference.fromNode(node);
      return _isCurrentSource(requestGeneration, accessEpoch) &&
          currentWorkspaceId == reference.workspaceId &&
          currentWorkspaceType == WorkspaceTypePB.LocalW &&
          actualProfile?.workspaceType == WorkspaceTypePB.LocalW &&
          actualProfile?.id == currentProfile?.id &&
          currentReference != null &&
          reference.hasSameSource(currentReference) &&
          canRead;
    } catch (_) {
      return false;
    }
  }

  @override
  void dispose() {
    _stopSourceDocumentListener();
    _viewListener?.stop();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final workspaceType = context.select<DocumentBloc, WorkspaceTypePB?>(
      (bloc) => bloc.state.userProfilePB?.workspaceType,
    );
    if (workspaceType != WorkspaceTypePB.LocalW) {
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
          key: ValueKey((node.id, workspaceId, pageId, blockId)),
          create: (_) => MentionPageBloc(
            pageId: pageId,
            isSubPage: true,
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

              final sourceSnapshot = _sourceSnapshot;
              if (sourceSnapshot == null) {
                if (_sourceLoading) {
                  return _wrapSelectable(context, const SizedBox(height: 52));
                }
                return _buildUnavailable(
                  context,
                  'notionUi.syncedBlockSourceUnavailable',
                );
              }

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
                            child: Row(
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
                                        color: theme.colorScheme.onSecondaryContainer,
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
                          ),
                        ),
                        SizedBox(height: spacing.s),
                        if (_sourceUnavailable) ...[
                          Text(
                            'notionUi.syncedBlockSourceChanged'.tr(),
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: theme.colorScheme.error,
                            ),
                          ),
                          SizedBox(height: spacing.s),
                        ],
                        _SyncedBlockSnapshotView(
                          key: ValueKey((node.id, _snapshotGeneration)),
                          sourceNode: sourceSnapshot,
                        ),
                        if (editorState.editable) ...[
                          SizedBox(height: spacing.s),
                          Align(
                            alignment: AlignmentDirectional.centerStart,
                            child: Tooltip(
                              message: 'notionUi.unlinkSyncedBlockHelp'.tr(),
                              child: TextButton.icon(
                                onPressed: _isDetaching
                                    ? null
                                    : () => _detachFromSource(editorState),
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

  Future<void> _detachFromSource(EditorState editorState) async {
    if (_isDetaching) return;
    setState(() {
      _isDetaching = true;
      _unlinkFailed = false;
    });

    try {
      final generation = _sourceGeneration;
      final accessEpoch = _sourceAccessEpoch;
      final read = await _readAllowedSourceSnapshot(generation);
      var sourceSnapshot = read.snapshot;
      if (!_isCurrentSource(generation, accessEpoch)) return;
      if (sourceSnapshot == null) {
        final canRead = await _verifySourceAccess();
        if (!_isCurrentSource(generation, accessEpoch)) return;
        if (!canRead) {
          setState(() {
            _sourceAccessFuture = Future<bool>.value(false);
            _sourceSnapshot = null;
            _unlinkFailed = true;
          });
          return;
        }
        sourceSnapshot = _sourceSnapshot?.deepCopy();
      }
      if (sourceSnapshot == null) {
        setState(() => _unlinkFailed = true);
        return;
      }

      if (!_isCurrentSource(generation, accessEpoch)) return;
      final current = editorState.getNodeAtPath(node.path);
      if (editorState.isDisposed ||
          !editorState.editable ||
          current == null || current.id != node.id ||
          current.type != SyncedBlockKeys.type ||
          current.attributes[SyncedBlockKeys.workspaceId] != workspaceId ||
          current.attributes[SyncedBlockKeys.pageId] != pageId ||
          current.attributes[SyncedBlockKeys.blockId] != blockId) {
        setState(() => _unlinkFailed = true);
        return;
      }

      final detached = await unlinkSyncedBlockReference(
        editorState,
        current,
        sourceSnapshot,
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
