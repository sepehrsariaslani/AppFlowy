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


/// WCAG contrast after compositing the foreground onto the visible fill.
double semanticContrastRatio(Color fill, Color surface, Color foreground) {
  final background = Color.alphaBlend(fill, surface);
  final bg = background.computeLuminance();
  final fg = Color.alphaBlend(foreground, background).computeLuminance();
  return fg > bg ? (fg + .05) / (bg + .05) : (bg + .05) / (fg + .05);
}

/// Keep the semantic hue as much as possible by mixing towards the readable
/// black/white endpoint only when the preferred color fails contrast.
Color readableSemanticForeground(Color fill, Color surface, Color preferred) {
  double contrast(Color color) => semanticContrastRatio(fill, surface, color);
  if (contrast(preferred) >= 4.5) return preferred;
  final endpoint = readableTagForeground(fill, surface, preferred);
  var low = 0.0;
  var high = 1.0;
  for (var i = 0; i < 16; i++) {
    final t = (low + high) / 2;
    final candidate = Color.lerp(preferred, endpoint, t)!;
    if (contrast(candidate) >= 4.5) {
      high = t;
    } else {
      low = t;
    }
  }
  final result = Color.lerp(preferred, endpoint, high)!;
  return contrast(result) >= 4.5 ? result : endpoint;
}
