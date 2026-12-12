import 'package:appflowy/core/helpers/url_launcher.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/copy_and_paste/clipboard_service.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:universal_platform/universal_platform.dart';

class AppFlowyErrorPage extends StatelessWidget {
  const AppFlowyErrorPage({
    super.key,
    this.error,
  });

  final FlowyError? error;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final mobile = UniversalPlatform.isMobile;
    return SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 420),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(Icons.error_outline, size: 32, color: colors.error),
              const SizedBox(height: 12),
              Text(
                LocaleKeys.error_syncError.tr(),
                style: theme.textTheme.titleMedium,
                textAlign: TextAlign.center,
              ),
              if (!mobile && error != null) ...[
                const SizedBox(height: 6),
                Text(error!.code.toString(),
                  style: theme.textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),),
              ],
              const SizedBox(height: 8),
              Text(
                mobile ? LocaleKeys.error_syncErrorHint.tr()
                    : '${LocaleKeys.errorDialog_howToFixFallbackHint1.tr()}${LocaleKeys.questionBubble_helpAndDocumentation.tr()}${LocaleKeys.errorDialog_howToFixFallbackHint2.tr()}',
                style: theme.textTheme.bodyMedium?.copyWith(color: colors.onSurfaceVariant),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: 12),
              Wrap(
                alignment: WrapAlignment.center,
                spacing: 8,
                runSpacing: 4,
                children: [
                  OutlinedButton.icon(
                    onPressed: error == null ? null : () {
                      getIt<ClipboardService>().setPlainText(error.toString());
                      showToastNotification(
                        message: LocaleKeys.message_copy_success.tr(),
                        bottomPadding: 0,
                      );
                    },
                    icon: const Icon(Icons.copy_outlined, size: 16),
                    label: Text(LocaleKeys.error_clickToCopy.tr()),
                  ),
                  if (!mobile)
                    TextButton(
                      onPressed: () => afLaunchUrlString(
                        'https://docs.hambaft.ir/',
                      ),
                      child: Text(LocaleKeys.questionBubble_helpAndDocumentation.tr()),
                    ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
