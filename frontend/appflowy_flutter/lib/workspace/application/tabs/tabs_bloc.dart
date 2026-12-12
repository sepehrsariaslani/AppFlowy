import 'dart:async';

import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/plugins/blank/blank.dart';
import 'package:appflowy/plugins/util.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/util/expand_views.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/page_tree_expansion.dart';
import 'package:appflowy/workspace/application/tabs/tab_order.dart';
import 'package:appflowy/workspace/application/tabs/tab_session.dart';
import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy/workspace/application/tabs/navigation_history.dart';
import 'package:appflowy/workspace/application/tabs/closed_tab_history.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/widgets.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/home/home_stack.dart';
import 'package:appflowy/workspace/presentation/home/menu/menu_shared_state.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:bloc/bloc.dart';
import 'package:collection/collection.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'tabs_bloc.freezed.dart';

class TabsBloc extends Bloc<TabsEvent, TabsState> {
  TabsBloc() : super(TabsState()) {
    menuSharedState = getIt<MenuSharedState>();
    _dispatch();
  }

  late final MenuSharedState menuSharedState;
  final navigationHistory = NavigationHistory();
  final closedTabs = ClosedTabHistory();
  int _workspaceGeneration = 0;
  bool _reopening = false;
  bool _historyBusy = false;
  late final _sessionStore = TabSessionStore(getIt<KeyValueStorage>());
  String? _sessionAccount;
  String? _sessionWorkspace;
  int _sessionIntent = 0;
  bool _restoringSession = false;
  bool get isRestoringSession => _restoringSession;

  String? _lastOpenedPluginId;
  String? _lastOpenedViewId;
  DateTime? _lastOpenTime;
  static const _deduplicationWindow = Duration(milliseconds: 500);

  @override
  Future<void> close() {
    ++_workspaceGeneration;
    navigationHistory.dispose();
    closedTabs.dispose();
    state.dispose();
    return super.close();
  }

