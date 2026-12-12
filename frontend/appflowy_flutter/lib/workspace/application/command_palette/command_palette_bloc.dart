import 'dart:async';

import 'package:appflowy/plugins/trash/application/trash_listener.dart';
import 'package:appflowy/plugins/trash/application/trash_service.dart';
import 'package:appflowy/workspace/application/command_palette/search_service.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-search/result.pb.dart';
import 'package:bloc/bloc.dart';
import 'package:flutter/foundation.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'command_palette_bloc.freezed.dart';

class Debouncer {
  Debouncer({required this.delay});

  final Duration delay;
  Timer? _timer;

  void run(void Function() action) {
    _timer?.cancel();
    _timer = Timer(delay, action);
  }

  void dispose() {
    _timer?.cancel();
    _timer = null;
  }
}

class CommandPaletteBloc
    extends Bloc<CommandPaletteEvent, CommandPaletteState> {
  CommandPaletteBloc() : super(CommandPaletteState.initial()) {
    on<_SearchChanged>(_onSearchChanged);
    on<_PerformSearch>(_onPerformSearch);
    on<_NewSearchStream>(_onNewSearchStream);
    on<_ResultsChanged>(_onResultsChanged);
    on<_TrashChanged>(_onTrashChanged);
    on<_WorkspaceChanged>(_onWorkspaceChanged);
    on<_ClearSearch>(_onClearSearch);
    on<_GoingToAskAI>(_onGoingToAskAI);
    on<_AskedAI>(_onAskedAI);
    on<_RefreshCachedViews>(_onRefreshCachedViews);
    on<_UpdateCachedViews>(_onUpdateCachedViews);

    _initTrash();
    _refreshCachedViews();
  }

  final Debouncer _searchDebouncer = Debouncer(
    delay: const Duration(milliseconds: 300),
  );
  final TrashService _trashService = TrashService();
  final TrashListener _trashListener = TrashListener();
  String? _activeQuery;
  int _searchRevision = 0;
  int _workspaceRevision = 0;
  int _cacheRevision = 0;
  bool _cacheReady = false;

  void _invalidateSearch() {
    ++_searchRevision;
    _activeQuery = null;
    state.searchResponseStream?.dispose();
  }

  @override
  Future<void> close() {
    ++_workspaceRevision;
    _trashListener.close();
    _searchDebouncer.dispose();
    _invalidateSearch();
    return super.close();
  }

  Future<void> _initTrash() async {
    _trashListener.start(
      trashUpdated: (trashOrFailed) {
        if (!isClosed) add(CommandPaletteEvent.trashChanged(trash: trashOrFailed.toNullable()));
      },
    );

    final revision = _workspaceRevision;
    final trashOrFailure = await _trashService.readTrash();
    if (revision != _workspaceRevision || isClosed) return;
    trashOrFailure.fold(
      (trash) {
        if (!isClosed) {
          add(CommandPaletteEvent.trashChanged(trash: trash.items));
        }
      },
      (error) => debugPrint('Failed to load trash: $error'),
    );
  }

  Future<void> _refreshCachedViews() async {
    /// Sometimes non-existent views appear in the search results
    /// and the icon data for the search results is empty
    /// Fetching all views can temporarily resolve these issues
    final revision = ++_cacheRevision;
    final workspace = _workspaceRevision;
    final repeatedViewPB =
        (await ViewBackendService.getAllViews()).toNullable();
    if (isClosed || revision != _cacheRevision || workspace != _workspaceRevision) return;
    add(CommandPaletteEvent.updateCachedViews(views: repeatedViewPB?.items ?? [], revision: revision));
  }

  FutureOr<void> _onRefreshCachedViews(
    _RefreshCachedViews event,
    Emitter<CommandPaletteState> emit,
  ) {
    _refreshCachedViews();
  }

  void _onUpdateCachedViews(
    _UpdateCachedViews event,
    Emitter<CommandPaletteState> emit,
  ) {
    if (event.revision != _cacheRevision) return;
    _cacheReady = true;
    final cachedViews = <String, ViewPB>{};
    for (final view in event.views) {
      cachedViews[view.id] = view;
    }
    emit(state.copyWith(cachedViews: cachedViews,
      combinedResponseItems: _combine(state.serverResponseItems, state.localResponseItems, cachedViews, state.query, state.trash),),);
  }

  FutureOr<void> _onSearchChanged(
    _SearchChanged event,
    Emitter<CommandPaletteState> emit,
  ) {
    _invalidateSearch();
    final query = event.search.trim();
    emit(state.copyWith(query: query, searching: query.isNotEmpty && !query.startsWith('>'),
      searchId: null, searchResponseStream: null, serverResponseItems: [], localResponseItems: [],
      resultSummaries: [], generatingAIOverview: false,
      combinedResponseItems: _combine([], [], state.cachedViews, query, state.trash),),);
    final revision = _searchRevision;
    _searchDebouncer.run(() {
      if (!isClosed && revision == _searchRevision) {
        add(CommandPaletteEvent.performSearch(search: query, revision: revision));
      }
    });
  }

  FutureOr<void> _onPerformSearch(
    _PerformSearch event,
    Emitter<CommandPaletteState> emit,
  ) async {
    if (event.revision == -1) {
      add(CommandPaletteEvent.searchChanged(search: event.search));
      return;
    }
    if (event.revision != _searchRevision) return;
    if (event.search.isEmpty || event.search.startsWith('>')) return;
    _activeQuery = event.search;
    final revision = _searchRevision;
    final result = await SearchBackendService.performSearch(event.search);
    result.fold((stream) {
      if (!isClosed && revision == _searchRevision && _activeQuery == event.search) {
        add(CommandPaletteEvent.newSearchStream(stream: stream, revision: revision));
      } else {
        stream.dispose();
      }
    }, (error) {
      if (!isClosed && !emit.isDone && revision == _searchRevision) {
        emit(state.copyWith(searching: false));
      }
    });
  }

  void _onNewSearchStream(
    _NewSearchStream event,
    Emitter<CommandPaletteState> emit,
  ) {
    if (event.revision != _searchRevision) {
      event.stream.dispose();
      return;
    }
    state.searchResponseStream?.dispose();
    emit(
      state.copyWith(
        searchId: event.stream.searchId,
        searchResponseStream: event.stream,
      ),
    );

    event.stream.listen(
      onLocalItems: (items, searchId) => _handleResultsUpdate(
        searchId: searchId,
        localItems: items,
      ),
      onServerItems: (items, searchId, searching, generatingAIOverview) =>
          _handleResultsUpdate(
        searchId: searchId,
        summaries: [], // when got server search result, summaries should be empty
        serverItems: items,
        searching: searching,
        generatingAIOverview: generatingAIOverview,
      ),
      onSummaries: (summaries, searchId, searching, generatingAIOverview) =>
          _handleResultsUpdate(
        searchId: searchId,
        summaries: summaries,
        searching: searching,
        generatingAIOverview: generatingAIOverview,
      ),
      onFinished: (searchId) => _handleResultsUpdate(
        searchId: searchId,
        searching: false,
      ),
    );
  }

  void _handleResultsUpdate({
    required String searchId,
    List<SearchResponseItemPB>? serverItems,
    List<LocalSearchResponseItemPB>? localItems,
    List<SearchSummaryPB>? summaries,
    bool searching = true,
    bool generatingAIOverview = false,
  }) {
    if (_isActiveSearch(searchId)) {
      add(
        CommandPaletteEvent.resultsChanged(
          searchId: searchId,
          serverItems: serverItems,
          localItems: localItems,
          summaries: summaries,
          searching: searching,
          generatingAIOverview: generatingAIOverview,
        ),
      );
    }
  }

  FutureOr<void> _onResultsChanged(
    _ResultsChanged event,
    Emitter<CommandPaletteState> emit,
  ) async {
    if (state.searchId != event.searchId) return;

    final combinedItems = _combine(event.serverItems ?? state.serverResponseItems,
        event.localItems ?? state.localResponseItems, state.cachedViews, state.query, state.trash,);

    emit(
      state.copyWith(
        serverResponseItems: event.serverItems ?? state.serverResponseItems,
        localResponseItems: event.localItems ?? state.localResponseItems,
        resultSummaries: event.summaries ?? state.resultSummaries,
        combinedResponseItems: combinedItems,
        searching: event.searching,
        generatingAIOverview: event.generatingAIOverview,
      ),
    );
  }

  Map<String, SearchResultItem> _combine(
    List<SearchResponseItemPB> server, List<LocalSearchResponseItemPB> local,
    Map<String, ViewPB> views, String? query, List<TrashPB> trash,
  ) {
    final results = <String, SearchResultItem>{};
    if (!_cacheReady || query == null || query.trim().isEmpty || query.startsWith('>')) return results;
    final deleted = trash.map((item) => item.id).toSet();
    bool allowed(String id) => views.containsKey(id) && !deleted.contains(id) && !views[id]!.isSpace;
    for (final item in server) {
      if (allowed(item.id)) {
        results[item.id] = SearchResultItem(
          id: item.id, icon: item.icon, displayName: views[item.id]!.nameOrDefault,
          content: item.content, workspaceId: item.workspaceId,);
      }
    }
    for (final item in local) {
      if (allowed(item.id)) {
        results.putIfAbsent(item.id, () => SearchResultItem(
          id: item.id, icon: item.icon, displayName: views[item.id]!.nameOrDefault,
          content: '', workspaceId: item.workspaceId,),);
      }
    }
    final matching = views.values.where((view) => allowed(view.id) &&
      PersianSearch.matches(view.nameOrDefault, query),).toList()
      ..sort((a,b) => PersianSearch.rank(a.nameOrDefault, query).compareTo(PersianSearch.rank(b.nameOrDefault, query)));
    for (final view in matching.take(100)) {
      results.putIfAbsent(view.id, () => SearchResultItem(
        id: view.id, displayName: view.nameOrDefault, content: '',
        icon: ResultIconPB(ty: ResultIconTypePB.Icon, value: '${view.layout.value}'),),);
    }
    return results;
  }

  FutureOr<void> _onTrashChanged(
    _TrashChanged event,
    Emitter<CommandPaletteState> emit,
  ) async {
    if (event.trash != null) {
      emit(state.copyWith(trash: event.trash!, combinedResponseItems: _combine(state.serverResponseItems, state.localResponseItems, state.cachedViews, state.query, event.trash!)));
    } else {
      final revision = _workspaceRevision;
      final trashOrFailure = await _trashService.readTrash();
      if (isClosed || emit.isDone || revision != _workspaceRevision) return;
      trashOrFailure.fold((trash) {
        emit(state.copyWith(trash: trash.items, combinedResponseItems: _combine(state.serverResponseItems, state.localResponseItems, state.cachedViews, state.query, trash.items)));
      }, (error) {
        // Optionally handle error; otherwise, we simply do nothing.
      });
    }
  }

  FutureOr<void> _onWorkspaceChanged(
    _WorkspaceChanged event,
    Emitter<CommandPaletteState> emit,
  ) {
    ++_workspaceRevision;
    ++_cacheRevision;
    _cacheReady = false;
    _searchDebouncer.dispose();
    _invalidateSearch();
    emit(CommandPaletteState.initial());
    _refreshCachedViews();
    add(const CommandPaletteEvent.trashChanged());
  }

  FutureOr<void> _onClearSearch(
    _ClearSearch event,
    Emitter<CommandPaletteState> emit,
  ) {
    _searchDebouncer.dispose();
    _invalidateSearch();
    emit(CommandPaletteState.initial().copyWith(trash: state.trash, cachedViews: state.cachedViews));
  }

  FutureOr<void> _onGoingToAskAI(
    _GoingToAskAI event,
    Emitter<CommandPaletteState> emit,
  ) {
    emit(state.copyWith(askAI: true, askAISources: event.sources));
  }

  FutureOr<void> _onAskedAI(
    _AskedAI event,
    Emitter<CommandPaletteState> emit,
  ) {
    emit(state.copyWith(askAI: false, askAISources: null));
  }

  bool _isActiveSearch(String searchId) =>
      !isClosed && state.searchId == searchId;
}

