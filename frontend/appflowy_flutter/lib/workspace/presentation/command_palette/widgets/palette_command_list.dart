import 'package:appflowy/workspace/application/command_palette/palette_command.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

class PaletteCommand {
  const PaletteCommand({required this.id, required this.label, required this.icon,
    required this.aliases, required this.action, this.shortcut, this.enabled = true,});
  final String id;
  final String label;
  final IconData icon;
  final List<String> aliases;
  final VoidCallback action;
  final String? shortcut;
  final bool enabled;
}

class PaletteCommandList extends StatefulWidget {
  const PaletteCommandList({super.key, required this.query, required this.commands,
    required this.onRun,});
  final String query;
  final List<PaletteCommand> commands;
  final ValueChanged<PaletteCommand> onRun;

  @override
  State<PaletteCommandList> createState() => PaletteCommandListState();
}

class PaletteCommandListState extends State<PaletteCommandList> {
  String? _selectedId;
  final _rowKeys = <String, GlobalKey>{};
  bool _running = false;

  List<PaletteCommand> get _visible {
    final ranked = <({PaletteCommand command, int rank, int order})>[];
    for (var i = 0; i < widget.commands.length; i++) {
      final command = widget.commands[i];
      final rank = PaletteCommandSearch.rank(command.label, command.aliases, widget.query);
      if (rank != null) ranked.add((command: command, rank: rank, order: i));
    }
    ranked.sort((a, b) {
      final byRank = a.rank.compareTo(b.rank);
      return byRank != 0 ? byRank : a.order.compareTo(b.order);
    });
    return ranked.map((entry) => entry.command).toList();
  }

  int? _selected(List<PaletteCommand> visible) {
    final index = visible.indexWhere((command) => command.id == _selectedId && command.enabled);
    if (index >= 0) return index;
    final first = visible.indexWhere((command) => command.enabled);
    return first < 0 ? null : first;
  }

  @override
  void didUpdateWidget(covariant PaletteCommandList oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.query != widget.query) _selectedId = null;
  }

  bool handleKey(LogicalKeyboardKey key) {
    final visible = _visible;
    final selected = _selected(visible);
    final enabled = [for (var i = 0; i < visible.length; i++) if (visible[i].enabled) i];
    if (key == LogicalKeyboardKey.enter || key == LogicalKeyboardKey.numpadEnter) {
      if (selected != null) _run(visible[selected]);
      return true;
    }
    if (key != LogicalKeyboardKey.arrowDown && key != LogicalKeyboardKey.arrowUp) return false;
    final next = PaletteCommandSearch.move(enabled, selected,
      key == LogicalKeyboardKey.arrowDown ? 1 : -1,);
    if (next != null) {
      final id = visible[next].id;
      setState(() => _selectedId = id);
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || _selectedId != id) return;
        final row = _rowKeys[id]?.currentContext;
        if (row != null) {
          Scrollable.ensureVisible(row, alignment: .5,
            duration: Duration.zero,);
        }
      });
    }
    return true;
  }

  void _run(PaletteCommand command) {
    if (_running || !command.enabled) return;
    _running = true;
    widget.onRun(command);
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final visible = _visible;
    final selected = _selected(visible);
    if (visible.isEmpty) return Center(child: Text('notionUi.noCommands'.tr()));
    return SingleChildScrollView(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(10, 4, 10, 8),
            child: Text('notionUi.commandActions'.tr(),
              style: Theme.of(context).textTheme.labelMedium?.copyWith(color: colors.onSurfaceVariant),),
          ),
          for (var i = 0; i < visible.length; i++)
            Padding(
              key: _rowKeys.putIfAbsent(visible[i].id, GlobalKey.new),
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Semantics(
                selected: selected == i,
                child: ListTile(
                  dense: true,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
                  selected: selected == i,
                  selectedTileColor: colors.secondaryContainer,
                  selectedColor: colors.onSecondaryContainer,
                  enabled: visible[i].enabled,
                  leading: Icon(visible[i].icon, size: 18),
                  title: Text(visible[i].label, maxLines: 2, overflow: TextOverflow.ellipsis),
                  trailing: visible[i].shortcut == null ? null : Text(visible[i].shortcut!,
                    textDirection: TextDirection.ltr, style: Theme.of(context).textTheme.labelSmall,),
                  onTap: visible[i].enabled ? () => _run(visible[i]) : null,
                ),
              ),
            ),
        ],
      ),
    );
  }
}