  void _dispatch() {
    on<TabsEvent>(
      (event, emit) async {
        final isSessionEvent = event is _RestoreSession || event is _SwitchWorkspace;
        final generationBefore = _workspaceGeneration;
        final historyBefore = navigationHistory.revision;
        final closedBefore = closedTabs.revision;
        final previous = state;
        if (!isSessionEvent) ++_sessionIntent;
        await event.when(
          navigateHistory: (int offset) async {
            if (_historyBusy || navigationHistory.target(offset) == null) return;
            final generation = _workspaceGeneration;
            final source = state.currentPageManager;
            final sourcePluginId = source.plugin.id;
            bool stillCurrent(int revision) => !isClosed && !emit.isDone &&
                generation == _workspaceGeneration &&
                revision == navigationHistory.revision &&
                identical(source, state.currentPageManager) &&
                sourcePluginId == state.currentPageManager.plugin.id;
            _historyBusy = true;
            try {
              while (true) {
                final target = navigationHistory.target(offset);
                if (target == null) {
                  _showUnavailableHistory();
                  return;
                }
                final revision = navigationHistory.revision;
                final result = await ViewBackendService.getView(target.id);
                if (!stillCurrent(revision)) return;
                final view = result.toNullable();
                if (view == null || view.isSpace) {
                  // Only discard destinations explicitly reported as missing
                  // or inaccessible by the backend, not transient failures.
                  if (view == null && !_missingView(result.getFailure().code.value)) {
                    _showUnavailableHistory();
                    return;
                  }
                  if (!navigationHistory.discardTarget(target.index, revision)) return;
                  continue;
                }
                final plugin = view.plugin();
                source
                  ..hideSecondaryPlugin()
                  ..setSecondaryPlugin(BlankPagePlugin());
                emit(state.openPlugin(plugin: plugin));
                navigationHistory.accept(target.index, revision);
                _resetOpenDeduplication();
                _setLatestOpenView(view, false);
                unawaited(_expandAncestors(view));
                return;
              }
            } catch (error) {
              Log.error(error);
              if (!isClosed && generation == _workspaceGeneration &&
                  identical(source, state.currentPageManager) &&
                  sourcePluginId == source.plugin.id) {
                _showUnavailableHistory();
              }
            } finally {
              _historyBusy = false;
            }
          },
          newBlankTab: () {
            // The plugin registry has one blank ID. Reuse an existing empty
            // tab rather than creating duplicate IDs or a document implicitly.
            emit(state.openView(BlankPagePlugin()));
            _lastOpenedPluginId = null;
            _setLatestOpenView();
          },
          reopenClosedTab: () async {
            if (_reopening || closedTabs.last == null) return;
            final generation = _workspaceGeneration;
            final source = state.currentPageManager;
            final sourcePluginId = source.plugin.id;
            final historyRevision = navigationHistory.revision;
            bool stillCurrent() => !isClosed && !emit.isDone &&
                generation == _workspaceGeneration &&
                historyRevision == navigationHistory.revision &&
                identical(source, state.currentPageManager) &&
                sourcePluginId == source.plugin.id;
            _reopening = true;
            try {
              while (true) {
                final id = closedTabs.last;
                if (id == null) {
                  _showUnavailableHistory();
                  return;
                }
                final result = await ViewBackendService.getView(id);
                if (!stillCurrent() || closedTabs.last != id) return;
                final view = result.toNullable();
                if (view == null || view.isSpace) {
                  if (view == null && !_missingView(result.getFailure().code.value)) {
                    _showUnavailableHistory();
                    return;
                  }
                  closedTabs.remove(id);
                  continue;
                }
                final plugin = view.plugin();
                emit(state.openView(plugin));
                closedTabs.remove(id);
                _resetOpenDeduplication();
                _setLatestOpenView(view);
                unawaited(_expandAncestors(view));
                return;
              }
            } catch (error) {
              Log.error(error);
              if (stillCurrent()) _showUnavailableHistory();
            } finally {
              _reopening = false;
            }
          },
          selectTab: (int index) {
            if (index != state.currentIndex &&
                index >= 0 &&
                index < state.pages) {
              emit(state.copyWith(currentIndex: index));
              _resetOpenDeduplication();
              _setLatestOpenView();
              final view = menuSharedState.latestOpenView;
              if (view != null) unawaited(_expandAncestors(view));
            }
          },
          moveTab: (oldIndex, newIndex) {
            final managers = TabOrder.reorder(state.pageManagers, oldIndex, newIndex,
              (manager) => manager.isPinned,);
            if (managers == null) return;
            emit(state.copyWith(
              currentIndex: managers.indexOf(state.currentPageManager),
              pageManagers: managers,
            ),);
          },
          closeTab: (String pluginId) {
            final pm = state._pageManagers
                .firstWhereOrNull((pm) => pm.plugin.id == pluginId);
            if (pm?.isPinned == true) {
              return;
            }

            final previous = state;
            final next = previous.closeView(pluginId);
            emit(next);
            _rememberClosed(previous, next);
            _disposeRemoved(previous, next);
            _setLatestOpenView();
          },
          closeCurrentTab: () {
            if (state.currentPageManager.isPinned) {
              return;
            }

            final previous = state;
            final next = previous.closeView(previous.currentPageManager.plugin.id);
            emit(next);
            _rememberClosed(previous, next);
            _disposeRemoved(previous, next);
            _setLatestOpenView();
          },
          openTab: (Plugin plugin, ViewPB view) {
            state.currentPageManager
              ..hideSecondaryPlugin()
              ..setSecondaryPlugin(BlankPagePlugin());
            emit(state.openView(plugin));
            _resetOpenDeduplication();
            _setLatestOpenView(view);
            unawaited(_expandAncestors(view));
          },
          openPlugin: (Plugin plugin, ViewPB? view, bool setLatest) {
            final now = DateTime.now();

            // deduplicate. skip if same plugin and view were just opened
            if (state.currentPageManager.plugin.id == plugin.id &&
                _lastOpenedPluginId == plugin.id &&
                _lastOpenedViewId == view?.id &&
                _lastOpenTime != null) {
              final timeSinceLastOpen = now.difference(_lastOpenTime!);
              if (timeSinceLastOpen < _deduplicationWindow) {
                return;
              }
            }

            _lastOpenedPluginId = plugin.id;
            _lastOpenedViewId = view?.id;
            _lastOpenTime = now;

            state.currentPageManager
              ..hideSecondaryPlugin()
              ..setSecondaryPlugin(BlankPagePlugin());
            emit(state.openPlugin(plugin: plugin, setLatest: setLatest));
            if (setLatest) {
              // the space view should be filtered out.
              if (view != null && view.isSpace) {
                return;
              }
              _setLatestOpenView(view);
              if (view != null) unawaited(_expandAncestors(view));
            }
          },
          closeOtherTabs: (String pluginId) {
            final previous = state;
            final target = previous.pageManagers.firstWhereOrNull((pm) => pm.plugin.id == pluginId);
            if (target == null) return;
            final managers = previous.pageManagers.where((pm) => identical(pm, target) || pm.isPinned).toList();
            final next = previous.copyWith(
              currentIndex: managers.indexOf(target),
              pageManagers: managers,
            );
            emit(next);
            _rememberClosed(previous, next);
            _disposeRemoved(previous, next);
            _setLatestOpenView();
          },
          togglePin: (String pluginId) {
            final manager = state.pageManagers.firstWhereOrNull((pm) => pm.plugin.id == pluginId);
            if (manager == null) return;
            final selected = state.currentPageManager;
            final managers = state.pageManagers.where((pm) => !identical(pm, manager)).toList();
            manager.isPinned = !manager.isPinned;
            final firstUnpinned = managers.indexWhere((pm) => !pm.isPinned);
            managers.insert(firstUnpinned < 0 ? managers.length : firstUnpinned, manager);
            emit(state.copyWith(currentIndex: managers.indexOf(selected), pageManagers: managers));
          },
          openSecondaryPlugin: (plugin, view) {
            state.currentPageManager
              ..setSecondaryPlugin(plugin)
              ..showSecondaryPlugin();
          },
          closeSecondaryPlugin: () {
            final pageManager = state.currentPageManager;
            pageManager.hideSecondaryPlugin();
          },
          expandSecondaryPlugin: () {
            final pageManager = state.currentPageManager;
            pageManager
              ..hideSecondaryPlugin()
              ..expandSecondaryPlugin();
            _setLatestOpenView();
            _persistSession();
          },
          restoreSession: (accountId, workspaceId) async {
            if (_sessionAccount == accountId && _sessionWorkspace == workspaceId) return;
            _resetWorkspace(emit);
            _sessionAccount = accountId;
            _sessionWorkspace = workspaceId;
            final generation = _workspaceGeneration;
            final intent = _sessionIntent;
            _restoringSession = true;
            bool sameScope() => !isClosed && !emit.isDone && generation == _workspaceGeneration;
            bool current() => sameScope() && intent == _sessionIntent;
            try {
              final saved = await _sessionStore.read(accountId, workspaceId);
              if (!current()) return;
              final setting = await FolderEventGetCurrentWorkspaceSetting().send();
              if (!current() || setting.isFailure) return;
              final workspace = setting.getOrThrow();
              if (workspace.workspaceId != workspaceId) return;
              final views = await ViewBackendService.getAllViews();
              if (!current() || views.isFailure) return;
              final allowed = {for (final view in views.getOrThrow().items)
                if (!view.isSpace && view.id != workspaceId) view.id: view,};
              final confirmed = await FolderEventGetCurrentWorkspaceSetting().send();
              if (!current() || confirmed.isFailure ||
                  confirmed.getOrThrow().workspaceId != workspaceId) {
                return;
              }
              final entries = saved?.tabs ?? <SavedTab>[
                if (workspace.hasLatestView()) (id: workspace.latestView.id, pinned: false),
              ];
              final selectedId = saved == null
                  ? (workspace.hasLatestView() ? workspace.latestView.id : null)
                  : saved.activeId;
              final managers = <PageManager>[];
              int selected = -1;
              for (final entry in entries) {
                final view = allowed[entry.id];
                if (view == null) continue;
                try {
                  final plugin = view.plugin();
                  final manager = PageManager()..isPinned = entry.pinned;
                  manager.setPlugin(plugin, false);
                  if (entry.id == selectedId) selected = managers.length;
                  managers.add(manager);
                } catch (error) {
                  Log.error(error);
                }
              }
              if (selectedId == null || managers.isEmpty) {
                selected = managers.length;
                managers.add(PageManager());
              }
              if (selected < 0) selected = 0;
              final previous = state;
              final next = TabsState(currentIndex: selected, pageManagers: managers);
              emit(next);
              _disposeRemoved(previous, next);
              if (saved != null) {
                navigationHistory.restore(saved.history, saved.historyCursor, allowed.keys.toSet());
                // A page already open is not a closed tab.
                final openIds = managers.map((manager) => manager.plugin.id).toSet();
                closedTabs.restore(saved.closed, allowed.keys.toSet().difference(openIds));
              }
              _setLatestOpenView();
              final view = menuSharedState.latestOpenView;
              if (view != null) unawaited(_expandAncestors(view));
            } catch (error) {
              Log.error(error);
            } finally {
              if (sameScope()) {
                _restoringSession = false;
                // User navigation while loading takes precedence. Never save
                // a blank fallback after a failed storage/backend read.
                if (intent != _sessionIntent) _persistSession();
              }
            }
          },
          switchWorkspace: (workspaceId) {
            if (_sessionWorkspace == workspaceId) return;
            _resetWorkspace(emit);
            _sessionAccount = null;
            _sessionWorkspace = null;
          },
        );
        if (!isSessionEvent && !_restoringSession && !isClosed &&
            generationBefore == _workspaceGeneration && (!identical(previous, state) ||
              historyBefore != navigationHistory.revision || closedBefore != closedTabs.revision)) {
          _persistSession();
        }
      },
    );
  }

