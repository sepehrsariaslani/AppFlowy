import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/document/application/document_appearance_cubit.dart';
import 'package:appflowy/plugins/document/application/page_width.dart';
import 'package:appflowy/workspace/application/view/view_bloc.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class FullWidthAction extends StatefulWidget {
  const FullWidthAction({super.key, required this.viewId});

  final String viewId;

  @override
  State<FullWidthAction> createState() => _FullWidthActionState();
}

class _FullWidthActionState extends State<FullWidthAction> {
  bool _saving = false;

  Future<void> _save(bool value) async {
    if (_saving) return;
    setState(() => _saving = true);
    try {
      if (!await canWriteView(widget.viewId)) {
        throw StateError('Page is not writable');
      }
      final result = await ViewBackendService.updateViewExtra(
        viewId: widget.viewId,
        update: (extra) => extra[pageFullWidthKey] = value,
      );
      if (result.isFailure) throw StateError('Page width update failed');
      if (!mounted) return;
      final bloc = context.read<ViewBloc>();
      if (!bloc.isClosed) bloc.add(ViewEvent.viewDidUpdate(result));
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(
          SnackBar(content: Text('notionParity.saveFailed'.tr())),
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final extra = context.select((ViewBloc bloc) => bloc.state.view.extra);
    final legacyWidth = context.select((DocumentAppearanceCubit bloc) => bloc.state.width);
    final access = context.watch<PageAccessLevelBloc>().state;
    return SwitchListTile.adaptive(
      dense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 8),
      title: Text('notionParity.fullWidth'.tr(),
        style: Theme.of(context).textTheme.bodyMedium),
      value: pageFullWidth(extra) ?? legacyWidth.isInfinite,
      onChanged: _saving || access.isLoadingLockStatus || !access.isEditable
          ? null : _save,
    );
  }
}
