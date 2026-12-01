import 'package:appflowy/user/application/user_listener.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/user_profile.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:freezed_annotation/freezed_annotation.dart';

part 'settings_user_bloc.freezed.dart';

class SettingsUserViewBloc extends Bloc<SettingsUserEvent, SettingsUserState> {
  SettingsUserViewBloc(this.userProfile)
      : _userListener = UserListener(userProfile: userProfile),
        _userService = UserBackendService(userId: userProfile.id),
        super(SettingsUserState.initial(userProfile)) {
    _dispatch();
  }

  final UserBackendService _userService;
  final UserListener _userListener;
  final UserProfilePB userProfile;

  @override
  Future<void> close() async {
    await _userListener.stop();
    return super.close();
  }

  void _dispatch() {
    on<SettingsUserEvent>(
      (event, emit) async {
        await event.when(
          initial: () async {
            _loadUserProfile();
            _userListener.start(onProfileUpdated: _profileUpdated);
          },
          didReceiveUserProfile: (UserProfilePB newUserProfile) {
            emit(
              state.copyWith(
                userProfile: newUserProfile,
                successOrFailure: FlowyResult.success(null),
              ),
            );
          },
          updateUserName: (String name) =>
              _updateUserProfile(emit, name: name),
          updateUserIcon: (String iconUrl) =>
              _updateUserProfile(emit, iconUrl: iconUrl),
          updateUserEmail: (String email) =>
              _updateUserProfile(emit, email: email),
          updateUserPassword: (String oldPassword, String newPassword) =>
              _updateUserProfile(emit, password: newPassword),
          removeUserIcon: () => _updateUserProfile(emit, iconUrl: ''),
        );
      },
    );
  }

  Future<void> _updateUserProfile(
    Emitter<SettingsUserState> emit, {
    String? name,
    String? password,
    String? email,
    String? iconUrl,
  }) async {
    emit(state.copyWith(successOrFailure: FlowyResult.success(null)));
    final result = await _userService.updateUserProfile(
      name: name,
      password: password,
      email: email,
      iconUrl: iconUrl,
    );
    if (emit.isDone) return;
    result.fold(
      (_) {},
      (error) {
        Log.error(error);
        emit(
          state.copyWith(
            successOrFailure: FlowyResult.failure(error.msg),
          ),
        );
      },
    );
  }

  void _loadUserProfile() {
    UserBackendService.getCurrentUserProfile().then((result) {
      if (isClosed) {
        return;
      }

      result.fold(
        (userProfile) => add(
          SettingsUserEvent.didReceiveUserProfile(userProfile),
        ),
        (err) => Log.error(err),
      );
    });
  }

  void _profileUpdated(
    FlowyResult<UserProfilePB, FlowyError> userProfileOrFailed,
  ) =>
      userProfileOrFailed.fold(
        (newUserProfile) =>
            add(SettingsUserEvent.didReceiveUserProfile(newUserProfile)),
        (err) => Log.error(err),
      );
}

@freezed
class SettingsUserEvent with _$SettingsUserEvent {
  const factory SettingsUserEvent.initial() = _Initial;
  const factory SettingsUserEvent.updateUserName({
    required String name,
  }) = _UpdateUserName;
  const factory SettingsUserEvent.updateUserEmail({
    required String email,
  }) = _UpdateEmail;
  const factory SettingsUserEvent.updateUserIcon({
    required String iconUrl,
  }) = _UpdateUserIcon;
  const factory SettingsUserEvent.updateUserPassword({
    required String oldPassword,
    required String newPassword,
  }) = _UpdateUserPassword;
  const factory SettingsUserEvent.removeUserIcon() = _RemoveUserIcon;
  const factory SettingsUserEvent.didReceiveUserProfile(
    UserProfilePB newUserProfile,
  ) = _DidReceiveUserProfile;
}

@freezed
class SettingsUserState with _$SettingsUserState {
  const factory SettingsUserState({
    required UserProfilePB userProfile,
    required FlowyResult<void, String> successOrFailure,
  }) = _SettingsUserState;

  factory SettingsUserState.initial(UserProfilePB userProfile) =>
      SettingsUserState(
        userProfile: userProfile,
        successOrFailure: FlowyResult.success(null),
      );
}
