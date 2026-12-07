import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';

class BottomSheetCloseButton extends StatelessWidget {
  const BottomSheetCloseButton({
    super.key,
    this.onTap,
  });

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: MaterialLocalizations.of(context).closeButtonTooltip,
      constraints: const BoxConstraints(minWidth: 48, minHeight: 44),
      onPressed: onTap ?? () => Navigator.pop(context),
      icon: const Icon(Icons.close, size: 20),
    );
  }
}

class BottomSheetDoneButton extends StatelessWidget {
  const BottomSheetDoneButton({
    super.key,
    this.onDone,
  });

  final VoidCallback? onDone;

  @override
  Widget build(BuildContext context) {
    return TextButton(
      onPressed: onDone ?? () => Navigator.pop(context),
      style: TextButton.styleFrom(minimumSize: const Size(48, 44),
        padding: const EdgeInsets.symmetric(horizontal: 12),),
      child: FlowyText(
          LocaleKeys.button_done.tr(),
          color: Theme.of(context).colorScheme.primary,
          fontWeight: FontWeight.w500,
          textAlign: TextAlign.end,
        ),
    );
  }
}

class BottomSheetRemoveButton extends StatelessWidget {
  const BottomSheetRemoveButton({
    super.key,
    required this.onRemove,
  });

  final VoidCallback onRemove;

  @override
  Widget build(BuildContext context) {
    return TextButton(
      onPressed: onRemove,
      style: TextButton.styleFrom(minimumSize: const Size(48, 44),
        foregroundColor: Theme.of(context).colorScheme.error,
        padding: const EdgeInsets.symmetric(horizontal: 12),),
      child: FlowyText(
          LocaleKeys.button_remove.tr(),
          color: Theme.of(context).colorScheme.error,
          fontWeight: FontWeight.w500,
          textAlign: TextAlign.end,
        ),
    );
  }
}

class BottomSheetBackButton extends StatelessWidget {
  const BottomSheetBackButton({
    super.key,
    this.onTap,
  });

  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    return IconButton(
      tooltip: MaterialLocalizations.of(context).backButtonTooltip,
      constraints: const BoxConstraints(minWidth: 48, minHeight: 44),
      onPressed: onTap ?? () => Navigator.pop(context),
      icon: const BackButtonIcon(),
    );
  }
}
