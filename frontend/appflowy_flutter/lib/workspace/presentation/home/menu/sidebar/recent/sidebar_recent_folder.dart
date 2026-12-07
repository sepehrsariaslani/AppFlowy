import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/recent/recent_views_bloc.dart';
import 'package:appflowy/workspace/application/recent/recent_sidebar_filter.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/presentation/command_palette/navigation_bloc_extension.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/search_icon.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy/workspace/presentation/home/menu/menu_shared_state.dart';
import 'package:appflowy/workspace/presentation/home/menu/view/page_tree_navigation.dart';
import 'package:appflowy/workspace/presentation/home/menu/sidebar/archive/sidebar_archive.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

/// The desktop sidebar uses the same workspace history as the command palette.
class SidebarRecentFolder extends StatelessWidget {
  const SidebarRecentFolder({super.key});

  @override
  Widget build(BuildContext context) {
    final workspaceId = context.watch<UserWorkspaceBloc>().state.currentWorkspace?.workspaceId;
    if (workspaceId == null) return const SizedBox.shrink();
    return BlocProvider(
      key: ValueKey(workspaceId),
      create: (_) => RecentViewsBloc()..add(const RecentViewsEvent.initial()),
      child: _RecentContents(workspaceId: workspaceId),
    );
  }
}

class _RecentContents extends StatefulWidget {
  const _RecentContents({required this.workspaceId});
  final String workspaceId;

  @override
  State<_RecentContents> createState() => _RecentContentsState();
}

class _RecentContentsState extends State<_RecentContents> {
  bool _expanded = true;
  bool _showAll = false;
  bool _searching = false;
  final _searchController = TextEditingController();
  final _searchFocus = FocusNode();
  String _query = '';

  @override
  void dispose() {
    _searchController.dispose();
    _searchFocus.dispose();
    super.dispose();
  }

  void _toggleSearch() {
    setState(() {
      _searching = !_searching;
      if (_searching) {
        _expanded = true;
        _changed = true;
      } else {
        _query = '';
        _searchController.clear();
      }
    });
    if (_searching) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _searching && _expanded) _searchFocus.requestFocus();
      });
    }
  }
  static const _previewCount = 8;
  bool _changed = false;
  String get _preference => 'notion.recentExpanded.${widget.workspaceId}';

  @override
  void initState() {
    super.initState();
    _restore();
  }

  Future<void> _restore() async {
    try {
      final value = await getIt<KeyValueStorage>().get(_preference);
      if (mounted && !_changed && value != null) {
        setState(() => _expanded = value != 'false');
      }
    } catch (error) {
      Log.error(error);
    }
  }

  Future<void> _toggle() async {
    _changed = true;
    setState(() => _expanded = !_expanded);
    try {
      await getIt<KeyValueStorage>().set(_preference, _expanded.toString());
    } catch (error) {
      Log.error(error);
    }
  }

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<RecentViewsBloc, RecentViewsState>(
      builder: (context, state) {
        final archive = PageArchiveScope.of(context);
        final seen = <String>{};
        final views = state.views.map((e) => e.item)
            .where((view) => seen.add(view.id) && archive?.hides(view) != true).toList();
        if (views.isEmpty) return const SizedBox.shrink();
        final colors = Theme.of(context).colorScheme;
        final matching = RecentSidebarFilter.matching(views, _query, (view) => view.nameOrDefault);
        final filtering = RecentSidebarFilter.hasQuery(_query);
        final shown = _showAll || filtering ? matching : matching.take(_previewCount);
        return Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              children: [
                Expanded(
                  child: Semantics(
                    expanded: _expanded,
                    button: true,
                    child: TextButton(
                      style: TextButton.styleFrom(
                        foregroundColor: colors.onSurfaceVariant,
                        padding: const EdgeInsetsDirectional.only(start: 6, end: 4),
                        alignment: AlignmentDirectional.centerStart,
                        minimumSize: const Size(0, 30),
                      ),
                      onPressed: _toggle,
                      child: Row(children: [
                        Icon(_expanded ? Icons.keyboard_arrow_down :
                            Directionality.of(context) == TextDirection.rtl
                                ? Icons.keyboard_arrow_left : Icons.keyboard_arrow_right,
                            size: 16,),
                        const SizedBox(width: 4),
                        Flexible(child: Text(LocaleKeys.sideBar_recent.tr(),
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500),),),
                      ],),
                    ),
                  ),
                ),
                SizedBox(
                  width: 28,
                  height: 28,
                  child: IconButton(
                    tooltip: archiveText(context, 'Search recent pages', 'جست‌وجوی صفحات اخیر'),
                    padding: EdgeInsets.zero,
                    icon: Icon(_searching ? Icons.close : Icons.search, size: 16),
                    onPressed: _toggleSearch,
                  ),
                ),
                SizedBox(width: 28, height: 28, child: PopupMenuButton<bool>(
                  tooltip: LocaleKeys.button_clear.tr(),
                  icon: const Icon(Icons.more_horiz, size: 18),
                  padding: EdgeInsets.zero,
                  onSelected: (_) => context.read<RecentViewsBloc>().add(
                    RecentViewsEvent.removeRecentViews(views.map((v) => v.id).toList()),
                  ),
                  itemBuilder: (_) => [
                    PopupMenuItem(value: true, child: Text(LocaleKeys.button_clear.tr())),
                  ],
                ),),
              ],
            ),
            if (_expanded) ...[
              if (_searching)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                  child: TextField(
                    controller: _searchController,
                    focusNode: _searchFocus,
                    onChanged: (value) => setState(() => _query = value),
                    decoration: InputDecoration(
                      isDense: true,
                      hintText: archiveText(context, 'Search recent pages', 'جست‌وجوی صفحات اخیر'),
                      suffixIcon: _query.isEmpty ? null : IconButton(
                        tooltip: LocaleKeys.button_clear.tr(),
                        icon: const Icon(Icons.clear, size: 16),
                        onPressed: () {
                          _searchController.clear();
                          setState(() => _query = '');
                          _searchFocus.requestFocus();
                        },
                      ),
                    ),
                    style: const TextStyle(fontSize: 13),
                  ),
                ),
              if (filtering && matching.isEmpty)
                Padding(
                  padding: const EdgeInsets.all(8),
                  child: Text(archiveText(context, 'No results', 'نتیجه‌ای یافت نشد'),
                    style: TextStyle(fontSize: 12, color: colors.onSurfaceVariant),),
                ),
              for (final view in shown)
                _RecentRow(key: ValueKey(view.id), view: view),
              if (!filtering && matching.length > _previewCount)
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton(
                    onPressed: () => setState(() => _showAll = !_showAll),
                    child: Text(_showAll
                        ? archiveText(context, 'Show less', 'نمایش کمتر')
                        : LocaleKeys.button_more.tr(),),
                  ),
                ),
            ],
            const SizedBox(height: 8),
          ],
        );
      },
    );
  }
}

