import 'package:flutter/material.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;

import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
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
        if (state.pages == 1) return const SizedBox.shrink();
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
                              color: Theme.of(context).colorScheme.onSurfaceVariant),
                          ),
                        ),
                        Expanded(child: FlowyTab(
                          key: ValueKey('tab-${pm.plugin.id}'),
                          pageManager: pm,
                          isCurrent: identical(state.currentPageManager, pm),
                          isAllPinned: state.isAllPinned,
                          onTap: () => onIndexChanged(index),
                        )),
                      ]),
                    );
                  },
                ),
              ),
              IconButton(
                tooltip: 'notionUi.newTab'.tr(),
                icon: const Icon(Icons.add, size: 18),
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints.tightFor(width: 28, height: 28),
                onPressed: () => context.read<TabsBloc>().add(const TabsEvent.newBlankTab()),
              ),
              PopupMenuButton<int>(
                tooltip: 'notionUi.allTabs'.tr(),
                icon: const Icon(Icons.expand_more, size: 18),
                onSelected: onIndexChanged,
                itemBuilder: (_) => [
                  for (var i = 0; i < state.pages; i++)
                    CheckedPopupMenuItem<int>(
                      value: i,
                      checked: i == state.currentIndex,
                      child: Text(
                        state.pageManagers[i].plugin.widgetBuilder.viewName ??
                            'notionUi.untitledTab'.tr(),
                        maxLines: 1, overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
              ),
            ]),
          ),
        );
      },
    );
  }
}
