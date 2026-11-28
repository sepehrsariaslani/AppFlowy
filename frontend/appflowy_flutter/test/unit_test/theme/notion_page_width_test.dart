import 'package:appflowy/plugins/document/application/page_width.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('legacy pages retain global width; overrides are independent', () {
    expect(resolvePageWidth('', 1200, 800), 1200);
    expect(resolvePageWidth('invalid', 1200, 800), 1200);
    expect(resolvePageWidth('{"appflowy_page_full_width":"true"}', 1200, 800), 1200);
    expect(resolvePageWidth('{"appflowy_page_full_width":true}', 800, 800), double.infinity);
    expect(resolvePageWidth('{"appflowy_page_full_width":false}', double.infinity, 800), 800);
  });
}
