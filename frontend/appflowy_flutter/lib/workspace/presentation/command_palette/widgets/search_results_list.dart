import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/workspace/application/command_palette/command_palette_bloc.dart';
import 'package:appflowy/workspace/application/command_palette/search_result_list_bloc.dart' as search_result;
import 'package:appflowy/workspace/presentation/command_palette/navigation_bloc_extension.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/search_ask_ai_entrance.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-search/result.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/workspace.pbenum.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:collection/collection.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../command_palette.dart' show NoSearchResultsHint;
import 'page_preview.dart';
import 'search_result_cell.dart';
import 'search_filters.dart';

class SearchResultList extends StatefulWidget {
  const SearchResultList({
    required this.cachedViews,
    required this.resultItems,
    required this.resultSummaries,
    super.key,
  });

  final Map<String, ViewPB> cachedViews;
  final List<SearchResultItem> resultItems;
  final List<SearchSummaryPB> resultSummaries;

  @override
  State<SearchResultList> createState() => SearchResultListWidgetState();
}

class SearchResultListWidgetState extends State<SearchResultList> {
  late final search_result.SearchResultListBloc bloc;
  SearchMetadataFilter _filter = const SearchMetadataFilter();
  bool _opening = false;

  /// Enter from the search field uses the same filtered list as the UI.
  void openSelected() {
    if (!mounted || _opening) return;
    final palette = context.read<CommandPaletteBloc>().state;
    final query = palette.query ?? '';
    if (query.isEmpty || query.startsWith('>')) return;
    final items = widget.resultItems.where((item) =>
      palette.combinedResponseItems.containsKey(item.id) && _matches(context, item, query),).toList();
    if (items.isEmpty) return;
    final hovered = bloc.state.hoveredResult?.id;
    final selected = items.where((item) => item.id == hovered).firstOrNull ?? items.first;
    bloc.add(search_result.SearchResultListEvent.openPage(pageId: selected.id));
  }

  String? _account(BuildContext context) => context.read<UserWorkspaceBloc?>()?.state.userProfile.id.toString();

  bool _matches(BuildContext context, SearchResultItem item, String query) =>
      _filter.matches(title: item.displayName, query: query,
        view: widget.cachedViews[item.id], views: widget.cachedViews,
        accountId: _account(context), now: DateTime.now(),);

  @override
  void initState() {
    super.initState();
    bloc = search_result.SearchResultListBloc();
  }

  @override
  void dispose() {
    bloc.close();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocProvider.value(
      value: bloc,
      child: BlocListener<search_result.SearchResultListBloc,
          search_result.SearchResultListState>(
        listener: (context, state) {
          final pageId = state.openPageId;
          final palette = context.read<CommandPaletteBloc>().state;
          final query = palette.query ?? '';
          if (!_opening && pageId != null && pageId.isNotEmpty &&
              palette.combinedResponseItems.containsKey(pageId) && widget.resultItems.any((item) =>
              item.id == pageId && _matches(context, item, query),)) {
            _opening = true;
            FlowyOverlay.pop(context);
            pageId.navigateTo();
          }
        },
        child: BlocBuilder<search_result.SearchResultListBloc,
            search_result.SearchResultListState>(
          builder: (context, state) {
            final query = context.watch<CommandPaletteBloc>().state.query ?? '';
            final hasHoverResult = state.hoveredResult != null && widget.resultItems.any((item) =>
              item.id == state.hoveredResult!.id && _matches(context, item, query),);
            return LayoutBuilder(
              builder: (context, constrains) {
                final maxWidth = constrains.maxWidth;
                final hidePreview = maxWidth < 884;
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(child: _buildResultsSection(context, hidePreview)),
                    if (!hidePreview && hasHoverResult)
                      const SearchCellPreview(),
                  ],
                );
              },
            );
          },
        ),
      ),
    );
  }

  Widget _buildSectionHeader(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    return Padding(
      padding: EdgeInsets.symmetric(
        vertical: theme.spacing.s,
        horizontal: theme.spacing.m,
      ),
      child: Text(
        LocaleKeys.commandPalette_bestMatches.tr(),
        style: theme.textStyle.body
            .enhanced(color: theme.textColorScheme.secondary)
            .copyWith(
              letterSpacing: 0.2,
              height: 22 / 16,
            ),
      ),
    );
  }

  Widget _buildResultsSection(BuildContext context, bool hidePreview) {
    final workspaceState = context.read<UserWorkspaceBloc?>()?.state;
    final showAskingAI =
        workspaceState?.userProfile.workspaceType == WorkspaceTypePB.ServerW;
    final query = context.watch<CommandPaletteBloc>().state.query ?? '';
    final searching = context.watch<CommandPaletteBloc>().state.searching;
    List<SearchResultItem> resultItems = widget.resultItems;
    final hasCachedViews = widget.cachedViews.isNotEmpty;
    if (hasCachedViews) {
      resultItems = widget.resultItems
          .where((item) => widget.cachedViews[item.id] != null)
          .toList();
    }
    resultItems = resultItems.where((item) => _matches(context, item, query)).toList();
    return ScrollControllerBuilder(
      builder: (context, controller) {
        final hoveredId = bloc.state.hoveredResult?.id;
        return Padding(
          padding: EdgeInsetsDirectional.only(end: hidePreview ? 0 : 6),
          child: FlowyScrollbar(
            controller: controller,
            thumbVisibility: false,
            child: SingleChildScrollView(
              controller: controller,
              physics: ClampingScrollPhysics(),
              child: Padding(
                padding: EdgeInsetsDirectional.only(
                  end: hidePreview ? 0 : 6,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (showAskingAI) SearchAskAiEntrance(),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        _buildSectionHeader(context),
                        SearchFilters(value: _filter, views: widget.cachedViews, accountId: _account(context),
                          onChanged: (value) => setState(() => _filter = value),),
                        if (resultItems.isEmpty)
                          Padding(padding: const EdgeInsets.all(12), child: searching
                            ? const Center(child: CircularProgressIndicator.adaptive())
                            : _filter.active ? Text('notionUi.noFilteredResults'.tr()) : const NoSearchResultsHint(),),
                        ListView.builder(
                          physics: const NeverScrollableScrollPhysics(),
                          shrinkWrap: true,
                          itemCount: resultItems.length,
                          itemBuilder: (_, index) {
                            final item = resultItems[index];
                            return SearchResultCell(
                              key: ValueKey(item.id),
                              item: item,
                              isNarrowWindow: hidePreview,
                              view: widget.cachedViews[item.id],
                              isHovered: hoveredId == item.id,
                              query: context
                                  .read<CommandPaletteBloc?>()
                                  ?.state
                                  .query,
                            );
                          },
                        ),
                        VSpace(16),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}

class SearchCellPreview extends StatelessWidget {
  const SearchCellPreview({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<search_result.SearchResultListBloc,
        search_result.SearchResultListState>(
      builder: (context, state) {
        final hoverdId = state.hoveredResult?.id ?? '';
        final commandPaletteState = context.read<CommandPaletteBloc>().state;
        final view = commandPaletteState.cachedViews[hoverdId];
        if (view != null) {
          return SearchResultPreview(view: view);
        }
        return SomethingWentWrong();
      },
    );
  }
}
