import 'dart:async';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/util.dart';
import 'package:appflowy/shared/markdown_to_document.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/command_palette/command_palette_bloc.dart';
import 'package:appflowy/workspace/application/favorite/favorite_bloc.dart';
import 'package:appflowy/workspace/application/home/home_setting_bloc.dart';
import 'package:appflowy/workspace/application/settings/appearance/appearance_cubit.dart';
import 'package:appflowy/workspace/application/sidebar/rename_view/rename_view_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/space/space_bloc.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/palette_command_list.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/quick_capture_dialog.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/recent_views_list.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/search_field.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/search_results_list.dart';
import 'package:appflowy/workspace/presentation/home/hotkeys.dart';
import 'package:appflowy/workspace/presentation/home/menu/menu_shared_state.dart';
import 'package:appflowy/workspace/presentation/home/shortcut_reference.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pbenum.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:universal_platform/universal_platform.dart';


class CommandPalette extends InheritedWidget {
  CommandPalette({
    super.key,
    required Widget? child,
    required this.notifier,
  }) : super(
          child: _CommandPaletteController(notifier: notifier, child: child),
        );

  final ValueNotifier<CommandPaletteNotifierValue> notifier;

  static CommandPalette of(BuildContext context) {
    final CommandPalette? result =
        context.dependOnInheritedWidgetOfExactType<CommandPalette>();

    assert(result != null, "CommandPalette could not be found");

    return result!;
  }

  static CommandPalette? maybeOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<CommandPalette>();

  void toggle({
    UserWorkspaceBloc? workspaceBloc,
    SpaceBloc? spaceBloc,
  }) {
    final value = notifier.value;
    notifier.value = notifier.value.copyWith(
      isOpen: !value.isOpen,
      userWorkspaceBloc: workspaceBloc,
      spaceBloc: spaceBloc,
    );
  }

  void updateBlocs({
    UserWorkspaceBloc? workspaceBloc,
    SpaceBloc? spaceBloc,
    HomeSettingBloc? homeSettings,
    FavoriteBloc? favoriteBloc,
  }) {
    final old = notifier.value;
    notifier.value = CommandPaletteNotifierValue(
      isOpen: false,
      userWorkspaceBloc: workspaceBloc,
      spaceBloc: spaceBloc,
      homeSettings: homeSettings ?? old.homeSettings,
      favoriteBloc: favoriteBloc ?? old.favoriteBloc,
    );
  }

  @override
  bool updateShouldNotify(covariant InheritedWidget oldWidget) => false;
}

class _ToggleCommandPaletteIntent extends Intent {
  const _ToggleCommandPaletteIntent();
}

class _CommandPaletteController extends StatefulWidget {
  const _CommandPaletteController({
    required this.child,
    required this.notifier,
  });

  final Widget? child;
  final ValueNotifier<CommandPaletteNotifierValue> notifier;

  @override
  State<_CommandPaletteController> createState() =>
      _CommandPaletteControllerState();
}

class _CommandPaletteControllerState extends State<_CommandPaletteController> {
  late ValueNotifier<CommandPaletteNotifierValue> _toggleNotifier =
      widget.notifier;
  bool _isOpen = false;
  int _overlayGeneration = 0;

  @override
  void initState() {
    super.initState();
    _toggleNotifier.addListener(_onToggle);
  }

  @override
  void dispose() {
    _toggleNotifier.removeListener(_onToggle);
    super.dispose();
  }

  @override
  void didUpdateWidget(_CommandPaletteController oldWidget) {
    if (oldWidget.notifier != widget.notifier) {
      oldWidget.notifier.removeListener(_onToggle);
      _toggleNotifier = widget.notifier;
      _toggleNotifier.addListener(_onToggle);
    }
    super.didUpdateWidget(oldWidget);
  }

