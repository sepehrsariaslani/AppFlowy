import 'dart:async';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/mobile/presentation/database/card/card_detail/mobile_card_detail_screen.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_service.dart';
import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/domain/field_settings_service.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/widgets/card/card.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_style_maps/desktop_board_card_cell_style.dart';
import 'package:appflowy/plugins/database/widgets/row/row_detail.dart';
import 'package:appflowy/plugins/database/widgets/setting/field_visibility_extension.dart';
import 'package:appflowy/shared/flowy_error_page.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-error/code.pbenum.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:universal_platform/universal_platform.dart';

/// Feed is a real linked Grid view, not a copied database or local snapshot.
/// Native field settings, filters, sorts and row notifications remain in use.
class FeedPage extends StatefulWidget {
  const FeedPage({
    super.key,
    required this.view,
    required this.databaseController,
    this.initialRowId,
    this.shrinkWrap = false,
  });

  final ViewPB view;
  final DatabaseController databaseController;
  final String? initialRowId;
  final bool shrinkWrap;

  @override
  State<FeedPage> createState() => _FeedPageState();
}

class _FeedAccess {
  const _FeedAccess(this.view, this.editable);

  final ViewPB view;
  final bool editable;

  static Future<_FeedAccess?> read(String viewId) async {
    try {
      final result = await ViewBackendService.getView(viewId);
      final view = result.fold((value) => value, (_) => null);
      if (view == null || !isFeedDatabaseView(view)) return null;
      final access = await RustPageAccessLevelRepositoryImpl().getAccessLevel(
        viewId, failOnLookupError: true,
      );
      final level = access.fold((value) => value, (_) => null);
      if (level == null) return null;
      // Comment-only is not write permission; fail closed for write actions.
      final editable = !view.isLocked &&
          (level == ShareAccessLevel.fullAccess ||
              level == ShareAccessLevel.readAndWrite);
      return _FeedAccess(view, editable);
    } catch (_) {
      return null;
    }
  }
}

class _FeedPageState extends State<FeedPage> {
  GridBloc? _grid;
  late final ViewListener _listener = ViewListener(viewId: widget.view.id);
  Timer? _timer;
  _FeedAccess? _access;
  bool _checking = true;
  bool _refreshing = false;
  bool _pending = false;
  bool _trashed = false;
  bool _opening = false;
  bool _didOpenInitial = false;
  bool _reloading = false;
  int _requestedVisibleRows = 0;
  int _revision = 0;
  int _accessGeneration = 0;