  void _resetWorkspace(Emitter<TabsState> emit) {
    final previous = state;
    final next = TabsState();
    _resetOpenDeduplication();
    ++_workspaceGeneration;
    _restoringSession = false;
    emit(next);
    _disposeRemoved(previous, next);
    menuSharedState.latestOpenView = null;
    navigationHistory.clear();
    closedTabs.clear();
  }

  void _persistSession() {
    final account = _sessionAccount;
    final workspace = _sessionWorkspace;
    if (account == null || workspace == null || _restoringSession) return;
    final tabs = <SavedTab>[];
    for (final manager in state.pageManagers) {
      final notifier = manager.plugin.notifier;
      if (notifier is ViewPluginNotifier && !notifier.view.isSpace) {
        tabs.add((id: notifier.view.id, pinned: manager.isPinned));
      }
    }
    final notifier = state.currentPageManager.plugin.notifier;
    final snapshot = TabSession(tabs: tabs,
      activeId: notifier is ViewPluginNotifier && !notifier.view.isSpace
          ? notifier.view.id : null,
      history: navigationHistory.ids, historyCursor: navigationHistory.cursor,
      closed: closedTabs.ids,);
    unawaited(_sessionStore.write(account, workspace, snapshot).catchError((Object error) {
      Log.error(error);
    }),);
  }

