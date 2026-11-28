import 'package:flutter/material.dart';

extension PageStyleUtil on BuildContext {
  Color get pageStyleBackgroundColor => Theme.of(this).colorScheme.surfaceContainerHighest;

  Color get pageStyleTextColor => Theme.of(this).colorScheme.onSurfaceVariant;
}
