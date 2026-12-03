import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

class SidebarUpgradeApplicationButton extends StatelessWidget {
  const SidebarUpgradeApplicationButton({
    super.key,
    required this.onUpdateButtonTap,
    required this.onCloseButtonTap,
  });

  final VoidCallback onUpdateButtonTap;
  final VoidCallback onCloseButtonTap;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // title
          _buildTitle(),
          const VSpace(2),
          // description
          _buildDescription(),
          const VSpace(10),
          // update button
          _buildUpdateButton(context),
        ],
      ),
    );
  }

  Widget _buildTitle() {
    return Row(
      children: [
        const FlowySvg(
          FlowySvgs.sidebar_upgrade_version_s,
          blendMode: null,
        ),
        const HSpace(6),
        Expanded(
          child: FlowyText.medium(
            LocaleKeys.autoUpdate_bannerUpdateTitle.tr(),
            fontSize: 14,
            figmaLineHeight: 18,
            maxLines: 2,
          ),
        ),
        Tooltip(
          message: 'autoUpdate.dismissUpdate'.tr(),
          child: FlowyButton(
            useIntrinsicWidth: true,
            text: const FlowySvg(FlowySvgs.upgrade_close_s),
            onTap: onCloseButtonTap,
          ),
        ),
      ],
    );
  }

  Widget _buildDescription() {
    return Opacity(
      opacity: 0.7,
      child: FlowyText(
        LocaleKeys.autoUpdate_bannerUpdateDescription.tr(),
        fontSize: 13,
        figmaLineHeight: 16,
        maxLines: null,
      ),
    );
  }

  Widget _buildUpdateButton(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return TextButton(
      onPressed: onUpdateButtonTap,
      style: TextButton.styleFrom(
        backgroundColor: colors.primary,
        foregroundColor: colors.onPrimary,
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        minimumSize: const Size(0, 36),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      ),
      child: FlowyText.medium(
        LocaleKeys.autoUpdate_settingsUpdateButton.tr(),
        color: colors.onPrimary,
        fontSize: 12.0,
        figmaLineHeight: 15.0,
      ),
    );
  }
}
