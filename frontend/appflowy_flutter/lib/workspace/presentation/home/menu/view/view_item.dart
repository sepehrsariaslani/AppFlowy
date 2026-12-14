import 'package:appflowy/plugins/database/forms/presentation/create_standalone_form_dialog.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'dart:async';

import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/header/emoji_icon_widget.dart';
import 'package:appflowy/shared/icon_emoji_picker/flowy_icon_emoji_picker.dart';
import 'package:appflowy/shared/icon_emoji_picker/tab.dart';
import 'package:appflowy/startup/plugin/plugin.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/workspace/application/favorite/favorite_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/folder/folder_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/rename_view/rename_view_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/space/space_bloc.dart';
import 'package:appflowy/workspace/application/tabs/tabs_bloc.dart';
import 'package:appflowy/workspace/application/view/prelude.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/page_archive.dart';
import 'package:appflowy/workspace/presentation/home/menu/sidebar/archive/sidebar_archive.dart';
import 'package:appflowy/workspace/presentation/home/home_sizes.dart';
import 'package:appflowy/workspace/presentation/home/hotkeys.dart';
import 'package:appflowy/workspace/presentation/home/menu/menu_shared_state.dart';
import 'package:appflowy/workspace/presentation/home/menu/view/draggable_view_item.dart';
import 'package:appflowy/workspace/presentation/home/menu/view/page_tree_navigation.dart';
import 'package:appflowy/workspace/presentation/home/menu/view/view_action_type.dart';
import 'package:appflowy/workspace/presentation/home/menu/view/view_add_button.dart';
import 'package:appflowy/workspace/presentation/home/menu/view/view_more_action_button.dart';
import 'package:appflowy/workspace/presentation/widgets/dialog_v2.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy/workspace/presentation/widgets/more_view_actions/widgets/lock_page_action.dart';
import 'package:appflowy/workspace/presentation/widgets/rename_view_popover.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flowy_infra_ui/style_widget/hover.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

typedef ViewItemOnSelected = void Function(BuildContext context, ViewPB view);
typedef ViewItemLeftIconBuilder = Widget Function(
  BuildContext context,
  ViewPB view,
);
typedef ViewItemRightIconsBuilder = List<Widget> Function(
  BuildContext context,
  ViewPB view,
);

enum IgnoreViewType { none, hide, disable }

class ViewItem extends StatelessWidget {
  const ViewItem({
    super.key,
    required this.view,
    this.parentView,
    required this.spaceType,
    required this.level,
    this.leftPadding = 10,
    required this.onSelected,
    this.onTertiarySelected,
    this.isFirstChild = false,
    this.isDraggable = true,
    required this.isFeedback,
    this.height = HomeSpaceViewSizes.viewHeight,
    this.isHoverEnabled = false,
    this.isPlaceholder = false,
    this.isHovered,
    this.shouldRenderChildren = true,
    this.leftIconBuilder,
    this.rightIconsBuilder,
    this.shouldLoadChildViews = true,
    this.isExpandedNotifier,
    this.extendBuilder,
    this.disableSelectedStatus,
    this.shouldIgnoreView,
    this.engagedInExpanding = false,
    this.enableRightClickContext = false,
  });

  final ViewPB view;
  final ViewPB? parentView;

  final FolderSpaceType spaceType;

  // indicate the level of the view item
  // used to calculate the left padding
  final int level;

  // the left padding of the view item for each level
  // the left padding of the each level = level * leftPadding
  final double leftPadding;

  // Selected by normal conventions
  final ViewItemOnSelected onSelected;

  // Selected by middle mouse button
  final ViewItemOnSelected? onTertiarySelected;

  // used for indicating the first child of the parent view, so that we can
  // add top border to the first child
  final bool isFirstChild;

  // it should be false when it's rendered as feedback widget inside DraggableItem
  final bool isDraggable;

  // identify if the view item is rendered as feedback widget inside DraggableItem
  final bool isFeedback;

  final double height;

  final bool isHoverEnabled;

  // all the view movement depends on the [ViewItem] widget, so we have to add a
  // placeholder widget to receive the drop event when moving view across sections.
  final bool isPlaceholder;

  // used for control the expand/collapse icon
  final ValueNotifier<bool>? isHovered;

  // render the child views of the view
  final bool shouldRenderChildren;

  // custom the left icon widget, if it's null, the default expand/collapse icon will be used
  final ViewItemLeftIconBuilder? leftIconBuilder;

  // custom the right icon widget, if it's null, the default ... and + button will be used
  final ViewItemRightIconsBuilder? rightIconsBuilder;

  final bool shouldLoadChildViews;
  final PropertyValueNotifier<bool>? isExpandedNotifier;

  final List<Widget> Function(ViewPB view)? extendBuilder;

