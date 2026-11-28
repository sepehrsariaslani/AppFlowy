import 'package:appflowy/features/shared_section/presentation/m_shared_section.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/bottom_sheet.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/mobile/application/mobile_router.dart';
import 'package:appflowy/mobile/presentation/home/favorite_folder/favorite_space.dart';
import 'package:appflowy/mobile/presentation/home/home_space/home_space.dart';
import 'package:appflowy/mobile/presentation/home/recent_folder/recent_space.dart';
import 'package:appflowy/mobile/presentation/home/tab/_tab_bar.dart';
import 'package:appflowy/mobile/presentation/home/tab/space_order_bloc.dart';
import 'package:appflowy/mobile/presentation/presentation.dart';
import 'package:appflowy/mobile/presentation/setting/workspace/invite_members_screen.dart';
import 'package:appflowy/shared/icon_emoji_picker/tab.dart';
import 'package:appflowy/workspace/application/menu/sidebar_sections_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/folder/folder_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/space/space_bloc.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:provider/provider.dart';

import 'ai_bubble_button.dart';

final ValueNotifier<int> mobileCreateNewAIChatNotifier = ValueNotifier(0);

class MobileHomePageTab extends StatefulWidget {
  const MobileHomePageTab({
    super.key,
    required this.userProfile,
  });

  final UserProfilePB userProfile;

  @override
  State<MobileHomePageTab> createState() => _MobileHomePageTabState();
}

