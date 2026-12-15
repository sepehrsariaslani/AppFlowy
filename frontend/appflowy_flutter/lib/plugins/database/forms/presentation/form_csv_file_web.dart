import 'dart:js_interop';
import 'dart:typed_data';

import 'package:web/web.dart' as web;
Future<void> writeCsv(String name, Uint8List bytes) async {
  final body = web.document.body;
  if (body == null) throw StateError('Browser unavailable');
  final blob = web.Blob(
    <JSAny>[bytes.toJS].toJS,
    web.BlobPropertyBag(type: 'text/csv;charset=utf-8'),
  );
  final url = web.URL.createObjectURL(blob);
  final anchor = (web.document.createElement('a') as web.HTMLAnchorElement)
    ..href = url
    ..download = name
    ..style.display = 'none';
  try {
    body.append(anchor);
    anchor.click();
    await Future<void>.delayed(const Duration(seconds: 1));
  } finally {
    anchor.remove();
    web.URL.revokeObjectURL(url);
  }
}