  // disable the selected status of the view item
  final bool? disableSelectedStatus;

  // ignore the views when rendering the child views
  final IgnoreViewType Function(ViewPB view)? shouldIgnoreView;

  /// Whether to add right-click to show the view action context menu
  ///
  final bool enableRightClickContext;

  /// to record the ViewBlock which is expanded or collapsed
  final bool engagedInExpanding;

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => ViewBloc(
        view: view,
        shouldLoadChildViews: shouldLoadChildViews,
        engagedInExpanding: engagedInExpanding,
      )..add(const ViewEvent.initial()),
      child: BlocConsumer<ViewBloc, ViewState>(
        listenWhen: (p, c) =>
            c.lastCreatedView != null &&
            p.lastCreatedView?.id != c.lastCreatedView!.id,
        listener: (context, state) =>
            context.read<TabsBloc>().openPlugin(state.lastCreatedView!),
        builder: (context, state) {
          // filter the child views that should be ignored
          final archive = PageArchiveScope.of(context);
          if (!isPlaceholder && archive?.hides(state.view) == true) return const SizedBox.shrink();
          List<ViewPB> childViews = state.view.childViews;
          if (archive != null) {
            childViews = childViews.where((v) => !archive.hides(v)).toList();
          }
          if (shouldIgnoreView != null) {
            childViews = childViews
                .where((v) => shouldIgnoreView!(v) != IgnoreViewType.hide)
                .toList();
          }

          final Widget child = InnerViewItem(
            view: state.view,
            parentView: parentView,
            childViews: childViews,
            spaceType: spaceType,
            level: level,
            leftPadding: leftPadding,
            showActions: state.isEditing,
            enableRightClickContext: enableRightClickContext,
            isExpanded: state.isExpanded,
            disableSelectedStatus: disableSelectedStatus,
            onSelected: onSelected,
            onTertiarySelected: onTertiarySelected,
            isFirstChild: isFirstChild,
            isDraggable: isDraggable,
            isFeedback: isFeedback,
            height: height,
            isHoverEnabled: isHoverEnabled,
            isPlaceholder: isPlaceholder,
            isHovered: isHovered,
            shouldRenderChildren: shouldRenderChildren,
            leftIconBuilder: leftIconBuilder,
            rightIconsBuilder: rightIconsBuilder,
            isExpandedNotifier: isExpandedNotifier,
            extendBuilder: extendBuilder,
            shouldIgnoreView: shouldIgnoreView,
            engagedInExpanding: engagedInExpanding,
          );

          if (shouldIgnoreView?.call(state.view) == IgnoreViewType.disable) {
            return Opacity(
              opacity: 0.5,
              child: FlowyTooltip(
                message: LocaleKeys.space_cannotMovePageToDatabase.tr(),
                child: MouseRegion(
                  cursor: SystemMouseCursors.forbidden,
                  child: ExcludeFocus(child: IgnorePointer(child: child)),
                ),
              ),
            );
          }

          return child;
        },
      ),
    );
  }
}

// TODO: We shouldn't have local global variables
bool _isDragging = false;

class InnerViewItem extends StatefulWidget {
  const InnerViewItem({
    super.key,
    required this.view,
    required this.parentView,
    required this.childViews,
    required this.spaceType,
    this.isDraggable = true,
    this.isExpanded = true,
    required this.level,
    required this.leftPadding,
    required this.showActions,
    this.enableRightClickContext = false,
    required this.onSelected,
    this.onTertiarySelected,
    this.isFirstChild = false,
    required this.isFeedback,
    required this.height,
    this.isHoverEnabled = true,
    this.isPlaceholder = false,
    this.isHovered,
    this.shouldRenderChildren = true,
    required this.leftIconBuilder,
    required this.rightIconsBuilder,
    this.isExpandedNotifier,
    required this.extendBuilder,
    this.disableSelectedStatus,
    this.engagedInExpanding = false,
    required this.shouldIgnoreView,
  });

  final ViewPB view;
  final ViewPB? parentView;
  final List<ViewPB> childViews;
  final FolderSpaceType spaceType;

  final bool isDraggable;
  final bool isExpanded;
  final bool isFirstChild;

  // identify if the view item is rendered as feedback widget inside DraggableItem
  final bool isFeedback;

  final int level;
  final double leftPadding;

  final bool showActions;
  final bool enableRightClickContext;
  final ViewItemOnSelected onSelected;
  final ViewItemOnSelected? onTertiarySelected;
  final double height;

  final bool isHoverEnabled;
  final bool isPlaceholder;
  final bool? disableSelectedStatus;
  final ValueNotifier<bool>? isHovered;
  final bool shouldRenderChildren;
  final ViewItemLeftIconBuilder? leftIconBuilder;
  final ViewItemRightIconsBuilder? rightIconsBuilder;