class _MobileHomePageTabState extends State<MobileHomePageTab>
    with SingleTickerProviderStateMixin {
  TabController? tabController;
  bool _syncingTab = false;
  bool _creating = false;
  int? _lastIndex;
  List<MobileSpaceTabType> _renderedOrder = const [];

  @override
  void initState() {
    super.initState();

    mobileCreateNewPageNotifier.addListener(_createNewDocument);
    mobileCreateNewAIChatNotifier.addListener(_createNewAIChat);
    mobileLeaveWorkspaceNotifier.addListener(_leaveWorkspace);
  }

  @override
  void dispose() {
    tabController?.removeListener(_onTabChange);
    tabController?.dispose();

    mobileCreateNewPageNotifier.removeListener(_createNewDocument);
    mobileCreateNewAIChatNotifier.removeListener(_createNewAIChat);
    mobileLeaveWorkspaceNotifier.removeListener(_leaveWorkspace);

    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Provider.value(
      value: widget.userProfile,
      child: MultiBlocListener(
        listeners: [
          BlocListener<SpaceBloc, SpaceState>(
            listenWhen: (p, c) =>
                p.lastCreatedPage?.id != c.lastCreatedPage?.id,
            listener: (context, state) {
              final lastCreatedPage = state.lastCreatedPage;
              if (lastCreatedPage != null && lastCreatedPage.id.isNotEmpty) {
                context.pushView(
                  lastCreatedPage,
                  tabs: [
                    PickerTabType.emoji,
                    PickerTabType.icon,
                    PickerTabType.custom,
                  ].map((e) => e.name).toList(),
                );
              }
            },
          ),
          BlocListener<SidebarSectionsBloc, SidebarSectionsState>(
            listenWhen: (p, c) =>
                p.lastCreatedRootView?.id != c.lastCreatedRootView?.id,
            listener: (context, state) {
              final lastCreatedPage = state.lastCreatedRootView;
              if (lastCreatedPage != null && lastCreatedPage.id.isNotEmpty) {
                context.pushView(
                  lastCreatedPage,
                  tabs: [
                    PickerTabType.emoji,
                    PickerTabType.icon,
                    PickerTabType.custom,
                  ].map((e) => e.name).toList(),
                );
              }
            },
          ),
        ],
        child: BlocBuilder<SpaceOrderBloc, SpaceOrderState>(
          builder: (context, state) {
            if (state.isLoading) {
              return const SizedBox.shrink();
            }

            _initTabController(state);

            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                MobileSpaceTabBar(
                  tabController: tabController!,
                  tabs: state.tabsOrder,
                  onReorder: (from, to) {
                    context.read<SpaceOrderBloc>().add(
                          SpaceOrderEvent.reorder(from, to),
                        );
                  },
                ),
                const Divider(height: 1),
                Expanded(
                  child: TabBarView(
                    controller: tabController,
                    children: _buildTabs(state),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  void _initTabController(SpaceOrderState state) {
    final selected = state.tabsOrder.indexOf(state.defaultTab);
    final index = selected < 0 ? 0 : selected;
    _syncingTab = true;
    try {
      _renderedOrder = state.tabsOrder.toList();
      if (tabController == null) {
        tabController = TabController(length: state.tabsOrder.length, vsync: this, initialIndex: index);
        tabController!.addListener(_onTabChange);
      } else if (tabController!.index != index) {
        tabController!.index = index;
      }
      _lastIndex = index;
    } finally {
      _syncingTab = false;
    }
  }

  void _onTabChange() {
    if (!mounted || _syncingTab || tabController == null) return;
    final index = tabController!.index;
    if (_lastIndex == index || index < 0 || index >= _renderedOrder.length) return;
    _lastIndex = index;
    final bloc = context.read<SpaceOrderBloc>();
    final mappedIndex = bloc.state.tabsOrder.indexOf(_renderedOrder[index]);
    if (mappedIndex >= 0) bloc.add(SpaceOrderEvent.open(mappedIndex));
  }

  List<Widget> _buildTabs(SpaceOrderState state) {
    return state.tabsOrder.map((tab) => KeyedSubtree(key: ValueKey(tab), child: _buildTab(tab))).toList();
  }

  Widget _buildTab(MobileSpaceTabType tab) {
      switch (tab) {
        case MobileSpaceTabType.recent:
          return const MobileRecentSpace();
        case MobileSpaceTabType.spaces:
          final showAIFloatingButton =
              widget.userProfile.workspaceType == WorkspaceTypePB.ServerW;
          return Stack(
            children: [
              MobileHomeSpace(userProfile: widget.userProfile),
              if (showAIFloatingButton)
                PositionedDirectional(
                  end: 20,
                  bottom: MediaQuery.of(context).padding.bottom + 16,
                  child: FloatingAIEntryV2(),
                ),
            ],
          );
        case MobileSpaceTabType.favorites:
          return MobileFavoriteSpace(userProfile: widget.userProfile);
        case MobileSpaceTabType.shared:
          final workspaceId = context
              .read<UserWorkspaceBloc>()
              .state
              .currentWorkspace
              ?.workspaceId;
          if (workspaceId == null) {
            return const SizedBox.shrink();
          }
          return MSharedSection(
            workspaceId: workspaceId,
          );
      }
  }

  // quick create new page when clicking the add button in navigation bar
  Future<void> _createNewDocument() async {
    if (!mounted || _creating) return;
    final bloc = context.read<SpaceBloc>();
    if (!bloc.state.isInitialized) return;
    final space = bloc.state.currentSpace;
    if (space == null) {
      if (bloc.state.spaces.isEmpty) _createNewPage(ViewLayoutPB.Document);
      return;
    }
    _creating = true;
    try {
      final result = await showMobileBottomSheet<ViewLayoutPB>(
        context,
        showHeader: true, showCloseButton: true, showDragHandle: true,
        title: LocaleKeys.button_add.tr(),
        useRootNavigator: true,
        builder: (context) => AddNewPageWidgetBottomSheet(
          view: space, onAction: (layout) => Navigator.of(context).pop(layout),
        ),
      );
      if (!mounted || bloc.isClosed || result == null ||
          bloc.state.currentSpace?.id != space.id) return;
      _createNewPage(result);
    } finally {
      _creating = false;
    }
  }

  void _createNewAIChat() => _createNewPage(ViewLayoutPB.Chat);

  void _createNewPage(ViewLayoutPB layout) {
    if (!mounted) return;
    if (context.read<SpaceBloc>().state.currentSpace != null) {
      context.read<SpaceBloc>().add(
            SpaceEvent.createPage(
              name: '',
              layout: layout,
              openAfterCreate: true,
            ),
          );
    } else if (layout == ViewLayoutPB.Document) {
      // only support create document in section
      context.read<SidebarSectionsBloc>().add(
            SidebarSectionsEvent.createRootViewInSection(
              name: '',
              index: 0,
              viewSection: FolderSpaceType.public.toViewSectionPB,
            ),
          );
    }
  }

  void _leaveWorkspace() {
    final workspaceId =
        context.read<UserWorkspaceBloc>().state.currentWorkspace?.workspaceId;
    if (workspaceId == null) {
      return Log.error('Workspace ID is null');
    }
    context
        .read<UserWorkspaceBloc>()
        .add(UserWorkspaceEvent.leaveWorkspace(workspaceId: workspaceId));
  }
}