  // Rust flowy-error/src/code.rs: RecordNotFound = 3. GetView
  // deliberately returns this for trash/private/guest-inaccessible pages.
  static bool _missingView(int code) => code == 3;

  void _showUnavailableHistory() => showToastNotification(
    message: 'notionUi.historyPageUnavailable'.tr(),
    type: ToastificationType.warning,
  );

  void _resetOpenDeduplication() {
    _lastOpenedPluginId = null;
    _lastOpenedViewId = null;
    _lastOpenTime = null;
  }

  void _rememberClosed(TabsState previous, TabsState next) {
    for (final manager in previous.pageManagers) {
      if (next.pageManagers.contains(manager)) continue;
      final notifier = manager.plugin.notifier;
      if (notifier is ViewPluginNotifier && !notifier.view.isSpace) {
        closedTabs.record(notifier.view.id);
      }
    }
  }

  void _disposeRemoved(TabsState previous, TabsState next) {
    final removed = previous.pageManagers.where((pm) => !next.pageManagers.contains(pm)).toList();
    if (removed.isEmpty) return;
    // Allow mounted page consumers to detach before disposing notifiers.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final manager in removed) {
        manager.dispose();
      }
    });
    WidgetsBinding.instance.ensureVisualUpdate();
  }

  void _setLatestOpenView([ViewPB? view, bool recordHistory = true]) {
    final notifier = state.currentPageManager.plugin.notifier;
    final selected = view ?? (notifier is ViewPluginNotifier ? notifier.view : null);
    menuSharedState.latestOpenView = selected;
    if (recordHistory && selected != null && !selected.isSpace) {
      navigationHistory.record(selected.id);
    }
  }

  Future<void> _expandAncestors(ViewPB view) async {
    final registry = getIt<ViewExpanderRegistry>();
    if (registry.isViewExpanded(view.parentViewId)) return;
    final store = PageTreeExpansionStore.shared;
    final cutoff = store.revision;
    final generation = _workspaceGeneration;
    bool stillCurrent() => !isClosed && generation == _workspaceGeneration &&
        menuSharedState.latestOpenView?.id == view.id;
    try {
      final result = await ViewBackendService.getViewAncestors(view.id);
      if (!stillCurrent() || result.isFailure) return;
      final ancestors = result.getOrThrow().items
          .where((ancestor) => ancestor.id != view.id &&
              ancestor.id != ancestor.parentViewId,)
          .map((ancestor) => ancestor.id)
          .toList();
      final applied = await store.revealAncestors(
        getIt<KeyValueStorage>(),
        ids: ancestors,
        cutoff: cutoff,
        stillCurrent: stillCurrent,
      );
      if (!stillCurrent()) return;
      // Open the first mounted ancestor. Its children read the shared
      // preference as they mount; never reopen a manually collapsed branch.
      for (final id in ancestors) {
        if (!applied.contains(id) || !store.unchangedSince(id, cutoff)) break;
        final expander = registry.getExpander(id);
        if (expander != null && !expander.isViewExpanded) {
          expander.expand();
          break;
        }
      }
    } catch (error) {
      Log.error('expandAncestors error', error);
    }
  }

  /// Adds a [TabsEvent.openTab] event for the provided [ViewPB]
  void openTab(ViewPB view) =>
      add(TabsEvent.openTab(plugin: view.plugin(), view: view));

  /// Adds a [TabsEvent.openPlugin] event for the provided [ViewPB]
  void openPlugin(
    ViewPB view, {
    Map<String, dynamic> arguments = const {},
  }) {
    add(
      TabsEvent.openPlugin(
        plugin: view.plugin(arguments: arguments),
        view: view,
      ),
    );
  }
}

