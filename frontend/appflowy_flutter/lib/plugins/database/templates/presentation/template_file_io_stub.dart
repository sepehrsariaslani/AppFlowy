import 'dart:typed_data';

Future<Uint8List> readFile(String path, int maxBytes) async {
  throw UnsupportedError('Native file paths are unavailable on this platform.');
}

Future<void> writeFile(String path, Uint8List bytes) async {
  throw UnsupportedError('Native file paths are unavailable on this platform.');
}