  final PropertyValueNotifier<bool>? isExpandedNotifier;
  final List<Widget> Function(ViewPB view)? extendBuilder;
  final IgnoreViewType Function(ViewPB view)? shouldIgnoreView;
  final bool engagedInExpanding;

  @override
  State<InnerViewItem> createState() => _InnerViewItemState();
}

class _InnerViewItemState extends State<InnerViewItem> {
  @override
  void initState() {
    super.initState();
    widget.isExpandedNotifier?.addListener(_collapseAllPages);
  }

  @override
  void didUpdateWidget(covariant InnerViewItem oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.isExpandedNotifier != widget.isExpandedNotifier) {
      oldWidget.isExpandedNotifier?.removeListener(_collapseAllPages);
      widget.isExpandedNotifier?.addListener(_collapseAllPages);
    }
  }

  @override
  void dispose() {
    widget.isExpandedNotifier?.removeListener(_collapseAllPages);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    Widget child = ValueListenableBuilder(
      valueListenable: getIt<MenuSharedState>().notifier,
      builder: (context, value, _) {
        final isSelected = value?.id == widget.view.id;
        return SingleInnerViewItem(
          view: widget.view,
          parentView: widget.parentView,
          level: widget.level,
          showActions: widget.showActions,
          enableRightClickContext: widget.enableRightClickContext,
          spaceType: widget.spaceType,
          onSelected: widget.onSelected,
          onTertiarySelected: widget.onTertiarySelected,
          isExpanded: widget.isExpanded,
          isDraggable: widget.isDraggable,
          leftPadding: widget.leftPadding,
          isFeedback: widget.isFeedback,
          height: widget.height,
          isPlaceholder: widget.isPlaceholder,
          isHovered: widget.isHovered,
          leftIconBuilder: widget.leftIconBuilder,
          rightIconsBuilder: widget.rightIconsBuilder,
          extendBuilder: widget.extendBuilder,
          disableSelectedStatus: widget.disableSelectedStatus,
          shouldIgnoreView: widget.shouldIgnoreView,
          isSelected: isSelected,
          hasTreeChildren: widget.shouldRenderChildren &&
              widget.childViews.isNotEmpty &&
              widget.leftIconBuilder == null &&
              !isReferencedDatabaseView(widget.view, widget.parentView),
        );
      },
    );

    // if the view is expanded and has child views, render its child views
    if (widget.isExpanded &&
        widget.shouldRenderChildren &&
        widget.childViews.isNotEmpty) {
      final children = widget.childViews.map((childView) {
        return ViewItem(
          key: ValueKey('${widget.spaceType.name} ${childView.id}'),
          parentView: widget.view,
          spaceType: widget.spaceType,
          isFirstChild: childView.id == widget.childViews.first.id,
          view: childView,
          level: widget.level + 1,
          enableRightClickContext: widget.enableRightClickContext,
          onSelected: widget.onSelected,
          onTertiarySelected: widget.onTertiarySelected,
          isDraggable: widget.isDraggable,
          disableSelectedStatus: widget.disableSelectedStatus,
          leftPadding: widget.leftPadding,
          isFeedback: widget.isFeedback,
          isPlaceholder: widget.isPlaceholder,
          isHovered: widget.isHovered,
          isHoverEnabled: widget.isHoverEnabled,
          isExpandedNotifier: widget.isExpandedNotifier,
          height: widget.height,
          leftIconBuilder: widget.leftIconBuilder,
          rightIconsBuilder: widget.rightIconsBuilder,
          extendBuilder: widget.extendBuilder,
          shouldIgnoreView: widget.shouldIgnoreView,
          engagedInExpanding: widget.engagedInExpanding,
        );
      }).toList();

      child = Column(
        mainAxisSize: MainAxisSize.min,
        children: [child, ...children],
      );
    }

    // wrap the child with DraggableItem if isDraggable is true
    if ((widget.isDraggable || widget.isPlaceholder) &&
        !isReferencedDatabaseView(widget.view, widget.parentView)) {
      child = DraggableViewItem(
        isFirstChild: widget.isFirstChild,
        view: widget.view,
        onDragging: (isDragging) => _isDragging = isDragging,
        onMove: widget.isPlaceholder
            ? (from, to) => moveViewCrossSpace(
                  context,
                  null,
                  widget.view,
                  widget.parentView,
                  widget.spaceType,
                  from,
                  to.parentViewId,
                )
            : null,
        feedback: (context) => SidebarViewDragFeedback(
          child: ViewItem(
            view: widget.view,
            parentView: widget.parentView,
            spaceType: widget.spaceType,
            level: widget.level,
            onSelected: widget.onSelected,
            onTertiarySelected: widget.onTertiarySelected,
            isDraggable: false,
            leftPadding: widget.leftPadding,
            isFeedback: true,
            enableRightClickContext: widget.enableRightClickContext,
            leftIconBuilder: widget.leftIconBuilder,
            rightIconsBuilder: widget.rightIconsBuilder,
            extendBuilder: widget.extendBuilder,
            shouldIgnoreView: widget.shouldIgnoreView,
          ),
        ),
        child: child,
      );
    } else {
      // keep the same height of the DraggableItem
      child = Padding(
        padding: const EdgeInsets.only(top: kDraggableViewItemDividerHeight),
        child: child,
      );
    }

    return child;
  }

  void _collapseAllPages() {
    if (widget.isExpandedNotifier?.value == true) {
      context.read<ViewBloc>().add(const ViewEvent.collapseAllPages());
    }
  }
}