  void _onToggle() {
    if (_toggleNotifier.value.isOpen && !_isOpen) {
      _isOpen = true;
      final generation = ++_overlayGeneration;
      final homeSettings = _toggleNotifier.value.homeSettings;
      final favoriteBloc = _toggleNotifier.value.favoriteBloc;
      final appearance = context.read<AppearanceSettingsCubit>();
      final workspaceBloc = _toggleNotifier.value.userWorkspaceBloc;
      final spaceBloc = _toggleNotifier.value.spaceBloc;
      final commandBloc = context.read<CommandPaletteBloc>();
      Log.info(
        'CommandPalette onToggle: workspaceType ${workspaceBloc?.state.userProfile.workspaceType}',
      );
      commandBloc.add(const CommandPaletteEvent.clearSearch());
      commandBloc.add(const CommandPaletteEvent.refreshCachedViews());
      FlowyOverlay.show(
        context: context,
        builder: (_) => MultiBlocProvider(
          providers: [
            BlocProvider.value(value: commandBloc),
            if (workspaceBloc != null && !workspaceBloc.isClosed) BlocProvider.value(value: workspaceBloc),
            if (spaceBloc != null && !spaceBloc.isClosed) BlocProvider.value(value: spaceBloc),
            if (homeSettings != null && !homeSettings.isClosed) BlocProvider.value(value: homeSettings),
            if (favoriteBloc != null && !favoriteBloc.isClosed) BlocProvider.value(value: favoriteBloc),
            BlocProvider.value(value: appearance),
          ],
          child: CommandPaletteModal(shortcutBuilder: _buildShortcut),
        ),
      ).then((_) {
        if (!mounted || generation != _overlayGeneration) return;
        _isOpen = false;
        if (!commandBloc.isClosed) commandBloc.add(const CommandPaletteEvent.clearSearch());
        _toggleNotifier.value = _toggleNotifier.value.copyWith(isOpen: false);
      });
    } else if (!_toggleNotifier.value.isOpen && _isOpen) {
      _isOpen = false;
      FlowyOverlay.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) =>
      _buildShortcut(widget.child ?? const SizedBox.shrink());

  Widget _buildShortcut(Widget child) => FocusableActionDetector(
        actions: {
          _ToggleCommandPaletteIntent:
              CallbackAction<_ToggleCommandPaletteIntent>(
            onInvoke: (intent) => _toggleNotifier.value = _toggleNotifier.value
                .copyWith(isOpen: !_toggleNotifier.value.isOpen),
          ),
        },
        shortcuts: {
          LogicalKeySet(
            UniversalPlatform.isMacOS
                ? LogicalKeyboardKey.meta
                : LogicalKeyboardKey.control,
            LogicalKeyboardKey.keyP,
          ): const _ToggleCommandPaletteIntent(),
          // Ctrl/Cmd+K is also a Notion search shortcut. Keep block link
          // shortcuts in the editor by letting a closer handler win.
          LogicalKeySet(
            UniversalPlatform.isMacOS ? LogicalKeyboardKey.meta : LogicalKeyboardKey.control,
            LogicalKeyboardKey.keyK,
          ): const _ToggleCommandPaletteIntent(),
        },
        child: child,
      );
}

class CommandPaletteModal extends StatefulWidget {
  const CommandPaletteModal({super.key, required this.shortcutBuilder});

  final Widget Function(Widget) shortcutBuilder;

  @override
  State<CommandPaletteModal> createState() => _CommandPaletteModalState();
}

class _CommandPaletteModalState extends State<CommandPaletteModal> {
  final _commandsKey = GlobalKey<PaletteCommandListState>();
  final _resultsKey = GlobalKey<SearchResultListWidgetState>();

