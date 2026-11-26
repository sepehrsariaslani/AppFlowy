import 'dart:convert';

import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';

const appFlowyDatabaseViewKindKey = 'appflowy_database_view_kind';
const appFlowyGalleryViewKind = 'gallery';
const appFlowyListViewKind = 'list';
const appFlowyTimelineViewKind = 'timeline';
const appFlowyGalleryViewSettingsKey = 'appflowy_gallery_view_settings';
const appFlowyTimelineViewSettingsKey = 'appflowy_timeline_view_settings';

enum GalleryCardSize { small, medium, large }

class GalleryViewSettings {
  const GalleryViewSettings({
    this.cardSize = GalleryCardSize.medium,
    this.showPageCover = true,
    this.visiblePropertyIds,
  });

  factory GalleryViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const GalleryViewSettings();
      final settings = decoded[appFlowyGalleryViewSettingsKey];
      if (settings is! Map) return const GalleryViewSettings();
      final sizeName = settings['card_size'];
      final size = GalleryCardSize.values.firstWhere(
        (candidate) => candidate.name == sizeName,
        orElse: () => GalleryCardSize.medium,
      );
      final rawVisiblePropertyIds = settings['visible_property_ids'];
      return GalleryViewSettings(
        cardSize: size,
        showPageCover: settings['show_page_cover'] is bool
            ? settings['show_page_cover'] as bool
            : true,
        visiblePropertyIds: rawVisiblePropertyIds is List
            ? rawVisiblePropertyIds.whereType<String>().toSet()
            : null,
      );
    } on FormatException {
      return const GalleryViewSettings();
    }
  }

  final GalleryCardSize cardSize;
  final bool showPageCover;
  final Set<String>? visiblePropertyIds;

  double get maxCardWidth => switch (cardSize) {
        GalleryCardSize.small => 280,
        GalleryCardSize.medium => 340,
        GalleryCardSize.large => 440,
      };

  double get cardHeight => switch (cardSize) {
        GalleryCardSize.small => 280,
        GalleryCardSize.medium => 340,
        GalleryCardSize.large => 420,
      };

  GalleryViewSettings copyWith({
    GalleryCardSize? cardSize,
    bool? showPageCover,
    Set<String>? visiblePropertyIds,
    bool resetVisiblePropertyIds = false,
  }) =>
      GalleryViewSettings(
        cardSize: cardSize ?? this.cardSize,
        showPageCover: showPageCover ?? this.showPageCover,
        visiblePropertyIds: resetVisiblePropertyIds
            ? null
            : visiblePropertyIds ?? this.visiblePropertyIds,
      );

  Map<String, Object?> toJson() {
    final json = <String, Object?>{
      'card_size': cardSize.name,
      'show_page_cover': showPageCover,
    };
    if (visiblePropertyIds != null) {
      json['visible_property_ids'] = visiblePropertyIds!.toList();
    }
    return json;
  }
}

String galleryDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyGalleryViewKind,
      appFlowyGalleryViewSettingsKey: const GalleryViewSettings().toJson(),
    });

String listDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyListViewKind,
    });

class TimelineViewSettings {
  const TimelineViewSettings({this.dateFieldId});

  factory TimelineViewSettings.fromExtra(String rawExtra) {
    try {
      final decoded = rawExtra.isEmpty ? const {} : jsonDecode(rawExtra);
      if (decoded is! Map) return const TimelineViewSettings();
      final settings = decoded[appFlowyTimelineViewSettingsKey];
      if (settings is! Map) return const TimelineViewSettings();
      final dateFieldId = settings['date_field_id'];
      return TimelineViewSettings(
        dateFieldId: dateFieldId is String ? dateFieldId : null,
      );
    } on FormatException {
      return const TimelineViewSettings();
    }
  }

  final String? dateFieldId;

  TimelineViewSettings copyWith({String? dateFieldId}) =>
      TimelineViewSettings(dateFieldId: dateFieldId ?? this.dateFieldId);

  Map<String, Object?> toJson() => {
        if (dateFieldId != null) 'date_field_id': dateFieldId,
      };
}

String timelineDatabaseViewExtra() => jsonEncode({
      appFlowyDatabaseViewKindKey: appFlowyTimelineViewKind,
      appFlowyTimelineViewSettingsKey: const TimelineViewSettings().toJson(),
    });

bool isGalleryDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyGalleryViewKind);
}

bool isListDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyListViewKind);
}

bool isTimelineDatabaseView(ViewPB view) {
  return _hasDatabaseViewKind(view, appFlowyTimelineViewKind);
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
