import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/share_tab/data/models/models.dart';
import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/startup/startup.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/command_palette/persian_search.dart';
import 'package:appflowy/workspace/application/favorite/favorite_service.dart';
import 'package:appflowy/workspace/application/recent/cached_recent_service.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy/workspace/application/workspace/workspace_service.dart';
import 'package:appflowy/workspace/presentation/command_palette/navigation_bloc_extension.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/search_icon.dart';
import 'package:appflowy/workspace/presentation/home/menu/sidebar/archive/sidebar_archive.dart';
import 'package:appflowy/workspace/presentation/widgets/workspace_direction.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart' show WorkspaceTypePB;
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shamsi_date/shamsi_date.dart';

enum LibraryTab { recents, favorites, teamspaces, shared, private, meetings, skills, agents }
enum LibraryKind { meeting, skill, agent }

/// Versioned metadata for actual document pages. These are definitions, not
/// autonomous agents or evidence that a meeting was recorded.
class LibraryDefinition {
  static const key = 'appflowyLibraryDefinition';

  static LibraryKind? kind(ViewPB view) {
    try {
      final extra = jsonDecode(view.extra);
      final raw = extra is Map ? extra[key] : null;
      if (raw is! Map || raw['version'] != 1) return null;
      for (final kind in LibraryKind.values) {
        if (kind.name == raw['kind']) return kind;
      }
    } catch (_) {
      // Existing pages without valid metadata remain normal pages.
    }
    return null;
  }

  static String extra(LibraryKind kind) => jsonEncode({
    key: {'version': 1, 'kind': kind.name},
  });
}

String _tr(BuildContext context, String fa, String en) =>
    context.locale.languageCode == 'fa' ? fa : en;

class SidebarLibraryButton extends StatelessWidget {
  const SidebarLibraryButton({super.key});

  @override
  Widget build(BuildContext context) {
    final workspace = context.watch<UserWorkspaceBloc>().state.currentWorkspace;
    if (workspace == null) return const SizedBox.shrink();
    final archive = PageArchiveScope.of(context);
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: TextButton.icon(
        style: TextButton.styleFrom(
          foregroundColor: Theme.of(context).colorScheme.onSurfaceVariant,
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        ),
        icon: const Icon(Icons.local_library_outlined, size: 18),
        label: Text(_tr(context, 'کتابخانه', 'Library'),
          style: const TextStyle(fontSize: 13),),
        onPressed: () async {
          final id = workspace.workspaceId;
          bool current() => context.mounted &&
              context.read<UserWorkspaceBloc>().state.currentWorkspace?.workspaceId == id;
          final view = await showDialog<ViewPB>(
            context: context,
            builder: (_) => Directionality(
              textDirection: workspaceDirection(context),
              child: Dialog.fullscreen(
                child: WorkspaceLibrary(
                  workspaceId: id,
                  isLocal: workspace.workspaceType == WorkspaceTypePB.LocalW,
                  canCreate: workspace.role != AFRolePB.Guest,
                  isCurrent: current,
                  isArchived: (view) => archive?.hides(view) ?? false,
                ),
              ),
            ),
          );
          if (view != null && current()) view.id.navigateTo();
        },
      ),
    );
  }
}

class _LibraryRow {
  const _LibraryRow(this.view, this.section, this.source, this.visited);
  final ViewPB view;
  final SharedSectionType section;
  final String source;
  final int visited;
}

class WorkspaceLibrary extends StatefulWidget {
  const WorkspaceLibrary({
    super.key,
    required this.workspaceId,
    required this.isLocal,
    required this.canCreate,
    required this.isCurrent,
    required this.isArchived,
  });
  final String workspaceId;
  final bool isLocal;
  final bool canCreate;
  final bool Function() isCurrent;
  final bool Function(ViewPB) isArchived;

  @override
  State<WorkspaceLibrary> createState() => _WorkspaceLibraryState();
}

