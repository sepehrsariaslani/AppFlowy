import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

const appFlowyDatabaseViewKindKey = 'appflowy_database_view_kind';
const appFlowyGalleryViewKind = 'gallery';
const appFlowyListViewKind = 'list';

String galleryDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyGalleryViewKind,
    });

String listDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyListViewKind,
    });

bool isGalleryDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyGalleryViewKind);
}

bool isListDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyListViewKind);
}

bool _hasDatabaseViewKind(ViewPB view, String kind) {
  if (view.extra.isEmpty) return false;

  try {
    final extra = jsonDecode(view.extra);
    return extra is Map && extra[appFlowyDatabaseViewKindKey] == kind;
  } on FormatException {
    return false;
  }
}
