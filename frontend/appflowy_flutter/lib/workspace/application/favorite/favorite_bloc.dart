import 'dart:convert';

import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/favorite/favorite_order.dart';
import 'package:appflowy/workspace/application/favorite/favorite_service.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

import 'favorite_listener.dart';

part 'favorite_bloc.freezed.dart';

class FavoriteBloc extends Bloc<FavoriteEvent, FavoriteState> {
  FavoriteBloc() : super(FavoriteState.initial()) {
    _dispatch();
  }

  final _service = FavoriteService();
  final _listener = FavoriteListener();
  bool isReordering = false;
  int _fetchRevision = 0;
  static const _orderKey = 'notion.favoriteOrder.v1';

  @override
  Future<void> close() async {
    await _listener.stop();
    return super.close();
  }

  void _dispatch() {
    on<FavoriteEvent>(
      (event, emit) async {
        await event.when(
          initial: () async {
            _listener.start(
              favoritesUpdated: _onFavoritesUpdated,
            );
            add(const FavoriteEvent.fetchFavorites());
          },
          fetchFavorites: () async {
            final revision = ++_fetchRevision;
            final result = await _service.readFavorites();
            final saved = FavoriteOrder.decode(await getIt<KeyValueStorage>().get(_orderKey));
            if (revision != _fetchRevision || emit.isDone || isClosed) return;
            emit(
              result.fold(
                (favoriteViews) {
                  final ids = <String>{};
                  final views = favoriteViews.items.where((v) => ids.add(v.item.id)).toList();
                  final pinnedViews = FavoriteOrder.sort(
                    views.where((v) => v.item.isPinned).toList(),
                    saved,
                    (v) => v.item.id,
                  );
                  final unpinnedViews =
                      views.where((v) => !v.item.isPinned).toList();
                  return state.copyWith(
                    isLoading: false,
                    views: views,
                    pinnedViews: pinnedViews,
                    unpinnedViews: unpinnedViews,
                  );
                },
                (error) {
                  Log.error(error);
                  return state.copyWith(
                    isLoading: false, views: [], pinnedViews: [], unpinnedViews: [],
                  );
                },
              ),
            );
          },
          toggle: (view) async {
            final isFavorited = state.views.any((v) => v.item.id == view.id);
            if (isFavorited) {
              await _service.unpinFavorite(view);
            } else if (state.pinnedViews.length < 3) {
              // pin the view if there are less than 3 pinned views
              await _service.pinFavorite(view);
            }

            await _service.toggleFavorite(view.id);
            if (!isClosed) add(const FavoriteEvent.fetchFavorites());
          },
          pin: (view) async {
            await _service.pinFavorite(view);
            add(const FavoriteEvent.fetchFavorites());
          },
          unpin: (view) async {
            await _service.unpinFavorite(view);
            add(const FavoriteEvent.fetchFavorites());
          },
          reorder: (oldIndex, newIndex) async {
            if (isReordering) return;
            final pinned = state.pinnedViews.toList();
            final reordered = FavoriteOrder.reorder(pinned, oldIndex, newIndex);
            if (reordered == null) return;
            isReordering = true;
            ++_fetchRevision;
            emit(state.copyWith(pinnedViews: reordered));
            try {
              final storage = getIt<KeyValueStorage>();
              final saved = FavoriteOrder.decode(await storage.get(_orderKey));
              final ids = reordered.map((v) => v.item.id).toList();
              // IDs are globally unique; preserve the saved order for other
              // workspaces without changing favorite membership or timestamps.
              await storage.set(_orderKey, jsonEncode([
                ...saved.where((id) => !ids.contains(id)),
                ...ids,
              ]),);
            } catch (error) {
              Log.error(error);
            } finally {
              isReordering = false;
              if (!isClosed) add(const FavoriteEvent.fetchFavorites());
            }
          },
        );
      },
    );
  }

  void _onFavoritesUpdated(
    FlowyResult<RepeatedViewPB, FlowyError> favoriteOrFailed,
    bool didFavorite,
  ) {
    if (!isClosed && !isReordering) {
      favoriteOrFailed.fold(
        (favorite) => add(const FetchFavorites()),
        (error) => Log.error(error),
      );
    }
  }
}

@freezed
class FavoriteEvent with _$FavoriteEvent {
  const factory FavoriteEvent.initial() = Initial;

  const factory FavoriteEvent.toggle(ViewPB view) = ToggleFavorite;

  const factory FavoriteEvent.fetchFavorites() = FetchFavorites;

  const factory FavoriteEvent.pin(ViewPB view) = PinFavorite;

  const factory FavoriteEvent.unpin(ViewPB view) = UnpinFavorite;

  const factory FavoriteEvent.reorder(int oldIndex, int newIndex) =
      ReorderFavorite;
}

@freezed
class FavoriteState with _$FavoriteState {
  const factory FavoriteState({
    @Default([]) List<SectionViewPB> views,
    @Default([]) List<SectionViewPB> pinnedViews,
    @Default([]) List<SectionViewPB> unpinnedViews,
    @Default(true) bool isLoading,
  }) = _FavoriteState;

  factory FavoriteState.initial() => const FavoriteState();
}
