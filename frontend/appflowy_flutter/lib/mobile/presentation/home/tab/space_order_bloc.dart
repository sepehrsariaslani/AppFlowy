import 'dart:async';

import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/mobile/presentation/home/tab/mobile_tab_preferences.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:bloc/bloc.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/foundation.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'space_order_bloc.freezed.dart';

enum MobileSpaceTabType {
  // DO NOT CHANGE THE ORDER
  spaces,
  recent,
  favorites,
  shared;

  String get tr {
    switch (this) {
      case MobileSpaceTabType.recent:
        return LocaleKeys.sideBar_RecentSpace.tr();
      case MobileSpaceTabType.spaces:
        return LocaleKeys.sideBar_Spaces.tr();
      case MobileSpaceTabType.favorites:
        return LocaleKeys.sideBar_favoriteSpace.tr();
      case MobileSpaceTabType.shared:
        return 'notionUi.sharedSpace'.tr();
    }
  }
}

class SpaceOrderBloc extends Bloc<SpaceOrderEvent, SpaceOrderState> {
  SpaceOrderBloc({String accountId = '', String workspaceId = ''})
      : _store = MobileTabPreferenceStore(getIt<KeyValueStorage>(),
          MobileTabPreferenceStore.scopedKey(accountId, workspaceId),),
        super(const SpaceOrderState()) {
    on<SpaceOrderEvent>((event, emit) async {
      await event.when(
        initial: () async {
          final revision = ++_revision;
          try {
            final snapshot = await _store.read(MobileSpaceTabType.values.length);
            if (isClosed || emit.isDone || revision != _revision) return;
            _apply(snapshot, emit);
          } catch (error) {
            Log.error(error);
            if (!isClosed && !emit.isDone && revision == _revision) {
              emit(state.copyWith(isLoading: false));
            }
          }
        },
        open: (index) {
          if (state.isLoading) return;
          final snapshot = _snapshot;
          final next = snapshot.select(index);
          if (next.selected == snapshot.selected) return;
          ++_revision;
          _apply(next, emit);
          _save(next);
        },
        reorder: (from, to) {
          if (state.isLoading) return;
          final snapshot = _snapshot;
          final next = snapshot.reorder(from, to);
          if (identical(next, snapshot)) return;
          ++_revision;
          _apply(next, emit);
          _save(next);
        },
      );
    });
  }

  final MobileTabPreferenceStore _store;
  int _revision = 0;

  MobileTabPreferences get _snapshot => MobileTabPreferences(
    order: state.tabsOrder.map((tab) => tab.index), selected: state.defaultTab.index,
    count: MobileSpaceTabType.values.length,);

  void _apply(MobileTabPreferences snapshot, Emitter<SpaceOrderState> emit) {
    emit(state.copyWith(
      tabsOrder: snapshot.order.map((id) => MobileSpaceTabType.values[id]).toList(),
      defaultTab: MobileSpaceTabType.values[snapshot.selected],
      isLoading: false,
    ),);
  }

  void _save(MobileTabPreferences snapshot) {
    unawaited(_store.write(snapshot).catchError((Object error) => Log.error(error)));
  }
}

@freezed
class SpaceOrderEvent with _$SpaceOrderEvent {
  const factory SpaceOrderEvent.initial() = Initial;
  const factory SpaceOrderEvent.open(int index) = Open;
  const factory SpaceOrderEvent.reorder(int from, int to) = Reorder;
}

@freezed
class SpaceOrderState with _$SpaceOrderState {
  const factory SpaceOrderState({
    @Default(MobileSpaceTabType.spaces) MobileSpaceTabType defaultTab,
    @Default(MobileSpaceTabType.values) List<MobileSpaceTabType> tabsOrder,
    @Default(true) bool isLoading,
  }) = _SpaceOrderState;

  factory SpaceOrderState.initial() => const SpaceOrderState();
}
