import 'package:flutter/material.dart';

/// Retain a semantic foreground when it meets the 4.5:1 text contrast
/// threshold. Composite transparent colors against the actual opaque surface
/// before evaluating them. The black/white fallback changes only the text,
/// never the selected option's fill or stored value.
Color readableTagForeground(Color fill, Color surface, Color preferred) {
  final background = Color.alphaBlend(fill, surface);
  final bg = background.computeLuminance();
  double contrast(Color color) {
    final fg = Color.alphaBlend(color, background).computeLuminance();
    return fg > bg ? (fg + .05) / (bg + .05) : (bg + .05) / (fg + .05);
  }
  if (contrast(preferred) >= 4.5) return preferred;
  return contrast(Colors.black) >= contrast(Colors.white)
      ? Colors.black
      : Colors.white;
}