@freezed
class TabsEvent with _$TabsEvent {
  const factory TabsEvent.moveTab(int oldIndex, int newIndex) = _MoveTab;

  const factory TabsEvent.navigateHistory(int offset) = _NavigateHistory;

  const factory TabsEvent.newBlankTab() = _NewBlankTab;

  const factory TabsEvent.reopenClosedTab() = _ReopenClosedTab;

  const factory TabsEvent.closeTab(String pluginId) = _CloseTab;

  const factory TabsEvent.closeOtherTabs(String pluginId) = _CloseOtherTabs;

  const factory TabsEvent.closeCurrentTab() = _CloseCurrentTab;

  const factory TabsEvent.selectTab(int index) = _SelectTab;

  const factory TabsEvent.togglePin(String pluginId) = _TogglePin;

  const factory TabsEvent.openTab({
    required Plugin plugin,
    required ViewPB view,
  }) = _OpenTab;

  const factory TabsEvent.openPlugin({
    required Plugin plugin,
    ViewPB? view,
    @Default(true) bool setLatest,
  }) = _OpenPlugin;

  const factory TabsEvent.openSecondaryPlugin({
    required Plugin plugin,
    ViewPB? view,
  }) = _OpenSecondaryPlugin;

  const factory TabsEvent.closeSecondaryPlugin() = _CloseSecondaryPlugin;

