import 'package:appflowy/core/helpers/url_launcher.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/show_mobile_bottom_sheet.dart';
import 'package:appflowy/mobile/presentation/setting/widgets/mobile_setting_trailing.dart';
import 'package:appflowy/mobile/presentation/widgets/widgets.dart';
import 'package:appflowy/shared/appflowy_cache_manager.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/util/share_log_files.dart';
import 'package:appflowy/workspace/presentation/settings/pages/fix_data_widget.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

import 'widgets/widgets.dart';

class SupportSettingGroup extends StatelessWidget {
  const SupportSettingGroup({
    super.key,
  });

  @override
  Widget build(BuildContext context) {
    return MobileSettingGroup(
        groupTitle: LocaleKeys.settings_mobile_support.tr(),
        settingItemList: [
          MobileSettingItem(
            name: LocaleKeys.questionBubble_helpAndDocumentation.tr(),
            trailing: MobileSettingTrailing(
              text: '',
            ),
            onTap: () => afLaunchUrlString('https://docs.hambaft.ir/'),
          ),
          MobileSettingItem(
            name: LocaleKeys.workspace_errorActions_reportIssue.tr(),
            trailing: MobileSettingTrailing(
              text: '',
            ),
            onTap: () {
              showMobileBottomSheet(
                context,
                showDragHandle: true,
                showHeader: true,
                title: LocaleKeys.questionBubble_helpAndDocumentation.tr(),
                backgroundColor: Theme.of(context).colorScheme.surface,
                builder: (context) {
                  return const _ReportIssuesWidget();
                },
              );
            },
          ),
          MobileSettingItem(
            name: LocaleKeys.settings_files_clearCache.tr(),
            trailing: MobileSettingTrailing(
              text: '',
            ),
            onTap: () async {
              await showFlowyMobileConfirmDialog(
                context,
                title: FlowyText(
                  LocaleKeys.settings_files_areYouSureToClearCache.tr(),
                  maxLines: 2,
                ),
                content: FlowyText(
                  LocaleKeys.settings_files_clearCacheDesc.tr(),
                  fontSize: 12,
                  maxLines: 4,
                ),
                actionButtonTitle: LocaleKeys.button_yes.tr(),
                onActionButtonPressed: () async {
                  await getIt<FlowyCacheManager>().clearAllCache();
                  // check the workspace and space health
                  await WorkspaceDataManager.checkViewHealth(
                    dryRun: false,
                  );
                  if (context.mounted) {
                    showToastNotification(
                      message: LocaleKeys.settings_files_clearCacheSuccess.tr(),
                    );
                  }
                },
              );
            },
          ),
        ],
    );
  }
}

class _ReportIssuesWidget extends StatelessWidget {
  const _ReportIssuesWidget();

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        FlowyOptionTile.text(
          showTopBorder: false,
          text: LocaleKeys.questionBubble_helpAndDocumentation.tr(),
          onTap: () {
            afLaunchUrlString(
              'https://docs.hambaft.ir/',
            );
          },
        ),
        FlowyOptionTile.text(
          showTopBorder: false,
          text: LocaleKeys.workspace_errorActions_exportLogFiles.tr(),
          onTap: () => shareLogFiles(context),
        ),
      ],
    );
  }
}