  @override
  void initState() {
    super.initState();
    _listener.start(
      onViewUpdated: (_) => unawaited(_refreshAccess()),
      onViewDeleted: (_) => _invalidate(trashed: true),
      onViewMoveToTrash: (_) => _invalidate(trashed: true),
      onViewRestored: (_) {
        _trashed = false;
        unawaited(_refreshAccess());
      },
    );
    _timer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (!_refreshing) unawaited(_refreshAccess());
    });
    unawaited(_refreshAccess());
  }

  GridBloc _newGrid() => GridBloc(
    view: widget.view,
    databaseController: widget.databaseController,
    shrinkWrapped: widget.shrinkWrap,
  )..add(const GridEvent.initial());

  void _invalidate({bool trashed = false}) {
    if (!mounted) return;
    _accessGeneration++;
    _trashed = _trashed || trashed;
    _pending = false;
    final old = _grid;
    setState(() {
      _access = null;
      _checking = false;
      _grid = null;
    });
    if (old != null) unawaited(old.close());
  }

  Future<void> _refreshAccess() async {
    if (!mounted || _trashed) return;
    if (_refreshing) {
      _pending = true;
      return;
    }
    _refreshing = true;
    final generation = ++_accessGeneration;
    try {
      final access = await _FeedAccess.read(widget.view.id);
      if (!mounted || generation != _accessGeneration) return;
      if (access == null) {
        _invalidate();
        return;
      }
      setState(() {
        _access = access;
        _checking = false;
        if (_grid == null) {
          _requestedVisibleRows = 0;
          _grid = _newGrid();
        }
      });
    } finally {
      _refreshing = false;
      if (_pending && mounted) {
        _pending = false;
        unawaited(_refreshAccess());
      }
    }
  }

  Future<void> _reload() async {
    if (_reloading) return;
    setState(() => _reloading = true);
    try {
      final access = await _FeedAccess.read(widget.view.id);
      if (!mounted) return;
      if (access == null || _trashed) {
        _invalidate();
        return;
      }
      setState(() => _access = access);
      final result = await widget.databaseController.open();
      if (!mounted || _trashed || _access == null) return;
      if (result.isFailure) {
        _message('databaseFeed.refreshFailed');
      } else {
        // Refresh mounted document previews, not every document in the database.
        setState(() => _revision++);
      }
    } catch (_) {
      if (mounted) _message('databaseFeed.refreshFailed');
    } finally {
      if (mounted) setState(() => _reloading = false);
    }
  }

  Future<void> _retryGrid() async {
    final old = _grid;
    if (old == null || _reloading) return;
    setState(() {
      _grid = null;
      _checking = true;
    });
    await old.close();
    if (mounted) await _refreshAccess();
  }

  @override
  void dispose() {
    _timer?.cancel();
    unawaited(_listener.stop());
    final grid = _grid;
    if (grid != null) unawaited(grid.close());
    super.dispose();
  }

  void _message(String key) {
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(content: Text(key.tr())),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_checking) {
      return const Center(child: CircularProgressIndicator.adaptive());
    }
    final grid = _grid;
    if (_access == null || grid == null) {
      return Center(child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text('databaseFeed.unavailable'.tr()),
          TextButton(
            onPressed: _trashed ? null : _refreshAccess,
            child: Text('databaseFeed.retry'.tr()),
          ),
        ],
      ));
    }
    return BlocProvider<GridBloc>.value(
      value: grid,
      child: BlocListener<ActionNavigationBloc, ActionNavigationState>(
        listener: (context, state) {
          final action = state.action;
          if (action?.type == ActionType.openRow &&
              action?.objectId == widget.view.id) {
            final rowId = action!.arguments?[ActionArgumentKeys.rowId];
            if (rowId != null) unawaited(_openRow(context, rowId));
          }
        },
        child: BlocConsumer<GridBloc, GridState>(
          listener: (context, state) {
            if (state.openRowDetail && state.createdRow != null) {
              final id = state.createdRow!.id;
              grid.add(const GridEvent.resetCreatedRow());
              WidgetsBinding.instance.addPostFrameCallback((_) {
                if (mounted && context.mounted) unawaited(_openRow(context, id));
              });
            }
          },
          builder: (context, state) => state.loadingState.map(
            idle: (_) => const SizedBox.shrink(),
            loading: (_) => const Center(child: CircularProgressIndicator.adaptive()),
            finish: (result) => result.successOrFail.fold(
              (_) => _buildFeed(context, state, grid),
              (error) => Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  AppFlowyErrorPage(error: error),
                  TextButton(onPressed: _retryGrid,
                    child: Text('databaseFeed.retry'.tr())),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildFeed(BuildContext context, GridState state, GridBloc grid) {
    if (!_didOpenInitial && widget.initialRowId != null) {
      _didOpenInitial = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && context.mounted) {
          unawaited(_openRow(context, widget.initialRowId!));
        }
      });
    }
    final access = _access!;
    final settings = FeedViewSettings.fromExtra(access.view.extra);
    final rows = state.rowInfos.take(state.visibleRows).toList();
    final more = rows.length < state.rowInfos.length;
    final list = ListView.separated(
      padding: const EdgeInsetsDirectional.fromSTEB(12, 8, 12, 24),
      shrinkWrap: widget.shrinkWrap,
      physics: widget.shrinkWrap ? const NeverScrollableScrollPhysics() : null,
      itemCount: rows.length + (more ? 1 : 0) + (rows.isEmpty ? 1 : 0),
      separatorBuilder: (_, __) => const SizedBox(height: 12),
      itemBuilder: (context, index) {
        if (rows.isEmpty) return Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Text('databaseFeed.empty'.tr(), textAlign: TextAlign.center),
          ),
        );
        if (index == rows.length) return Center(
          child: TextButton(
            onPressed: () => grid.add(const GridEvent.loadMoreRows()),
            child: Text('databaseGallery.loadMore'.tr()),
          ),
        );
        final row = grid.rowCache.getRow(rows[index].rowId)?.rowMeta;
        if (row == null) return const SizedBox.shrink();
        return Align(
          key: ValueKey(row.id),
          alignment: AlignmentDirectional.topCenter,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 720),
            child: Material(
              color: Theme.of(context).cardColor,
              shape: RoundedRectangleBorder(
                side: BorderSide(color: Theme.of(context).dividerColor),
                borderRadius: BorderRadius.circular(12),
              ),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => unawaited(_openRow(context, row.id)),
                child: SizedBox(
                  width: double.infinity,
                  child: _card(context, row, settings, grid),
                ),
              ),
            ),
          ),
        );
      },
    );
    final scrollList = widget.shrinkWrap ? list : NotificationListener<ScrollNotification>(
      onNotification: (notification) {
        if (notification.depth == 0 && notification.metrics.extentAfter < 480 &&
            more && state.visibleRows > _requestedVisibleRows && !grid.isClosed) {
          _requestedVisibleRows = state.visibleRows;
          grid.add(const GridEvent.loadMoreRows());
        }
        return false;
      },
      child: list,
    );
    return Column(
      mainAxisSize: widget.shrinkWrap ? MainAxisSize.min : MainAxisSize.max,
      children: [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(12, 4, 12, 4),
          child: Row(children: [
            Expanded(child: Text('databaseFeed.name'.tr(),
              style: Theme.of(context).textTheme.titleMedium)),
            IconButton(
              tooltip: 'databaseFeed.refresh'.tr(),
              onPressed: _reloading ? null : _reload,
              icon: const Icon(Icons.refresh),
            ),
            IconButton(
              tooltip: 'databaseFeed.settings'.tr(),
              onPressed: access.editable ? () => _openSettings(context) : null,
              icon: const Icon(Icons.tune),
            ),
            if (access.editable)
              IconButton(
                tooltip: 'databaseGallery.newPage'.tr(),
                onPressed: _createRow,
                icon: const Icon(Icons.add),
              ),
          ]),
        ),
        if (_reloading) const LinearProgressIndicator(minHeight: 2),
        if (widget.shrinkWrap) scrollList else Expanded(child: scrollList),
      ],
    );
  }

  Widget _card(BuildContext context, RowMetaPB row, FeedViewSettings settings,
      GridBloc grid, {bool expanded = false}) {
    final controller = widget.databaseController;
    return RowCard(
      key: ValueKey(row.id),
      fieldController: controller.fieldController,
      rowMeta: row,
      viewId: widget.view.id,
      rowCache: grid.rowCache,
      isEditing: false,
      cellBuilder: CardCellBuilder(databaseController: controller),
      onTap: (_) {},
      onStartEditing: () {},
      onEndEditing: () {},
      styleConfiguration: RowCardStyleConfiguration(
        cellStyleMap: desktopBoardCardCellStyleMap(context),
        showAccessory: false,
        cardPadding: const EdgeInsets.all(12),
      ),
      userProfile: grid.userProfile,
      showCover: settings.showCover || expanded,
      showFeedMedia: settings.showMedia || expanded,
      showDocumentPreview: settings.showContent || expanded,
      documentPreviewRevision: _revision,
      feedMode: true,
      expandedFeedPreview: expanded,
    );
  }

  Future<void> _createRow() async {
    final access = await _FeedAccess.read(widget.view.id);
    if (!mounted) return;
    if (access?.editable != true || _trashed) {
      _message('databaseFeed.readOnly');
      return;
    }
    _grid?.add(const GridEvent.createRow(openRowDetail: true));
  }

  Future<void> _openRow(BuildContext cardContext, String rowId) async {
    if (_opening) return;
    _opening = true;
    try {
      final access = await _FeedAccess.read(widget.view.id);
      if (!mounted || !cardContext.mounted) return;
      if (access == null || _trashed) {
        _invalidate();
        return;
      }
      final result = await RowBackendService(viewId: widget.view.id).getRowMeta(rowId);
      final row = result.fold((value) => value, (_) => null);
      if (!mounted || !cardContext.mounted || _trashed) return;
      final grid = _grid;
      if (row == null || grid == null) {
        _message('databaseFeed.unavailable');
        return;
      }
      // Native row editors may create missing documents and edit fields.
      // Do not open those editors for read-only/comment-only users.
      var canEdit = access.editable;
      if (canEdit && row.documentId.isNotEmpty) {
        final document = await ViewBackendService.getView(row.documentId);
        canEdit = document.fold(
          (view) => !view.isLocked,
          (error) => row.isDocumentEmpty && error.code == ErrorCode.RecordNotFound,
        );
      }
      if (!mounted || !cardContext.mounted || _trashed || _grid != grid) return;
      if (!canEdit) {
        await showDialog<void>(
          context: cardContext,
          builder: (dialogContext) => _FeedReadOnlyDialog(
            viewId: widget.view.id,
            rowId: row.id,
            documentId: row.documentId,
            childBuilder: (context, latestRow) => grid.isClosed
                ? Text('databaseFeed.unavailable'.tr())
                : _card(context, latestRow, FeedViewSettings.fromExtra(access.view.extra),
                    grid, expanded: true),
          ),
        );
      } else if (UniversalPlatform.isMobile) {

        await cardContext.push(
          MobileRowDetailPage.routeName,
          extra: {
            MobileRowDetailPage.argRowId: row.id,
            MobileRowDetailPage.argDatabaseController: widget.databaseController,
          },
        );
      } else {
        await FlowyOverlay.show(
          context: cardContext,
          builder: (_) => BlocProvider.value(
            value: cardContext.read<UserWorkspaceBloc>(),
            child: RowDetailPage(
              databaseController: widget.databaseController,
              rowController: RowController(
                viewId: widget.view.id,
                rowMeta: row,
                rowCache: grid.rowCache,
              ),
              userProfile: grid.userProfile,
            ),
          ),
        );
      }
      if (mounted) {
        setState(() => _revision++);
        unawaited(_refreshAccess());
      }
    } catch (_) {
      if (mounted) _message('databaseFeed.unavailable');
    } finally {
      _opening = false;
    }
  }

  Future<void> _openSettings(BuildContext context) async {
    final access = await _FeedAccess.read(widget.view.id);
    if (!mounted || !context.mounted) return;
    if (access?.editable != true || _trashed) {
      _message('databaseFeed.readOnly');
      return;
    }
    await showDialog<void>(
      context: context,
      builder: (_) => _FeedSettingsDialog(
        controller: widget.databaseController,
        initialView: access!.view,
      ),
    );
    if (mounted) unawaited(_refreshAccess());
  }
}

