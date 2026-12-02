import 'dart:io';
import 'dart:typed_data';

Future<Uint8List> readFile(String path, int maxBytes) async {
  final file = File(path);
  if (await file.length() > maxBytes) {
    throw const FormatException('Template package is too large.');
  }
  final builder = BytesBuilder(copy: false);
  await for (final chunk in file.openRead()) {
    if (builder.length + chunk.length > maxBytes) {
      throw const FormatException('Template package is too large.');
    }
    builder.add(chunk);
  }
  return builder.takeBytes();
}

Future<void> writeFile(String path, Uint8List bytes) async {
  await File(path).writeAsBytes(bytes, flush: true);
}