class SingleInnerViewItem extends StatefulWidget {
  const SingleInnerViewItem({
    super.key,
    required this.view,
    required this.parentView,
    required this.isExpanded,
    required this.level,
    required this.leftPadding,
    this.isDraggable = true,
    required this.spaceType,
    required this.showActions,
    this.enableRightClickContext = false,
    required this.onSelected,
    this.onTertiarySelected,
    required this.isFeedback,
    required this.height,
    this.isHoverEnabled = true,
    this.isPlaceholder = false,
    this.isHovered,
    required this.leftIconBuilder,
    required this.rightIconsBuilder,
    required this.extendBuilder,
    required this.disableSelectedStatus,
    required this.shouldIgnoreView,
    required this.isSelected,
    this.hasTreeChildren = false,
  });

  final bool hasTreeChildren;
  final ViewPB view;
  final ViewPB? parentView;
  final bool isExpanded;

  // identify if the view item is rendered as feedback widget inside DraggableItem
  final bool isFeedback;

  final int level;
  final double leftPadding;

  final bool isDraggable;
  final bool showActions;
  final bool enableRightClickContext;
  final ViewItemOnSelected onSelected;
  final ViewItemOnSelected? onTertiarySelected;
  final FolderSpaceType spaceType;
  final double height;

  final bool isHoverEnabled;
  final bool isPlaceholder;
  final bool? disableSelectedStatus;
  final ValueNotifier<bool>? isHovered;
  final ViewItemLeftIconBuilder? leftIconBuilder;
  final ViewItemRightIconsBuilder? rightIconsBuilder;

  final List<Widget> Function(ViewPB view)? extendBuilder;
  final IgnoreViewType Function(ViewPB view)? shouldIgnoreView;
  final bool isSelected;

  @override
  State<SingleInnerViewItem> createState() => _SingleInnerViewItemState();
}

class _SingleInnerViewItemState extends State<SingleInnerViewItem> {
  final controller = PopoverController();
  final viewMoreActionController = PopoverController();

  bool isIconPickerOpened = false;
  final _rowFocus = FocusNode(debugLabel: PageTreeNavigation.rowLabel);
  bool _focused = false;

  @override
  void dispose() {
    _rowFocus.dispose();
    super.dispose();
  }

  DateTime? _lastClickTime;
  static const _clickThrottleDuration = Duration(milliseconds: 200);

  void _handleViewTap() {
    final now = DateTime.now();

    if (_lastClickTime != null) {
      final timeSinceLastClick = now.difference(_lastClickTime!);
      if (timeSinceLastClick < _clickThrottleDuration) {
        return;
      }
    }

    _lastClickTime = now;
    widget.onSelected(context, widget.view);
  }

  @override
  Widget build(BuildContext context) {
    bool isSelected = widget.isSelected;

    if (widget.disableSelectedStatus == true) {
      isSelected = false;
    }

    if (widget.isPlaceholder) {
      return const SizedBox(height: 4, width: double.infinity);
    }

    if (widget.isFeedback) return _buildViewItem(false);
    if (!widget.isHoverEnabled) {
      return DecoratedBox(
        decoration: BoxDecoration(
          color: isSelected ? Theme.of(context).hoverColor : Colors.transparent,
          borderRadius: BorderRadius.circular(4),
        ),
        child: _buildViewItem(false, isSelected),
      );
    }

    return FlowyHover(
      style: HoverStyle(
        borderRadius: BorderRadius.circular(4),
        hoverColor: Theme.of(context).hoverColor,
        backgroundColor: isSelected ? Theme.of(context).hoverColor : Colors.transparent,
      ),
      resetHoverOnRebuild: widget.showActions || !isIconPickerOpened,
      buildWhenOnHover: () =>
          !widget.showActions && !_isDragging && !isIconPickerOpened,
      isSelected: () => widget.showActions || isSelected,
      builder: (_, onHover) => _buildViewItem(onHover, isSelected),
    );
  }

