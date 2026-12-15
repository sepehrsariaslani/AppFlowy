import 'dart:async';
import 'dart:convert';
import 'dart:js_interop';
import 'dart:typed_data';

import 'package:appflowy/plugins/database/forms/presentation/form_csv_file_web.dart' as form;
import 'package:appflowy/plugins/database/templates/presentation/template_file_io_web.dart' as template;
import 'package:flutter_test/flutter_test.dart';
import 'package:web/web.dart' as web;

typedef WriteDownload = Future<void> Function(String name, Uint8List bytes);

void verifyDownload(
  String name,
  String mime,
  String text,
  WriteDownload write,
) {
  test('serves the real browser Blob for $name and then revokes it', () async {
    final body = web.document.body!;
    final clicked = Completer<({String url, String name, Future<web.Response> response})>();
    void capture(web.Event event) {
      final target = event.target as web.Element?;
      if (target?.tagName != 'A' || clicked.isCompleted) return;
      final anchor = target as web.HTMLAnchorElement;
      if (!anchor.href.startsWith('blob:')) return;
      event.preventDefault(); // Verify the real download link without saving a file on the runner.
      clicked.complete(
        (
          url: anchor.href,
          name: anchor.download,
          response: web.window.fetch(anchor.href.toJS).toDart,
        ),
      );
    }

    final listener = capture.toJS;
    body.addEventListener('click', listener);
    try {
      final writing = write(name, Uint8List.fromList(utf8.encode(text)));
      final observed = await clicked.future.timeout(const Duration(seconds: 5));
      final response = await observed.response;
      expect(observed.name, name);
      expect(response.headers.get('content-type'), mime);
      expect((await response.text().toDart).toDart, text);

      await writing;
      expect(body.querySelector('a[href="${observed.url}"]'), isNull);
      await expectLater(web.window.fetch(observed.url.toJS).toDart, throwsA(anything));
    } finally {
      body.removeEventListener('click', listener);
    }
  });
}

void main() {
  verifyDownload('sample.csv', 'text/csv;charset=utf-8', 'عنوان,قیمت\nآزمایش,۰\n', form.writeCsv);
  verifyDownload('template.json', 'application/json', '{"title":"نمونه"}', template.writeFile);
}
