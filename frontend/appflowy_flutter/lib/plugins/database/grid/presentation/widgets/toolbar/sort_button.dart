import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/grid/application/sort/sort_editor_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_page.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../sort/create_sort_list.dart';

class SortButton extends StatefulWidget {
  const SortButton({super.key, required this.toggleExtension});

  final ToggleExtensionNotifier toggleExtension;

  @override
  State<SortButton> createState() => _SortButtonState();
}

class _SortButtonState extends State<SortButton> {
  final _popoverController = PopoverController();

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<SortEditorBloc, SortEditorState>(
      builder: (context, state) {
        return wrapPopover(
          MouseRegion(
            cursor: SystemMouseCursors.click,
            child: FlowyIconButton(
              tooltipText: LocaleKeys.grid_settings_sort.tr(),
              width: 28,
              height: 28,
              isSelected: state.sorts.isNotEmpty,
              iconPadding: const EdgeInsets.all(3),
              hoverColor: state.sorts.isNotEmpty ? Theme.of(context).colorScheme.primary.withValues(alpha: .12) : Theme.of(context).hoverColor,
              icon: const FlowySvg(FlowySvgs.database_sort_s),
              onPressed: () {
                if (state.sorts.isEmpty) {
                  final bloc = context.read<SortEditorBloc>();
                  final access = context.read<PageAccessLevelBloc?>()?.state;
                  if (access != null && access.view.id == bloc.viewId &&
                      !access.isLoadingLockStatus && access.isEditable) {
                    _popoverController.show();
                  }
                } else {
                  widget.toggleExtension.toggle();
                }
              },
            ),
          ),
        );
      },
    );
  }

  Widget wrapPopover(Widget child) {
    return AppFlowyPopover(
      controller: _popoverController,
      direction: Directionality.of(context) == TextDirection.rtl
        ? PopoverDirection.bottomWithRightAligned : PopoverDirection.bottomWithLeftAligned,
      constraints: BoxConstraints.loose(const Size(260, 360)),
      offset: const Offset(0, 8),
      triggerActions: PopoverTriggerFlags.none,
      popupBuilder: (popoverContext) {
        return BlocProvider.value(
          value: context.read<SortEditorBloc>(),
          child: CreateDatabaseViewSortList(
            onTap: () {
              if (!widget.toggleExtension.isToggled) {
                widget.toggleExtension.toggle();
              }
              _popoverController.close();
            },
          ),
        );
      },
      child: child,
    );
  }
}
