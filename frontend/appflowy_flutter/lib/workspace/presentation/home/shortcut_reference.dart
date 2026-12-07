import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:universal_platform/universal_platform.dart';

/// Documents implemented app-level shortcuts. Editor/block shortcuts are
/// intentionally listed separately once their runtime coverage is verified.
class ShortcutFooter extends StatelessWidget {
  const ShortcutFooter({super.key});

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsetsDirectional.only(top: 4, start: 4, end: 4),
      child: Wrap(
        spacing: 12, runSpacing: 4,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          _hint(context, '↑ ↓', 'notionUi.shortcutNavigate'.tr()),
          _hint(context, '↵', 'notionUi.shortcutOpen'.tr()),
          _hint(context, 'Esc', 'notionUi.shortcutDismiss'.tr()),
          TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: colors.onSurfaceVariant,
              minimumSize: const Size(0, 28), padding: const EdgeInsets.all(4),),
            icon: const Icon(Icons.keyboard_outlined, size: 16),
            label: Text('notionUi.keyboardShortcuts'.tr()),
            onPressed: () => showDialog<void>(
              context: context,
              builder: (_) => const ShortcutReferenceDialog(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _hint(BuildContext context, String keys, String label) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      _KeyCap(keys),
      const SizedBox(width: 4),
      Text(label, style: Theme.of(context).textTheme.bodySmall),
    ],
  );
}

class _KeyCap extends StatelessWidget {
  const _KeyCap(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 2),
    decoration: BoxDecoration(
      color: Theme.of(context).colorScheme.surfaceContainerHighest,
      borderRadius: BorderRadius.circular(4),
      border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
    ),
    child: Text(text, textDirection: TextDirection.ltr,
      style: Theme.of(context).textTheme.labelSmall,),
  );
}

class ShortcutReferenceDialog extends StatelessWidget {
  const ShortcutReferenceDialog({super.key});

  @override
  Widget build(BuildContext context) {
    final mod = UniversalPlatform.isMacOS ? '⌘' : 'Ctrl';
    final rows = <(String,String)>[
      ('notionUi.shortcutSearch', '$mod + K / P'),
      ('notionUi.newPage', '$mod + N'),
      ('notionUi.newTab', '$mod + T'),
      ('notionUi.reopenTab', '$mod + Shift + T'),
      ('notionUi.closeTab', '$mod + W'),
      ('notionUi.historyBack', '$mod + ['),
      ('notionUi.historyForward', '$mod + ]'),
      ('notionUi.shortcutSidebar', '$mod + \\'),
      ('notionUi.shortcutTheme', '$mod + Shift + L'),
      ('notionUi.shortcutRename', 'F2'),
      ('notionUi.shortcutTabPrevious', '$mod + Page Up'),
      ('notionUi.shortcutTabNext', '$mod + Page Down'),
      for (var index = 0; index <= 9; index++)
        ('notionUi.shortcutBlock$index', '$mod + Alt + $index'),
    ];
    return AlertDialog(
      title: Text('notionUi.keyboardShortcuts'.tr()),
      content: SizedBox(
        width: 440,
        height: (MediaQuery.sizeOf(context).height * .55).clamp(120.0, 480.0).toDouble(),
        child: ListView.separated(
          shrinkWrap: true,
          itemCount: rows.length,
          separatorBuilder: (_, __) => const Divider(height: 1),
          itemBuilder: (_, i) => Padding(
            padding: const EdgeInsets.symmetric(vertical: 9),
            child: Row(children: [
              Expanded(child: Text(rows[i].$1.tr())),
              const SizedBox(width: 8),
              _KeyCap(rows[i].$2),
            ],),
          ),
        ),
      ),
      actions: [TextButton(onPressed: () => Navigator.of(context).pop(),
        child: Text('notionUi.closeDialog'.tr()),),],
    );
  }
}
