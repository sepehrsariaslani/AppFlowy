import 'dart:convert';

enum MobileViewAppearance {
  both,
  iconOnly,
  nameOnly;

  bool get showsName => this != iconOnly;
  bool get showsIcon => this != nameOnly;

  String get storageValue => switch (this) {
        MobileViewAppearance.both => 'both',
        MobileViewAppearance.iconOnly => 'icon',
        MobileViewAppearance.nameOnly => 'name',
      };

  static MobileViewAppearance read(String? value) => switch (value) {
        'icon' => iconOnly,
        'name' => nameOnly,
        _ => both,
      };
}

/// The preference is device-local and must never cross account/workspace/database.
String? mobileViewAppearanceKey({
  required String? account,
  required String? workspace,
  required String? database,
}) {
  if (account == null ||
      account.isEmpty ||
      account == '0' ||
      workspace == null ||
      workspace.isEmpty ||
      database == null ||
      database.isEmpty) {
    return null;
  }
  return 'hambaft:mobile-view-appearance:v1:${jsonEncode([account, workspace, database])}';
}

String? desktopTabAppearanceKey({
  required String? account,
  required String? workspace,
  required String? database,
  required String view,
}) {
  if (mobileViewAppearanceKey(
        account: account,
        workspace: workspace,
        database: database,
      ) ==
      null || view.isEmpty) {
    return null;
  }
  return 'hambaft:desktop-tab-appearance:v1:${jsonEncode([account, workspace, database, view])}';
}