  Widget _buildViewItem(bool onHover, [bool isSelected = false]) {
    final name = FlowyText(
      widget.view.nameOrDefault,
      overflow: TextOverflow.ellipsis,
      fontSize: 13.0,
      figmaLineHeight: 18.0,
      fontWeight: isSelected ? FontWeight.w600 : FontWeight.w400,
      color: isSelected ? Theme.of(context).colorScheme.onSurface :
          Theme.of(context).colorScheme.onSurfaceVariant,
    );
    final children = [
      const HSpace(2),
      // expand icon or placeholder
      widget.leftIconBuilder?.call(context, widget.view) ?? _buildLeftIcon(),
      const HSpace(2),
      // icon
      _buildViewIconButton(),
      const HSpace(6),
      // title
      Expanded(
        child: widget.extendBuilder != null
            ? Row(
                children: [
                  Flexible(child: name),
                  ...widget.extendBuilder!(widget.view),
                ],
              )
            : name,
      ),
    ];

    final showActions = !widget.isFeedback &&
        (widget.showActions || onHover || _focused);
    if (widget.rightIconsBuilder != null) {
      if (showActions) {
        children.addAll(widget.rightIconsBuilder!(context, widget.view));
      }
    }
    if (!widget.isFeedback &&
        (widget.rightIconsBuilder == null || widget.spaceType == FolderSpaceType.favorite) &&
        (showActions || widget.enableRightClickContext)) {
      // Keep the existing popover mounted, even with no mouse hover.
      // Invisible buttons neither accept pointer events nor keyboard focus.
      children.add(
        _buildViewMoreActionButton(
          context,
          viewMoreActionController,
          (_) => Visibility(
            visible: showActions,
            maintainState: true,
            maintainAnimation: true,
            maintainSize: true,
            child: FlowyTooltip(
              message: LocaleKeys.menuAppHeader_moreButtonToolTip.tr(),
              child: FlowyIconButton(
                width: 24,
                icon: const FlowySvg(FlowySvgs.workspace_three_dots_s),
                onPressed: viewMoreActionController.show,
              ),
            ),
          ),
        ),
      );
      if (showActions && widget.spaceType != FolderSpaceType.favorite &&
          widget.view.layout == ViewLayoutPB.Document) {
        children.add(const HSpace(2.0));
        children.add(_buildViewAddButton(context));
        if (!widget.view.isLocked) {
          children.add(FlowyTooltip(
              message: 'databaseForm.createStandalone'.tr(),
              child: FlowyIconButton(
                width: 24,
                icon: const Icon(Icons.dynamic_form_outlined, size: 14),
                onPressed: () async {
                  final parentId = widget.view.id;
                  final tabs = context.read<TabsBloc>();
                  final created = await showDatabaseFeatureDialog<ViewPB>(
                    context: context,
                    builder: (_) => CreateStandaloneFormDialog(parentViewId: parentId),
                  );
                  if (created == null || !mounted || tabs.isClosed ||
                      widget.view.id != parentId) {
                    return;
                  }
                  context.read<ViewBloc>().add(const ViewEvent.setIsExpanded(true));
                  tabs.openPlugin(created);
                },
              ),
            ),);
        }
      }
      children.add(const HSpace(4.0));
    }

    final row = GestureDetector(
      behavior: HitTestBehavior.translucent,
      onTap: () {
        if (!widget.isFeedback) _rowFocus.requestFocus();
        _handleViewTap();
      },
      onTertiaryTapDown: (_) =>
          widget.onTertiarySelected?.call(context, widget.view),
      child: SizedBox(
        height: widget.height,
        child: Padding(
          // Deeply nested pages still need room for their title and actions.
          padding: EdgeInsetsDirectional.only(
            start: (widget.level * widget.leftPadding).clamp(0.0, 96.0).toDouble(),
          ),
          child: Listener(
            onPointerDown: (event) {
              if (event.buttons == kSecondaryMouseButton &&
                  widget.enableRightClickContext &&
                  (widget.rightIconsBuilder == null || widget.spaceType == FolderSpaceType.favorite)) {
                viewMoreActionController.showAt(
                  // We add some horizontal offset
                  event.position + Offset(
                    Directionality.of(context) == TextDirection.rtl ? -4 : 4, 0,),
                );
              }
            },
            behavior: HitTestBehavior.opaque,
            child: Row(children: children),
          ),
        ),
      ),
    );

    final child = widget.isFeedback ? row : Semantics(
      selected: isSelected,
      expanded: widget.hasTreeChildren ? widget.isExpanded : null,
      button: true,
      child: Focus(
        focusNode: _rowFocus,
        onFocusChange: (value) {
          if (mounted) setState(() => _focused = value);
        },
        onKeyEvent: (_, event) {
          if (!_rowFocus.hasPrimaryFocus || event is! KeyDownEvent) {
            return KeyEventResult.ignored;
          }
          final key = event.logicalKey;
          if (key == LogicalKeyboardKey.arrowUp ||
              key == LogicalKeyboardKey.arrowDown ||
              key == LogicalKeyboardKey.home ||
              key == LogicalKeyboardKey.end) {
            if (PageTreeNavigation.move(_rowFocus, key)) {
              return KeyEventResult.handled;
            }
          }
          if (widget.enableRightClickContext &&
              (widget.rightIconsBuilder == null || widget.spaceType == FolderSpaceType.favorite) &&
              (key == LogicalKeyboardKey.contextMenu ||
                  (key == LogicalKeyboardKey.f10 && HardwareKeyboard.instance.isShiftPressed))) {
            viewMoreActionController.show();
            return KeyEventResult.handled;
          }
          final rtl = Directionality.of(context) == TextDirection.rtl;
          final expandKey = rtl ? LogicalKeyboardKey.arrowLeft : LogicalKeyboardKey.arrowRight;
          final collapseKey = rtl ? LogicalKeyboardKey.arrowRight : LogicalKeyboardKey.arrowLeft;
          if (widget.hasTreeChildren &&
              (event.logicalKey == expandKey || event.logicalKey == collapseKey)) {
            final expanded = event.logicalKey == expandKey;
            if (expanded != widget.isExpanded) {
              context.read<ViewBloc>().add(ViewEvent.setIsExpanded(expanded));
            }
            return KeyEventResult.handled;
          }
          if (event.logicalKey == LogicalKeyboardKey.enter ||
              event.logicalKey == LogicalKeyboardKey.space) {
            _handleViewTap();
            return KeyEventResult.handled;
          }
          return KeyEventResult.ignored;
        },
        child: DecoratedBox(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(4),
            border: Border.all(
              color: _focused ? Theme.of(context).colorScheme.primary
                  : Colors.transparent,
            ),
          ),
          child: row,
        ),
      ),
    );

