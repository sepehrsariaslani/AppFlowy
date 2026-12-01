import 'package:appflowy/ai/ai.dart';
import 'package:appflowy/plugins/ai_chat/application/ai_chat_prelude.dart';
import 'package:appflowy/plugins/ai_chat/application/chat_message_height_manager.dart';
import 'package:appflowy/plugins/ai_chat/application/chat_reference_url.dart';
import 'package:appflowy/plugins/ai_chat/presentation/chat_related_question.dart';
import 'package:appflowy/plugins/ai_chat/presentation/message/ai_text_message.dart';
import 'package:appflowy/plugins/ai_chat/presentation/message/error_text_message.dart';
import 'package:appflowy/plugins/ai_chat/presentation/message/message_util.dart';
import 'package:appflowy/plugins/ai_chat/presentation/message/user_text_message.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_chat_core/flutter_chat_core.dart';
import 'package:url_launcher/url_launcher.dart';

class TextMessageWidget extends StatelessWidget {
  const TextMessageWidget({
    super.key,
    required this.message,
    required this.userProfile,
    required this.view,
    this.enableAnimation = true,
  });

  final TextMessage message;
  final UserProfilePB userProfile;
  final ViewPB view;
  final bool enableAnimation;

  @override
  Widget build(BuildContext context) {
    final messageType = onetimeMessageTypeFromMeta(
      message.metadata,
    );

    if (messageType == OnetimeShotType.error) {
      return ChatErrorMessageWidget(
        errorMessage: message.metadata?[errorMessageTextKey] ?? "",
      );
    }

    if (messageType == OnetimeShotType.relatedQuestion) {
      final messages = context.read<ChatBloc>().chatController.messages;
      final lastAIMessage = messages.lastWhere(
        (e) =>
            onetimeMessageTypeFromMeta(e.metadata) == null &&
            (e.author.id == aiResponseUserId || e.author.id == systemUserId),
      );
      final minHeight =
          ChatMessageHeightManager().calculateRelatedQuestionMinHeight(
        messageId: lastAIMessage.id,
      );
      return Container(
        constraints: BoxConstraints(
          minHeight: minHeight,
        ),
        child: RelatedQuestionList(
          relatedQuestions: message.metadata!['questions'],
          onQuestionSelected: (question) {
            final bloc = context.read<AIPromptInputBloc>();
            final showPredefinedFormats = bloc.state.showPredefinedFormats;
            final predefinedFormat = bloc.state.predefinedFormat;

            context.read<ChatBloc>().add(
                  ChatEvent.sendMessage(
                    message: question,
                    format: showPredefinedFormats ? predefinedFormat : null,
                  ),
                );
          },
        ),
      );
    }

    if (message.author.id == userProfile.id.toString() ||
        isOtherUserMessage(message)) {
      return ChatUserMessageWidget(
        user: message.author,
        message: message,
      );
    }

    final stream = message.metadata?["$AnswerStream"];
    final questionId = message.metadata?[messageQuestionIdKey];
    final refSourceJsonString =
        message.metadata?[messageRefSourceJsonStringKey] as String?;

    return BlocSelector<ChatSelectMessageBloc, ChatSelectMessageState, bool>(
      selector: (state) => state.isSelectingMessages,
      builder: (context, isSelectingMessages) {
        return BlocBuilder<ChatBloc, ChatState>(
          buildWhen: (previous, current) =>
              previous.promptResponseState != current.promptResponseState,
          builder: (context, state) {
            final chatController = context.read<ChatBloc>().chatController;
            final messages = chatController.messages
                .where((e) => onetimeMessageTypeFromMeta(e.metadata) == null);
            final isLastMessage =
                messages.isEmpty ? false : messages.last.id == message.id;
            final hasRelatedQuestions = state.promptResponseState ==
                PromptResponseState.relatedQuestionsReady;
            return ChatAIMessageWidget(
              user: message.author,
              messageUserId: message.id,
              message: message,
              stream: stream is AnswerStream ? stream : null,
              questionId: questionId,
              chatId: view.id,
              refSourceJsonString: refSourceJsonString,
              isStreaming: !state.promptResponseState.isReady,
              isLastMessage: isLastMessage,
              hasRelatedQuestions: hasRelatedQuestions,
              isSelectingMessages: isSelectingMessages,
              enableAnimation: enableAnimation,
              onSelectedMetadata: (metadata) =>
                  _onSelectMetadata(context, metadata),
              onRegenerate: () => context
                  .read<ChatBloc>()
                  .add(ChatEvent.regenerateAnswer(message.id, null, null)),
              onChangeFormat: (format) => context
                  .read<ChatBloc>()
                  .add(ChatEvent.regenerateAnswer(message.id, format, null)),
              onChangeModel: (model) => context
                  .read<ChatBloc>()
                  .add(ChatEvent.regenerateAnswer(message.id, null, model)),
              onStopStream: () => context.read<ChatBloc>().add(
                    const ChatEvent.stopStream(),
                  ),
            );
          },
        );
      },
    );
  }

  void _onSelectMetadata(
    BuildContext context,
    ChatMessageRefSource metadata,
  ) async {
    // When the source of metatdata is appflowy, which means it is a appflowy page
    if (metadata.source == "appflowy") {
      final sidebarView =
          await ViewBackendService.getView(metadata.id).toNullable();
      if (context.mounted) {
        openPageFromMessage(context, sidebarView);
      }
      return;
    }

    if (metadata.source == "web") {
      final uri = chatReferenceWebUrl(metadata);
      var opened = false;
      try {
        if (uri != null) opened = await launchUrl(uri);
      } catch (_) {
        Log.error('Failed to open chat reference');
      }
      if (!opened && context.mounted) {
        showToastNotification(
          message: 'notionUi.embedOpenFailed'.tr(),
          type: ToastificationType.error,
        );
      }
    }
  }
}
