import 'package:easy_localization/easy_localization.dart';

/// Flutter keeps translating the same diagnostic keys and named arguments.
String formulaErrorMessage(
  String key, {
  Map<String, String> namedArgs = const {},
}) =>
    key.tr(namedArgs: namedArgs);
