import 'package:appflowy_ui/src/theme/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

typedef AFTextFieldValidator = (bool result, String errorText) Function(
  TextEditingController controller,
);

abstract class AFTextFieldState extends State<AFTextField> {
  // Error handler
  void syncError({required String errorText}) {}
  void clearError() {}

  /// Obscure the text.
  void syncObscured(bool isObscured) {}
}

class AFTextField extends StatefulWidget {
  const AFTextField({
    super.key,
    this.hintText,
    this.initialText,
    this.keyboardType,
    this.validator,
    this.controller,
    this.onChanged,
    this.onSubmitted,
    this.autoFocus,
    this.obscureText = false,
    this.suffixIconBuilder,
    this.suffixIconConstraints,
    this.size = AFTextFieldSize.l,
    this.groupId = EditableText,
    this.focusNode,
    this.readOnly = false,
    this.enabled = true,
    this.maxLength,
    this.autofillHints,
  });

  /// The hint text to display when the text field is empty.
  final String? hintText;

  /// The initial text to display in the text field.
  final String? initialText;

  /// The type of keyboard to display.
  final TextInputType? keyboardType;

  /// The size variant of the text field.
  final AFTextFieldSize size;

  /// The validator to use for the text field.
  final AFTextFieldValidator? validator;

  /// The controller to use for the text field.
  ///
  /// If it's not provided, the text field will use a new controller.
  final TextEditingController? controller;

  /// The callback to call when the text field changes.
  final void Function(String)? onChanged;

  /// The callback to call when the text field is submitted.
  final void Function(String)? onSubmitted;

  /// Enable auto focus.
  final bool? autoFocus;

  /// Obscure the text.
  final bool obscureText;

  /// The trailing widget to display.
  final Widget? Function(BuildContext context, bool isObscured)?
      suffixIconBuilder;

  /// The size of the suffix icon.
  final BoxConstraints? suffixIconConstraints;

  /// The group ID for the text field.
  final Object groupId;

  /// The focus node for the text field.
  final FocusNode? focusNode;

  /// Readonly.
  final bool readOnly;

  /// A disabled field cannot be edited or focused; read-only allows selection.
  final bool enabled;

  /// The maximum length of the text field.
  final int? maxLength;

  /// The autofill hints for password managers.
  final Iterable<String>? autofillHints;

  @override
  State<AFTextField> createState() => _AFTextFieldState();
}

class _AFTextFieldState extends AFTextFieldState {
  late TextEditingController effectiveController;

  bool hasError = false;
  String errorText = '';

  bool isObscured = false;
  String? _lastValidatedText;

  @override
  void initState() {
    super.initState();

    effectiveController = widget.controller ?? TextEditingController();

    final initialText = widget.initialText;
    if (initialText != null && widget.controller == null) {
      effectiveController.text = initialText;
    }

    _lastValidatedText = effectiveController.text;
    effectiveController.addListener(_validate);

    isObscured = widget.obscureText;
  }

