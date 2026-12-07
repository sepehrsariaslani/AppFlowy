import 'dart:async';

import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/row/row_cache.dart';
import 'package:appflowy/plugins/database/widgets/card/card.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_style_maps/calendar_card_cell_style.dart';
import 'package:appflowy/plugins/database/calendar/presentation/calendar_row_selection.dart';
import 'package:appflowy/workspace/application/view/view_bloc.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/size.dart';
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:universal_platform/universal_platform.dart';

import '../application/calendar_bloc.dart';
import 'calendar_event_editor.dart';
import 'calendar_row_navigation.dart';

class CalendarCardPropertyVisibility extends InheritedWidget {
  const CalendarCardPropertyVisibility({
    super.key,
    required this.visiblePropertyIds,
    required super.child,
  });

  final Set<String>? visiblePropertyIds;

  static Set<String>? of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<
          CalendarCardPropertyVisibility>()?.visiblePropertyIds;

  @override
  bool updateShouldNotify(CalendarCardPropertyVisibility oldWidget) {
    final oldIds = oldWidget.visiblePropertyIds;
    final newIds = visiblePropertyIds;
    if (oldIds == null || newIds == null) return oldIds != newIds;
    return oldIds.length != newIds.length || !oldIds.containsAll(newIds);
  }
}

class EventCard extends StatefulWidget {
  const EventCard({
    super.key,
    required this.databaseController,
    required this.event,
    required this.constraints,
    required this.autoEdit,
    this.isDraggable = true,
    this.padding = EdgeInsets.zero,
  });

  final DatabaseController databaseController;
  final CalendarDayEvent event;
  final BoxConstraints constraints;
  final bool autoEdit;
  final bool isDraggable;
  final EdgeInsets padding;

  @override
  State<EventCard> createState() => _EventCardState();
}

class _EventCardState extends State<EventCard> {
  final PopoverController _popoverController = PopoverController();

  String get viewId => widget.databaseController.viewId;
  RowCache get rowCache => widget.databaseController.rowCache;

  @override
  void initState() {
    super.initState();
    if (widget.autoEdit) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        _popoverController.show();
        context
            .read<CalendarBloc>()
            .add(const CalendarEvent.newEventPopupDisplayed());
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final rowInfo = rowCache.getRow(widget.event.eventId);
    if (rowInfo == null) {
      return const SizedBox.shrink();
    }
    final selectionController = CalendarRowSelectionScope.maybeOf(context);
    final isSelecting = selectionController?.isSelecting == true;
    final isSelected = selectionController?.selectedRowIds
            .contains(widget.event.eventId) ==
        true;

    final cellBuilder = CardCellBuilder(
      databaseController: widget.databaseController,
    );

    Widget card = RowCard(
      // Add the key here to make sure the card is rebuilt when the cells
      // in this row are updated.
      key: ValueKey(widget.event.eventId),
      fieldController: widget.databaseController.fieldController,
      rowMeta: rowInfo.rowMeta,
      viewId: viewId,
      rowCache: rowCache,
      isEditing: false,
      visiblePropertyIds: CalendarCardPropertyVisibility.of(context),
      forcePrimary: true,
      cellBuilder: cellBuilder,
      isCompact: true,
      onTap: (context) {
        if (isSelecting) {
          selectionController!.toggle(widget.event.eventId);
        } else if (UniversalPlatform.isMobile) {
          unawaited(openCalendarRow(
            context: context,
            databaseController: widget.databaseController,
            rowMeta: rowInfo.rowMeta,
          ),);
        } else {
          _popoverController.show();
        }
      },
      styleConfiguration: RowCardStyleConfiguration(
        cellStyleMap: desktopCalendarCardCellStyleMap(context),
        showAccessory: false,
        cardPadding: const EdgeInsets.all(6),
        hoverStyle: HoverStyle(
          hoverColor: Theme.of(context).hoverColor,
          foregroundColorOnHover: AFThemeExtension.of(context).onBackground,
        ),
      ),
      onStartEditing: () {},
      onEndEditing: () {},
      userProfile: context.read<CalendarBloc>().userProfile,
    );

    final decoration = BoxDecoration(
      color: Theme.of(context).colorScheme.surface,
      border: Border.fromBorderSide(
        BorderSide(
          color: isSelected
              ? Theme.of(context).colorScheme.primary
              : Theme.of(context).dividerColor,
          width: isSelected ? 2 : 1,
        ),
      ),
      borderRadius: Corners.s6Border,
      boxShadow: const [],
    );

    Widget cardBody = Padding(
      padding: widget.padding,
      child: Material(
        color: Colors.transparent,
        child: DecoratedBox(
          decoration: decoration,
          child: card,
        ),
      ),
    );

    if (isSelecting) {
      cardBody = Row(
        children: [
          SizedBox(
            width: UniversalPlatform.isMobile ? 48 : 40,
            height: 48,
            child: Center(
              child: Checkbox.adaptive(
                value: isSelected,
                semanticLabel: 'grid.row.selectRow'.tr(),
                visualDensity: UniversalPlatform.isMobile
                    ? VisualDensity.standard
                    : VisualDensity.compact,
                materialTapTargetSize: UniversalPlatform.isMobile
                    ? MaterialTapTargetSize.padded
                    : MaterialTapTargetSize.shrinkWrap,
                onChanged: (_) =>
                    selectionController!.toggle(widget.event.eventId),
              ),
            ),
          ),
          Expanded(child: cardBody),
        ],
      );
    }

    card = AppFlowyPopover(
      triggerActions: PopoverTriggerFlags.none,
      direction: PopoverDirection.rightWithCenterAligned,
      controller: _popoverController,
      constraints: const BoxConstraints(maxWidth: 360, maxHeight: 348),
      asBarrier: true,
      margin: EdgeInsets.zero,
      offset: const Offset(10.0, 0),
      popupBuilder: (_) {
        final settings = context.watch<CalendarBloc>().state.settings;
        if (settings == null) {
          return const SizedBox.shrink();
        }
        return MultiBlocProvider(
          providers: [
            BlocProvider.value(
              value: context.read<CalendarBloc>(),
            ),
            BlocProvider.value(
              value: context.read<ViewBloc>(),
            ),
          ],
          child: CalendarEventEditor(
            databaseController: widget.databaseController,
            rowMeta: widget.event.event.rowMeta,
            layoutSettings: settings,
            onExpand: () {
              unawaited(openCalendarRow(
                context: context,
                databaseController: widget.databaseController,
                rowMeta: widget.event.event.rowMeta,
              ),);
            },
          ),
        );
      },
      child: cardBody,
    );

    if (widget.isDraggable && !isSelecting) {
      return Draggable<CalendarDayEvent>(
        data: widget.event,
        feedback: Container(
          constraints: BoxConstraints(
            maxWidth: widget.constraints.maxWidth - 8.0,
          ),
          decoration: decoration,
          child: Opacity(
            opacity: 0.6,
            child: card,
          ),
        ),
        child: card,
      );
    }

    return card;
  }
}
