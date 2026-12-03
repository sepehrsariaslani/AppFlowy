import 'package:appflowy/user/application/user_service.dart';

/// Bind a multi-step form submission to the actual local account/workspace.
/// Never persist tokens, emails or profile names.
class FormSubmissionSession {
  const FormSubmissionSession(this.userId, this.workspaceId);

  final String userId;
  final String workspaceId;

  static Future<FormSubmissionSession?> capture() async {
    try {
      final profile = await UserBackendService.getCurrentUserProfile();
      final workspace = await UserBackendService.getCurrentWorkspace();
      if (profile.isFailure || workspace.isFailure) return null;
      final id = profile.getOrThrow().id.toString();
      final workspaceId = workspace.getOrThrow().id;
      if (!RegExp(r'^[1-9][0-9]{0,18}$').hasMatch(id) || workspaceId.isEmpty) return null;
      return FormSubmissionSession(id, workspaceId);
    } catch (_) {
      return null;
    }
  }

  bool matches(FormSubmissionSession? other) =>
      other != null && other.userId == userId && other.workspaceId == workspaceId;

  Future<bool> isCurrent() async => matches(await capture());
}
