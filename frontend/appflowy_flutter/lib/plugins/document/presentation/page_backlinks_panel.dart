import 'package:appflowy/plugins/document/application/backlinks_service.dart';
import 'package:appflowy/plugins/document/application/local_page_index_refresh.dart';
import 'package:appflowy/workspace/application/action_navigation/action_navigation_bloc.dart';
import 'package:appflowy/workspace/application/action_navigation/navigation_action.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class PageBacklinksPanel extends StatefulWidget {
  const PageBacklinksPanel({
    super.key,
    required this.viewId,
  });

  final String viewId;

  @override
  State<PageBacklinksPanel> createState() => _PageBacklinksPanelState();
}

class _PageBacklinksPanelState extends State<PageBacklinksPanel>
    with WidgetsBindingObserver {
  List<BacklinkReference> _references = const [];
  int _scannedCount = 0;
  int _totalCount = 0;
  int _unavailableCount = 0;
  bool _isExpanded = false;
  bool _isLoading = false;
  bool _hasLoaded = false;
  String? _error;
  BacklinkScope? _scope;
  int _generation = 0;
  BacklinkScope? _boundScope;
  final _cache = BacklinkCountCache();
  late final _refresh = LocalPageIndexRefresh(
    documents: true,
    onChange: (event) => _cache.invalidate(
      event != null && event.source == 'Document' && event.id.isNotEmpty
          ? event.id : null,
    ),
    onInvalidate: _invalidate,
    reload: _loadBacklinks,
  );

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && _isExpanded) {
      _refresh.request(immediate: true);
    }
  }

  @override
  void dispose() {
    _generation++;
    _refresh.stop();
    _cache.invalidate();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  void _invalidate() {
    if (!mounted || !_isExpanded) return;
    setState(() {
      _clearResults();
      _isLoading = true;
    });
  }

  void _clearResults() {
    _generation++;
    _scope = null;
    _references = const [];
    _scannedCount = 0;
    _totalCount = 0;
    _unavailableCount = 0;
    _isLoading = false;
    _hasLoaded = false;
    _error = null;
  }

  @override
  void didUpdateWidget(covariant PageBacklinksPanel oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.viewId != widget.viewId) {
      _refresh.stop();
      _cache.invalidate();
      _clearResults();
      _boundScope = null;
      if (_isExpanded) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted && _isExpanded) _refresh.start();
        });
      }
    }
  }

  Future<void> _loadBacklinks() async {
    if (!_isExpanded) return;
    final generation = _generation;
    final targetViewId = widget.viewId;
    bool isCurrent() => mounted && generation == _generation &&
        _isExpanded && widget.viewId == targetViewId;
    setState(() {
      _references = const [];
      _scope = null;
      _isLoading = true;
      _hasLoaded = false;
      _error = null;
      _scannedCount = 0;
      _totalCount = 0;
      _unavailableCount = 0;
    });

    try {
      final scope = await BacklinksService.currentLocalScope();
      if (!isCurrent()) return;
      if (scope == null || (_boundScope != null && scope != _boundScope)) {
        throw StateError('Backlink context changed');
      }
      _boundScope ??= scope;
      final result = await BacklinksService().findForPage(
        targetViewId: targetViewId,
        expectedScope: scope,
        cache: _cache,
        shouldCancel: () => !isCurrent(),
        onProgress: (scanned, total) {
          if (!isCurrent()) return;
          if (scanned == total || scanned % 5 == 0) {
            setState(() {
              _scannedCount = scanned;
              _totalCount = total;
            });
          }
        },
      );
      if (!isCurrent()) return;
      setState(() {
        _scope = result.scope;
        _references = result.references;
        _scannedCount = result.scannedCount;
        _totalCount = result.scannedCount;
        _unavailableCount = result.unavailableCount;
        _isLoading = false;
        _hasLoaded = true;
      });
    } catch (_) {
      if (!isCurrent()) return;
      setState(() {
        _isLoading = false;
        _error = 'pageBacklinks.loadFailed'.tr();
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 760),
        child: Padding(
          padding: const EdgeInsetsDirectional.only(
            start: 44,
            end: 44,
            bottom: 8,
          ),
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: theme.colorScheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Theme(
              data: theme.copyWith(dividerColor: Colors.transparent),
              child: ExpansionTile(
                leading: const Icon(Icons.link_outlined),
                title: Text('pageBacklinks.title'.tr()),
                onExpansionChanged: (expanded) {
                  setState(() {
                    _isExpanded = expanded;
                    if (!expanded) _clearResults();
                  });
                  if (expanded) {
                    _refresh.start();
                  } else {
                    _refresh.stop();
                    _cache.invalidate();
                  }
                },
                children: [
                  if (_isLoading) _buildProgress(context),
                  if (_error != null) _buildError(context),
                  if (_hasLoaded && !_isLoading) ..._buildResults(context),
                  if (_isExpanded && !_isLoading && _error == null)
                    Align(
                      alignment: AlignmentDirectional.centerEnd,
                      child: TextButton.icon(
                        onPressed: () => _refresh.request(immediate: true),
                        icon: const Icon(Icons.refresh, size: 18),
                        label: Text('pageBacklinks.refresh'.tr()),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildProgress(BuildContext context) {
    final progress =
        _totalCount == 0 ? null : (_scannedCount / _totalCount).clamp(0.0, 1.0);
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          LinearProgressIndicator(value: progress),
          const SizedBox(height: 8),
          Text(
            'pageBacklinks.progress'.tr(
              args: [_scannedCount.toString(), _totalCount.toString()],
            ),
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ),
    );
  }

  Widget _buildError(BuildContext context) {
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 12),
      child: Row(
        children: [
          Expanded(
            child: Text(
              _error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ),
          TextButton(
            onPressed: () => _refresh.request(immediate: true),
            child: Text('pageBacklinks.retry'.tr()),
          ),
        ],
      ),
    );
  }

  List<Widget> _buildResults(BuildContext context) {
    if (_references.isEmpty) {
      return [
        Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(16, 0, 16, 8),
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: Text('pageBacklinks.empty'.tr()),
          ),
        ),
        if (_unavailableCount > 0) _buildUnavailableHint(context),
      ];
    }

    return [
      for (final reference in _references)
        ListTile(
          dense: true,
          leading: const Icon(Icons.description_outlined, size: 20),
          title: Text(
            reference.view.nameOrDefault,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          subtitle: Text(
            'pageBacklinks.references'.tr(
              args: [reference.blockCount.toString()],
            ),
          ),
          onTap: () => _openReference(reference),
        ),
      if (_unavailableCount > 0) _buildUnavailableHint(context),
    ];
  }

  Future<void> _openReference(BacklinkReference reference) async {
    final scope = _scope;
    final generation = _generation;
    final target = widget.viewId;
    if (scope == null) return;
    final allowed = await BacklinksService().canOpenReference(
      scope: scope,
      targetViewId: target,
      referenceViewId: reference.view.id,
    );
    if (!mounted || generation != _generation || widget.viewId != target) {
      return;
    }
    if (!allowed) {
      _refresh.request(immediate: true);
      return;
    }
    context.read<ActionNavigationBloc>().add(
      ActionNavigationEvent.performAction(
        action: NavigationAction(objectId: reference.view.id),
      ),
    );
  }

  Widget _buildUnavailableHint(BuildContext context) {
    return Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(16, 4, 16, 8),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: Text(
          'pageBacklinks.unavailable'.tr(
            args: [_unavailableCount.toString()],
          ),
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ),
    );
  }
}
