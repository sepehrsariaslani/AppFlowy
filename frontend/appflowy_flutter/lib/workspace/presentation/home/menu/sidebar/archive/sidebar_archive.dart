import 'package:appflowy/workspace/application/view/page_archive.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:appflowy/workspace/presentation/command_palette/navigation_bloc_extension.dart';
import 'package:appflowy/workspace/presentation/command_palette/widgets/search_icon.dart';
import 'package:appflowy/workspace/presentation/widgets/dialogs.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';

String archiveText(BuildContext context, String en, String fa) =>
    context.locale.languageCode == 'fa' ? fa : en;

class PageArchiveHost extends StatefulWidget {
  const PageArchiveHost({super.key, required this.isCurrent, required this.workspaceId, required this.child});
  final bool Function() isCurrent;
  final String workspaceId;
  final Widget child;

  @override
  State<PageArchiveHost> createState() => _PageArchiveHostState();
}

class _PageArchiveHostState extends State<PageArchiveHost> {
  late final _controller = PageArchiveController(isCurrent: () => widget.isCurrent(), workspaceId: widget.workspaceId);

  @override
  void initState() {
    super.initState();
    _controller.start();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => PageArchiveScope(
    controller: _controller, child: widget.child,
  );
}

class PageArchiveScope extends InheritedNotifier<PageArchiveController> {
  const PageArchiveScope({super.key, required PageArchiveController controller,
    required super.child}) : super(notifier: controller);

  static PageArchiveController? of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<PageArchiveScope>()?.notifier;
}

class SidebarArchiveButton extends StatelessWidget {
  const SidebarArchiveButton({super.key});

  @override
  Widget build(BuildContext context) {
    final archive = PageArchiveScope.of(context);
    if (archive == null) return const SizedBox.shrink();
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: TextButton.icon(
        style: TextButton.styleFrom(
          foregroundColor: Theme.of(context).colorScheme.onSurfaceVariant,
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        ),
        icon: const Icon(Icons.archive_outlined, size: 18),
        label: Text(archiveText(context, 'Archive', 'آرشیو'), style: const TextStyle(fontSize: 13)),
        onPressed: () {
          showPageArchiveDialog(context, archive);
        },
      ),
    );
  }
}

Future<void> showPageArchiveDialog(BuildContext context, PageArchiveController archive,
    {ValueChanged<ViewPB>? onOpen}) async {
  if (!archive.active) return;
  archive.refresh();
  await showDialog<void>(context: context,
    builder: (_) => _ArchiveDialog(controller: archive, onOpen: onOpen));
}

class _ArchiveDialog extends StatefulWidget {
  const _ArchiveDialog({required this.controller, this.onOpen});
  final PageArchiveController controller;
  final ValueChanged<ViewPB>? onOpen;

  @override
  State<_ArchiveDialog> createState() => _ArchiveDialogState();
}

class _ArchiveDialogState extends State<_ArchiveDialog> {
  String _query = '';
  bool _opening = false;

  String _normalize(String value) => value.toLowerCase()
      .replaceAll('ي', 'ی').replaceAll('ك', 'ک').replaceAll('\u200c', ' ');

  @override
  Widget build(BuildContext context) {
    final archive = widget.controller;
    final colors = Theme.of(context).colorScheme;
    return AnimatedBuilder(
      animation: archive,
      builder: (context, _) {
        final pages = archive.archivedPages.where((page) =>
            _normalize(page.nameOrDefault).contains(_query)).toList()
          ..sort((a,b) => a.nameOrDefault.compareTo(b.nameOrDefault));
        return AlertDialog(
          title: Text(archiveText(context, 'Archived pages', 'صفحات آرشیوشده')),
          content: SizedBox(
            width: 440,
            height: (MediaQuery.sizeOf(context).height * .48).clamp(120.0, 360.0).toDouble(),
            child: Column(
              children: [
                Text(archiveText(context, 'Archived pages keep their content and original location.',
                    'محتوا و محل اصلی صفحات آرشیوشده حفظ می‌شود.')),
                const SizedBox(height: 12),
                TextField(
                  onChanged: (value) => setState(() => _query = _normalize(value.trim())),
                  decoration: InputDecoration(
                    prefixIcon: const Icon(Icons.search),
                    hintText: archiveText(context, 'Search archive', 'جست‌وجوی آرشیو'),
                    isDense: true,
                  ),
                ),
                if (archive.busy) const LinearProgressIndicator(),
                if (archive.error != null) ...[
                  Text(archive.error!, style: TextStyle(color: colors.error)),
                  TextButton(
                    onPressed: archive.busy ? null : archive.refresh,
                    child: Text(archiveText(context, 'Retry', 'تلاش دوباره')),
                  ),
                ],
                Expanded(
                  child: pages.isEmpty
                    ? Center(child: Text(_query.isNotEmpty
                        ? archiveText(context, 'No results', 'نتیجه‌ای یافت نشد')
                        : archiveText(context, 'No archived pages', 'صفحه‌ای در آرشیو نیست')))
                    : ListView.builder(
                      itemCount: pages.length,
                      itemBuilder: (context, index) {
                        final page = pages[index];
                        return ListTile(
                          key: ValueKey(page.id),
                          leading: SizedBox.square(dimension: 20, child: page.buildIcon(context)),
                          title: Text(page.nameOrDefault, overflow: TextOverflow.ellipsis),
                          onTap: !archive.active || archive.busy || _opening ? null : () async {
                            setState(() => _opening = true);
                            try {
                              final result = await ViewBackendService.getView(page.id);
                              if (!context.mounted || !archive.active) return;
                              final fresh = result.toNullable();
                              if (fresh == null || !PageArchiveIndex.archived(fresh)) {
                                showToastNotification(message: 'notionUi.historyPageUnavailable'.tr(), type: ToastificationType.warning);
                                archive.refresh();
                                return;
                              }
                              Navigator.of(context).pop();
                              if (widget.onOpen != null) {
                                widget.onOpen!(fresh);
                              } else {
                                fresh.id.navigateTo();
                              }
                            } finally {
                              if (mounted) setState(() => _opening = false);
                            }
                          },
                          trailing: IconButton(
                            tooltip: archiveText(context, 'Restore to sidebar', 'بازگرداندن به سایدبار'),
                            icon: const Icon(Icons.unarchive_outlined),
                            onPressed: !archive.active || archive.busy || _opening || page.isLocked ? null : () async {
                              final ok = await archive.setArchived(page.id, false);
                              if (!context.mounted || !ok) return;
                              showToastNotification(context: context,
                                message: archiveText(context, 'Page restored', 'صفحه بازگردانده شد'));
                            },
                          ),
                        );
                      },
                    ),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(context).pop(),
              child: Text(archiveText(context, 'Close', 'بستن'))),
          ],
        );
      },
    );
  }
}
