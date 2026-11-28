import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/command_palette/command_palette_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/space/space_bloc.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/recent_views_list.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/search_field.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/search_results_list.dart';
import 'package:appflowy/workspace/presentation/home/menu/menu_shared_state.dart';
import 'package:appflowy/workspace/presentation/home/hotkeys.dart';
import 'package:appflowy/workspace/presentation/home/shortcut_reference.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pbenum.dart';
import 'package:appflowy_backend/protobuf/flowy-user/workspace.pbenum.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:universal_platform/universal_platform.dart';

import 'widgets/search_ask_ai_entrance.dart';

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
  }) {
    notifier.value = notifier.value.copyWith(
      userWorkspaceBloc: workspaceBloc,
      spaceBloc: spaceBloc,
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
      final workspaceBloc = _toggleNotifier.value.userWorkspaceBloc;
      final spaceBloc = _toggleNotifier.value.spaceBloc;
      final commandBloc = context.read<CommandPaletteBloc>();
      Log.info(
        'CommandPalette onToggle: workspaceType ${workspaceBloc?.state.userProfile.workspaceType}',
      );
      commandBloc.add(CommandPaletteEvent.refreshCachedViews());
      FlowyOverlay.show(
        context: context,
        builder: (_) => MultiBlocProvider(
          providers: [
            BlocProvider.value(value: commandBloc),
            if (workspaceBloc != null) BlocProvider.value(value: workspaceBloc),
            if (spaceBloc != null) BlocProvider.value(value: spaceBloc),
          ],
          child: CommandPaletteModal(shortcutBuilder: _buildShortcut),
        ),
      ).then((_) {
        if (!mounted) return;
        _isOpen = false;
        _toggleNotifier.value = _toggleNotifier.value.copyWith(isOpen: false);
      });
    } else if (!_toggleNotifier.value.isOpen && _isOpen) {
      FlowyOverlay.pop(context);
      _isOpen = false;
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

class CommandPaletteModal extends StatelessWidget {
  const CommandPaletteModal({super.key, required this.shortcutBuilder});

  final Widget Function(Widget) shortcutBuilder;

  @override
  Widget build(BuildContext context) {
    final workspaceState = context.read<UserWorkspaceBloc?>()?.state;
    final showAskingAI =
        workspaceState?.userProfile.workspaceType == WorkspaceTypePB.ServerW;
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
          final hasResult = state.combinedResponseItems.isNotEmpty,
              searching = state.searching;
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
            child: shortcutBuilder(
              // Change mainAxisSize to max so Expanded works correctly.
              Padding(
                padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
                child: Column(
                  children: [
                    SearchField(query: state.query, isLoading: searching),
                    if (noQuery)
                      Padding(
                        padding: const EdgeInsetsDirectional.only(start: 8, end: 8, bottom: 8),
                        child: Align(alignment: AlignmentDirectional.centerStart,
                          child: Text('notionUi.commandHint'.tr(),
                            style: Theme.of(context).textTheme.bodySmall)),
                      ),
                    if (commandMode)
                      Expanded(child: _PaletteCommands(query: state.query!.substring(1).trim())),
                    if (noQuery)
                      Flexible(
                        child: RecentViewsList(
                          onSelected: () => FlowyOverlay.pop(context),
                        ),
                      ),
                    if (!commandMode && hasResult && hasQuery)
                      Flexible(
                        child: SearchResultList(
                          cachedViews: state.cachedViews,
                          resultItems:
                              state.combinedResponseItems.values.toList(),
                          resultSummaries: state.resultSummaries,
                        ),
                      )
                    // When there are no results and the query is not empty and not loading,
                    // show the no results message, centered in the available space.
                    else if (!commandMode && hasQuery && !searching) ...[
                      if (showAskingAI) SearchAskAiEntrance(),
                      Expanded(
                        child: const NoSearchResultsHint(),
                      ),
                    ],
                    if (!commandMode && hasQuery && searching && !hasResult)
                      const Expanded(child: Center(child: CircularProgressIndicator.adaptive())),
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
  const _PaletteCommands({required this.query});
  final String query;

  @override
  Widget build(BuildContext context) {
    final tabs = getIt<TabsBloc>();
    final commands = <(String, IconData, VoidCallback)>[
      ('notionUi.newPage', Icons.add, () => createNewPageNotifier.value++),
      ('notionUi.historyBack', Icons.undo, () => tabs.add(const TabsEvent.navigateHistory(-1))),
      ('notionUi.historyForward', Icons.redo, () => tabs.add(const TabsEvent.navigateHistory(1))),
      ('notionUi.closeTab', Icons.close, () => tabs.add(const TabsEvent.closeCurrentTab())),
      ('notionUi.newTab', Icons.tab, () => tabs.add(const TabsEvent.newBlankTab())),
      if (tabs.closedTabs.last != null)
        ('notionUi.reopenTab', Icons.restore, () => tabs.add(const TabsEvent.reopenClosedTab())),
      ('trash.text', Icons.delete_outline, () {
        getIt<MenuSharedState>().latestOpenView = null;
        tabs.add(TabsEvent.openPlugin(plugin: makePlugin(pluginType: PluginType.trash)));
      }),
    ];
    final visible = commands.where((item) => query.isEmpty ||
      PersianSearch.matches(item.$1.tr(), query)).toList();
    if (visible.isEmpty) return Center(child: Text('notionUi.noCommands'.tr()));
    return ListView.builder(
      itemCount: visible.length,
      itemBuilder: (context, index) {
        final command = visible[index];
        return Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: FlowyButton(
            leftIcon: Icon(command.$2, size: 18),
            text: Text(command.$1.tr()),
            onTap: () {
              FlowyOverlay.pop(context);
              command.$3();
            },
          ),
        );
      },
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
  });

  final bool isOpen;
  final UserWorkspaceBloc? userWorkspaceBloc;
  final SpaceBloc? spaceBloc;

  CommandPaletteNotifierValue copyWith({
    bool? isOpen,
    UserWorkspaceBloc? userWorkspaceBloc,
    SpaceBloc? spaceBloc,
  }) {
    return CommandPaletteNotifierValue(
      isOpen: isOpen ?? this.isOpen,
      userWorkspaceBloc: userWorkspaceBloc ?? this.userWorkspaceBloc,
      spaceBloc: spaceBloc ?? this.spaceBloc,
    );
  }
}
