import 'dart:convert';

import 'package:appflowy/core/config/kv.dart';
import 'package:appflowy/core/config/kv_keys.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'folder_bloc.freezed.dart';

enum FolderSpaceType {
  favorite,
  private,
  public,
  unknown;

  ViewSectionPB get toViewSectionPB {
    switch (this) {
      case FolderSpaceType.private:
        return ViewSectionPB.Private;
      case FolderSpaceType.public:
        return ViewSectionPB.Public;
      case FolderSpaceType.favorite:
      case FolderSpaceType.unknown:
        throw UnimplementedError();
    }
  }
}

class FolderBloc extends Bloc<FolderEvent, FolderState> {
  FolderBloc({
    required FolderSpaceType type,
  }) : super(FolderState.initial(type)) {
    on<FolderEvent>((event, emit) async {
      await event.map(
        initial: (e) async {
          // fetch the expand status
          final isExpanded = await _getFolderExpandStatus();
          emit(state.copyWith(isExpanded: isExpanded));
        },
        expandOrUnExpand: (e) async {
          final isExpanded = e.isExpanded ?? !state.isExpanded;
          emit(state.copyWith(isExpanded: isExpanded));
          await _setFolderExpandStatus(isExpanded);
        },
      );
    });
  }

  // Folder flags are separate from page expansion IDs. Persist explicit
  // false values (missing keys retain the legacy default expanded).
  static Future<void> _tail = Future<void>.value();

  Future<void> _setFolderExpandStatus(bool isExpanded) {
    final operation = _tail.then((_) async {
      final storage = getIt<KeyValueStorage>();
      final map = _decode(await storage.get(KVKeys.expandedFolders));
      map[state.type.name] = isExpanded;
      await storage.set(KVKeys.expandedFolders, jsonEncode(map));
    });
    _tail = operation.then<void>((_) {}, onError: (Object _, StackTrace __) {});
    return operation;
  }

  Future<bool> _getFolderExpandStatus() async {
    await _tail;
    final storage = getIt<KeyValueStorage>();
    final map = _decode(await storage.get(KVKeys.expandedFolders));
    return map[state.type.name] != false;
  }

  static Map<String, dynamic> _decode(String? raw) {
    if (raw == null) return {};
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) return decoded;
    } on FormatException {
      return {};
    }
    return {};
  }

}

@freezed
class FolderEvent with _$FolderEvent {
  const factory FolderEvent.initial() = Initial;
  const factory FolderEvent.expandOrUnExpand({
    bool? isExpanded,
  }) = ExpandOrUnExpand;
}

@freezed
class FolderState with _$FolderState {
  const factory FolderState({
    required FolderSpaceType type,
    required bool isExpanded,
  }) = _FolderState;

  factory FolderState.initial(
    FolderSpaceType type,
  ) =>
      FolderState(
        type: type,
        isExpanded: true,
      );
}
