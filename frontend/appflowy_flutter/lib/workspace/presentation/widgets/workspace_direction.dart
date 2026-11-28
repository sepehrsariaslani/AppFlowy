import 'package:appflowy/workspace/application/settings/appearance/appearance_cubit.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

/// Dialog routes may be mounted above the workspace's Directionality widget.
TextDirection workspaceDirection(BuildContext context) {
  final appearance = context.read<AppearanceSettingsCubit?>();
  if (appearance != null) {
    return appearance.state.layoutDirection == LayoutDirection.rtlLayout
        ? TextDirection.rtl : TextDirection.ltr;
  }
  return Directionality.maybeOf(context) ?? TextDirection.ltr;
}
