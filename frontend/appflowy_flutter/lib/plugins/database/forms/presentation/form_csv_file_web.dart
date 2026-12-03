import 'dart:html' as html;
import 'dart:typed_data';
Future<void> writeCsv(String name, Uint8List bytes) async {
  final body = html.document.body;
  if (body == null) throw StateError('Browser unavailable');
  final url = html.Url.createObjectUrlFromBlob(html.Blob([bytes], 'text/csv;charset=utf-8'));
  final anchor = html.AnchorElement(href: url)..download = name..style.display = 'none';
  try {
    body.append(anchor);
    anchor.click();
    await Future<void>.delayed(const Duration(seconds: 1));
  } finally {
    anchor.remove();
    html.Url.revokeObjectUrl(url);
  }
}
