import 'dart:html' as html;
import 'dart:typed_data';

Future<Uint8List> readFile(String path, int maxBytes) async {
  throw UnsupportedError('Browser file bytes must come from the file picker.');
}

Future<void> writeFile(String fileName, Uint8List bytes) async {
  final blob = html.Blob([bytes], 'application/json');
  final url = html.Url.createObjectUrlFromBlob(blob);
  final anchor = html.AnchorElement(href: url)
    ..download = fileName
    ..style.display = 'none';
  final body = html.document.body;
  if (body == null) {
    html.Url.revokeObjectUrl(url);
    throw StateError('The browser document is unavailable.');
  }
  body.append(anchor);
  anchor.click();
  anchor.remove();
  await Future<void>.delayed(const Duration(seconds: 1));
  html.Url.revokeObjectUrl(url);
}