/// A read-only reader is revalidated while it is open. It never creates a
/// document or mounts a writable editor or row action menu.
class _FeedReadOnlyDialog extends StatefulWidget {
  const _FeedReadOnlyDialog({
    required this.viewId,
    required this.rowId,
    required this.documentId,
    required this.childBuilder,
  });

  final String viewId;
  final String rowId;
  final String documentId;
  final Widget Function(BuildContext, RowMetaPB) childBuilder;

  @override
  State<_FeedReadOnlyDialog> createState() => _FeedReadOnlyDialogState();
}

class _FeedReadOnlyDialogState extends State<_FeedReadOnlyDialog> {
  late final ViewListener _listener = ViewListener(viewId: widget.viewId);
  ViewListener? _documentListener;
  Timer? _timer;
  RowMetaPB? _row;
  bool _checking = true;
  bool _running = false;
  bool _invalidated = false;

  @override
  void initState() {
    super.initState();
    _listener.start(
      onViewUpdated: (_) => unawaited(_check()),
      onViewDeleted: (_) => _invalidate(),
      onViewMoveToTrash: (_) => _invalidate(),
    );
    if (widget.documentId.isNotEmpty) {
      _documentListener = ViewListener(viewId: widget.documentId)
        ..start(
          onViewDeleted: (_) => _invalidate(),
          onViewMoveToTrash: (_) => _invalidate(),
        );
    }
    _timer = Timer.periodic(const Duration(seconds: 15), (_) => unawaited(_check()));
    unawaited(_check());
  }

