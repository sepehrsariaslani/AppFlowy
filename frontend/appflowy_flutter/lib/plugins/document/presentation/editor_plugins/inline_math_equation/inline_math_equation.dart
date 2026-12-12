import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_math_fork/flutter_math.dart';
import 'package:provider/provider.dart';
import '../math_equation/notion_equation_editor.dart';

class InlineMathEquationKeys {
  const InlineMathEquationKeys._();

  static const formula = 'formula';
}

class InlineMathEquation extends StatefulWidget {
  const InlineMathEquation({
    super.key,
    required this.formula,
    required this.node,
    required this.index,
    this.textStyle,
  });

  final Node node;
  final int index;
  final String formula;
  final TextStyle? textStyle;

  @override
  State<InlineMathEquation> createState() => _InlineMathEquationState();
}

class _InlineMathEquationState extends State<InlineMathEquation> {
  final popoverController = PopoverController();

  @override
  Widget build(BuildContext context) {
    final editorState = context.read<EditorState>();
    if (editorState.isDisposed || !editorState.editable) {
      return _buildMathEquation(context);
    }
    return _IgnoreParentPointer(
      child: AppFlowyPopover(
        controller: popoverController,
        constraints: const BoxConstraints(maxWidth: 340, maxHeight: 420),
        direction: Directionality.of(context) == TextDirection.rtl
            ? PopoverDirection.bottomWithRightAligned
            : PopoverDirection.bottomWithLeftAligned,
        popupBuilder: (_) {
          final originalId = widget.node.id;
          final originalIndex = widget.index;
          final originalFormula = widget.formula;
          return MathInputTextField(
            initialText: originalFormula,
            onSubmit: (value) async {
              if (!mounted || editorState.isDisposed || !editorState.editable ||
                  !isValidNotionEquation(value)) {
                return;
              }
              final current = editorState.getNodeAtPath(widget.node.path);
              final delta = current?.delta;
              if (current == null || current.id != originalId ||
                  delta == null || originalIndex < 0 ||
                  originalIndex >= delta.length ||
                  widget.index != originalIndex) {
                return;
              }
              final part = delta.slice(originalIndex, originalIndex + 1);
              if (!part.everyAttributes((attributes) =>
                  attributes[InlineMathEquationKeys.formula] == originalFormula,)) {
                return;
              }
              popoverController.close();
              if (value == originalFormula) return;
              final transaction = editorState.transaction
                ..formatText(current, originalIndex, 1, {
                  InlineMathEquationKeys.formula: value,
                });
              await editorState.apply(transaction);
            },
          );
        },
        offset: const Offset(0, 10),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 2.0),
          child: MouseRegion(
            cursor: SystemMouseCursors.click,
            child: _buildMathEquation(context),
          ),
        ),
      ),
    );
  }

  Widget _buildMathEquation(BuildContext context) {
    final theme = Theme.of(context);
    final longEq = Math.tex(
      widget.formula,
      textStyle: widget.textStyle,
      mathStyle: MathStyle.text,
      options: MathOptions(
        style: MathStyle.text,
        mathFontOptions: const FontOptions(
          fontShape: FontStyle.italic,
        ),
        fontSize: widget.textStyle?.fontSize ?? 14.0,
        color: widget.textStyle?.color ?? theme.colorScheme.onSurface,
      ),
      onErrorFallback: (errmsg) {
        return FlowyText(
          'notionUi.equationInvalid'.tr(),
          fontSize: widget.textStyle?.fontSize ?? 14.0,
          color: widget.textStyle?.color ?? theme.colorScheme.onSurface,
        );
      },
    );
    return longEq;
  }
}

class MathInputTextField extends StatelessWidget {
  const MathInputTextField({
    super.key,
    required this.initialText,
    required this.onSubmit,
  });

  final String initialText;
  final void Function(String value) onSubmit;

  @override
  Widget build(BuildContext context) {
    final available = MediaQuery.sizeOf(context).width - 48;
    return SizedBox(
      width: available.clamp(0.0, 340.0).toDouble(),
      child: SingleChildScrollView(
        child: NotionEquationEditor(
          initialText: initialText,
          inline: true,
          onSubmit: onSubmit,
        ),
      ),
    );
  }
}

class _IgnoreParentPointer extends StatelessWidget {
  const _IgnoreParentPointer({
    required this.child,
  });

  final Widget child;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () {},
      onTapDown: (_) {},
      onDoubleTap: () {},
      onLongPress: () {},
      child: child,
    );
  }
}
