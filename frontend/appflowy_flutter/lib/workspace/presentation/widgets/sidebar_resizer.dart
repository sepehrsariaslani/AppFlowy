import 'package:appflowy/workspace/application/home/home_setting_bloc.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class SidebarResizer extends StatefulWidget {
  const SidebarResizer({super.key, this.isRtl = false});

  final bool isRtl;

  static double widthDelta(double start, double current, {required bool isRtl}) =>
      (current - start) * (isRtl ? -1 : 1);

  @override
  State<SidebarResizer> createState() => _SidebarResizerState();
}

class _SidebarResizerState extends State<SidebarResizer> {
  final ValueNotifier<bool> isHovered = ValueNotifier(false);
  final ValueNotifier<bool> isDragging = ValueNotifier(false);
  double? _dragStartX;

  @override
  void dispose() {
    isHovered.dispose();
    isDragging.dispose();

    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MouseRegion(
      cursor: SystemMouseCursors.resizeLeftRight,
      onEnter: (_) => isHovered.value = true,
      onExit: (_) => isHovered.value = false,
      child: GestureDetector(
        dragStartBehavior: DragStartBehavior.down,
        behavior: HitTestBehavior.translucent,
        onHorizontalDragStart: (details) {
          isDragging.value = true;
          _dragStartX = details.globalPosition.dx;
          context
              .read<HomeSettingBloc>()
              .add(const HomeSettingEvent.editPanelResizeStart());
        },
        onHorizontalDragUpdate: (details) {
          final start = _dragStartX;
          if (start == null) return;
          context.read<HomeSettingBloc>().add(HomeSettingEvent.editPanelResized(
            SidebarResizer.widthDelta(start, details.globalPosition.dx,
                isRtl: widget.isRtl,),
          ),);
        },
        onHorizontalDragEnd: (details) {
          isDragging.value = false;
          _dragStartX = null;

          context
              .read<HomeSettingBloc>()
              .add(const HomeSettingEvent.editPanelResizeEnd());
        },
        onHorizontalDragCancel: () {
          isDragging.value = false;
          _dragStartX = null;

          context
              .read<HomeSettingBloc>()
              .add(const HomeSettingEvent.editPanelResizeEnd());
        },
        child: ValueListenableBuilder(
          valueListenable: isHovered,
          builder: (context, isHovered, _) {
            return ValueListenableBuilder(
              valueListenable: isDragging,
              builder: (context, isDragging, _) {
                return SizedBox(
                  width: 6,
                  height: MediaQuery.sizeOf(context).height,
                  child: Align(
                    alignment: widget.isRtl
                        ? Alignment.centerRight : Alignment.centerLeft,
                    child: Container(
                      width: 2,
                      color: isHovered || isDragging
                          ? Theme.of(context).colorScheme.primary
                          : Colors.transparent,
                    ),
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}