  @override
  void didUpdateWidget(covariant AFTextField oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.controller != widget.controller) {
      final previous = effectiveController;
      previous.removeListener(_validate);
      effectiveController = widget.controller ??
          TextEditingController.fromValue(previous.value);
      if (oldWidget.controller == null) previous.dispose();
      effectiveController.addListener(_validate);
      _lastValidatedText = effectiveController.text;
      hasError = false;
      errorText = '';
      final result = widget.validator?.call(effectiveController);
      if (result != null) {
        hasError = result.$1;
        errorText = result.$2;
      }
    }
    if (oldWidget.obscureText != widget.obscureText) {
      isObscured = widget.obscureText;
    }
  }

  @override
  void dispose() {
    effectiveController.removeListener(_validate);
    if (widget.controller == null) {
      effectiveController.dispose();
    }

    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final borderRadius = widget.size.borderRadius(theme);
    final contentPadding = widget.size.contentPadding(theme);

    final errorBorderColor = theme.borderColorScheme.errorThick;
    final defaultBorderColor = theme.borderColorScheme.primary;

    final border = OutlineInputBorder(
      borderSide: BorderSide(
        color: hasError ? errorBorderColor : defaultBorderColor,
      ),
      borderRadius: borderRadius,
    );

    final enabledBorder = OutlineInputBorder(
      borderSide: BorderSide(
        color: hasError ? errorBorderColor : defaultBorderColor,
      ),
      borderRadius: borderRadius,
    );

    final focusedBorder = OutlineInputBorder(
      borderSide: BorderSide(
        color: hasError ? errorBorderColor : theme.borderColorScheme.themeThick,
        width: 2,
      ),
      borderRadius: borderRadius,
    );

    final errorBorder = OutlineInputBorder(
      borderSide: BorderSide(
        color: errorBorderColor,
      ),
      borderRadius: borderRadius,
    );

    final focusedErrorBorder = OutlineInputBorder(
      borderSide: BorderSide(
        color: errorBorderColor,
        width: 2,
      ),
      borderRadius: borderRadius,
    );

    Widget child = TextField(
      groupId: widget.groupId,
      focusNode: widget.focusNode,
      controller: effectiveController,
      keyboardType: widget.keyboardType,
      readOnly: widget.readOnly,
      enabled: widget.enabled,
      style: theme.textStyle.body.standard(
        color: widget.enabled ? theme.textColorScheme.primary : theme.textColorScheme.tertiary,
      ),
      obscureText: isObscured,
      onChanged: widget.onChanged,
      onSubmitted: widget.onSubmitted,
      autofocus: widget.enabled && (widget.autoFocus ?? false),
      maxLength: widget.maxLength,
      maxLengthEnforcement: MaxLengthEnforcement.truncateAfterCompositionEnds,
      decoration: InputDecoration(
        hintText: widget.hintText,
        hintStyle: theme.textStyle.body.standard(
          color: theme.textColorScheme.tertiary,
        ),
        isDense: true,
        constraints: BoxConstraints(
          minHeight: Theme.of(context).platform == TargetPlatform.android ||
                  Theme.of(context).platform == TargetPlatform.iOS
              ? 44 : 0,
        ),
        filled: !widget.enabled,
        fillColor: theme.fillColorScheme.contentHover,
        disabledBorder: OutlineInputBorder(
          borderRadius: borderRadius,
          borderSide: BorderSide(color: defaultBorderColor),
        ),
        contentPadding: contentPadding,
        border: border,
        enabledBorder: enabledBorder,
        focusedBorder: focusedBorder,
        errorBorder: errorBorder,
        focusedErrorBorder: focusedErrorBorder,
        hoverColor: theme.borderColorScheme.primaryHover,
        suffixIcon: widget.suffixIconBuilder?.call(context, isObscured),
        suffixIconConstraints: widget.suffixIconConstraints,
      ),
      autofillHints: widget.autofillHints,
    );

    if (hasError && errorText.isNotEmpty) {
      child = Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          child,
          SizedBox(height: theme.spacing.xs),
          Semantics(
            liveRegion: true,
            child: Text(
              errorText,
              style: theme.textStyle.caption.standard(
                color: theme.textColorScheme.error,
              ),
            ),
          ),
        ],
      );
    }

    return child;
  }

  void _validate() {
    if (!effectiveController.value.composing.isCollapsed ||
        _lastValidatedText == effectiveController.text) {
      return;
    }
    _lastValidatedText = effectiveController.text;
    final validator = widget.validator;
    if (validator != null) {
      final result = validator(effectiveController);
      setState(() {
        hasError = result.$1;
        errorText = result.$2;
      });
    }
  }

  @override
  void syncError({
    required String errorText,
  }) {
    setState(() {
      hasError = true;
      this.errorText = errorText;
    });
  }

  @override
  void clearError() {
    setState(() {
      hasError = false;
      errorText = '';
    });
  }

  @override
  void syncObscured(bool isObscured) {
    setState(() {
      this.isObscured = isObscured;
    });
  }
}

enum AFTextFieldSize {
  m,
  l;

  EdgeInsetsGeometry contentPadding(AppFlowyThemeData theme) {
    return EdgeInsets.symmetric(
      vertical: switch (this) {
        AFTextFieldSize.m => theme.spacing.s,
        AFTextFieldSize.l => 10.0,
      },
      horizontal: theme.spacing.m,
    );
  }

  BorderRadius borderRadius(AppFlowyThemeData theme) {
    return BorderRadius.circular(
      switch (this) {
        AFTextFieldSize.m => theme.borderRadius.xs,
        AFTextFieldSize.l => theme.borderRadius.s,
      },
    );
  }
}
