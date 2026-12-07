import 'package:flutter/material.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;

import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/presentation/command_palette/command_palette.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/workspace/presentation/home/home_sizes.dart';
import 'package:appflowy/workspace/presentation/home/tabs/flowy_tab.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class TabsManager extends StatelessWidget {
  const TabsManager({super.key, required this.onIndexChanged});

  final void Function(int) onIndexChanged;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<TabsBloc, TabsState>(
      builder: (context, state) {
        return SizedBox(
          height: HomeSizes.tabBarHeight,
          child: ColoredBox(
            color: Theme.of(context).colorScheme.surfaceContainerHighest,
            child: Row(children: [
              Expanded(
                child: ReorderableListView.builder(
                  scrollDirection: Axis.horizontal,
                  buildDefaultDragHandles: false,
                  itemCount: state.pages,
                  onReorder: (oldIndex, newIndex) => context.read<TabsBloc>()
                      .add(TabsEvent.moveTab(oldIndex, newIndex)),
                  itemBuilder: (context, index) {
                    final pm = state.pageManagers[index];
                    return SizedBox(
                      key: ObjectKey(pm),
                      width: pm.isPinned ? 70 : HomeSizes.tabBarWidth,
                      child: Row(children: [
                        ReorderableDragStartListener(
                          index: index,
                          child: Tooltip(
                            message: 'notionUi.dragTab'.tr(),
                            child: Icon(Icons.drag_indicator, size: 16,
                              color: Theme.of(context).colorScheme.onSurfaceVariant,),
                          ),
                        ),
                        Expanded(child: FlowyTab(
                          key: ValueKey('tab-${pm.plugin.id}'),
                          pageManager: pm,
                          isCurrent: identical(state.currentPageManager, pm),
                          isAllPinned: state.isAllPinned,
                          onTap: () {
                            final current = context.read<TabsBloc>().state;
                            final actualIndex = current.pageManagers.indexOf(pm);
                            if (actualIndex >= 0) onIndexChanged(actualIndex);
                          },
                        ),),
                      ],),
                    );
                  },
                ),
              ),
              IconButton(
                tooltip: 'notionUi.newTab'.tr(),
                icon: const Icon(Icons.add, size: 18),
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints.tightFor(width: 28, height: 28),
                onPressed: () {
                  context.read<TabsBloc>().add(const TabsEvent.newBlankTab());
                  final palette = CommandPalette.maybeOf(context);
                  if (palette != null && !palette.notifier.value.isOpen) {
                    palette.toggle(workspaceBloc: context.read<UserWorkspaceBloc?>());
                  }
                },
              ),
              PopupMenuButton<String>(
                tooltip: 'notionUi.allTabs'.tr(),
                icon: const Icon(Icons.expand_more, size: 18),
                onSelected: (id) {
                  final current = context.read<TabsBloc>().state;
                  final index = current.pageManagers.indexWhere((pm) => pm.plugin.id == id);
                  if (index >= 0) onIndexChanged(index);
                },
                itemBuilder: (_) => [
                  for (var i = 0; i < state.pages; i++)
                    CheckedPopupMenuItem<String>(
                      value: state.pageManagers[i].plugin.id,
                      checked: i == state.currentIndex,
                      child: Text(
                        state.pageManagers[i].plugin.widgetBuilder.viewName ??
                            'notionUi.untitledTab'.tr(),
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
              ),
            ],),
          ),
        );
      },
    );
  }
}