  const factory TabsEvent.expandSecondaryPlugin() = _ExpandSecondaryPlugin;

  const factory TabsEvent.restoreSession(String accountId, String workspaceId) = _RestoreSession;

  const factory TabsEvent.switchWorkspace(String workspaceId) =
      _SwitchWorkspace;
}

class TabsState {
  TabsState({
    this.currentIndex = 0,
    List<PageManager>? pageManagers,
  }) : _pageManagers = pageManagers ?? [PageManager()];

  final int currentIndex;
  final List<PageManager> _pageManagers;

  int get pages => _pageManagers.length;

  PageManager get currentPageManager => _pageManagers[currentIndex];

  List<PageManager> get pageManagers => List.unmodifiable(_pageManagers);

  bool get isAllPinned => _pageManagers.every((pm) => pm.isPinned);

  /// This opens a new tab given a [Plugin].
  ///
  /// If the [Plugin.id] is already associated with an open tab,
  /// then it selects that tab.
  ///
  TabsState openView(Plugin plugin) {
    final selectExistingPlugin = _selectPluginIfOpen(plugin.id);

    if (selectExistingPlugin == null) {
      final managers = [..._pageManagers, PageManager()..setPlugin(plugin, true)];
      return copyWith(currentIndex: managers.length - 1, pageManagers: managers);
    }

    return selectExistingPlugin;
  }

  TabsState closeView(String pluginId) {
    final index = _pageManagers.indexWhere((pm) => pm.plugin.id == pluginId);
    if (index < 0 || _pageManagers[index].isPinned) return this;
    if (_pageManagers.length == 1) {
      if (_pageManagers.first.plugin.notifier is! ViewPluginNotifier) return this;
      return TabsState();
    }
    final managers = [..._pageManagers]..removeAt(index);
    final next = TabOrder.indexAfterClose(currentIndex, index, managers.length);
    return copyWith(currentIndex: next, pageManagers: managers);
  }

  /// This opens a plugin in the current selected tab,
  /// due to how Document currently works, only one tab
  /// per plugin can currently be active.
  ///
  /// If the plugin is already open in a tab, then that tab
  /// will become selected.
  ///
  TabsState openPlugin({required Plugin plugin, bool setLatest = true}) {
    final selectExistingPlugin = _selectPluginIfOpen(plugin.id);

    if (selectExistingPlugin == null) {
      if (currentPageManager.isPinned) {
        final managers = [..._pageManagers, PageManager()..setPlugin(plugin, setLatest)];
        return copyWith(currentIndex: managers.length - 1, pageManagers: managers);
      }
      final pageManagers = [..._pageManagers];
      pageManagers[currentIndex].setPlugin(plugin, setLatest);

      return copyWith(pageManagers: pageManagers);
    }

    return selectExistingPlugin;
  }

  /// Checks if a [Plugin.id] is already associated with an open tab.
  /// Returns a [TabState] with new index if there is a match.
  ///
  /// If no match it returns null
  ///
  TabsState? _selectPluginIfOpen(String id) {
    final index = _pageManagers.indexWhere((pm) => pm.plugin.id == id);

    if (index == -1) {
      return null;
    }

    if (index == currentIndex) {
      return this;
    }

    return copyWith(currentIndex: index);
  }

  TabsState copyWith({
    int? currentIndex,
    List<PageManager>? pageManagers,
  }) =>
      TabsState(
        currentIndex: currentIndex ?? this.currentIndex,
        pageManagers: pageManagers ?? _pageManagers,
      );

  void dispose() {
    for (final manager in pageManagers) {
      manager.dispose();
    }
  }
}
