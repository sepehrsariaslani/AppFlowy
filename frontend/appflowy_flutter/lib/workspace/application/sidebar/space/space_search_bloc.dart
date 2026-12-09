import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'space_search_bloc.freezed.dart';

class SpaceSearchBloc extends Bloc<SpaceSearchEvent, SpaceSearchState> {
  SpaceSearchBloc() : super(SpaceSearchState.initial()) {
    on<SpaceSearchEvent>(
      (event, emit) async {
        await event.when(
          initial: () async {
            _allViews = await ViewBackendService.getAllViews().fold(
              (s) => s.items,
              (_) => <ViewPB>[],
            );
            if (!emit.isDone && !isClosed) emit(state.copyWith(queryResults: _results()));
          },
          search: (query) {
            _query = query.trim();
            emit(state.copyWith(queryResults: _results()));
          },
        );
      },
    );
  }

  List<ViewPB> _allViews = [];
  String _query = '';

  List<ViewPB>? _results() {
    if (PersianSearch.compact(_query).isEmpty) return null;
    final seen = <String>{};
    final matches = _allViews.where((view) =>
        seen.add(view.id) && PersianSearch.matches(view.name, _query),).toList();
    // Stable relevance ranking: exact, prefix, then substring, preserving
    // the backend's order for pages with equal relevance.
    final indexed = matches.asMap().entries.toList();
    indexed.sort((a, b) {
      final rank = PersianSearch.rank(a.value.name, _query)
          .compareTo(PersianSearch.rank(b.value.name, _query));
      return rank == 0 ? a.key.compareTo(b.key) : rank;
    });
    return indexed.map((entry) => entry.value).toList();
  }
}

@freezed
class SpaceSearchEvent with _$SpaceSearchEvent {
  const factory SpaceSearchEvent.initial() = _Initial;
  const factory SpaceSearchEvent.search(String query) = _Search;
}

@freezed
class SpaceSearchState with _$SpaceSearchState {
  const factory SpaceSearchState({
    List<ViewPB>? queryResults,
  }) = _SpaceSearchState;

  factory SpaceSearchState.initial() => const SpaceSearchState();
}