    if (isSelected) {
      final popoverController = getIt<RenameViewBloc>().state.controller;
      return AppFlowyPopover(
        controller: popoverController,
        triggerActions: PopoverTriggerFlags.none,
        offset: const Offset(0, 5),
        direction: PopoverDirection.bottomWithLeftAligned,
        popupBuilder: (_) => RenameViewPopover(
          view: widget.view,
          name: widget.view.name,
          emoji: widget.view.icon.toEmojiIconData(),
          popoverController: popoverController,
          showIconChanger: false,
        ),
        child: child,
      );
    }

    return child;
  }

  Widget _buildViewIconButton() {
    final iconData = widget.view.icon.toEmojiIconData();
    final icon = iconData.isNotEmpty
        ? RawEmojiIconWidget(
            emoji: iconData,
            emojiSize: 16.0,
            lineHeight: 18.0 / 16.0,
          )
        : Opacity(opacity: 0.6, child: isStandaloneFormView(widget.view)
            ? const Icon(Icons.dynamic_form_outlined, size: 16)
            : widget.view.defaultIcon(),);

    final Widget child = AppFlowyPopover(
      offset: const Offset(20, 0),
      controller: controller,
      direction: PopoverDirection.rightWithCenterAligned,
      constraints: BoxConstraints.loose(const Size(364, 356)),
      margin: const EdgeInsets.all(0),
      onClose: () {
        if (mounted) setState(() => isIconPickerOpened = false);
      },
      child: GestureDetector(
        // prevent the tap event from being passed to the parent widget
        onTap: () {},
        child: FlowyTooltip(
          message: LocaleKeys.document_plugins_cover_changeIcon.tr(),
          child: SizedBox(width: 16.0, child: icon),
        ),
      ),
      popupBuilder: (context) {
        isIconPickerOpened = true;
        return FlowyIconEmojiPicker(
          initialType: iconData.type.toPickerTabType(),
          tabs: const [
            PickerTabType.emoji,
            PickerTabType.icon,
            PickerTabType.custom,
          ],
          documentId: widget.view.id,
          onSelectedEmoji: (r) {
            ViewBackendService.updateViewIcon(
              view: widget.view,
              viewIcon: r.data,
            );
            if (!r.keepOpen) controller.close();
          },
        );
      },
    );

    if (widget.view.isLocked) {
      return LockPageButtonWrapper(
        child: child,
      );
    }

    return child;
  }

  // > button or · button
  // show > if the view is expandable.
  // show · if the view can't contain child views.
  Widget _buildLeftIcon() {
    return ViewItemDefaultLeftIcon(
      view: widget.view,
      parentView: widget.parentView,
      isExpanded: widget.isExpanded,
      leftPadding: widget.leftPadding,
      isHovered: widget.isHovered,
    );
  }

  // + button
  Widget _buildViewAddButton(BuildContext context) {
    return FlowyTooltip(
      message: LocaleKeys.menuAppHeader_addPageTooltip.tr(),
      child: ViewAddButton(
        parentViewId: widget.view.id,
        onEditing: (value) =>
            context.read<ViewBloc>().add(ViewEvent.setIsEditing(value)),
        onSelected: _onSelected,
      ),
    );
  }

  void _onSelected(
    PluginBuilder pluginBuilder,
    String? name,
    List<int>? initialDataBytes,
    bool openAfterCreated,
    bool createNewView,
  ) {
    final viewBloc = context.read<ViewBloc>();

    // the name of new document should be empty
    final viewName = ![ViewLayoutPB.Document, ViewLayoutPB.Chat]
            .contains(pluginBuilder.layoutType)
        ? LocaleKeys.menuAppHeader_defaultNewPageName.tr()
        : '';
    viewBloc.add(
      ViewEvent.createView(
        viewName,
        pluginBuilder.layoutType!,
        openAfterCreated: openAfterCreated,
        section: widget.spaceType.toViewSectionPB,
      ),
    );

    viewBloc.add(const ViewEvent.setIsExpanded(true));
  }

  // ··· more action button
  Widget _buildViewMoreActionButton(
    BuildContext context,
    PopoverController controller,
    Widget Function(PopoverController) buildChild,
  ) {
    // Reuse the sidebar SpaceBloc; avoid starting a backend listener
    // for every permanently mounted row action.
    final archive = PageArchiveScope.of(context);
    return ViewMoreActionPopover(
        archiveAction: archive != null && archive.loaded && !archive.busy &&
            PageArchiveIndex.canArchive(widget.view)
          ? () async {
              final pageId = widget.view.id;
              final confirmed = await showDialog<bool>(
                context: context,
                builder: (dialogContext) => AlertDialog(
                  title: Text(archiveText(dialogContext, 'Archive page?', 'صفحه آرشیو شود؟')),
                  content: Text(archiveText(dialogContext,
                    'The page and its descendants will be hidden from the sidebar, not deleted.',
                    'صفحه و زیرصفحه‌های آن از سایدبار پنهان می‌شوند و حذف نخواهند شد.',),),
                  actions: [
                    TextButton(onPressed: () => Navigator.of(dialogContext).pop(false),
                      child: Text(LocaleKeys.button_cancel.tr()),),
                    FilledButton(onPressed: () => Navigator.of(dialogContext).pop(true),
                      child: Text(archiveText(dialogContext, 'Archive', 'آرشیو')),),
                  ],
                ),
              );
              if (confirmed != true || !archive.active) return;
              final ok = await archive.setArchived(pageId, true);
              if (!context.mounted) return;
              showToastNotification(context: context,
                message: ok ? archiveText(context, 'Page archived', 'صفحه آرشیو شد')
                    : (archive.error ?? archiveText(context, 'Archive failed', 'آرشیو ناموفق بود')),
                type: ok ? ToastificationType.success : ToastificationType.error,);
            } : null,
        view: widget.view,
        controller: controller,
        isExpanded: widget.isExpanded,
        spaceType: widget.spaceType,
        onEditing: (value) =>
            context.read<ViewBloc>().add(ViewEvent.setIsEditing(value)),
        buildChild: buildChild,
        onAction: (action, data) async {
          switch (action) {
            case ViewMoreActionType.favorite:
            case ViewMoreActionType.unFavorite:
              context
                  .read<FavoriteBloc>()
                  .add(FavoriteEvent.toggle(widget.view));
              break;
            case ViewMoreActionType.rename:
              unawaited(
                showAFTextFieldDialog(
                  context: context,
                  title: LocaleKeys.disclosureAction_rename.tr(),
                  initialValue: widget.view.nameOrDefault,
                  onConfirm: (newValue) {
                    if (widget.spaceType == FolderSpaceType.favorite) {
                      // The favorites popup may already be dismissed.
                      ViewBackendService.updateView(viewId: widget.view.id, name: newValue);
                    } else if (context.mounted) {
                      context.read<ViewBloc>().add(ViewEvent.rename(newValue));
                    }
                  },
                  maxLength: 256,
                ),
              );
              break;
            case ViewMoreActionType.delete:
              // get if current page contains published child views
              final (containPublishedPage, _) =
                  await ViewBackendService.containPublishedPage(widget.view);
              if (containPublishedPage && context.mounted) {
                await showConfirmDeletionDialog(
                  context: context,
                  name: widget.view.name,
                  description: LocaleKeys.publish_containsPublishedPage.tr(),
                  onConfirm: () =>
                      context.read<ViewBloc>().add(const ViewEvent.delete()),
                );
              } else if (context.mounted) {
                context.read<ViewBloc>().add(const ViewEvent.delete());
              }
              break;
            case ViewMoreActionType.duplicate:
              context.read<ViewBloc>().add(const ViewEvent.duplicate());
              break;
            case ViewMoreActionType.openInNewTab:
              context.read<TabsBloc>().openTab(widget.view);
              break;
            case ViewMoreActionType.collapseAllPages:
              context.read<ViewBloc>().add(const ViewEvent.collapseAllPages());
              break;
            case ViewMoreActionType.changeIcon:
              if (data is! SelectedEmojiIconResult) {
                return;
              }
              await ViewBackendService.updateViewIcon(
                view: widget.view,
                viewIcon: data.data,
              );
              break;
            case ViewMoreActionType.moveTo:
              final value = data;
              if (value is! (ViewPB, ViewPB)) {
                return;
              }
              final space = value.$1;
              final target = value.$2;
              await moveViewCrossSpace(
                context,
                space,
                widget.view,
                widget.parentView,
                widget.spaceType,
                widget.view,
                target.id,
              );
            default:
              throw UnsupportedError('$action is not supported');
          }
        },
    );
  }
}