@freezed
class CommandPaletteEvent with _$CommandPaletteEvent {
  const factory CommandPaletteEvent.searchChanged({required String search}) =
      _SearchChanged;
  const factory CommandPaletteEvent.performSearch({required String search, @Default(-1) int revision}) =
      _PerformSearch;
  const factory CommandPaletteEvent.newSearchStream({
    required SearchResponseStream stream,
    @Default(-1) int revision,
  }) = _NewSearchStream;
  const factory CommandPaletteEvent.resultsChanged({
    required String searchId,
    required bool searching,
    required bool generatingAIOverview,
    List<SearchResponseItemPB>? serverItems,
    List<LocalSearchResponseItemPB>? localItems,
    List<SearchSummaryPB>? summaries,
  }) = _ResultsChanged;

  const factory CommandPaletteEvent.trashChanged({
    @Default(null) List<TrashPB>? trash,
  }) = _TrashChanged;
  const factory CommandPaletteEvent.workspaceChanged({
    @Default(null) String? workspaceId,
  }) = _WorkspaceChanged;
  const factory CommandPaletteEvent.clearSearch() = _ClearSearch;
  const factory CommandPaletteEvent.goingToAskAI({
    @Default(null) List<SearchSourcePB>? sources,
  }) = _GoingToAskAI;
  const factory CommandPaletteEvent.askedAI() = _AskedAI;
  const factory CommandPaletteEvent.refreshCachedViews() = _RefreshCachedViews;
  const factory CommandPaletteEvent.updateCachedViews({
    required List<ViewPB> views,
    @Default(-1) int revision,
  }) = _UpdateCachedViews;
}

class SearchResultItem {
  const SearchResultItem({
    required this.id,
    required this.icon,
    required this.content,
    required this.displayName,
    this.workspaceId,
  });

  final String id;
  final String content;
  final ResultIconPB icon;
  final String displayName;
  final String? workspaceId;
}

@freezed
class CommandPaletteState with _$CommandPaletteState {
  const CommandPaletteState._();
  const factory CommandPaletteState({
    @Default(null) String? query,
    @Default([]) List<SearchResponseItemPB> serverResponseItems,
    @Default([]) List<LocalSearchResponseItemPB> localResponseItems,
    @Default({}) Map<String, SearchResultItem> combinedResponseItems,
    @Default({}) Map<String, ViewPB> cachedViews,
    @Default([]) List<SearchSummaryPB> resultSummaries,
    @Default(null) SearchResponseStream? searchResponseStream,
    required bool searching,
    required bool generatingAIOverview,
    @Default(false) bool askAI,
    @Default(null) List<SearchSourcePB>? askAISources,
    @Default([]) List<TrashPB> trash,
    @Default(null) String? searchId,
  }) = _CommandPaletteState;

  factory CommandPaletteState.initial() => const CommandPaletteState(
        searching: false,
        generatingAIOverview: false,
      );
}
