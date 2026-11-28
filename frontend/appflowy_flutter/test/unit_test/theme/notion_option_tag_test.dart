import 'package:appflowy/plugins/database/widgets/cell_editor/extension.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  double contrast(Color a, Color b) {
    final x = a.computeLuminance();
    final y = b.computeLuminance();
    return x > y ? (x + .05) / (y + .05) : (y + .05) / (x + .05);
  }

  test('option tags retain a readable preferred foreground', () {
    expect(optionTagForeground(Colors.white, Colors.white, Colors.black), Colors.black);
    expect(optionTagForeground(Colors.black, Colors.black, Colors.white), Colors.white);
  });

  test('option tags have readable text in light, dark and translucent fills', () {
    for (final surface in [Colors.white, const Color(0xff191919)]) {
      for (final color in [Colors.yellow, Colors.deepPurple, Colors.red, const Color(0x4055aaff)]) {
        final text = optionTagForeground(color, surface, Colors.grey);
        expect(contrast(text, Color.alphaBlend(color, surface)), greaterThanOrEqualTo(4.5));
      }
    }
  });
}
