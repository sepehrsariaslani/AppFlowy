import 'package:appflowy/workspace/application/favorite/favorite_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'favorite_menu_bloc.freezed.dart';

class FavoriteMenuBloc extends Bloc<FavoriteMenuEvent, FavoriteMenuState> {
  FavoriteMenuBloc() : super(FavoriteMenuState.initial()) {
    on<FavoriteMenuEvent>(
      (event, emit) async {
        await event.when(
          initial: () async {
            final revision = ++_revision;
            final result = await _service.readFavorites();
            if (isClosed || emit.isDone || revision != _revision) return;
            result.onSuccess((source) {
              _source = source;
              emit(_filteredState(source));
            });
          },
          search: (query) async {
            _query = query.trim();
            final source = _source;
            if (source != null) emit(_filteredState(source));
          },
        );
      },
    );
  }

  final FavoriteService _service = FavoriteService();
  RepeatedFavoriteViewPB? _source;
  String _query = '';
  int _revision = 0;

  FavoriteMenuState _filteredState(RepeatedFavoriteViewPB source) {
    final (views, today, week, others) = _getViews(source);
    List<ViewPB> filter(List<ViewPB> items) => _query.isEmpty
        ? items : _filter(items, _query);
    return state.copyWith(
      views: views, queriedViews: filter(views),
      todayViews: filter(today), thisWeekViews: filter(week),
      otherViews: filter(others),
    );
  }

  String _normalize(String value) => value.toLowerCase()
      .replaceAll('ي', 'ی').replaceAll('ك', 'ک').replaceAll('\u200c', ' ');

  List<ViewPB> _filter(List<ViewPB> views, String query) => views
      .where((view) => _normalize(view.name).contains(_normalize(query)))
      .toList();

  // all, today, last week, other
  (List<ViewPB>, List<ViewPB>, List<ViewPB>, List<ViewPB>) _getViews(
    RepeatedFavoriteViewPB source,
  ) {
    final now = DateTime.now();

    final List<ViewPB> views = source.items.map((v) => v.item).toList();
    final List<ViewPB> todayViews = [];
    final List<ViewPB> thisWeekViews = [];
    final List<ViewPB> otherViews = [];

    for (final favoriteView in source.items) {
      final view = favoriteView.item;
      final date = DateTime.fromMillisecondsSinceEpoch(
        favoriteView.timestamp.toInt() * 1000,
      );
      final today = DateTime(now.year, now.month, now.day);
      final day = DateTime(date.year, date.month, date.day);
      if (day == today) {
        todayViews.add(view);
      } else if (!day.isBefore(DateTime(now.year, now.month, now.day - 6)) && day.isBefore(today)) {
        thisWeekViews.add(view);
      } else {
        otherViews.add(view);
      }
    }

    return (views, todayViews, thisWeekViews, otherViews);
  }
}

@freezed
class FavoriteMenuEvent with _$FavoriteMenuEvent {
  const factory FavoriteMenuEvent.initial() = Initial;
  const factory FavoriteMenuEvent.search(String query) = Search;
}

@freezed
class FavoriteMenuState with _$FavoriteMenuState {
  const factory FavoriteMenuState({
    @Default([]) List<ViewPB> views,
    @Default([]) List<ViewPB> queriedViews,
    @Default([]) List<ViewPB> todayViews,
    @Default([]) List<ViewPB> thisWeekViews,
    @Default([]) List<ViewPB> otherViews,
  }) = _FavoriteMenuState;

  factory FavoriteMenuState.initial() => const FavoriteMenuState();
}
