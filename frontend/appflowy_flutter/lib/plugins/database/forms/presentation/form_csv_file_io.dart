import 'dart:io';
import 'dart:typed_data';
Future<void> writeCsv(String path, Uint8List bytes) async {
  await File(path).writeAsBytes(bytes, flush: true);
}