class _DotIconWidget extends StatelessWidget {
  const _DotIconWidget();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(6.0),
      child: Container(
        width: 4,
        height: 4,
        decoration: BoxDecoration(
          color: Theme.of(context).iconTheme.color,
          borderRadius: BorderRadius.circular(2),
        ),
      ),
    );
  }
}

// workaround: we should use view.isEndPoint or something to check if the view can contain child views. But currently, we don't have that field.
bool isReferencedDatabaseView(ViewPB view, ViewPB? parentView) {
  if (parentView == null) {
    return false;
  }
  return view.layout.isDatabaseView && parentView.layout.isDatabaseView;
}

Future<void> moveViewCrossSpace(
  BuildContext context,
  ViewPB? toSpace,
  ViewPB view,
  ViewPB? parentView,
  FolderSpaceType spaceType,
  ViewPB from,
  String toId,
) async {
  if (isReferencedDatabaseView(view, parentView) || from.isLocked) {
    return;
  }

  if (from.id == toId) {
    return;
  }

  if (toId != from.parentViewId) {
    final ancestry = await ViewBackendService.getViewAncestors(toId);
    final valid = ancestry.fold(
      (ancestors) => !ancestors.items.any((node) => node.id == from.id),
      (error) => false,
    );
    if (!valid || !context.mounted) return;
  }
  final currentSpace = context.read<SpaceBloc>().state.currentSpace;
  final crossesSpace = currentSpace != null && toSpace != null &&
      currentSpace.id != toSpace.id;
  // Do not silently unpublish a public page before a move that may fail.
  // The user can explicitly unpublish it before moving across spaces.
  if (crossesSpace) {
    final (containsPublished, _) = await ViewBackendService.containPublishedPage(from);
    if (!context.mounted) return;
    if (containsPublished) {
      showToastNotification(
        context: context,
        message: LocaleKeys.publish_containsPublishedPage.tr(),
        type: ToastificationType.warning,
      );
      return;
    }
  }
  final result = await ViewBackendService.moveViewV2(
    viewId: from.id,
    newParentId: toId,
    prevViewId: null,
  );
  if (!context.mounted) return;
  result.fold(
    (_) {
      if (crossesSpace) switchToSpaceNotifier.value = toSpace;
    },
    (error) => showToastNotification(
      context: context,
      message: error.msg,
      type: ToastificationType.error,
    ),
  );
}

class ViewItemDefaultLeftIcon extends StatelessWidget {
  const ViewItemDefaultLeftIcon({
    super.key,
    required this.view,
    required this.parentView,
    required this.isExpanded,
    required this.leftPadding,
    required this.isHovered,
  });

  final ViewPB view;
  final ViewPB? parentView;
  final bool isExpanded;
  final double leftPadding;
  final ValueNotifier<bool>? isHovered;

  @override
  Widget build(BuildContext context) {
    if (isReferencedDatabaseView(view, parentView)) {
      return const _DotIconWidget();
    }

    if (context.read<ViewBloc>().state.view.childViews.isEmpty) {
      return HSpace(leftPadding);
    }

    final child = Semantics(
      expanded: isExpanded,
      button: true,
      child: FlowyIconButton(
        width: 16,
        icon: Icon(
          isExpanded ? Icons.keyboard_arrow_down :
              Directionality.of(context) == TextDirection.rtl
                  ? Icons.keyboard_arrow_left : Icons.keyboard_arrow_right,
          size: 16,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
        onPressed: () =>
            context.read<ViewBloc>().add(ViewEvent.setIsExpanded(!isExpanded)),
      ),
    );

    // Keep tree disclosure controls visible and keyboard reachable.
    return child;
  }
}
