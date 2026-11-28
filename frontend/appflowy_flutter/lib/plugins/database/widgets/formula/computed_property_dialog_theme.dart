import 'package:appflowy/workspace/presentation/widgets/workspace_direction.dart';
import 'package:flutter/material.dart';

Future<T?> showComputedPropertyDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
}) {
  final direction = workspaceDirection(context);
  final theme = Theme.of(context);
  final colors = theme.colorScheme;
  final base = theme.textTheme.bodyMedium ?? const TextStyle();
  TextStyle text(double size, FontWeight weight) => base.copyWith(
    fontSize: size, fontWeight: weight, height: 1.4, color: colors.onSurface,
  );
  final body = text(13, FontWeight.w400);
  final label = text(12, FontWeight.w400).copyWith(color: colors.onSurfaceVariant);
  final border = OutlineInputBorder(
    borderRadius: BorderRadius.circular(4),
    borderSide: BorderSide(color: colors.outline),
  );
  final compact = theme.copyWith(
    textTheme: theme.textTheme.copyWith(
      bodyLarge: body, bodyMedium: body, bodySmall: label,
      titleLarge: text(16, FontWeight.w600), titleMedium: text(14, FontWeight.w600),
      titleSmall: text(13, FontWeight.w500), labelLarge: body, labelMedium: label,
    ),
    inputDecorationTheme: theme.inputDecorationTheme.copyWith(
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
      border: border, enabledBorder: border,
      focusedBorder: border.copyWith(borderSide: BorderSide(color: colors.primary, width: 1.5)),
      labelStyle: label, floatingLabelStyle: label,
      hintStyle: label,
    ),
  );
  return showDialog<T>(
    context: context,
    barrierColor: Colors.black.withValues(alpha: .28),
    builder: (_) => Directionality(
      textDirection: direction,
      child: Theme(data: compact, child: Builder(builder: builder)),
    ),
  );
}

ShapeBorder computedPropertyDialogShape(BuildContext context) =>
    RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(8),
      side: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
    );
