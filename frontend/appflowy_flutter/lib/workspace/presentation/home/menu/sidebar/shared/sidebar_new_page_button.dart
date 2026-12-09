import 'package:appflowy/plugins/database/forms/presentation/create_standalone_form_dialog.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/workspace/application/menu/sidebar_sections_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/space/space_bloc.dart';
import 'package:appflowy/workspace/presentation/home/home_sizes.dart';
import 'package:appflowy/workspace/presentation/home/hotkeys.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class SidebarNewPageButton extends StatefulWidget {
  const SidebarNewPageButton({
    super.key,
  });

  @override
  State<SidebarNewPageButton> createState() => _SidebarNewPageButtonState();
}

class _SidebarNewPageButtonState extends State<SidebarNewPageButton> {
  @override
  void initState() {
    super.initState();
    createNewPageNotifier.addListener(_createNewPage);
  }

  @override
  void dispose() {
    createNewPageNotifier.removeListener(_createNewPage);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8),
      height: HomeSizes.newPageSectionHeight,
      child: Row(children: [
        Expanded(child: FlowyButton(
        onTap: () async => _createNewPage(),
        leftIcon: Icon(Icons.add, size: 16,
          color: Theme.of(context).colorScheme.onSurfaceVariant,),
        leftIconSize: const Size.square(16),
        margin: const EdgeInsetsDirectional.only(start: 6, end: 4),
        radius: BorderRadius.circular(4),
        iconPadding: 6,
        text: FlowyText.regular(
          LocaleKeys.newPageText.tr(),
          lineHeight: 1.15,
          fontSize: 13,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
      ),),
        if (context.watch<SpaceBloc>().state.currentSpace != null)
          Tooltip(message: 'databaseForm.createStandalone'.tr(), child: FlowyIconButton(
            width: 28,
            icon: Icon(Icons.dynamic_form_outlined, size: 16,
              color: Theme.of(context).colorScheme.onSurfaceVariant,),
            onPressed: _createForm,
          ),),
      ],),
    );
  }

  Future<void> _createForm() async {
    final space = context.read<SpaceBloc>().state.currentSpace;
    if (space == null) return;
    final tabs = context.read<TabsBloc>();
    final view = await showDatabaseFeatureDialog<ViewPB>(
      context: context,
      builder: (_) => CreateStandaloneFormDialog(parentViewId: space.id),
    );
    if (view == null || !mounted || tabs.isClosed ||
        context.read<SpaceBloc>().state.currentSpace?.id != space.id) {
      return;
    }
    tabs.openPlugin(view);
  }

  Future<void> _createNewPage() async {
    // if the workspace is collaborative, create the view in the private section by default.
    final section = context.read<UserWorkspaceBloc>().state.isCollabWorkspaceOn
        ? ViewSectionPB.Private
        : ViewSectionPB.Public;
    final spaceState = context.read<SpaceBloc>().state;
    if (spaceState.spaces.isNotEmpty) {
      context.read<SpaceBloc>().add(
            const SpaceEvent.createPage(
              name: '',
              index: 0,
              layout: ViewLayoutPB.Document,
              openAfterCreate: true,
            ),
          );
    } else {
      context.read<SidebarSectionsBloc>().add(
            SidebarSectionsEvent.createRootViewInSection(
              name: '',
              viewSection: section,
              index: 0,
            ),
          );
    }
  }
}
