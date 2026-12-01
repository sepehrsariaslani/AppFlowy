import 'package:appflowy/workspace/presentation/widgets/workspace_direction.dart';
import 'package:flutter/material.dart';

Future<T?> showComputedPropertyDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
}) => showDatabaseFeatureDialog<T>(context: context, builder: builder);

/// Shared compact Notion-inspired surface for database feature dialogs.
/// Preserves the app theme, workspace direction and existing data callbacks.
Future<T?> showDatabaseFeatureDialog<T>({
  required BuildContext context,
  required WidgetBuilder builder,
}) {
  final direction = workspaceDirection(context);
  final compact = databaseFeatureTheme(context);
  return showDialog<T>(
    context: context,
    barrierColor: Colors.black.withValues(alpha: .28),
    builder: (_) => Directionality(
      textDirection: direction,
      child: Theme(data: compact, child: Builder(builder: builder)),
    ),
  );
}

/// Reuse the same tokens in inline toolbars and settings popovers.
ThemeData databaseFeatureTheme(BuildContext context) {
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
  final touchLayout = theme.platform == TargetPlatform.android ||
      theme.platform == TargetPlatform.iOS ||
      MediaQuery.sizeOf(context).width < 600;
  final target = touchLayout ? 44.0 : 32.0;
  final buttonShape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(4));
  return theme.copyWith(
    dialogTheme: theme.dialogTheme.copyWith(
      backgroundColor: colors.surface,
      surfaceTintColor: Colors.transparent,
      elevation: 3,
      shape: computedPropertyDialogShape(context),
      titleTextStyle: text(16, FontWeight.w600),
      contentTextStyle: body,
    ),
    listTileTheme: theme.listTileTheme.copyWith(
      dense: !touchLayout,
      minTileHeight: target,
      contentPadding: const EdgeInsetsDirectional.fromSTEB(8, 0, 8, 0),
      titleTextStyle: body,
      subtitleTextStyle: label,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
    ),
    textButtonTheme: TextButtonThemeData(
      style: (theme.textButtonTheme.style ?? const ButtonStyle()).copyWith(
        minimumSize: WidgetStatePropertyAll(Size(0, target)),
        tapTargetSize: touchLayout ? MaterialTapTargetSize.padded : MaterialTapTargetSize.shrinkWrap,
        shape: WidgetStatePropertyAll(buttonShape),
        textStyle: WidgetStatePropertyAll(body.copyWith(color: null)),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: (theme.filledButtonTheme.style ?? const ButtonStyle()).copyWith(
        minimumSize: WidgetStatePropertyAll(Size(0, target)),
        tapTargetSize: touchLayout ? MaterialTapTargetSize.padded : MaterialTapTargetSize.shrinkWrap,
        shape: WidgetStatePropertyAll(buttonShape),
        textStyle: WidgetStatePropertyAll(body.copyWith(color: null)),
      ),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: (theme.iconButtonTheme.style ?? const ButtonStyle()).copyWith(
        minimumSize: WidgetStatePropertyAll(Size.square(target)),
        iconSize: const WidgetStatePropertyAll(16),
        shape: WidgetStatePropertyAll(buttonShape),
      ),
    ),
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
}

ShapeBorder computedPropertyDialogShape(BuildContext context) =>
    RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(8),
      side: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
    );
