import 'package:appflowy/workspace/presentation/widgets/workspace_direction.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/automations/local_automation_dialog.dart';
import 'package:appflowy/plugins/database/application/row/row_controller.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/grid/application/row/row_detail_bloc.dart';
import 'package:appflowy/plugins/database/widgets/row/row_document.dart';
import 'package:appflowy/plugins/database_document/database_document_plugin.dart';
import 'package:appflowy/plugins/document/presentation/editor_drop_manager.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/reminder/reminder_bloc.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy_backend/protobuf/flowy-user/user_profile.pb.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:provider/provider.dart';

import '../cell/editable_cell_builder.dart';
import 'row_banner.dart';
import 'row_comments.dart';
import 'row_layout_properties.dart';

class RowDetailPage extends StatefulWidget with FlowyOverlayDelegate {
  const RowDetailPage({
    super.key,
    required this.rowController,
    required this.databaseController,
    this.allowOpenAsFullPage = true,
    this.userProfile,
    this.sidePeek = false,
  });

  final RowController rowController;
  final DatabaseController databaseController;
  final bool allowOpenAsFullPage;
  final bool sidePeek;
  final UserProfilePB? userProfile;

  @override
  State<RowDetailPage> createState() => _RowDetailPageState();
}

class _RowDetailPageState extends State<RowDetailPage> {
  // To allow blocking drop target in RowDocument from Field dialogs
  final dropManagerState = EditorDropManagerState();

  late final cellBuilder = EditableCellBuilder(
    databaseController: widget.databaseController,
  );
  late final ScrollController scrollController;

  double scrollOffset = 0;
  bool _showDocument = true;
  bool _fullWidth = false;

  @override
  void initState() {
    super.initState();
    scrollController =
        ScrollController(onAttach: (_) => attachScrollListener());
  }

  void attachScrollListener() => scrollController.addListener(onScrollChanged);

