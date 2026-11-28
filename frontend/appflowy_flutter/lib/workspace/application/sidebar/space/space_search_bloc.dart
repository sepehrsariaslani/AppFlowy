import 'package:appflowy/workspace/application/view/view_service.dart';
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

  String _normalize(String value) => value.toLowerCase().replaceAll('ي', 'ی').replaceAll('ك', 'ک').replaceAll('\u200c', ' ');

  List<ViewPB>? _results() => _query.isEmpty ? null : _allViews.where(
    (view) => _normalize(view.name).contains(_normalize(_query)),
  ).toList();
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
