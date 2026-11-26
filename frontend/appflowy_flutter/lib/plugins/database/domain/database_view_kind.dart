import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

const appFlowyDatabaseViewKindKey = 'appflowy_database_view_kind';
const appFlowyGalleryViewKind = 'gallery';

String galleryDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyGalleryViewKind,
    });

bool isGalleryDatabaseView(ViewPB view) {
  if (view.extra.isEmpty) return false;

  try {
    final extra = jsonDecode(view.extra);
    return extra is Map &&
        extra[appFlowyDatabaseViewKindKey] == appFlowyGalleryViewKind;
  } on FormatException {
    return false;
  }
}
