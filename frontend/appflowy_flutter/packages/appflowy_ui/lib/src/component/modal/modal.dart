import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';

export 'dimension.dart';

class AFModal extends StatelessWidget {
  const AFModal({
    super.key,
    this.constraints = const BoxConstraints(),
    this.backgroundColor,
    required this.child,
  });

  final BoxConstraints constraints;
  final Color? backgroundColor;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    final viewport = MediaQuery.sizeOf(context);
    final inset = viewport.width < 400 ? theme.spacing.m : theme.spacing.xl;

    return SafeArea(
      child: Center(
      child: Padding(
        padding: EdgeInsets.all(inset),
        child: ConstrainedBox(
          constraints: constraints,
          child: DecoratedBox(
            decoration: BoxDecoration(
              boxShadow: theme.shadow.medium,
              borderRadius: BorderRadius.circular(theme.borderRadius.l),
              color: backgroundColor ?? theme.surfaceColorScheme.primary,
              border: Border.all(color: theme.borderColorScheme.primary),
            ),
            child: Material(
              color: Colors.transparent,
              child: FocusTraversalGroup(
                child: Semantics(scopesRoute: true, explicitChildNodes: true, child: child),
              ),
            ),
          ),
        ),
      ),
      ),
    );
  }
}

class AFModalHeader extends StatelessWidget {
  const AFModalHeader({
    super.key,
    required this.leading,
    this.trailing = const [],
  });

  final Widget leading;
  final List<Widget> trailing;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    return Padding(
      padding: EdgeInsetsDirectional.only(
        top: theme.spacing.xl,
        start: theme.spacing.xl,
        end: theme.spacing.xl,
      ),
      child: DefaultTextStyle(
        style: theme.textStyle.heading4.prominent(
          color: theme.textColorScheme.primary,
        ),
        child: LayoutBuilder(
          builder: (context, constraints) {
            final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
            if (trailing.isNotEmpty &&
                (constraints.maxWidth < 320 || scale > 1.3)) {
              return Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Semantics(header: true, child: leading),
                  SizedBox(height: theme.spacing.s),
                  Wrap(
                    alignment: WrapAlignment.end,
                    spacing: theme.spacing.s,
                    runSpacing: theme.spacing.s,
                    children: trailing,
                  ),
                ],
              );
            }
            return Row(
              spacing: theme.spacing.s,
              children: [
                Expanded(child: Semantics(header: true, child: leading)),
                ...trailing,
              ],
            );
          },
        ),
      ),
    );
  }
}

class AFModalFooter extends StatelessWidget {
  const AFModalFooter({
    super.key,
    this.leading = const [],
    this.trailing = const [],
  });

  final List<Widget> leading;
  final List<Widget> trailing;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    return Padding(
      padding: EdgeInsetsDirectional.only(
        bottom: theme.spacing.xl,
        start: theme.spacing.xl,
        end: theme.spacing.xl,
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final scale = MediaQuery.textScalerOf(context).scale(14) / 14;
          final stacked = constraints.maxWidth < 360 || scale > 1.3;
          if (!stacked) {
            // Each action group can wrap independently instead of overflowing
            // when a translated label is wider than its English equivalent.
            return Row(
              children: [
                if (leading.isNotEmpty)
                  Expanded(
                    child: Wrap(
                      spacing: theme.spacing.m,
                      runSpacing: theme.spacing.s,
                      children: leading,
                    ),
                  ),
                if (leading.isNotEmpty && trailing.isNotEmpty)
                  SizedBox(width: theme.spacing.m),
                if (trailing.isNotEmpty)
                  Expanded(
                    flex: 2,
                    child: Wrap(
                      alignment: WrapAlignment.end,
                      spacing: theme.spacing.m,
                      runSpacing: theme.spacing.s,
                      children: trailing,
                    ),
                  ),
              ],
            );
          }
          return Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (leading.isNotEmpty)
                Wrap(
                  spacing: theme.spacing.m,
                  runSpacing: theme.spacing.s,
                  children: leading,
                ),
              if (leading.isNotEmpty && trailing.isNotEmpty)
                SizedBox(height: theme.spacing.s),
              if (trailing.isNotEmpty)
                Wrap(
                  alignment: WrapAlignment.end,
                  spacing: theme.spacing.m,
                  runSpacing: theme.spacing.s,
                  children: trailing,
                ),
            ],
          );
        },
      ),
    );
  }
}

class AFModalBody extends StatelessWidget {
  const AFModalBody({
    super.key,
    required this.child,
  });

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);

    return Padding(
      padding: EdgeInsets.symmetric(
        vertical: theme.spacing.l,
        horizontal: theme.spacing.xl,
      ),
      child: child,
    );
  }
}

/// Shared header layout for mobile modal sheets. Separate action groups from
/// the title on narrow screens and at large text scales, without overlays.
class AFMobileSheetHeader extends StatelessWidget {
  const AFMobileSheetHeader({
    super.key,
    this.title,
    this.leading = const [],
    this.trailing = const [],
  });

  final Widget? title;
  final List<Widget> leading;
  final List<Widget> trailing;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    final gap = theme.spacing.xs;
    final heading = title == null
        ? const SizedBox.shrink()
        : Semantics(
            header: true,
            child: DefaultTextStyle(
              style: theme.textStyle.heading4.prominent(
                color: theme.textColorScheme.primary,
              ).copyWith(fontSize: 16),
              textAlign: TextAlign.center,
              child: title!,
            ),
          );

    Widget group(List<Widget> children, WrapAlignment alignment) => Wrap(
          alignment: alignment,
          crossAxisAlignment: WrapCrossAlignment.center,
          spacing: gap,
          runSpacing: gap,
          children: children,
        );

    return Padding(
      padding: EdgeInsetsDirectional.fromSTEB(gap, 0, gap, gap),
      child: LayoutBuilder(
        builder: (context, constraints) {
          final scale = MediaQuery.textScalerOf(context).scale(16) / 16;
          final stacked = constraints.maxWidth < 320 || scale > 1.3;
          final hasActions = leading.isNotEmpty || trailing.isNotEmpty;
          final actions = Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(child: group(leading, WrapAlignment.start)),
              if (leading.isNotEmpty && trailing.isNotEmpty)
                SizedBox(width: gap),
              Expanded(child: group(trailing, WrapAlignment.end)),
            ],
          );
          if (stacked || title == null) {
            return ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (title != null)
                    Padding(
                      padding: EdgeInsets.symmetric(vertical: gap),
                      child: heading,
                    ),
                  if (hasActions) actions,
                ],
              ),
            );
          }
          return ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 44),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                Expanded(child: group(leading, WrapAlignment.start)),
                SizedBox(width: gap),
                Expanded(flex: 2, child: heading),
                SizedBox(width: gap),
                Expanded(child: group(trailing, WrapAlignment.end)),
              ],
            ),
          );
        },
      ),
    );
  }
}