class _WorkspaceLibraryState extends State<WorkspaceLibrary> {
  final _access = RustPageAccessLevelRepositoryImpl();
  LibraryTab _tab = LibraryTab.recents;
  List<_LibraryRow> _rows = [];
  Set<String> _favorites = {};
  final Set<String> _expanded = {};
  final Set<int> _hiddenColumns = {};
  String _query = '';
  String _userId = '';
  String _userName = '';
  bool _loading = true;
  bool _failed = false;
  bool _busy = false;
  bool _ascending = false;
  int _sort = 4;
  int _revision = 0;
  bool get _valid => mounted && widget.isCurrent();

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final revision = ++_revision;
    if (!_valid) return;
    setState(() { _loading = true; _failed = false; _rows = []; });
    try {
      final profile = (await UserBackendService.getCurrentUserProfile()).getOrThrow();
      final workspace = (await UserBackendService.getCurrentWorkspace()).getOrThrow();
      if (!_valid || workspace.id != widget.workspaceId) return;
      final service = WorkspaceService(workspaceId: widget.workspaceId, userId: profile.id);
      final privateResult = await service.getPrivateViews();
      final privateRoots = widget.isLocal
          ? privateResult.getOrThrow().map((v) => v.id).toSet()
          : <String>{};
      final all = (await ViewBackendService.getAllViews()).getOrThrow().items;
      final recent = await getIt<CachedRecentService>().recentViews();
      final favorites = (await FavoriteService().readFavorites()).getOrThrow().items;
      final visits = {for (final entry in recent) entry.item.id: entry.timestamp.toInt()};
      final byId = {for (final view in all) view.id: view};
      final rows = <_LibraryRow>[];
      bool current() => _valid && revision == _revision;
      ViewPB? rootOf(ViewPB view) {
        final seen = <String>{};
        var node = view;
        while (seen.add(node.id)) {
          if (node.parentViewId == widget.workspaceId) return node;
          final parent = byId[node.parentViewId];
          if (parent == null) return null;
          node = parent;
        }
        return null;
      }
      Future<_LibraryRow?> read(ViewPB view) async {
        if (!current() || view.isSpace || widget.isArchived(view) ||
            view.id == view.parentViewId) {
          return null;
        }
        final root = rootOf(view);
        SharedSectionType section;
        if (widget.isLocal) {
          if (root == null) return null;
          section = privateRoots.contains(root.id)
              ? SharedSectionType.private : SharedSectionType.public;
        } else {
          if (!await _access.canReadPage(view.id) || !current()) return null;
          section = (await _access.getSectionType(view.id)).toNullable()
              ?? SharedSectionType.unknown;
          if (!current() || section == SharedSectionType.unknown) return null;
        }
        return _LibraryRow(view, section,
          root != null && root.id != view.id ? root.nameOrDefault : '',
          visits[view.id] ?? 0,);
      }
      for (var start = 0; start < all.length && current(); start += 8) {
        final batch = await Future.wait(all.skip(start).take(8).map(read));
        rows.addAll(batch.whereType<_LibraryRow>());
      }
      if (!current()) return;
      final finalWorkspace = (await UserBackendService.getCurrentWorkspace()).getOrThrow();
      if (!current() || finalWorkspace.id != widget.workspaceId) return;
      final seen = <String>{};
      setState(() {
        _rows = rows.where((row) => seen.add(row.view.id)).toList();
        _favorites = favorites.map((entry) => entry.item.id).toSet();
        _userId = profile.id.toString();
        _userName = profile.name;
        _loading = false;
      });
    } catch (_) {
      if (_valid && revision == _revision) {
        setState(() { _failed = true; _loading = false; });
      }
    }
  }

  bool _matches(_LibraryRow row) {
    final kind = LibraryDefinition.kind(row.view);
    final tabMatches = switch (_tab) {
      LibraryTab.recents => row.visited > 0,
      LibraryTab.favorites => _favorites.contains(row.view.id),
      LibraryTab.teamspaces => row.section == SharedSectionType.public,
      LibraryTab.shared => row.section == SharedSectionType.shared,
      LibraryTab.private => row.section == SharedSectionType.private,
      LibraryTab.meetings => kind == LibraryKind.meeting,
      LibraryTab.skills => kind == LibraryKind.skill,
      LibraryTab.agents => kind == LibraryKind.agent,
    };
    return tabMatches && !widget.isArchived(row.view) &&
        (_query.isEmpty || PersianSearch.matches(row.view.nameOrDefault, _query));
  }

  List<_LibraryRow> _sorted(Iterable<_LibraryRow> source) {
    final rows = source.toList();
    rows.sort((a, b) {
      final result = switch (_sort) {
        0 => a.view.nameOrDefault.compareTo(b.view.nameOrDefault),
        1 => a.view.createdBy.compareTo(b.view.createdBy),
        2 => a.source.compareTo(b.source),
        3 => a.view.lastEdited.compareTo(b.view.lastEdited),
        _ => a.visited.compareTo(b.visited),
      };
      return _ascending ? result : -result;
    });
    return rows;
  }

  // Only expand children that have already passed the workspace/access checks.
  // Search results stay flat so matching descendants are never hidden.
  List<(_LibraryRow, int)> get _visible {
    final matches = _sorted(_rows.where(_matches));
    final result = <(_LibraryRow, int)>[];
    final seen = <String>{};
    final matchingIds = matches.map((row) => row.view.id).toSet();
    final children = <String, List<_LibraryRow>>{};
    for (final row in _rows) {
      if (!widget.isArchived(row.view)) {
        children.putIfAbsent(row.view.parentViewId, () => []).add(row);
      }
    }
    void visit(_LibraryRow row, int depth) {
      if (!seen.add(row.view.id)) return;
      result.add((row, depth));
      if (_query.isEmpty && depth < 24 && _expanded.contains(row.view.id)) {
        for (final child in _sorted(children[row.view.id] ?? const [])) {
          visit(child, depth + 1);
        }
      }
    }
    for (final row in matches) {
      if (_query.isEmpty && matchingIds.contains(row.view.parentViewId) &&
          _expanded.contains(row.view.parentViewId)) {
        continue;
      }
      visit(row, 0);
    }
    // A malformed cycle must not hide matching pages.
    for (final row in matches) {
      if (!seen.contains(row.view.id)) visit(row, 0);
    }
    return result;
  }

  Future<void> _open(ViewPB view) async {
    if (_busy || !_valid) return;
    setState(() => _busy = true);
    try {
      final profile = (await UserBackendService.getCurrentUserProfile()).toNullable();
      final workspace = (await UserBackendService.getCurrentWorkspace()).toNullable();
      if (!_valid || profile?.id.toString() != _userId ||
          workspace?.id != widget.workspaceId) {
        return;
      }
      final latest = (await ViewBackendService.getView(view.id)).toNullable();
      if (latest != null && !widget.isArchived(latest) &&
          await _access.canReadPage(latest.id) && _valid) {
        if (!mounted) return;
        Navigator.of(context).pop(latest);
        return;
      }
      if (_valid) setState(() => _failed = true);
    } catch (_) {
      if (_valid) setState(() => _failed = true);
    } finally {
      if (_valid) setState(() => _busy = false);
    }
  }

  Future<void> _create() async {
    if (_busy || !_valid || !widget.canCreate) return;
    final kind = switch (_tab) {
      LibraryTab.skills => LibraryKind.skill,
      LibraryTab.agents => LibraryKind.agent,
      LibraryTab.meetings => LibraryKind.meeting,
      _ => null,
    };
    setState(() => _busy = true);
    try {
      final profile = (await UserBackendService.getCurrentUserProfile()).getOrThrow();
      final workspace = (await UserBackendService.getCurrentWorkspace()).getOrThrow();
      if (!mounted || !_valid || workspace.id != widget.workspaceId ||
          profile.id.toString() != _userId) {
        return;
      }
      final name = switch (kind) {
        LibraryKind.skill => _tr(context, 'مهارت جدید', 'New skill'),
        LibraryKind.agent => _tr(context, 'تعریف عامل جدید', 'New agent definition'),
        LibraryKind.meeting => _tr(context, 'یادداشت جلسه جدید', 'New meeting note'),
        null => '',
      };
      final service = WorkspaceService(workspaceId: widget.workspaceId, userId: profile.id);
      final result = await service.createView(
        name: name,
        viewSection: widget.isLocal ? ViewSectionPB.Public : ViewSectionPB.Private,
        layout: ViewLayoutPB.Document,
        extra: kind == null ? null : LibraryDefinition.extra(kind),
      );
      if (!mounted || !_valid) return;
      final view = result.getOrThrow();
      Navigator.of(context).pop(view);
    } catch (_) {
      if (_valid) setState(() => _failed = true);
    } finally {
      if (_valid) setState(() => _busy = false);
    }
  }

  String _date(int seconds) {
    if (seconds <= 0) return '—';
    final date = DateTime.fromMillisecondsSinceEpoch(seconds * 1000);
    if (date.year < 1900 || date.year > 2200) return '—';
    if (context.locale.languageCode == 'fa') {
      final j = Jalali.fromDateTime(date);
      final raw = '${j.year}/${j.month.toString().padLeft(2, '0')}/${j.day.toString().padLeft(2, '0')}';
      return raw.replaceAllMapped(RegExp('[0-9]'), (match) =>
        '۰۱۲۳۴۵۶۷۸۹'[int.parse(match.group(0)!)],);
    }
    return DateFormat.yMMMd(context.locale.toString()).format(date);
  }

  String _label(LibraryTab tab) => switch (tab) {
    LibraryTab.recents => _tr(context, 'اخیر', 'Recents'),
    LibraryTab.favorites => _tr(context, 'علاقه‌مندی‌ها', 'Favorites'),
    LibraryTab.teamspaces => _tr(context, 'فضاهای تیمی', 'Teamspaces'),
    LibraryTab.shared => _tr(context, 'اشتراک‌گذاری‌شده', 'Shared'),
    LibraryTab.private => _tr(context, 'خصوصی', 'Private'),
    LibraryTab.meetings => _tr(context, 'یادداشت جلسات', 'Meeting notes'),
    LibraryTab.skills => _tr(context, 'مهارت‌ها', 'Skills'),
    LibraryTab.agents => _tr(context, 'عامل‌ها', 'Agents'),
  };

  IconData _icon(LibraryTab tab) => switch (tab) {
    LibraryTab.recents => Icons.history,
    LibraryTab.favorites => Icons.star_border,
    LibraryTab.teamspaces => Icons.groups_outlined,
    LibraryTab.shared => Icons.people_outline,
    LibraryTab.private => Icons.lock_outline,
    LibraryTab.meetings => Icons.event_note_outlined,
    LibraryTab.skills => Icons.auto_awesome_outlined,
    LibraryTab.agents => Icons.smart_toy_outlined,
  };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colors = theme.colorScheme;
    final rows = _visible;
    final headings = [
      _tr(context, 'نام صفحه', 'Page name'),
      _tr(context, 'ایجادکننده', 'Created by'),
      _tr(context, 'منبع', 'Source'),
      _tr(context, 'آخرین ویرایش', 'Last edited time'),
      _tr(context, 'آخرین بازدید', 'Last visited time'),
    ];
    return SafeArea(child: Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(28, 24, 28, 16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(_tr(context, 'کتابخانه', 'Library'),
            style: theme.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w700),),),
          FilledButton(onPressed: _loading || _busy || !widget.canCreate ? null : _create,
            child: Text(switch (_tab) {
              LibraryTab.skills => _tr(context, 'مهارت جدید', 'New skill'),
              LibraryTab.agents => _tr(context, 'تعریف عامل', 'New agent definition'),
              LibraryTab.meetings => _tr(context, 'یادداشت جدید', 'New note'),
              _ => _tr(context, 'صفحه جدید', 'New page'),
            },),),
          IconButton(onPressed: () => Navigator.of(context).pop(),
            tooltip: _tr(context, 'بستن', 'Close'), icon: const Icon(Icons.close),),
        ],),
        const SizedBox(height: 12),
        SingleChildScrollView(scrollDirection: Axis.horizontal, child: Row(children: [
          for (final tab in LibraryTab.values)
            Padding(padding: const EdgeInsetsDirectional.only(end: 5),
              child: ChoiceChip(
                avatar: Icon(_icon(tab), size: 16),
                label: Text(_label(tab)), selected: tab == _tab,
                showCheckmark: false,
                onSelected: (_) => setState(() {
                  _tab = tab;
                  _expanded.clear();
                  _sort = tab == LibraryTab.recents ? 4 : 3;
                  _ascending = false;
                }),
              ),),
        ],),),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: TextField(
            onChanged: (value) => setState(() => _query = value),
            decoration: InputDecoration(isDense: true,
              prefixIcon: const Icon(Icons.search, size: 18),
              hintText: _tr(context, 'جست‌وجوی صفحات', 'Search pages'),),
          ),),
          IconButton(onPressed: _loading || _busy ? null : _load,
            tooltip: _tr(context, 'تازه‌سازی', 'Refresh'), icon: const Icon(Icons.refresh),),
          PopupMenuButton<int>(
            tooltip: _tr(context, 'مرتب‌سازی', 'Sort'),
            onSelected: (index) => setState(() {
              if (_sort == index) { _ascending = !_ascending; }
              else { _sort = index; _ascending = index < 3; }
            }),
            itemBuilder: (_) => [for (var index = 0; index < headings.length; index++)
              PopupMenuItem(value: index, child: Text(headings[index])),],
            icon: const Icon(Icons.sort),
          ),
          PopupMenuButton<int>(
            tooltip: _tr(context, 'ستون‌های قابل نمایش', 'Visible columns'),
            onSelected: (index) => setState(() {
              if (!_hiddenColumns.add(index)) _hiddenColumns.remove(index);
            }),
            itemBuilder: (_) => [
              for (var index = 1; index < headings.length; index++)
                CheckedPopupMenuItem(value: index, checked: !_hiddenColumns.contains(index),
                  child: Text(headings[index]),),
            ],
            icon: const Icon(Icons.tune),
          ),
        ],),
        if (_tab == LibraryTab.agents || _tab == LibraryTab.skills)
          Padding(padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(_tr(context,
              'تعریف‌ها به‌صورت صفحات واقعی ذخیره می‌شوند؛ اجرای خودکار عامل و مهارت هنوز متصل نیست.',
              'Definitions are saved as real pages; agent and skill execution is not connected yet.',),
              style: theme.textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),),),
        if (_loading || _busy) const LinearProgressIndicator(minHeight: 2),
        if (_failed) TextButton(onPressed: _loading || _busy ? null : _load,
          child: Text(_tr(context, 'خطا در خواندن یا ذخیره؛ تلاش مجدد', 'Read or save failed; retry')),),
        const SizedBox(height: 8),
        Expanded(child: _loading ? const SizedBox.shrink() : rows.isEmpty
          ? Center(child: Text(_tr(context, 'صفحه‌ای یافت نشد', 'No pages found')))
          : LayoutBuilder(builder: (context, constraints) {
              const minimumWidth = 940.0;
              final width = constraints.maxWidth < minimumWidth ? minimumWidth : constraints.maxWidth;
              Widget cells(List<Widget> children) => Row(children: [
                for (var i = 0; i < children.length; i++)
                  if (!_hiddenColumns.contains(i)) Expanded(flex: i == 0 ? 5 : 2,
                    child: Padding(padding: const EdgeInsetsDirectional.only(start: 8, end: 8),
                      child: children[i],),),
              ],);
              Widget label(String value) => Text(value, maxLines: 1,
                overflow: TextOverflow.ellipsis, style: theme.textTheme.bodyMedium,);
              return SingleChildScrollView(scrollDirection: Axis.horizontal,
                child: SizedBox(width: width, child: Column(children: [
                  SizedBox(height: 36, child: cells([
                    for (var i = 0; i < headings.length; i++)
                      InkWell(onTap: () => setState(() {
                        if (_sort == i) { _ascending = !_ascending; }
                        else { _sort = i; _ascending = i < 3; }
                      }), child: Row(children: [
                        Expanded(child: Text(headings[i], maxLines: 1, overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(color: colors.onSurfaceVariant),),),
                        if (_sort == i) Icon(_ascending ? Icons.arrow_upward : Icons.arrow_downward, size: 12),
                      ],),),
                  ]),),
                  Divider(height: 1, color: colors.outlineVariant),
                  Expanded(child: ListView.separated(
                    itemCount: rows.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: colors.outlineVariant),
                    itemBuilder: (context, index) {
                      final (row, depth) = rows[index];
                      final hasChildren = _rows.any((child) =>
                        child.view.parentViewId == row.view.id && !widget.isArchived(child.view),);
                      final expanded = _expanded.contains(row.view.id);
                      return InkWell(
                        key: ValueKey(row.view.id),
                        onTap: _busy ? null : () => _open(row.view),
                        child: SizedBox(height: 38, child: cells([
                          Row(children: [
                            SizedBox(width: depth.clamp(0, 8).toDouble() * 12),
                            if (hasChildren && _query.isEmpty)
                              SizedBox.square(dimension: 28, child: IconButton(
                                padding: EdgeInsets.zero,
                                tooltip: expanded ? _tr(context, 'بستن زیرصفحات', 'Collapse children')
                                    : _tr(context, 'باز کردن زیرصفحات', 'Expand children'),
                                onPressed: () => setState(() {
                                  if (!_expanded.add(row.view.id)) _expanded.remove(row.view.id);
                                }),
                                icon: Icon(expanded ? Icons.keyboard_arrow_down :
                                  Directionality.of(context) == TextDirection.rtl
                                    ? Icons.chevron_left : Icons.chevron_right, size: 16,),
                              ),)
                            else const SizedBox(width: 28),
                            SizedBox.square(dimension: 18, child: Center(child: row.view.buildIcon(context))),
                            const SizedBox(width: 8),
                            Expanded(child: Text(row.view.nameOrDefault,
                              maxLines: 1, overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w500),),),
                          ],),
                          label(row.view.createdBy.toString() == _userId ? _userName : '—'),
                          label(row.source.isEmpty ? '—' : row.source),
                          label(_date(row.view.lastEdited.toInt())),
                          label(_date(row.visited)),
                        ]),),
                      );
                    },
                  ),),
                ],),),
              );
            },),),
      ],),
    ),);
  }
}