class _RecentRow extends StatefulWidget {
  const _RecentRow({super.key, required this.view});
  final ViewPB view;

  @override
  State<_RecentRow> createState() => _RecentRowState();
}

class _RecentRowState extends State<_RecentRow> {
  final _focus = FocusNode(debugLabel: PageTreeNavigation.rowLabel);
  final _menu = GlobalKey<PopupMenuButtonState<String>>();
  bool _focused = false;
  bool _hovered = false;

  @override
  void dispose() {
    _focus.dispose();
    super.dispose();
  }

  void _open() {
    final keyboard = HardwareKeyboard.instance;
    if (keyboard.isControlPressed || keyboard.isMetaPressed) {
      context.read<TabsBloc>().openTab(widget.view);
    } else {
      widget.view.id.navigateTo();
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return ValueListenableBuilder(
      valueListenable: getIt<MenuSharedState>().notifier,
      builder: (context, current, _) {
        final selected = current?.id == widget.view.id;
        return Semantics(
          selected: selected,
          button: true,
          child: Focus(
            focusNode: _focus,
            onFocusChange: (value) => setState(() => _focused = value),
            onKeyEvent: (_, event) {
              if (!_focus.hasPrimaryFocus || event is! KeyDownEvent) return KeyEventResult.ignored;
              final key = event.logicalKey;
              if (PageTreeNavigation.move(_focus, key)) return KeyEventResult.handled;
              if (key == LogicalKeyboardKey.enter || key == LogicalKeyboardKey.space) {
                _open();
                return KeyEventResult.handled;
              }
              if (key == LogicalKeyboardKey.contextMenu ||
                  (key == LogicalKeyboardKey.f10 && HardwareKeyboard.instance.isShiftPressed)) {
                _menu.currentState?.showButtonMenu();
                return KeyEventResult.handled;
              }
              return KeyEventResult.ignored;
            },
            child: MouseRegion(
              onEnter: (_) => setState(() => _hovered = true),
              onExit: (_) => setState(() => _hovered = false),
              child: DecoratedBox(
                decoration: BoxDecoration(
                  color: selected || _hovered ? Theme.of(context).hoverColor : Colors.transparent,
                  borderRadius: BorderRadius.circular(4),
                  border: Border.all(color: _focused ? colors.primary : Colors.transparent),
                ),
                child: Row(children: [
                  Expanded(
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () { _focus.requestFocus(); _open(); },
                      onSecondaryTapUp: (_) => _menu.currentState?.showButtonMenu(),
                      onTertiaryTapDown: (_) => context.read<TabsBloc>().openTab(widget.view),
                      child: Padding(
                        padding: const EdgeInsetsDirectional.only(start: 8, top: 5, bottom: 5),
                        child: Row(children: [
                          SizedBox.square(dimension: 16, child: Center(child: widget.view.buildIcon(context))),
                          const SizedBox(width: 6),
                          Expanded(child: Text(widget.view.nameOrDefault,
                            maxLines: 1, overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 13,
                              fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                              color: selected ? colors.onSurface : colors.onSurfaceVariant,),),),
                        ],),
                      ),
                    ),
                  ),
                  SizedBox(width: 28, height: 28, child: PopupMenuButton<String>(
                    key: _menu,
                    tooltip: LocaleKeys.menuAppHeader_moreButtonToolTip.tr(),
                    padding: EdgeInsets.zero,
                    icon: Icon(Icons.more_horiz, size: 16,
                      color: selected || _hovered || _focused
                          ? colors.onSurfaceVariant : colors.onSurfaceVariant.withValues(alpha: .5),),
                    onSelected: (action) {
                      if (action == 'tab') {
                        context.read<TabsBloc>().openTab(widget.view);
                      } else if (action == 'remove') {
                        context.read<RecentViewsBloc>().add(
                          RecentViewsEvent.removeRecentViews([widget.view.id]),);
                      }
                    },
                    itemBuilder: (_) => [
                      PopupMenuItem(value: 'tab', child: Text(LocaleKeys.disclosureAction_openNewTab.tr())),
                      PopupMenuItem(value: 'remove', child: Text(LocaleKeys.button_clear.tr())),
                    ],
                  ),),
                ],),
              ),
            ),
          ),
        );
      },
    );
  }
}
