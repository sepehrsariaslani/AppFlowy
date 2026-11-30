import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/presentation/database/field/mobile_field_bottom_sheets.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/grid/application/grid_bloc.dart';
import 'package:appflowy/plugins/database/grid/application/grid_header_bloc.dart';
import 'package:appflowy/plugins/database/grid/presentation/grid_row_selection.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../layout/sizes.dart';
import '../../mobile_grid_page.dart';
import 'mobile_field_button.dart';

const double _kGridHeaderHeight = 44.0;

class MobileGridHeader extends StatefulWidget {
  const MobileGridHeader({
    super.key,
    required this.viewId,
    required this.contentScrollController,
    required this.reorderableController,
  });

  final String viewId;
  final ScrollController contentScrollController;
  final ScrollController reorderableController;

  @override
  State<MobileGridHeader> createState() => _MobileGridHeaderState();
}

class _MobileGridHeaderState extends State<MobileGridHeader> {
  @override
  Widget build(BuildContext context) {
    final fieldController =
        context.read<GridBloc>().databaseController.fieldController;
    final isEditable =
        context.watch<PageAccessLevelBloc?>()?.state.isEditable ?? false;
    final isSelecting =
        GridRowSelectionScope.maybeOf(context)?.isSelecting ?? false;
    final leadingPadding = isSelecting
        ? GridRowSelectionController.selectionLeadingWidth
        : GridSize.horizontalHeaderPadding;
    return BlocProvider(
      create: (context) {
        return GridHeaderBloc(
          viewId: widget.viewId,
          fieldController: fieldController,
        )..add(const GridHeaderEvent.initial());
      },
      child: Stack(
        children: [
          BlocBuilder<GridHeaderBloc, GridHeaderState>(
            builder: (context, state) {
              return SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                controller: widget.contentScrollController,
                child: Stack(
                  children: [
                    Positioned(
                      top: 0,
                      left: leadingPadding + 24,
                      right: leadingPadding + 24,
                      child: _divider(),
                    ),
                    Positioned(
                      bottom: 0,
                      left: leadingPadding,
                      right: leadingPadding,
                      child: _divider(),
                    ),
                    SizedBox(
                      height: _kGridHeaderHeight,
                      width: getMobileGridContentWidth(
                        state.fields,
                        leadingPadding: leadingPadding,
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
          IgnorePointer(
            ignoring: !isEditable,
            child: SizedBox(
              height: _kGridHeaderHeight,
              child: _GridHeader(
                viewId: widget.viewId,
                fieldController: fieldController,
                scrollController: widget.reorderableController,
                leadingPadding: leadingPadding,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _divider() {
    return Divider(
      height: 1,
      thickness: 1,
      color: Theme.of(context).dividerColor,
    );
  }
}

class _GridHeader extends StatefulWidget {
  const _GridHeader({
    required this.viewId,
    required this.fieldController,
    required this.scrollController,
    required this.leadingPadding,
  });

  final String viewId;
  final FieldController fieldController;
  final ScrollController scrollController;
  final double leadingPadding;

  @override
  State<_GridHeader> createState() => _GridHeaderState();
}

class _GridHeaderState extends State<_GridHeader> {
  @override
  Widget build(BuildContext context) {
    return BlocBuilder<GridHeaderBloc, GridHeaderState>(
      builder: (context, state) {
        final fields = [...state.fields];
        FieldInfo? firstField;
        if (fields.isNotEmpty) {
          firstField = fields.removeAt(0);
        }

        final cells = fields
            .mapIndexed(
              (index, fieldInfo) => MobileFieldButton(
                key: ValueKey(fieldInfo.id),
                index: index,
                viewId: widget.viewId,
                fieldController: widget.fieldController,
                fieldInfo: fieldInfo,
              ),
            )
            .toList();

        return ReorderableListView.builder(
          scrollController: widget.scrollController,
          shrinkWrap: true,
          scrollDirection: Axis.horizontal,
          proxyDecorator: (child, index, anim) => Material(
            color: Colors.transparent,
            child: child,
          ),
          padding: EdgeInsets.symmetric(
            horizontal: widget.leadingPadding,
          ),
          header: firstField != null
              ? MobileFieldButton.first(
                  viewId: widget.viewId,
                  fieldController: widget.fieldController,
                  fieldInfo: firstField,
                )
              : null,
          footer: CreateFieldButton(
            viewId: widget.viewId,
            onFieldCreated: (fieldId) => context
                .read<GridHeaderBloc>()
                .add(GridHeaderEvent.startEditingNewField(fieldId)),
          ),
          onReorder: (int oldIndex, int newIndex) {
            if (oldIndex < newIndex) {
              newIndex--;
            }
            oldIndex++;
            newIndex++;
            context
                .read<GridHeaderBloc>()
                .add(GridHeaderEvent.moveField(oldIndex, newIndex));
          },
          itemCount: cells.length,
          itemBuilder: (context, index) => cells[index],
        );
      },
    );
  }
}

class CreateFieldButton extends StatelessWidget {
  const CreateFieldButton({
    super.key,
    required this.viewId,
    required this.onFieldCreated,
  });

  final String viewId;
  final void Function(String fieldId) onFieldCreated;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: BoxConstraints(
        maxWidth: GridSize.mobileNewPropertyButtonWidth,
        minHeight: GridSize.headerHeight,
      ),
      decoration: _getDecoration(context),
      child: Row(
        children: [
          Expanded(
            child: FlowyButton(
              margin: const EdgeInsets.symmetric(vertical: 14, horizontal: 12),
              radius: BorderRadiusDirectional.only(topEnd: const Radius.circular(6)).resolve(Directionality.of(context)),
              text: FlowyText(
                LocaleKeys.grid_field_newProperty.tr(),
                fontSize: 15,
                overflow: TextOverflow.ellipsis,
                color: Theme.of(context).hintColor,
              ),
              hoverColor: AFThemeExtension.of(context).greyHover,
              onTap: () => mobileCreateFieldWorkflow(context, viewId, includeComputed: true),
              leftIconSize: const Size.square(18),
              leftIcon: FlowySvg(
                FlowySvgs.add_s,
                size: const Size.square(18),
                color: Theme.of(context).hintColor,
              ),
            ),
          ),
        ],
      ),
    );
  }

  BoxDecoration? _getDecoration(BuildContext context) {
    final borderSide = BorderSide(
      color: Theme.of(context).dividerColor,
    );

    return BoxDecoration(
      borderRadius: const BorderRadiusDirectional.only(
        topEnd: Radius.circular(6),
      ),
      border: BorderDirectional(
        top: borderSide,
        end: borderSide,
      ),
    );
  }
}
