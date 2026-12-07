import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/workspace/application/sidebar/folder/folder_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/space/space_bloc.dart';
import 'package:appflowy/workspace/application/sidebar/space/space_search_bloc.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/move_destination_guard.dart';
import 'package:appflowy/workspace/application/view/page_archive.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/presentation/home/menu/sidebar/space/shared_widget.dart';
import 'package:appflowy/workspace/presentation/home/menu/view/view_item.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

typedef MovePageMenuOnSelected = void Function(ViewPB space, ViewPB view);

class MovePageMenu extends StatefulWidget {
  const MovePageMenu({
    super.key,
    required this.sourceView,
    required this.onSelected,
  });

  final ViewPB sourceView;
  final MovePageMenuOnSelected onSelected;

  @override
  State<MovePageMenu> createState() => _MovePageMenuState();
}

class _MovePageMenuState extends State<MovePageMenu> {
  final isExpandedNotifier = PropertyValueNotifier(true);
  final isHoveredNotifier = ValueNotifier(true);
  bool _selecting = false;

  Future<void> _select(ViewPB space, ViewPB view) async {
    if (_selecting || view.isLocked || view.id == widget.sourceView.id) return;
    final source = widget.sourceView;
    setState(() => _selecting = true);
    try {
      final sourceResult = await ViewBackendService.getView(source.id);
      if (!mounted || widget.sourceView.id != source.id) return;
      if (sourceResult.isFailure) {
        _showMoveError(sourceResult.getFailure().msg);
        return;
      }
      final targetResult = await ViewBackendService.getView(view.id);
      if (!mounted || widget.sourceView.id != source.id) return;
      if (targetResult.isFailure) {
        _showMoveError(targetResult.getFailure().msg);
        return;
      }
      final freshSource = sourceResult.getOrThrow();
      final destination = targetResult.getOrThrow();
      final result = await ViewBackendService.getViewAncestors(destination.id);
      if (!mounted || widget.sourceView.id != source.id) return;
      result.fold((ancestors) {
        if (!MoveDestinationGuard.valid(source, freshSource, destination, ancestors.items)) {
          _showMoveError();
          return;
        }
        ViewPB destinationSpace = space;
        for (final node in ancestors.items) {
          if (node.isSpace) { destinationSpace = node; break; }
        }
        if (destination.isSpace) destinationSpace = destination;
        // The backend remains responsible for authorization and atomic moves.
        widget.onSelected(destinationSpace, destination);
      }, (error) => _showMoveError(error.msg),);
    } catch (_) {
      if (mounted) _showMoveError();
    } finally {
      if (mounted) setState(() => _selecting = false);
    }
  }

  void _showMoveError([String? detail]) {
    showToastNotification(
      context: context,
      message: detail ?? (context.locale.languageCode == 'fa'
          ? 'مقصد انتقال معتبر نیست یا صفحه تغییر کرده است.'
          : 'The move destination is invalid or the page has changed.'),
      type: ToastificationType.warning,
    );
  }

  @override
  void dispose() {
    isExpandedNotifier.dispose();
    isHoveredNotifier.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (_) => SpaceSearchBloc()..add(const SpaceSearchEvent.initial()),
      child: BlocBuilder<SpaceBloc, SpaceState>(
        builder: (context, state) {
          final space = state.currentSpace;
          if (space == null) {
            return const SizedBox.shrink();
          }

          return Column(
            children: [
              SpaceSearchField(
                width: 240,
                onSearch: (context, value) => context
                    .read<SpaceSearchBloc>()
                    .add(SpaceSearchEvent.search(value)),
              ),
              if (_selecting) const LinearProgressIndicator(),
              const VSpace(10),
              BlocBuilder<SpaceSearchBloc, SpaceSearchState>(
                builder: (context, state) {
                  if (state.queryResults == null) {
                    return Expanded(child: _buildSpace(space));
                  }
                  return Expanded(
                    child: _buildGroupedViews(space, state.queryResults!),
                  );
                },
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _buildGroupedViews(ViewPB space, List<ViewPB> views) {
    final groupedViews = views
        .where((v) => !_shouldIgnoreView(v, widget.sourceView) && !v.isSpace &&
            !v.isLocked && !PageArchiveIndex.archived(v) && v.layout == ViewLayoutPB.Document,)
        .toList();
    return _MovePageGroupedViews(
      views: groupedViews,
      onSelected: (view) => _select(space, view),
    );
  }

  Column _buildSpace(ViewPB space) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SpacePopup(
          useIntrinsicWidth: false,
          expand: true,
          height: 30,
          showCreateButton: false,
          child: FlowyTooltip(
            message: LocaleKeys.space_switchSpace.tr(),
            child: CurrentSpace(
              // move the page to current space
              onTapBlankArea: () => _select(space, space),
              space: space,
            ),
          ),
        ),
        Expanded(
          child: SingleChildScrollView(
            physics: const ClampingScrollPhysics(),
            child: SpacePages(
              key: ValueKey(space.id),
              space: space,
              isHovered: isHoveredNotifier,
              isExpandedNotifier: isExpandedNotifier,
              shouldIgnoreView: (view) {
                if (_shouldIgnoreView(view, widget.sourceView)) {
                  return IgnoreViewType.hide;
                }
                if (view.isLocked || PageArchiveIndex.archived(view) || view.layout != ViewLayoutPB.Document) {
                  return IgnoreViewType.disable;
                }
                return IgnoreViewType.none;
              },
              // hide the hover status and disable the editing actions
              disableSelectedStatus: true,
              // hide the ... and + buttons
              rightIconsBuilder: (context, view) => [],
              onSelected: (_, view) => _select(space, view),
            ),
          ),
        ),
      ],
    );
  }
}

class _MovePageGroupedViews extends StatelessWidget {
  const _MovePageGroupedViews({required this.views, required this.onSelected});

  final List<ViewPB> views;
  final void Function(ViewPB view) onSelected;

  @override
  Widget build(BuildContext context) {
    return SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: views
            .map(
              (view) => ViewItem(
                key: ValueKey(view.id),
                view: view,
                spaceType: FolderSpaceType.unknown,
                level: 0,
                onSelected: (_, view) => onSelected(view),
                isFeedback: false,
                isDraggable: false,
                shouldLoadChildViews: false,
                disableSelectedStatus: true,
                shouldRenderChildren: false,
                leftIconBuilder: (_, __) => const HSpace(0.0),
                rightIconsBuilder: (_, view) => [],
              ),
            )
            .toList(),
      ),
    );
  }
}

bool _shouldIgnoreView(ViewPB view, ViewPB sourceView) {
  return view.id == sourceView.id;
}
