import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_math_fork/flutter_math.dart';

/// Validate using the same TeX parser as the rendering widget.
bool isValidNotionEquation(String formula) =>
    formula.trim().isNotEmpty && Math.tex(formula).parseError == null;

class NotionEquationPreview extends StatelessWidget {
  const NotionEquationPreview({
    super.key,
    required this.formula,
    this.inline = false,
    this.fontSize = 18,
  });

  final String formula;
  final bool inline;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final direction = Directionality.of(context);
    return Directionality(
      textDirection: TextDirection.ltr,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Math.tex(
          formula,
          mathStyle: inline ? MathStyle.text : MathStyle.display,
          textStyle: TextStyle(fontSize: fontSize, color: colors.onSurface),
          onErrorFallback: (_) => Directionality(
            textDirection: direction,
            child: Text(
              'notionUi.equationInvalid'.tr(),
              style: TextStyle(color: colors.error),
            ),
          ),
        ),
      ),
    );
  }
}

class NotionEquationEditor extends StatefulWidget {
  const NotionEquationEditor({
    super.key,
    required this.initialText,
    required this.onSubmit,
    this.onCancel,
    this.inline = false,
  });

  final String initialText;
  final ValueChanged<String> onSubmit;
  final VoidCallback? onCancel;
  final bool inline;

  @override
  State<NotionEquationEditor> createState() => _NotionEquationEditorState();
}

class _NotionEquationEditorState extends State<NotionEquationEditor> {
  late final TextEditingController _controller;
  late bool _valid;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(text: widget.initialText);
    _controller.selection = TextSelection(
      baseOffset: 0,
      extentOffset: widget.initialText.length,
    );
    _valid = isValidNotionEquation(_controller.text);
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _submit() {
    final source = _controller.text;
    if (isValidNotionEquation(source)) widget.onSubmit(source);
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final empty = _controller.text.trim().isEmpty;
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.enter, control: true): _submit,
        const SingleActivator(LogicalKeyboardKey.enter, meta: true): _submit,
      },
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('notionUi.equationSource'.tr(),
              style: Theme.of(context).textTheme.labelMedium,),
          const SizedBox(height: 8),
          TextFormField(
            autofocus: true,
            controller: _controller,
            textDirection: TextDirection.ltr,
            textAlign: TextAlign.left,
            minLines: widget.inline ? 1 : 2,
            maxLines: widget.inline ? 1 : 5,
            textInputAction: widget.inline ? TextInputAction.done : TextInputAction.newline,
            autocorrect: false,
            enableSuggestions: false,
            decoration: InputDecoration(
              hintText: r'E = mc^2',
              errorText: !empty && !_valid
                  ? 'notionUi.equationInvalid'.tr()
                  : null,
              errorMaxLines: 3,
              border: const OutlineInputBorder(),
            ),
            onChanged: (value) => setState(() {
              _valid = isValidNotionEquation(value);
            }),
            onFieldSubmitted: widget.inline ? (_) => _submit() : null,
          ),
          const SizedBox(height: 16),
          Text('notionUi.equationPreview'.tr(),
              style: Theme.of(context).textTheme.labelMedium,),
          const SizedBox(height: 8),
          Container(
            constraints: const BoxConstraints(minHeight: 64),
            padding: const EdgeInsets.all(12),
            alignment: AlignmentDirectional.centerStart,
            decoration: BoxDecoration(
              color: colors.surfaceContainerHighest,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: colors.outlineVariant),
            ),
            child: empty || !_valid
                ? Text(
                    (empty ? 'notionUi.equationEmpty' : 'notionUi.equationInvalid').tr(),
                    style: TextStyle(color: empty ? colors.onSurfaceVariant : colors.error),
                  )
                : NotionEquationPreview(formula: _controller.text, inline: widget.inline),
          ),
          const SizedBox(height: 16),
          OverflowBar(
            alignment: MainAxisAlignment.end,
            spacing: 8,
            children: [
              if (widget.onCancel != null)
                TextButton(
                  onPressed: widget.onCancel,
                  child: Text(LocaleKeys.button_cancel.tr()),
                ),
              FilledButton(
                onPressed: _valid ? _submit : null,
                child: Text(LocaleKeys.button_done.tr()),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
