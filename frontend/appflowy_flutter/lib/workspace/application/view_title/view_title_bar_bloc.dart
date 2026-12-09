import 'dart:async';
import 'package:appflowy/core/notification/folder_notification.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/notification.pb.dart';
import 'package:appflowy_backend/rust_stream.dart';
import 'package:appflowy/plugins/trash/application/prelude.dart';
import 'package:appflowy/workspace/application/view/prelude.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/trash.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'view_title_bar_bloc.freezed.dart';

class ViewTitleBarBloc extends Bloc<ViewTitleBarEvent, ViewTitleBarState> {
  ViewTitleBarBloc({required this.view}) : super(ViewTitleBarState.initial()) {
    on<ViewTitleBarEvent>(
      (event, emit) async {
        await event.when(
          reload: () async {
            final revision = ++_revision;
            final List<ViewPB> ancestors =
                await ViewBackendService.getViewAncestors(view.id).fold(
              (s) => s.items,
              (f) => [],
            );

            final ids = {view.id, ...ancestors.map((v) => v.id)};
            final isDeleted = (await trashService.readTrash()).fold(
              (s) => s.items.any((t) => ids.contains(t.id)),
              (f) => state.isDeleted,
            );
            if (isClosed || emit.isDone || revision != _revision) return;

            emit(state.copyWith(ancestors: ancestors, isDeleted: isDeleted));
          },
          trashUpdated: (trash) {
            ++_revision;
            final ids = {view.id, ...state.ancestors.map((v) => v.id)};
            emit(state.copyWith(isDeleted: trash.any((t) => ids.contains(t.id))));
            _scheduleReload();
          },
        );
      },
    );

    trashService = TrashService();
    viewListener = ViewListener(viewId: view.id)
      ..start(
        onViewUpdated: (_) => _scheduleReload(),
        onViewChildViewsUpdated: (_) {
          if (!isClosed) {
            add(const ViewTitleBarEvent.reload());
          }
        },
      );
    trashListener = TrashListener()
      ..start(
        trashUpdated: (trashOrFailed) {
          final trash = trashOrFailed.toNullable();
          if (trash != null && !isClosed) {
            add(ViewTitleBarEvent.trashUpdated(trash: trash));
          }
        },
      );

    final parser = FolderNotificationParser(callback: (type, result) {
      if (isClosed || result.isFailure) return;
      switch (type) {
        case FolderNotification.DidUpdateView:
        case FolderNotification.DidUpdateChildViews:
        case FolderNotification.DidUpdateSectionViews:
        case FolderNotification.DidUpdateSharedViews:
        case FolderNotification.DidRestoreView:
        case FolderNotification.DidMoveViewToTrash:
        case FolderNotification.DidDeleteView:
          _scheduleReload();
          break;
        default: break;
      }
    },);
    _subscription = RustStreamReceiver.listen(parser.parse);
    add(const ViewTitleBarEvent.reload());
  }

  Timer? _timer;
  StreamSubscription<dynamic>? _subscription;
  int _revision = 0;

  void _scheduleReload() {
    if (isClosed) return;
    _timer?.cancel();
    _timer = Timer(const Duration(milliseconds: 150), () {
      if (!isClosed) add(const ViewTitleBarEvent.reload());
    });
  }

  final ViewPB view;
  late final TrashService trashService;
  late final ViewListener viewListener;
  late final TrashListener trashListener;

  @override
  Future<void> close() async {
    ++_revision;
    _timer?.cancel();
    await _subscription?.cancel();
    await trashListener.close();
    await viewListener.stop();
    return super.close();
  }
}

@freezed
class ViewTitleBarEvent with _$ViewTitleBarEvent {
  const factory ViewTitleBarEvent.reload() = Reload;
  const factory ViewTitleBarEvent.trashUpdated({
    required List<TrashPB> trash,
  }) = TrashUpdated;
}

@freezed
class ViewTitleBarState with _$ViewTitleBarState {
  const factory ViewTitleBarState({
    required List<ViewPB> ancestors,
    @Default(false) bool isDeleted,
  }) = _ViewTitleBarState;

  factory ViewTitleBarState.initial() => const ViewTitleBarState(ancestors: []);
}
