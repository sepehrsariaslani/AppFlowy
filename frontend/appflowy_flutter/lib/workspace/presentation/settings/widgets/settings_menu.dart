import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/shared/feature_flags.dart';
import 'package:appflowy/workspace/application/settings/settings_dialog_bloc.dart';
import 'package:appflowy/workspace/presentation/settings/widgets/settings_menu_element.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

class SettingsMenu extends StatefulWidget {
  const SettingsMenu({
    super.key,
    required this.changeSelectedPage,
    required this.currentPage,
    required this.userProfile,
    required this.isBillingEnabled,
    required this.currentUserRole,
  });

  final Function changeSelectedPage;
  final SettingsPage currentPage;
  final UserProfilePB userProfile;
  final bool isBillingEnabled;
  final AFRolePB? currentUserRole;

  @override
  State<SettingsMenu> createState() => _SettingsMenuState();
}

class _SettingsMenuState extends State<SettingsMenu> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    final entries = <SettingsMenuElement>[
            SettingsMenuElement(
              page: SettingsPage.account,
              selectedPage: widget.currentPage,
              label: LocaleKeys.settings_accountPage_menuLabel.tr(),
              icon: const FlowySvg(FlowySvgs.settings_page_user_m),
              changeSelectedPage: widget.changeSelectedPage,
            ),
            SettingsMenuElement(
              page: SettingsPage.workspace,
              selectedPage: widget.currentPage,
              label: LocaleKeys.settings_workspacePage_menuLabel.tr(),
              icon: const FlowySvg(FlowySvgs.settings_page_workspace_m),
              changeSelectedPage: widget.changeSelectedPage,
            ),
            if (FeatureFlag.membersSettings.isOn &&
                widget.userProfile.workspaceType == WorkspaceTypePB.ServerW &&
                widget.currentUserRole != null &&
                widget.currentUserRole != AFRolePB.Guest)
              SettingsMenuElement(
                page: SettingsPage.member,
                selectedPage: widget.currentPage,
                label: LocaleKeys.settings_appearance_members_label.tr(),
                icon: const FlowySvg(FlowySvgs.settings_page_users_m),
                changeSelectedPage: widget.changeSelectedPage,
              ),
            SettingsMenuElement(
              page: SettingsPage.manageData,
              selectedPage: widget.currentPage,
              label: LocaleKeys.settings_manageDataPage_menuLabel.tr(),
              icon: const FlowySvg(FlowySvgs.settings_page_database_m),
              changeSelectedPage: widget.changeSelectedPage,
            ),
            SettingsMenuElement(
              page: SettingsPage.notifications,
              selectedPage: widget.currentPage,
              label: LocaleKeys.settings_menu_notifications.tr(),
              icon: const FlowySvg(FlowySvgs.settings_page_bell_m),
              changeSelectedPage: widget.changeSelectedPage,
            ),
            SettingsMenuElement(
              page: SettingsPage.cloud,
              selectedPage: widget.currentPage,
              label: LocaleKeys.settings_menu_cloudSettings.tr(),
              icon: const FlowySvg(FlowySvgs.settings_page_cloud_m),
              changeSelectedPage: widget.changeSelectedPage,
            ),
            SettingsMenuElement(
              page: SettingsPage.shortcuts,
              selectedPage: widget.currentPage,
              label: LocaleKeys.settings_shortcutsPage_menuLabel.tr(),
              icon: const FlowySvg(FlowySvgs.settings_page_keyboard_m),
              changeSelectedPage: widget.changeSelectedPage,
            ),
            SettingsMenuElement(
              page: SettingsPage.ai,
              selectedPage: widget.currentPage,
              label: LocaleKeys.settings_aiPage_menuLabel.tr(),
              icon: const FlowySvg(
                FlowySvgs.settings_page_ai_m,
              ),
              changeSelectedPage: widget.changeSelectedPage,
            ),
            if (widget.userProfile.workspaceType == WorkspaceTypePB.ServerW &&
                widget.currentUserRole != null &&
                widget.currentUserRole != AFRolePB.Guest)
              SettingsMenuElement(
                page: SettingsPage.sites,
                selectedPage: widget.currentPage,
                label: LocaleKeys.settings_sites_title.tr(),
                icon: const FlowySvg(FlowySvgs.settings_page_earth_m),
                changeSelectedPage: widget.changeSelectedPage,
              ),
            if (FeatureFlag.planBilling.isOn && widget.isBillingEnabled) ...[
              SettingsMenuElement(
                page: SettingsPage.plan,
                selectedPage: widget.currentPage,
                label: LocaleKeys.settings_planPage_menuLabel.tr(),
                icon: const FlowySvg(FlowySvgs.settings_page_plan_m),
                changeSelectedPage: widget.changeSelectedPage,
              ),
              SettingsMenuElement(
                page: SettingsPage.billing,
                selectedPage: widget.currentPage,
                label: LocaleKeys.settings_billingPage_menuLabel.tr(),
                icon: const FlowySvg(FlowySvgs.settings_page_credit_card_m),
                changeSelectedPage: widget.changeSelectedPage,
              ),
            ],
            if (kDebugMode)
              SettingsMenuElement(
                // no need to translate this page
                page: SettingsPage.featureFlags,
                selectedPage: widget.currentPage,
                label: 'Feature Flags',
                icon: const Icon(
                  Icons.flag,
                  size: 20,
                ),
                changeSelectedPage: widget.changeSelectedPage,
              ),
    ];
    final query = _query.trim().toLowerCase();
    final filtered = entries.where((entry) => entry.label.toLowerCase().contains(query)).toList();
    return Container(
      color: Theme.of(context).colorScheme.surfaceContainerHighest,
      child: Column(children: [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(10, 14, 10, 8),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(LocaleKeys.settings_title.tr(), style: theme.textStyle.body.enhanced(
              color: theme.textColorScheme.secondary)),
            const SizedBox(height: 8),
            TextField(
              onChanged: (value) => setState(() => _query = value),
              decoration: InputDecoration(
                isDense: true,
                prefixIcon: const Icon(Icons.search, size: 16),
                hintText: 'notionUi.searchSettings'.tr(),
              ),
            ),
          ]),
        ),
        Expanded(child: ListView(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
          children: [
            for (final entry in filtered)
              Padding(padding: const EdgeInsets.only(bottom: 2), child: entry),
            if (filtered.isEmpty)
              Padding(padding: const EdgeInsets.all(8),
                child: Text('notionUi.noMatchingSettings'.tr(),
                  style: Theme.of(context).textTheme.bodySmall)),
          ],
        )),
      ]),
    );
  }
}

