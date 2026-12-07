import 'dart:io';

import 'package:appflowy/core/helpers/url_launcher.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_service.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/style_widget/button.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flowy_infra_ui/style_widget/text.dart';
import 'package:flowy_infra_ui/widget/flowy_tooltip.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

class FlowyErrorPage extends StatelessWidget {
  factory FlowyErrorPage.error(
    Error e, {
    required String howToFix,
    Key? key,
    List<Widget>? actions,
  }) =>
      FlowyErrorPage._(
        e.toString(),
        stackTrace: e.stackTrace?.toString(),
        howToFix: howToFix,
        key: key,
        actions: actions,
      );

  factory FlowyErrorPage.message(
    String message, {
    required String howToFix,
    String? stackTrace,
    Key? key,
    List<Widget>? actions,
  }) =>
      FlowyErrorPage._(
        message,
        key: key,
        stackTrace: stackTrace,
        howToFix: howToFix,
        actions: actions,
      );

  factory FlowyErrorPage.exception(
    Exception e, {
    required String howToFix,
    String? stackTrace,
    Key? key,
    List<Widget>? actions,
  }) =>
      FlowyErrorPage._(
        e.toString(),
        stackTrace: stackTrace,
        key: key,
        howToFix: howToFix,
        actions: actions,
      );

  const FlowyErrorPage._(
    this.message, {
    required this.howToFix,
    this.stackTrace,
    super.key,
    this.actions,
  });

  static const _titleFontSize = 24.0;
  static const _titleToMessagePadding = 8.0;

  final List<Widget>? actions;
  final String howToFix;
  final String message;
  final String? stackTrace;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(8.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          FlowyText.medium(
            LocaleKeys.errorDialog_title.tr(),
            fontSize: _titleFontSize,
          ),
          const SizedBox(height: _titleToMessagePadding),
          Listener(
            behavior: HitTestBehavior.translucent,
            onPointerDown: (_) async {
              await getIt<ClipboardService>().setData(
                ClipboardServiceData(plainText: message),
              );
              if (context.mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                    backgroundColor:
                        Theme.of(context).colorScheme.surfaceContainerHighest,
                    content: FlowyText(
                      'Message copied to clipboard',
                      fontSize: kIsWeb || !Platform.isIOS && !Platform.isAndroid
                          ? 14
                          : 12,
                    ),
                  ),
                );
              }
            },
            child: FlowyHover(
              style: HoverStyle(
                backgroundColor:
                    Theme.of(context).colorScheme.tertiaryContainer,
              ),
              cursor: SystemMouseCursors.click,
              child: FlowyTooltip(
                message: 'Click to copy message',
                child: Padding(
                  padding: const EdgeInsets.all(4),
                  child: FlowyText.semibold(message, maxLines: 10),
                ),
              ),
            ),
          ),
          const SizedBox(height: _titleToMessagePadding),
          FlowyText.regular(howToFix, maxLines: 10),
          const SizedBox(height: _titleToMessagePadding),
          const HelpCenterButton(),
          const SizedBox(height: _titleToMessagePadding),
          if (stackTrace != null) StackTracePreview(stackTrace!),
          if (actions != null)
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: actions!,
            ),
        ],
      ),
    );
  }
}

class StackTracePreview extends StatelessWidget {
  const StackTracePreview(
    this.stackTrace, {
    super.key,
  });

  final String stackTrace;

  @override
  Widget build(BuildContext context) {
    return ConstrainedBox(
      constraints: const BoxConstraints(
        minWidth: 350,
        maxWidth: 450,
      ),
      child: Card(
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(8),
        ),
        clipBehavior: Clip.antiAlias,
        margin: EdgeInsets.zero,
        child: Padding(
          padding: const EdgeInsets.all(8.0),
          child: Column(
            children: [
              const Align(
                alignment: Alignment.centerLeft,
                child: FlowyText.semibold(
                  "Stack Trace",
                ),
              ),
              Container(
                height: 120,
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: SingleChildScrollView(
                  child: Text(
                    stackTrace,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
              ),
              Align(
                alignment: Alignment.centerRight,
                child: FlowyButton(
                  hoverColor: AFThemeExtension.of(context).onBackground,
                  text: const FlowyText(
                    "Copy",
                  ),
                  useIntrinsicWidth: true,
                  onTap: () => getIt<ClipboardService>().setData(
                    ClipboardServiceData(plainText: stackTrace),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class HelpCenterButton extends StatelessWidget {
  const HelpCenterButton({super.key});

  static const _height = 32.0;

  @override
  Widget build(BuildContext context) {
    return FlowyButton(
      leftIconSize: const Size.square(_height),
      text: FlowyText(LocaleKeys.questionBubble_helpAndDocumentation.tr()),
      useIntrinsicWidth: true,
      onTap: () async {
        await afLaunchUrlString('https://docs.hambaft.ir/');
      },
    );
  }
}
