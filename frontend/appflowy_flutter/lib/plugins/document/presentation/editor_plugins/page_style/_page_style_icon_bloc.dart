import 'package:appflowy/shared/icon_emoji_picker/flowy_icon_emoji_picker.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part '_page_style_icon_bloc.freezed.dart';

class PageStyleIconBloc extends Bloc<PageStyleIconEvent, PageStyleIconState> {
  PageStyleIconBloc({
    required this.view,
  })  : _viewListener = ViewListener(viewId: view.id),
        super(PageStyleIconState.initial()) {
    on<PageStyleIconEvent>(
      (event, emit) async {
        await event.when(
          initial: () async {
            add(
              PageStyleIconEvent.updateIcon(
                view.icon.toEmojiIconData(),
                false,
              ),
            );
            _viewListener?.start(
              onViewUpdated: (view) {
                add(
                  PageStyleIconEvent.updateIcon(
                    view.icon.toEmojiIconData(),
                    false,
                  ),
                );
              },
            );
          },
          updateIcon: (icon, shouldUpdateRemote) async {
            if (shouldUpdateRemote && icon != null) {
              if (!await canWriteView(view.id)) return;
              final result = await ViewBackendService.updateViewIcon(
                view: view,
                viewIcon: icon,
              );
              if (result.isFailure) {
                Log.error('Failed to update page icon: ${result.getFailure()}');
                return;
              }
            }
            emit(state.copyWith(icon: icon));
          },
        );
      },
    );
  }

  final ViewPB view;
  final ViewListener? _viewListener;

  @override
  Future<void> close() {
    _viewListener?.stop();
    return super.close();
  }
}

@freezed
class PageStyleIconEvent with _$PageStyleIconEvent {
  const factory PageStyleIconEvent.initial() = Initial;

  const factory PageStyleIconEvent.updateIcon(
    EmojiIconData? icon,
    bool shouldUpdateRemote,
  ) = UpdateIconInner;
}

@freezed
class PageStyleIconState with _$PageStyleIconState {
  const factory PageStyleIconState({
    @Default(null) EmojiIconData? icon,
  }) = _PageStyleIconState;

  factory PageStyleIconState.initial() => const PageStyleIconState();
}