  void _invalidate() {
    if (!mounted) return;
    _invalidated = true;
    setState(() { _row = null; _checking = false; });
  }

  Future<void> _check() async {
    if (_running || _invalidated || !mounted) return;
    _running = true;
    RowMetaPB? row;
    try {
      final access = await _FeedAccess.read(widget.viewId);
      if (access != null) {
        final result = await RowBackendService(viewId: widget.viewId).getRowMeta(widget.rowId);
        row = result.fold((value) => value, (_) => null);
        if (row != null && row.documentId != widget.documentId) {
          // A reader is bound to the document it was opened for; a replaced
          // document must be opened again with a fresh access check.
          row = null;
        }
        if (row != null && !row.isDocumentEmpty && row.documentId.isNotEmpty) {
          final document = await ViewBackendService.getView(row.documentId);
          if (document.isFailure) row = null;
        }
      }
    } catch (_) {
      row = null;
    } finally {
      _running = false;
    }
    if (mounted && !_invalidated) {
      setState(() { _row = row; _checking = false; });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    unawaited(_listener.stop());
    final doc = _documentListener;
    if (doc != null) unawaited(doc.stop());
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: Text('databaseFeed.readOnly'.tr()),
    content: SizedBox(
      width: 720,
      height: MediaQuery.sizeOf(context).height * 0.65,
      child: _checking
          ? const Center(child: CircularProgressIndicator.adaptive())
          : _row == null
              ? Text('databaseFeed.unavailable'.tr())
              : SingleChildScrollView(child: widget.childBuilder(context, _row!)),
    ),
    actions: [TextButton(onPressed: () => Navigator.pop(context),
      child: Text('databaseFeed.close'.tr()))],
  );
}

/// Uses native field visibility per view (not a device-local copy).
class _FeedSettingsDialog extends StatefulWidget {
  const _FeedSettingsDialog({required this.controller, required this.initialView});

