import 'dart:async';

import 'package:flutter/material.dart';

class Loading {
  Loading(this.context);

  BuildContext? loadingContext;
  final BuildContext context;

  bool hasStopped = false;

  void start() => unawaited(
        showDialog<void>(
          context: context,
          barrierDismissible: false,
          builder: (BuildContext context) {
            loadingContext = context;

            if (hasStopped) {
              WidgetsBinding.instance.addPostFrameCallback((_) {
                final dialog = loadingContext;
                if (dialog != null && dialog.mounted && ModalRoute.of(dialog)?.isCurrent == true) {
                  Navigator.of(dialog).pop();
                }
                loadingContext = null;
              });
            }

            return Center(
              child: Material(
                color: Theme.of(context).colorScheme.surface,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(8),
                  side: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
                ),
                elevation: 2,
                child: const Padding(
                  padding: EdgeInsets.all(20),
                  child: SizedBox.square(
                    dimension: 24,
                    child: CircularProgressIndicator.adaptive(strokeWidth: 2),
                  ),
                ),
              ),
            );
          },
        ),
      );

  void stop() {
    final dialog = loadingContext;
    if (dialog != null && dialog.mounted) {
      final route = ModalRoute.of(dialog);
      if (route != null && route.isActive) Navigator.of(dialog).removeRoute(route);
    }
    loadingContext = null;

    hasStopped = true;
  }
}
