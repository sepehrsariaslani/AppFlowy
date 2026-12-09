import 'package:appflowy/plugins/trash/application/trash_listener.dart';
import 'package:appflowy/plugins/trash/application/trash_service.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/trash.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'trash_bloc.freezed.dart';

class TrashBloc extends Bloc<TrashEvent, TrashState> {
  TrashBloc()
      : _service = TrashService(),
        _listener = TrashListener(),
        super(TrashState.init()) {
    _dispatch();
  }

  final TrashService _service;
  final TrashListener _listener;
  bool _mutationInProgress = false;
  bool _initialized = false;
  int _readRevision = 0;

  void _dispatch() {
    on<TrashEvent>((event, emit) async {
      await event.map(
        initial: (e) async {
          if (!_initialized) {
            _initialized = true;
            _listener.start(trashUpdated: _listenTrashUpdated);
          }
          final revision = ++_readRevision;
          final result = await _service.readTrash();
          if (isClosed || emit.isDone || revision != _readRevision) return;

          emit(
            result.fold(
              (object) => state.copyWith(
                objects: object.items,
                successOrFailure: FlowyResult.success(null),
              ),
              (error) =>
                  state.copyWith(successOrFailure: FlowyResult.failure(error)),
            ),
          );
        },
        didReceiveTrash: (e) async {
          ++_readRevision;
          emit(state.copyWith(objects: e.trash));
        },
        putback: (e) async {
          if (!state.objects.any((item) => item.id == e.trashId)) return;
          await _mutate(() => TrashService.putback(e.trashId), emit);
        },
        delete: (e) async {
          if (!state.objects.any((item) => item.id == e.trash.id)) return;
          await _mutate(() => _service.deleteViews([e.trash.id]), emit);
        },
        deleteAll: (e) async {
          if (state.objects.isEmpty) return;
          await _mutate(_service.deleteAll, emit);
        },
        restoreAll: (e) async {
          if (state.objects.isEmpty) return;
          await _mutate(_service.restoreAll, emit);
        },
      );
    });
  }

  Future<void> _mutate(
    Future<FlowyResult<void, FlowyError>> Function() action,
    Emitter<TrashState> emit,
  ) async {
    if (_mutationInProgress) return;
    _mutationInProgress = true;
    ++_readRevision;
    try {
      final result = await action();
      if (isClosed || emit.isDone) return;
      if (result.isFailure) {
        emit(state.copyWith(successOrFailure: FlowyResult.failure(result.getFailure())));
        return;
      }
      // Acknowledge only successful operations. Re-read authoritative trash
      // so a delayed notification cannot leave a deleted row on screen.
      final revision = ++_readRevision;
      final refreshed = await _service.readTrash();
      if (isClosed || emit.isDone) return;
      if (revision == _readRevision) {
        emit(refreshed.fold(
          (items) => state.copyWith(objects: items.items,
              successOrFailure: FlowyResult.success(null),),
          (error) => state.copyWith(successOrFailure: FlowyResult.failure(error)),
        ),);
      }
    } catch (error) {
      Log.error(error);
      if (!isClosed && !emit.isDone) {
        emit(state.copyWith(successOrFailure:
            FlowyResult.failure(FlowyError(msg: error.toString())),),);
      }
    } finally {
      _mutationInProgress = false;
    }
  }

  void _listenTrashUpdated(
    FlowyResult<List<TrashPB>, FlowyError> trashOrFailed,
  ) {
    trashOrFailed.fold(
      (trash) {
        if (!isClosed) add(TrashEvent.didReceiveTrash(trash));
      },
      (error) {
        Log.error(error);
      },
    );
  }

  @override
  Future<void> close() async {
    await _listener.close();
    return super.close();
  }
}

@freezed
class TrashEvent with _$TrashEvent {
  const factory TrashEvent.initial() = Initial;
  const factory TrashEvent.didReceiveTrash(List<TrashPB> trash) = ReceiveTrash;
  const factory TrashEvent.putback(String trashId) = Putback;
  const factory TrashEvent.delete(TrashPB trash) = Delete;
  const factory TrashEvent.restoreAll() = RestoreAll;
  const factory TrashEvent.deleteAll() = DeleteAll;
}

@freezed
class TrashState with _$TrashState {
  const factory TrashState({
    required List<TrashPB> objects,
    required FlowyResult<void, FlowyError> successOrFailure,
  }) = _TrashState;

  factory TrashState.init() => TrashState(
        objects: [],
        successOrFailure: FlowyResult.success(null),
      );
}