  @override
  Widget build(BuildContext context) {
    final workspaceState = context.read<UserWorkspaceBloc?>()?.state;
    return BlocListener<CommandPaletteBloc, CommandPaletteState>(
      listener: (_, state) {
        if (state.askAI && context.mounted) {
          if (Navigator.canPop(context)) FlowyOverlay.pop(context);
          final currentWorkspace = workspaceState?.workspaces;
          final spaceBloc = context.read<SpaceBloc?>();
          if (currentWorkspace != null && spaceBloc != null) {
            spaceBloc.add(
              SpaceEvent.createPage(
                name: '',
                layout: ViewLayoutPB.Chat,
                index: 0,
                openAfterCreate: true,
              ),
            );
          }
        }
      },
      child: BlocBuilder<CommandPaletteBloc, CommandPaletteState>(
        builder: (context, state) {
          final noQuery = state.query?.isEmpty ?? true, hasQuery = !noQuery;
          final commandMode = state.query?.startsWith('>') ?? false;
          final searching = state.searching;
          final window = MediaQuery.sizeOf(context);
          final width = (window.width - 32).clamp(0.0, 960.0).toDouble();
          final height = (window.height - 96).clamp(0.0, 600.0).toDouble();
          return FlowyDialog(
            backgroundColor: Theme.of(context).colorScheme.surface,
            alignment: Alignment.topCenter,
            insetPadding: const EdgeInsets.fromLTRB(16, 48, 16, 24),
            width: width,
            height: height,
            constraints: BoxConstraints(maxWidth: width, maxHeight: height),
            expandHeight: false,
            child: widget.shortcutBuilder(
              // Change mainAxisSize to max so Expanded works correctly.
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
                child: Column(
                  children: [
                    SearchField(query: state.query, isLoading: searching,
                      onPaletteKey: (key, text) {
                        final query = text.trim();
                        final enter = key == LogicalKeyboardKey.enter || key == LogicalKeyboardKey.numpadEnter;
                        final arrow = key == LogicalKeyboardKey.arrowUp || key == LogicalKeyboardKey.arrowDown;
                        if (query.isEmpty) return false;
                        if (query != context.read<CommandPaletteBloc>().state.query || query != state.query) {
                          return enter || arrow;
                        }
                        if (query.startsWith('>')) return _commandsKey.currentState?.handleKey(key) ?? (enter || arrow);
                        if (enter) {
                          _resultsKey.currentState?.openSelected();
                          return true;
                        }
                        return false;
                      },),
                    if (noQuery)
                      Padding(
                        padding: const EdgeInsetsDirectional.only(start: 8, end: 8, bottom: 8),
                        child: Row(children: [
                          Expanded(child: Text('notionUi.commandHint'.tr(),
                            style: Theme.of(context).textTheme.bodySmall,),),
                          TextButton.icon(icon: const Icon(Icons.terminal, size: 16),
                            label: Text('notionUi.commandActions'.tr()),
                            onPressed: () => context.read<CommandPaletteBloc>().add(
                              const CommandPaletteEvent.searchChanged(search: '>'),),),
                        ],),
                      ),
                    if (commandMode)
                      Expanded(child: _PaletteCommands(listKey: _commandsKey,
                        query: state.query!.substring(1).trim(),),),
                    if (noQuery)
                      Flexible(
                        child: RecentViewsList(
                          onSelected: () => FlowyOverlay.pop(context),
                        ),
                      ),
                    if (!commandMode && hasQuery)
                      Flexible(
                        child: SearchResultList(
                          key: _resultsKey,
                          cachedViews: state.cachedViews,
                          resultItems:
                              state.combinedResponseItems.values.toList(),
                          resultSummaries: state.resultSummaries,
                        ),
                      ),
                    const Divider(height: 1),
                    const ShortcutFooter(),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _PaletteCommands extends StatelessWidget {
  const _PaletteCommands({required this.query, required this.listKey});
  final String query;
  final GlobalKey<PaletteCommandListState> listKey;

  @override
  Widget build(BuildContext context) {
    final tabs = getIt<TabsBloc>();
    final home = context.read<HomeSettingBloc?>();
    final appearance = context.read<AppearanceSettingsCubit?>();
    final favoriteBloc = context.watch<FavoriteBloc?>();
    final spaceBloc = context.read<SpaceBloc?>();
    final workspace = context.watch<UserWorkspaceBloc?>()?.state.currentWorkspace;
    final mod = UniversalPlatform.isMacOS ? '⌘' : 'Ctrl';
    return BlocBuilder<TabsBloc, TabsState>(
      bloc: tabs,
      builder: (context, state) => AnimatedBuilder(
        animation: Listenable.merge([tabs.navigationHistory, tabs.closedTabs]),
        builder: (context, _) {
          final current = state.currentPageManager;
          final notifier = current.plugin.notifier;
          final view = notifier is ViewPluginNotifier ? notifier.view : null;
          final hasPage = view != null && !view.isSpace;
          final favorites = favoriteBloc?.state;
          final isFavorite = view != null && (favorites?.views.any((entry) => entry.item.id == view.id) ?? false);
          final canUseWorkspace = workspace != null && !tabs.isRestoringSession;
          final canQuickCapture = canUseWorkspace &&
              spaceBloc != null &&
              !spaceBloc.isClosed &&
              spaceBloc.state.currentSpace != null;
          PaletteCommand command(String id, String label, IconData icon,
            List<String> aliases, VoidCallback action, {bool enabled = true, String? shortcut,}) =>
              PaletteCommand(id: id, label: label.tr(), icon: icon, aliases: aliases,
                enabled: enabled, action: action, shortcut: shortcut,);
          final commands = [
            command('quickCapture', 'notionUi.quickCapture', Icons.bolt_outlined,
              ['quick capture', 'quick note', 'capture note', 'یادداشت سریع', 'ثبت سریع'],
              () => _openQuickCapture(context, tabs, spaceBloc),
              enabled: canQuickCapture,),
            command('newPage', 'notionUi.newPage', Icons.add, ['new page', 'create page', 'ساخت صفحه'],
              () => createNewPageNotifier.value++, enabled: canUseWorkspace, shortcut: '$mod + N',),
            command('back', 'notionUi.historyBack', Icons.undo, ['back', 'previous page', 'بازگشت'],
              () => tabs.add(const TabsEvent.navigateHistory(-1)),
              enabled: tabs.navigationHistory.canBack, shortcut: '$mod + [',),
            command('forward', 'notionUi.historyForward', Icons.redo, ['forward', 'next page', 'جلو'],
              () => tabs.add(const TabsEvent.navigateHistory(1)),
              enabled: tabs.navigationHistory.canForward, shortcut: '$mod + ]',),
            command('newTab', 'notionUi.newTab', Icons.tab, ['new tab', 'افزودن تب'],
              () => tabs.add(const TabsEvent.newBlankTab()), shortcut: '$mod + T',),
            command('closeTab', 'notionUi.closeTab', Icons.close, ['close tab', 'بستن زبانه'],
              () => tabs.add(const TabsEvent.closeCurrentTab()),
              enabled: !current.isPinned && (state.pages > 1 || hasPage), shortcut: '$mod + W',),
            command('reopenTab', 'notionUi.reopenTab', Icons.restore, ['reopen tab', 'restore tab', 'بازیابی تب'],
              () => tabs.add(const TabsEvent.reopenClosedTab()),
              enabled: tabs.closedTabs.last != null, shortcut: '$mod + Shift + T',),
            command('previousTab', 'notionUi.shortcutTabPrevious', Icons.arrow_back, ['previous tab', 'تب قبلی'],
              () => tabs.add(TabsEvent.selectTab(tabs.state.currentIndex - 1)),
              enabled: state.currentIndex > 0, shortcut: '$mod + Page Up',),
            command('nextTab', 'notionUi.shortcutTabNext', Icons.arrow_forward, ['next tab', 'تب بعدی'],
              () => tabs.add(TabsEvent.selectTab(tabs.state.currentIndex + 1)),
              enabled: state.currentIndex < state.pages - 1, shortcut: '$mod + Page Down',),
            command('pin', current.isPinned ? 'tabMenu.unpinTab' : 'tabMenu.pinTab', Icons.push_pin_outlined,
              current.isPinned ? ['unpin tab', 'برداشتن سنجاق'] : ['pin tab', 'سنجاق تب'],
              () => tabs.add(TabsEvent.togglePin(current.plugin.id)), enabled: hasPage,),
            command('closeOthers', 'tabMenu.closeOthers', Icons.tab_unselected, ['close other tabs', 'بستن سایر تب ها'],
              () => tabs.add(TabsEvent.closeOtherTabs(current.plugin.id)),
              enabled: state.pageManagers.any((manager) => !identical(manager, current) && !manager.isPinned),),
            command('favorite', isFavorite ? 'tabMenu.unfavorite' : 'tabMenu.favorite',
              isFavorite ? Icons.star : Icons.star_border, ['favorite', 'unfavorite', 'bookmark', 'علاقه مندی'],
              () { if (view != null && favoriteBloc != null && !favoriteBloc.isClosed) {
                favoriteBloc.add(FavoriteEvent.toggle(view));
              } }, enabled: hasPage && canUseWorkspace && favorites?.isLoading == false,),
            command('rename', 'notionUi.shortcutRename', Icons.edit_outlined, ['rename page', 'نام صفحه'],
              () => getIt<RenameViewBloc>().add(const RenameViewEvent.open()),
              enabled: hasPage && view.isLocked == false, shortcut: 'F2',),
            command('sidebar', 'notionUi.shortcutSidebar', Icons.view_sidebar_outlined, ['sidebar', 'toggle sidebar', 'نوار کناری'],
              () { if (home != null && !home.isClosed) home.collapseMenu(); },
              enabled: home != null && !home.isClosed, shortcut: '$mod + \\',),
            command('theme', 'notionUi.shortcutTheme', Icons.dark_mode_outlined, ['theme', 'dark mode', 'light mode', 'پوسته', 'دارک مود'],
              () { if (appearance != null && !appearance.isClosed) appearance.toggleThemeMode(); },
              enabled: appearance != null && !appearance.isClosed, shortcut: '$mod + Shift + L',),
            command('notifications', 'notionUi.commandNotifications', Icons.notifications_outlined, ['notifications', 'inbox', 'اعلان'],
              () { if (home != null && !home.isClosed) home.add(const HomeSettingEvent.collapseNotificationPanel()); },
              enabled: home != null && !home.isClosed,),
            command('nextSpace', 'notionUi.commandNextSpace', Icons.workspaces_outline, ['next space', 'switch space', 'فضای بعدی'],
              () => switchToTheNextSpace.value++, enabled: canUseWorkspace, shortcut: '$mod + O',),
            command('trash', 'trash.text', Icons.delete_outline, ['trash', 'deleted pages', 'زباله دان'], () {
              getIt<MenuSharedState>().latestOpenView = null;
              tabs.add(TabsEvent.openPlugin(plugin: makePlugin(pluginType: PluginType.trash)));
            }, enabled: canUseWorkspace,),
          ];
          return PaletteCommandList(key: listKey, query: query, commands: commands,
            onRun: (command) {
              FlowyOverlay.pop(context);
              command.action();
            },);
        },
      ),
    );
  }

  void _openQuickCapture(
    BuildContext context,
    TabsBloc tabs,
    SpaceBloc? spaceBloc,
  ) {
    unawaited(
      showDialog<void>(
        context: context,
        useRootNavigator: true,
        builder: (_) => QuickCaptureDialog(
          onSave: (title, content) async {
            if (spaceBloc == null || spaceBloc.isClosed) {
              throw StateError('Workspace is no longer available.');
            }
            final space = spaceBloc.state.currentSpace;
            if (space == null) {
              throw StateError('Workspace is no longer available.');
            }
            final documentData = DocumentDataPBFromTo.fromDocument(
              customMarkdownToDocument(content),
            );
            if (documentData == null) {
              throw StateError('Could not create note content.');
            }
            final result = await ViewBackendService.createView(
              parentViewId: space.id,
              name: title,
              layoutType: ViewLayoutPB.Document,
              initialDataBytes: documentData.writeToBuffer(),
            );
            final view = result.fold((view) => view, (_) => null);
            if (view == null) throw StateError('Could not save quick capture.');
            if (!tabs.isClosed) {
              tabs.add(TabsEvent.openPlugin(plugin: view.plugin(), view: view));
            }
          },
        ),
      ),
    );
  }
}

/// Updated _NoResultsHint now centers its content.
class NoSearchResultsHint extends StatelessWidget {
  const NoSearchResultsHint({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context),
        textColor = theme.textColorScheme.secondary;
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          FlowySvg(
            FlowySvgs.m_home_search_icon_m,
            color: theme.iconColorScheme.secondary,
            size: Size.square(24),
          ),
          const VSpace(8),
          Text(
            LocaleKeys.search_noResultForSearching.tr(),
            style: theme.textStyle.body.enhanced(color: textColor),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          const VSpace(4),
          RichText(
            textAlign: TextAlign.center,
            text: TextSpan(
              text: LocaleKeys.search_noResultForSearchingHintWithoutTrash.tr(),
              style: theme.textStyle.caption.standard(color: textColor),
              children: [
                TextSpan(
                  text: LocaleKeys.trash_text.tr(),
                  style: theme.textStyle.caption.underline(color: textColor),
                  recognizer: TapGestureRecognizer()
                    ..onTap = () {
                      FlowyOverlay.pop(context);
                      getIt<MenuSharedState>().latestOpenView = null;
                      getIt<TabsBloc>().add(
                        TabsEvent.openPlugin(
                          plugin: makePlugin(pluginType: PluginType.trash),
                        ),
                      );
                    },
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class CommandPaletteNotifierValue {
  CommandPaletteNotifierValue({
    this.isOpen = false,
    this.userWorkspaceBloc,
    this.spaceBloc,
    this.homeSettings,
    this.favoriteBloc,
  });

  final bool isOpen;
  final UserWorkspaceBloc? userWorkspaceBloc;
  final SpaceBloc? spaceBloc;
  final HomeSettingBloc? homeSettings;
  final FavoriteBloc? favoriteBloc;

  CommandPaletteNotifierValue copyWith({
    bool? isOpen,
    UserWorkspaceBloc? userWorkspaceBloc,
    SpaceBloc? spaceBloc,
  }) {
    return CommandPaletteNotifierValue(
      isOpen: isOpen ?? this.isOpen,
      userWorkspaceBloc: userWorkspaceBloc ?? this.userWorkspaceBloc,
      spaceBloc: spaceBloc ?? this.spaceBloc,
      homeSettings: homeSettings,
      favoriteBloc: favoriteBloc,
    );
  }
}
