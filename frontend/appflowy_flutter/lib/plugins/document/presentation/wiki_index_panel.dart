import 'dart:async';

import 'package:appflowy/plugins/document/application/backlinks_service.dart';
import 'package:appflowy/plugins/document/application/local_page_index_refresh.dart';

import 'package:appflowy/plugins/document/application/wiki_index_service.dart';
import 'package:appflowy/plugins/document/presentation/wiki_page_settings.dart';
import 'package:appflowy/plugins/document/presentation/wiki_verification_metadata.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy/workspace/application/view/prelude.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class WikiIndexPanel extends StatelessWidget {
  const WikiIndexPanel({super.key, required this.viewId});

  final String viewId;

  @override
  Widget build(BuildContext context) {
    final view = context.select((ViewBloc bloc) => bloc.state.view);
    if (view.id != viewId || WikiPageSettings.read(view.extra)?.enabled != true) {
      return const SizedBox.shrink();
    }
    return _WikiIndexContents(key: ValueKey(viewId), viewId: viewId);
  }
}

class _WikiIndexContents extends StatefulWidget {
  const _WikiIndexContents({super.key, required this.viewId});

  final String viewId;

  @override
  State<_WikiIndexContents> createState() => _WikiIndexContentsState();
}

class _WikiIndexContentsState extends State<_WikiIndexContents>
    with WidgetsBindingObserver {
  final _service = WikiIndexService();
  BacklinkScope? _boundScope;
  late final _refresh = LocalPageIndexRefresh(
    documents: false,
    onInvalidate: _invalidate,
    reload: _load,
  );
  WikiIndexResult? _result;
  bool _loading = true;
  bool _failed = false;
  int _generation = 0;
  int _limit = 20;
  String _query = '';
  WikiIndexFilter _filter = WikiIndexFilter.all;
  WikiIndexSort _sort = WikiIndexSort.hierarchy;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scheduleRefresh();
    _refresh.start();
  }

  void _scheduleRefresh() {
    _timer?.cancel();
    _timer = Timer(WikiVerificationMetadata.untilNextCivilDay(DateTime.now()), () {
      if (!mounted) return;
      setState(() {});
      _scheduleRefresh();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      _scheduleRefresh();
      _refresh.request(immediate: true);
    }
  }

  @override
  void dispose() {
    _generation++;
    _refresh.stop();
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _invalidate() {
    if (!mounted) return;
    _generation++;
    setState(() {
      _result = null;
      _loading = true;
      _failed = false;
    });
  }

  Future<void> _load() async {
    final generation = _generation;
    bool current() => mounted && generation == _generation;
    try {
      final scope = await BacklinksService.currentLocalScope();
      if (!current()) return;
      if (scope == null || (_boundScope != null && scope != _boundScope)) {
        throw StateError('Wiki context changed');
      }
      _boundScope ??= scope;
      final result = await _service.load(widget.viewId,
          shouldCancel: () => !current(), expectedScope: scope,);
      if (!current()) return;
      setState(() {
        _result = result;
        _loading = false;
      });
    } catch (_) {
      if (!current()) return;
      setState(() {
        _loading = false;
        _failed = true;
      });
    }
  }

  Future<void> _open(WikiIndexEntry entry) async {
    final result = _result;
    if (result == null) return;
    final generation = _generation;
    final allowed = await _service.canOpen(widget.viewId, entry.view.id, result.scope);
    if (!mounted || generation != _generation) return;
    if (!allowed) {
      _refresh.request(immediate: true);
      return;
    }
    context.read<ActionNavigationBloc>().add(
      ActionNavigationEvent.performAction(
        action: NavigationAction(objectId: entry.view.id),
      ),
    );
  }

  String _statusLabel(WikiPageReviewState status) => switch (status) {
    WikiPageReviewState.unreviewed => 'wikiIndex.unreviewed',
    WikiPageReviewState.verified => 'wikiVerification.verified',
    WikiPageReviewState.needsReview => 'wikiVerification.needsReview',
    WikiPageReviewState.expired => 'wikiVerification.expired',
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final result = _result;
    final filtered = result == null
        ? const <WikiIndexEntry>[]
        : selectWikiEntries(result, filter: _filter, sort: _sort, query: _query);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 760),
        child: Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(44, 0, 44, 8),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: theme.colorScheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.menu_book_outlined, size: 20),
                      const SizedBox(width: 8),
                      Expanded(child: Text('wikiIndex.title'.tr(),
                        style: theme.textTheme.titleSmall,),),
                      IconButton(
                        tooltip: 'pageBacklinks.refresh'.tr(),
                        onPressed: _loading ? null : () => _refresh.request(immediate: true),
                        icon: const Icon(Icons.refresh, size: 18),
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      for (final (filter, label) in [
                        (WikiIndexFilter.all, 'wikiIndex.all'),
                        (WikiIndexFilter.needsReview, 'wikiVerification.needsReview'),
                        (WikiIndexFilter.verified, 'wikiVerification.verified'),
                        (WikiIndexFilter.mine, 'wikiIndex.mine'),
                        (WikiIndexFilter.dueSoon, 'wikiIndex.dueSoon'),
                        (WikiIndexFilter.unassigned, 'wikiIndex.unassigned'),
                      ])
                        ChoiceChip(
                          label: Text(label.tr()),
                          selected: _filter == filter,
                          onSelected: (_) => setState(() {
                            _filter = filter;
                            _limit = 20;
                          }),
                        ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    onChanged: (value) => setState(() {
                      _query = value;
                      _limit = 20;
                    }),
                    decoration: InputDecoration(
                      isDense: true,
                      hintText: 'wikiIndex.search'.tr(),
                      prefixIcon: const Icon(Icons.search, size: 18),
                    ),
                  ),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'wikiIndex.resultCount'.tr(args: [
                            filtered.length.toString(),
                          ],),
                          style: theme.textTheme.bodySmall,
                        ),
                      ),
                      PopupMenuButton<WikiIndexSort>(
                        tooltip: 'wikiIndex.sort'.tr(),
                        initialValue: _sort,
                        onSelected: (value) => setState(() {
                          _sort = value;
                          _limit = 20;
                        }),
                        itemBuilder: (_) => [
                          for (final (sort, label) in [
                            (WikiIndexSort.hierarchy, 'wikiIndex.sortHierarchy'),
                            (WikiIndexSort.title, 'wikiIndex.sortTitle'),
                            (WikiIndexSort.expiration, 'wikiIndex.sortExpiration'),
                          ])
                            CheckedPopupMenuItem(
                              value: sort,
                              checked: _sort == sort,
                              child: Text(label.tr()),
                            ),
                        ],
                        icon: const Icon(Icons.sort, size: 20),
                      ),
                    ],
                  ),
                  if (_loading) const LinearProgressIndicator(),
                  if (_failed)
                    Padding(
                      padding: const EdgeInsets.all(8),
                      child: Text('wikiIndex.loadFailed'.tr(),
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: theme.colorScheme.error,),),
                    ),
                  if (result != null) ...[
                    if (filtered.isEmpty)
                      Padding(
                        padding: const EdgeInsets.all(8),
                        child: Text('wikiIndex.empty'.tr()),
                      ),
                    for (final entry in filtered.take(_limit))
                      ListTile(
                        dense: true,
                        contentPadding: EdgeInsetsDirectional.only(
                          start: _sort == WikiIndexSort.hierarchy
                              ? 8.0 + (entry.depth.clamp(1, 4).toDouble() - 1.0) * 8.0
                              : 8.0,
                          end: 4,
                        ),
                        leading: const Icon(Icons.description_outlined, size: 18),
                        title: Text(entry.view.nameOrDefault,
                          maxLines: 1, overflow: TextOverflow.ellipsis,),
                        subtitle: Text([
                          _statusLabel(wikiPageReviewState(entry.view.extra)).tr(),
                          if (entry.settings?.reviewOwnerId != null)
                            'wikiIndex.owner'.tr(args: [
                              entry.settings?.reviewOwnerName ?? '',
                            ],),
                          if (entry.expiration != null)
                            'wikiVerification.expiresOn'.tr(args: [
                              formatAppFlowyDate(context, entry.expiration!),
                            ],),
                        ].join(' · '),),
                        onTap: () => _open(entry),
                      ),
                    if (filtered.length > _limit)
                      TextButton(
                        onPressed: () => setState(() => _limit += 20),
                        child: Text('wikiIndex.more'.tr()),
                      ),
                    if (result.incomplete)
                      Text('wikiIndex.incomplete'.tr(),
                        style: theme.textTheme.bodySmall,),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