class SimpleSettingsMenu extends StatelessWidget {
  const SimpleSettingsMenu({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Expanded(
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 8) +
                const EdgeInsets.only(left: 8, right: 4),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surfaceContainerHighest,
              borderRadius: const BorderRadius.only(
                topLeft: Radius.circular(8),
                bottomLeft: Radius.circular(8),
              ),
            ),
            child: SingleChildScrollView(
              // Right padding is added to make the scrollbar centered
              // in the space between the menu and the content
              padding: const EdgeInsets.only(right: 4) +
                  const EdgeInsets.symmetric(vertical: 16),
              physics: const ClampingScrollPhysics(),
              child: SeparatedColumn(
                separatorBuilder: () => const VSpace(16),
                children: [
                  SettingsMenuElement(
                    page: SettingsPage.cloud,
                    selectedPage: SettingsPage.cloud,
                    label: LocaleKeys.settings_menu_cloudSettings.tr(),
                    icon: const Icon(Icons.sync),
                    changeSelectedPage: () {},
                  ),
                  if (kDebugMode)
                    SettingsMenuElement(
                      // no need to translate this page
                      page: SettingsPage.featureFlags,
                      selectedPage: SettingsPage.cloud,
                      label: 'Feature Flags',
                      icon: const Icon(Icons.flag),
                      changeSelectedPage: () {},
                    ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}
