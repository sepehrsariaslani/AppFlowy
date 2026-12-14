import 'package:flutter/material.dart';

/// The native board column input; the board owns the editor lifetime and write.
class BoardNewColumnField extends StatelessWidget {
  const BoardNewColumnField({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.onCreateGroup,
    this.decoration = const InputDecoration(),
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final ValueChanged<String> onCreateGroup;
  final InputDecoration decoration;

  @override
  Widget build(BuildContext context) => TextField(
        controller: controller,
        focusNode: focusNode,
        decoration: decoration,
        style: Theme.of(context).textTheme.bodySmall,
        // Keep the editor open for blank or composing input.
        onEditingComplete: () {},
        onSubmitted: (groupName) {
          final composing = controller.value.composing;
          if (groupName.trim().isEmpty ||
              (composing.isValid && !composing.isCollapsed)) {
            return;
          }
          onCreateGroup(groupName);
          focusNode.unfocus();
        },
      );
}
