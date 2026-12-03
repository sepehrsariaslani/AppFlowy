import 'package:appflowy/mobile/presentation/bottom_sheet/bottom_sheet_buttons.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';

class BottomSheetHeader extends StatelessWidget {
  const BottomSheetHeader({
    super.key,
    this.title,
    this.onClose,
    this.onDone,
    this.confirmButton,
  });

  final String? title;
  final VoidCallback? onClose;
  final VoidCallback? onDone;
  final Widget? confirmButton;

  @override
  Widget build(BuildContext context) {
    return AFMobileSheetHeader(
      title: title == null ? null : Text(title!, textAlign: TextAlign.center),
      leading: [
        if (onClose != null) BottomSheetCloseButton(onTap: onClose),
      ],
      trailing: [
        if (confirmButton != null)
          confirmButton!
        else if (onDone != null)
          BottomSheetDoneButton(onDone: onDone),
      ],
    );
  }
}