  @override
  void dispose() {
    scrollController.removeListener(onScrollChanged);
    scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final direction = workspaceDirection(context);
    return Directionality(
      textDirection: direction,
      child: Builder(builder: (context) => FlowyDialog(
      alignment: widget.sidePeek ? AlignmentDirectional.centerEnd.resolve(Directionality.of(context)) : null,
      insetPadding: widget.sidePeek ? EdgeInsets.zero : null,
      width: widget.sidePeek ? (size.width * (_fullWidth ? 0.88 : 0.55)).clamp(360.0, _fullWidth ? 1600.0 : 760.0).toDouble()
          : (size.width - (_fullWidth ? 32 : 80)).clamp(320.0, _fullWidth ? 1600.0 : 820.0).toDouble(),
      height: widget.sidePeek ? size.height * 0.94 : size.height * 0.84,
      shape: widget.sidePeek ? const RoundedRectangleBorder(borderRadius: BorderRadius.zero) : null,
      child: ChangeNotifierProvider.value(
        value: dropManagerState,
        child: MultiBlocProvider(
          providers: [
            BlocProvider(
              create: (_) => RowDetailBloc(
                fieldController: widget.databaseController.fieldController,
                rowController: widget.rowController,
              ),
            ),
            BlocProvider.value(value: getIt<ReminderBloc>()),
          ],
          child: BlocBuilder<RowDetailBloc, RowDetailState>(
            builder: (context, state) => Stack(
              fit: StackFit.expand,
              children: [
                Positioned.fill(
                  child: NestedScrollView(
                    controller: scrollController,
                    headerSliverBuilder:
                        (BuildContext context, bool innerBoxIsScrolled) {
                      return <Widget>[
                        SliverToBoxAdapter(
                          child: Column(
                            children: [
                              RowBanner(
                                databaseController: widget.databaseController,
                                rowController: widget.rowController,
                                cellBuilder: cellBuilder,
                                allowOpenAsFullPage: widget.allowOpenAsFullPage,
                                userProfile: widget.userProfile,
                              ),
                              const VSpace(16),
                              Padding(
                                padding: const EdgeInsetsDirectional.only(
                                  start: 32,
                                  end: 32,
                                ),
                                child: RowLayoutProperties(
                                  controller: widget.databaseController,
                                  cellBuilder: cellBuilder,
                                  contentTabs: true,
                                  onContentVisibilityChanged: (value) {
                                    if (mounted && _showDocument != value) setState(() => _showDocument = value);
                                  },
                                  onFullWidthChanged: (value) {
                                    if (mounted && _fullWidth != value) setState(() => _fullWidth = value);
                                  },
                                  discussions: Align(
                                    alignment: AlignmentDirectional.centerStart,
                                    child: RowCommentButton(
                                      viewId: widget.rowController.viewId,
                                      rowId: widget.rowController.rowId,
                                    ),
                                  ),
                                ),
                              ),
                              const VSpace(12),
                              const Padding(
                                padding: EdgeInsets.symmetric(horizontal: 32),
                                child: Divider(height: 1.0),
                              ),
                              const VSpace(12),
                            ],
                          ),
                        ),
                      ];
                    },
                    body: IndexedStack(index: _showDocument ? 0 : 1, children: [
                      RowDocument(
                        viewId: widget.rowController.viewId,
                        rowId: widget.rowController.rowId,
                        databaseController: widget.databaseController,
                      ),
                      const SizedBox.expand(),
                    ],),
                  ),
                ),
                Positioned(
                  top: calculateActionsOffset(
                    state.rowMeta.cover.data.isNotEmpty,
                  ),
                  left: Directionality.of(context) == TextDirection.rtl
                      ? 12
                      : null,
                  right: Directionality.of(context) == TextDirection.rtl
                      ? null
                      : 12,
                  child: Row(children: [
                    ...actions(context),
                    if (widget.sidePeek) IconButton(
                      tooltip: 'databaseFeed.close'.tr(),
                      onPressed: () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close, size: 18),
                    ),
                  ],),
                ),
              ],
            ),
          ),
        ),
      ),
      ),),
    );
  }

  void onScrollChanged() {
    if (scrollOffset != scrollController.offset) {
      setState(() => scrollOffset = scrollController.offset);
    }
  }

  double calculateActionsOffset(bool hasCover) {
    if (!hasCover) {
      return 12;
    }

    final offsetByScroll = clampDouble(
      rowCoverHeight - scrollOffset,
      0,
      rowCoverHeight,
    );
    return 12 + offsetByScroll;
  }

  List<Widget> actions(BuildContext context) {
    return [
      if (widget.allowOpenAsFullPage) ...[
        FlowyTooltip(
          message: LocaleKeys.grid_rowPage_openAsFullPage.tr(),
          child: FlowyIconButton(
            width: 20,
            height: 20,
            icon: const FlowySvg(FlowySvgs.full_view_s),
            iconColorOnHover: Theme.of(context).colorScheme.onSurface,
            onPressed: () async {
              Navigator.of(context).pop();
              final databaseId = await DatabaseViewBackendService(
                viewId: widget.databaseController.viewId,
              )
                  .getDatabaseId()
                  .then((value) => value.fold((s) => s, (f) => null));
              final documentId = widget.rowController.rowMeta.documentId;
              if (databaseId != null) {
                getIt<TabsBloc>().add(
                  TabsEvent.openPlugin(
                    plugin: DatabaseDocumentPlugin(
                      data: DatabaseDocumentContext(
                        view: widget.databaseController.view,
                        databaseId: databaseId,
                        rowId: widget.rowController.rowId,
                        documentId: documentId,
                      ),
                      pluginType: PluginType.databaseDocument,
                    ),
                    setLatest: false,
                  ),
                );
              }
            },
          ),
        ),
        const HSpace(4),
      ],
      LocalAutomationButton(
        viewId: widget.rowController.viewId,
        rowId: widget.rowController.rowId,
      ),
      RowActionButton(rowController: widget.rowController),
    ];
  }
}
