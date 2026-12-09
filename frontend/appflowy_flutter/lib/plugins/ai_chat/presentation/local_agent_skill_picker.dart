import 'package:appflowy/features/workspace/logic/workspace_bloc.dart';
import 'package:appflowy/plugins/ai_chat/application/local_agent_skill_service.dart';
import 'package:appflowy/workspace/application/view/view_ext.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class LocalAgentSkillPicker extends StatefulWidget {
  const LocalAgentSkillPicker({super.key, required this.service});
  final LocalAgentSkillService service;
  @override
  State<LocalAgentSkillPicker> createState() => _SkillPickerState();
}

class _SkillPickerState extends State<LocalAgentSkillPicker> {
  late final _pages = widget.service.list();
  LocalAgentSkillSnapshot? _preview;
  String _query = '';
  bool _busy = false;
  bool _failed = false;
  bool get _valid => mounted && widget.service.stillValid();

  Future<void> _read(ViewPB view) async {
    if (!_valid || _busy) return;
    setState(() { _busy = true; _preview = null; _failed = false; });
    try {
      final snapshot = await widget.service.read(view.id);
      if (_valid) setState(() => _preview = snapshot);
    } catch (_) {
      if (_valid) setState(() => _failed = true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    context.watch<UserWorkspaceBloc?>();
    final preview = _preview;
    return AlertDialog(
      title: Text('agentSkill.select'.tr()),
      content: SizedBox(width: 520, child: SingleChildScrollView(child: !_valid
        ? Text('agentSkill.changed'.tr())
        : Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('agentSkill.hint'.tr()),
          TextField(onChanged: (value) => setState(() => _query = value.trim().toLowerCase()),
            decoration: InputDecoration(labelText: 'agentSkill.search'.tr()),),
          FutureBuilder<List<ViewPB>>(future: _pages, builder: (context, state) {
            if (state.hasError) return Text('agentSkill.failed'.tr());
            if (!state.hasData) return const LinearProgressIndicator();
            final pages = state.data!.where((view) => view.nameOrDefault.toLowerCase().contains(_query)).toList();
            if (pages.isEmpty) return Text('agentSkill.empty'.tr());
            return SizedBox(height: 180, child: ListView.builder(
              itemCount: pages.length, itemBuilder: (context, i) {
                final page = pages[i];
                return ListTile(title: Text(page.nameOrDefault),
                  selected: preview?.id == page.id, enabled: !_busy,
                  onTap: () => _read(page),);
              },
            ),);
          },),
          if (_busy) const LinearProgressIndicator(),
          if (_failed) Text('agentSkill.failed'.tr()),
          if (preview != null) ...[
            const Divider(),
            Text('agentSkill.preview'.tr(), style: Theme.of(context).textTheme.titleSmall),
            Text(preview.name),
            SelectableText(preview.instructions),
          ],
        ],),),),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text('agentRunner.cancel'.tr())),
        FilledButton(onPressed: !_valid || _busy || preview == null ? null : () {
          if (_valid) Navigator.pop(context, preview);
        }, child: Text('agentSkill.use'.tr()),),
      ],
    );
  }
}
