import 'dart:convert';

import 'package:appflowy/plugins/database/domain/database_view_kind.dart';
import 'package:appflowy/plugins/database/widgets/setting/database_setting_action.dart';
import 'package:appflowy/plugins/database/widgets/setting/database_settings_list.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/setting_entities.pbenum.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  GalleryViewSettings read(Map<String, Object?> data) =>
      GalleryViewSettings.fromExtra(jsonEncode({
        appFlowyGalleryViewSettingsKey: data,
      }),);

  test('legacy cover and document flags retain their displayed behavior', () {
    expect(read({}).previewMode, GalleryPreviewMode.cover);
    expect(read({'show_page_cover': false}).previewMode, GalleryPreviewMode.none);
    expect(read({'show_document_preview': true}).previewMode,
        GalleryPreviewMode.content,);
    expect(read({'show_image_preview': true}).previewMode,
        GalleryPreviewMode.cover,);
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
          mode == GalleryPreviewMode.content || mode == GalleryPreviewMode.image,);
      expect(next.showImagePreview, mode == GalleryPreviewMode.image);
      expect(next.showPageCover, mode == GalleryPreviewMode.cover);
    }
  });

  test('list property selection survives serialization and can be reset', () {
    final view = ViewPB()..extra = listDatabaseViewExtra();
    expect(isListDatabaseView(view), isTrue);
    final selected = const GalleryViewSettings()
        .copyWith(
          visiblePropertyIds: {'status', 'due'},
          openMode: DatabasePageOpenMode.side,
          hideUngrouped: true,
        );
    final extra = jsonDecode(view.extra) as Map<String, dynamic>;
    extra[appFlowyGalleryViewSettingsKey] = selected.toJson();
    final restored = GalleryViewSettings.fromExtra(jsonEncode(extra));
    expect(restored.visiblePropertyIds, {'status', 'due'});
    expect(restored.openMode, DatabasePageOpenMode.side);
    expect(restored.hideUngrouped, isTrue);
    expect(
      GalleryViewSettings.fromExtra(listDatabaseViewExtra()).openMode,
      DatabasePageOpenMode.center,
    );
    expect(
      restored.copyWith(resetVisiblePropertyIds: true).visiblePropertyIds,
      isNull,
    );
    expect(
      restored.copyWith(resetVisiblePropertyIds: true).openMode,
      DatabasePageOpenMode.side,
    );
    expect(
      restored.copyWith(resetVisiblePropertyIds: true).hideUngrouped,
      isTrue,
    );
    expect(
      read(restored.copyWith(visiblePropertyIds: <String>{}).toJson())
          .visiblePropertyIds,
      isEmpty,
    );

    extra[appFlowyGalleryViewSettingsKey] = const GalleryViewSettings(
      openMode: DatabasePageOpenMode.fullPage,
    ).toJson();
    expect(
      GalleryViewSettings.fromExtra(jsonEncode(extra)).openMode,
      DatabasePageOpenMode.fullPage,
    );
  });

  test('gallery settings migrate the earlier side peek metadata', () {
    final extra = jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyListViewKind,
      appFlowyGalleryViewSettingsKey: {'side_peek': true},
    });
    expect(
      GalleryViewSettings.fromExtra(extra).openMode,
      DatabasePageOpenMode.side,
    );
  });

  test('mobile List open-mode choices omit the unsupported side peek', () {
    expect(
      galleryListOpenModes(isMobile: true),
      [DatabasePageOpenMode.center, DatabasePageOpenMode.fullPage],
    );
    expect(
      galleryListOpenModes(isMobile: false),
      DatabasePageOpenMode.values,
    );
  });

  test('grid settings expose the display controls when explicitly enabled', () {
    expect(
      actionsForDatabaseLayout(DatabaseLayoutPB.Grid, showGallerySettings: true),
      contains(DatabaseSettingAction.showGalleryLayout),
    );
    expect(
      actionsForDatabaseLayout(DatabaseLayoutPB.Grid, showGallerySettings: true),
      contains(DatabaseSettingAction.showGroup),
    );
    expect(
      actionsForDatabaseLayout(DatabaseLayoutPB.Grid),
      isNot(contains(DatabaseSettingAction.showGalleryLayout)),
    );
    expect(
      actionsForDatabaseLayout(DatabaseLayoutPB.Grid),
      isNot(contains(DatabaseSettingAction.showGroup)),
    );
  });
}
