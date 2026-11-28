import 'dart:convert';

import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  GalleryViewSettings read(Map<String, Object?> data) =>
      GalleryViewSettings.fromExtra(jsonEncode({
        appFlowyGalleryViewSettingsKey: data,
      }));

  test('legacy cover and document flags retain their displayed behavior', () {
    expect(read({}).previewMode, GalleryPreviewMode.cover);
    expect(read({'show_page_cover': false}).previewMode, GalleryPreviewMode.none);
    expect(read({'show_document_preview': true}).previewMode,
        GalleryPreviewMode.content);
    expect(read({'show_image_preview': true}).previewMode,
        GalleryPreviewMode.cover);
  });

  test('all preview choices round trip without dropping card settings', () {
    final initial = const GalleryViewSettings(cardSize: GalleryCardSize.large)
        .copyWith(visiblePropertyIds: {'property-id'});
    for (final mode in GalleryPreviewMode.values) {
      final next = read(initial.withPreviewMode(mode).toJson());
      expect(next.previewMode, mode);
      expect(next.cardSize, GalleryCardSize.large);
      expect(next.visiblePropertyIds, {'property-id'});
      expect(next.showDocumentPreview,
          mode == GalleryPreviewMode.content || mode == GalleryPreviewMode.image);
      expect(next.showImagePreview, mode == GalleryPreviewMode.image);
      expect(next.showPageCover, mode == GalleryPreviewMode.cover);
    }
  });
}