  final DatabaseController controller;
  final ViewPB initialView;

  @override
  State<_FeedSettingsDialog> createState() => _FeedSettingsDialogState();
}

class _FeedSettingsDialogState extends State<_FeedSettingsDialog> {
  late FeedViewSettings _settings = FeedViewSettings.fromExtra(widget.initialView.extra);
  final Map<String, bool> _savedVisibility = {};
  bool _saving = false;
  bool _failed = false;
  late final ViewListener _listener = ViewListener(viewId: widget.initialView.id);

  @override
  void initState() {
    super.initState();
    widget.controller.fieldController.addListener(onReceiveFields: _fieldsChanged);
    _listener.start(onViewUpdated: (view) {
      if (mounted) setState(() => _settings = FeedViewSettings.fromExtra(view.extra));
    });
  }

  void _fieldsChanged(List<FieldInfo> _) {
    if (mounted) setState(() => _savedVisibility.clear());
  }

  @override
  void dispose() {
    widget.controller.fieldController.removeListener(onFieldsListener: _fieldsChanged);
    unawaited(_listener.stop());
    super.dispose();
  }

  Future<void> _write(Future<bool> Function() action) async {
    if (_saving) return;
    setState(() { _saving = true; _failed = false; });
    bool success = false;
    try {
      final access = await _FeedAccess.read(widget.initialView.id);
      if (access?.editable == true) success = await action();
    } catch (_) {
      success = false;
    } finally {
      if (mounted) setState(() { _saving = false; _failed = !success; });
    }
  }

  Future<void> _setPresentation(String key, bool visible) => _write(() async {
    final result = await ViewBackendService.updateViewExtra(
      viewId: widget.initialView.id,
      update: (extra) {
        final raw = extra[appFlowyFeedViewSettingsKey];
        final settings = raw is Map
            ? Map<String, dynamic>.from(raw) : <String, dynamic>{};
        settings[key] = visible;
        extra[appFlowyFeedViewSettingsKey] = settings;
      },
    );
    if (result.isFailure) return false;
    if (mounted) setState(() => _settings = result.fold(
      (view) => FeedViewSettings.fromExtra(view.extra), (_) => _settings));
    return true;
  });

  Future<void> _setField(String fieldId, bool visible) => _write(() async {
    final field = widget.controller.fieldController.getField(fieldId);
    if (field == null || field.isPrimary) return false;
    final result = await FieldSettingsBackendService(viewId: widget.initialView.id)
        .updateFieldSettings(
          fieldId: fieldId,
          fieldVisibility: visible ? FieldVisibility.AlwaysShown : FieldVisibility.AlwaysHidden,
        );
    if (result.isFailure) return false;
    if (mounted) setState(() => _savedVisibility[fieldId] = visible);
    return true;
  });

  @override
  Widget build(BuildContext context) {
    final fields = widget.controller.fieldController.fieldInfos.where((field) => !field.isPrimary);
    return AlertDialog(
      title: Text('databaseFeed.settings'.tr()),
      content: SizedBox(
        width: 420,
        child: SingleChildScrollView(child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text('databaseGallery.showPageCover'.tr()),
              value: _settings.showCover,
              onChanged: _saving ? null : (value) => _setPresentation('show_cover', value),
            ),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text('databaseGallery.showDocumentPreview'.tr()),
              value: _settings.showContent,
              onChanged: _saving ? null : (value) => _setPresentation('show_content', value),
            ),
            SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: Text('databaseFeed.showMedia'.tr()),
              value: _settings.showMedia,
              onChanged: _saving ? null : (value) => _setPresentation('show_media', value),
            ),
            const Divider(),
            Text('databaseGallery.propertiesOnCard'.tr(),
              style: Theme.of(context).textTheme.titleSmall),
            Text('databaseGallery.titleAlwaysVisible'.tr()),
            for (final field in fields)
              CheckboxListTile.adaptive(
                contentPadding: EdgeInsets.zero,
                dense: true,
                title: Text(field.name),
                value: _savedVisibility[field.id] ?? (field.visibility?.isVisibleState() ?? false),
                onChanged: _saving ? null : (value) => _setField(field.id, value ?? false),
              ),
            const Divider(),
            Text('databaseFeed.sortHint'.tr()),
            if (_saving) const LinearProgressIndicator(minHeight: 2),
            if (_failed) Text('databaseFeed.saveFailed'.tr(),
              style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ],
        )),
      ),
      actions: [TextButton(
        onPressed: _saving ? null : () => Navigator.pop(context),
        child: Text('databaseFeed.close'.tr()),
      )],
    );
  }
}
