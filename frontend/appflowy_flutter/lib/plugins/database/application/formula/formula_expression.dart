import 'dart:math' as math;

import 'package:easy_localization/easy_localization.dart';
import 'package:intl/intl.dart';
import 'package:shamsi_date/shamsi_date.dart';

final _formulaWebLink = RegExp('^https?://[^/?#]', caseSensitive: false);

/// Match web formula link activation, not Dart's permissive URI parsing.
Uri? formulaLinkUri(String? input) {
  if (input == null ||
      input.isEmpty ||
      input.length > 2048 ||
      input.contains('\\') ||
      !_formulaWebLink.hasMatch(input)) {
    return null;
  }
  for (final code in input.codeUnits) {
    if (code <= 32 || (code >= 127 && code <= 159)) return null;
  }

  final uri = Uri.tryParse(input);
  if (uri == null ||
      !uri.hasAuthority ||
      uri.host.isEmpty ||
      uri.authority.contains('@') ||
      (uri.hasPort && (uri.port < 0 || uri.port > 65535)) ||
      uri.toString().length > 2048) {
    return null;
  }
  return uri;
}

final _localizedDecimalDigits = RegExp('[۰-۹٠-٩]');

String _normalizeDecimalDigits(String input) => input.replaceAllMapped(
      _localizedDecimalDigits,
      (match) {
        final code = match.group(0)!.codeUnitAt(0);
        final base = code >= 0x06f0 ? 0x06f0 : 0x0660;
        return String.fromCharCode(0x30 + code - base);
      },
    );

final _isoCalendarDate = RegExp(
  r'^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:[.,](\d+))?)?(Z|[+-]\d{2}:?\d{2})?)?$',
  caseSensitive: false,
);

/// Match the web formula's extended ISO calendar input. Other date
/// coercions keep their existing behavior and are not changed here.
DateTime? _parseIsoCalendarDate(String source) {
  if (source.length > 100000) return null;
  final match = _isoCalendarDate.firstMatch(
    _normalizeDecimalDigits(source.trim()),
  );
  if (match == null) return null;
  int number(int group) => int.parse(match[group] ?? '0');

  final year = number(1);
  final month = number(2);
  final day = number(3);
  final hour = number(4);
  final minute = number(5);
  final second = number(6);
  final fraction = match[7] ?? '';
  final milliseconds = int.parse(fraction.padRight(3, '0').substring(0, 3));
  final zone = match[8];
  final leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
  final days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  if (month < 1 ||
      month > 12 ||
      day < 1 ||
      day > days[month - 1] ||
      hour > 24 ||
      minute > 59 ||
      second > 59 ||
      (hour == 24 &&
          (minute != 0 || second != 0 || RegExp(r'[1-9]').hasMatch(fraction)))) {
    return null;
  }

  if (zone == null) {
    return DateTime(year, month, day, hour, minute, second, milliseconds);
  }

  var offset = 0;
  if (zone.toUpperCase() != 'Z') {
    final digits = zone.replaceAll(':', '');
    final hours = int.parse(digits.substring(1, 3));
    final minutes = int.parse(digits.substring(3, 5));
    if (hours > 23 || minutes > 59) return null;
    offset = (digits.startsWith('-') ? -1 : 1) * (hours * 60 + minutes);
  }

  return DateTime.utc(year, month, day, hour, minute, second, milliseconds)
      .subtract(Duration(minutes: offset))
      .toLocal();
}

enum FormulaExpressionType { number, date, text, boolean, other }

String _formulaError(
  String key, {
  Map<String, String> namedArgs = const {},
}) =>
    key.tr(namedArgs: namedArgs);

/// A local expression evaluator for database formula cells.
///
/// Time functions read the device clock; all other functions operate on their
/// arguments without changing app data.
///
/// Property references use stable field IDs (`prop("field-id")`) so renaming a
/// column does not silently change the meaning of a saved formula.
class FormulaExpressionEvaluator {
  const FormulaExpressionEvaluator();

  /// Infers only stable scalar result types for Grid querying. Unsupported or
  /// ambiguous expressions return null so callers keep the text query path.
  FormulaExpressionType? inferType(
    String expression, {
    required FormulaExpressionType? Function(String fieldId) propertyType,
  }) {
    if (expression.trim().isEmpty) return null;
    try {
      return _FormulaTypeParser(
        _FormulaParser._tokenize(expression),
        propertyType,
      ).parse();
    } catch (_) {
      return null;
    }
  }

  Object? evaluate(
    String expression, {
    required Object? Function(String fieldId) propertyValue,
    String? pageId,
  }) {
    return _FormulaParser(
      expression,
      propertyValue,
      pageId: pageId,
    ).parse();
  }

  /// Bind local property names while preserving stable IDs in saved formulas.
  String bindPropertyNames(String expression, Map<String, String> fields) =>
      _rewriteLocalProperties(expression, (reference) {
        if (fields.containsKey(reference)) return reference;
        final matches = fields.entries
            .where((field) => field.value == reference)
            .map((field) => field.key)
            .toList();
        if (matches.length != 1) {
          final errorKey = matches.isEmpty
              ? 'databaseFormulaError.propertyMissing'
              : 'databaseFormulaError.propertyNameAmbiguous';
          throw FormatException(
            _formulaError(errorKey, namedArgs: {'property': reference}),
          );
        }
        return matches.single;
      });

  /// Displays current property names without changing stored definitions.
  String displayPropertyNames(String expression, Map<String, String> fields) =>
      _rewriteLocalProperties(expression, (reference) {
        final name = fields[reference];
        if (name == null ||
            (fields.containsKey(name) && name != reference) ||
            fields.values.where((value) => value == name).length != 1) {
          return reference;
        }
        return name;
      });

  String _rewriteLocalProperties(
    String expression,
    String Function(String) resolve,
  ) {
    final tokens = _FormulaParser._tokenize(expression);
    final edits = <(int, int, String)>[];
    for (var i = 0; i + 3 < tokens.length; i++) {
      if (tokens[i].kind != _TokenKind.identifier ||
          tokens[i].text.toLowerCase() != 'prop' ||
          (i > 0 && tokens[i - 1].kind == _TokenKind.operator &&
              tokens[i - 1].text == '.') ||
          tokens[i + 1].kind != _TokenKind.leftParen ||
          tokens[i + 2].kind != _TokenKind.string ||
          tokens[i + 3].kind != _TokenKind.rightParen) {
        continue;
      }
      final token = tokens[i + 2];
      final resolved = resolve(token.text);
      if (resolved == token.text) continue;
      edits.add((token.start!, token.end!, quotePropertyReference(resolved)));
    }
    var result = expression;
    for (final (start, end, value) in edits.reversed) {
      result = result.replaceRange(start, end, value);
    }
    return result;
  }

  static String quotePropertyReference(String value) =>
      '"' + value.replaceAll(r'\', r'\\').replaceAll('"', r'\"') + '"';

  Set<String> referencedFieldIds(String expression) {
    final tokens = _FormulaParser._tokenize(expression);
    final fieldIds = <String>{};
    for (var index = 0; index + 3 < tokens.length; index++) {
      final token = tokens[index];
      if (token.kind != _TokenKind.identifier ||
          token.text.toLowerCase() != 'prop' ||
          tokens[index + 1].kind != _TokenKind.leftParen ||
          tokens[index + 2].kind != _TokenKind.string ||
          tokens[index + 3].kind != _TokenKind.rightParen) {
        continue;
      }
      final isCurrentPageProperty = index > 0 &&
          tokens[index - 1].kind == _TokenKind.operator &&
          tokens[index - 1].text == '.';
      if (!isCurrentPageProperty) fieldIds.add(tokens[index + 2].text);
    }
    return fieldIds;
  }

  Map<String, Set<String>> relatedPropertyReferencesByRelation(
    String expression,
  ) {
    final tokens = _FormulaParser._tokenize(expression);
    const listFunctions = {
      'map',
      'filter',
      'find',
      'findindex',
      'some',
      'every',
    };
    final references = <String, Set<String>>{};
    for (var index = 0; index + 6 < tokens.length; index++) {
      final isFunctionStyle = tokens[index].kind == _TokenKind.identifier &&
          listFunctions.contains(tokens[index].text.toLowerCase()) &&
          tokens[index + 1].kind == _TokenKind.leftParen &&
          tokens[index + 2].kind == _TokenKind.identifier &&
          tokens[index + 2].text.toLowerCase() == 'prop' &&
          tokens[index + 3].kind == _TokenKind.leftParen &&
          tokens[index + 4].kind == _TokenKind.string &&
          tokens[index + 5].kind == _TokenKind.rightParen &&
          tokens[index + 6].text == ',';
      final isMethodStyle = tokens[index].kind == _TokenKind.identifier &&
          tokens[index].text.toLowerCase() == 'prop' &&
          tokens[index + 1].kind == _TokenKind.leftParen &&
          tokens[index + 2].kind == _TokenKind.string &&
          tokens[index + 3].kind == _TokenKind.rightParen &&
          tokens[index + 4].text == '.' &&
          tokens[index + 5].kind == _TokenKind.identifier &&
          listFunctions.contains(tokens[index + 5].text.toLowerCase()) &&
          tokens[index + 6].kind == _TokenKind.leftParen;
      if (!isFunctionStyle && !isMethodStyle) continue;

      final relationFieldId =
          tokens[isFunctionStyle ? index + 4 : index + 2].text;
      references.putIfAbsent(relationFieldId, () => <String>{});
      var parentheses = 0;
      var brackets = 0;
      for (var cursor = index + 7; cursor < tokens.length; cursor++) {
        final token = tokens[cursor];
        if (token.kind == _TokenKind.identifier &&
            token.text.toLowerCase() == 'current' &&
            cursor + 5 < tokens.length &&
            tokens[cursor + 1].text == '.' &&
            tokens[cursor + 2].kind == _TokenKind.identifier &&
            tokens[cursor + 2].text.toLowerCase() == 'prop' &&
            tokens[cursor + 3].kind == _TokenKind.leftParen &&
            tokens[cursor + 4].kind == _TokenKind.string &&
            tokens[cursor + 5].kind == _TokenKind.rightParen) {
          references
              .putIfAbsent(relationFieldId, () => <String>{})
              .add(tokens[cursor + 4].text);
        }

        if (token.kind == _TokenKind.leftParen) {
          parentheses++;
        } else if (token.kind == _TokenKind.rightParen) {
          if (parentheses == 0 && brackets == 0) break;
          parentheses--;
        } else if (token.kind == _TokenKind.leftBracket) {
          brackets++;
        } else if (token.kind == _TokenKind.rightBracket) {
          brackets--;
        }
      }
    }
    // Direct page selection is also a Relation reference:
    // prop("tasks").first().prop("status"), or first(prop("tasks")).prop("status").
    bool isPropAt(int i) =>
        i >= 0 &&
        i + 3 < tokens.length &&
        tokens[i].kind == _TokenKind.identifier &&
        tokens[i].text.toLowerCase() == 'prop' &&
        tokens[i + 1].kind == _TokenKind.leftParen &&
        tokens[i + 2].kind == _TokenKind.string &&
        tokens[i + 3].kind == _TokenKind.rightParen;

    bool isDotAt(int i) =>
        i < tokens.length &&
        tokens[i].kind == _TokenKind.operator &&
        tokens[i].text == '.';

    bool isSelectorAt(int i) =>
        i + 1 < tokens.length &&
        tokens[i].kind == _TokenKind.identifier &&
        {'first', 'last', 'at'}.contains(tokens[i].text.toLowerCase()) &&
        tokens[i + 1].kind == _TokenKind.leftParen;

    int? closingParen(int open) {
      var depth = 0;
      for (var i = open; i < tokens.length; i++) {
        if (tokens[i].kind == _TokenKind.leftParen) depth++;
        if (tokens[i].kind == _TokenKind.rightParen && --depth == 0) {
          return i;
        }
      }
      return null;
    }

    for (var i = 0; i < tokens.length; i++) {
      if (!isPropAt(i) || (i > 0 && isDotAt(i - 1))) continue;
      int? end;
      if (isDotAt(i + 4) && isSelectorAt(i + 5)) {
        end = closingParen(i + 6);
      } else if (i >= 2 && isSelectorAt(i - 2)) {
        end = closingParen(i - 1);
      }
      if (end == null || !isDotAt(end + 1) || !isPropAt(end + 2)) {
        continue;
      }
      references
          .putIfAbsent(tokens[i + 2].text, () => <String>{})
          .add(tokens[end + 4].text);
    }
    return references;
  }

  bool isTimeDependent(String expression) {
    final tokens = _FormulaParser._tokenize(expression);
    for (var i = 0; i + 1 < tokens.length; i++) {
      if (tokens[i].kind == _TokenKind.identifier &&
          {'now', 'today', 'timestamp'}.contains(tokens[i].text.toLowerCase()) &&
          tokens[i + 1].kind == _TokenKind.leftParen) {
        return true;
      }
    }
    return false;
  }

  /// Database number cells are encoded as strings by the existing backend.
  /// Preserve numeric semantics (especially + and comparisons) in formulas.
  static double? numberPropertyValue(Object? value) {
    if (value == null || (value is String && value.trim().isEmpty)) return null;
    final number = parseNumber(value);
    return number != null && number.isFinite ? number : null;
  }

  static double? parseNumber(Object? value) {
    value = _scalarDateInstant(value);
    if (value is num) return value.toDouble();
    if (value is bool) return value ? 1 : 0;
    if (value == null) return 0;
    if (value is DateTime) return value.millisecondsSinceEpoch.toDouble();
    final normalized = _FormulaParser._normalizeNumber(value.toString().trim());
    if (normalized.isEmpty) return 0;
    return double.tryParse(normalized);
  }

  static final _groupedDecimal = RegExp(
    r'^[+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$',
  );
  static final _asciiRadix = RegExp(r'^0([xXbBoO])([0-9a-fA-F]+)$');

  /// Explicit toNumber conversion. Keep arithmetic's legacy coercion separate.
  static double? _convertToNumber(Object? value) {
    if (value is num) return value.isFinite ? value.toDouble() : null;
    if (value is bool) return value ? 1 : 0;
    if (value is DateTime) return value.millisecondsSinceEpoch.toDouble();
    if (value is FormulaDateRangeValue) {
      return value.start.millisecondsSinceEpoch.toDouble();
    }
    final raw = value is FormulaRichText ? value.text : value;
    if (raw is! String || raw.length > 100000) return null;
    final source = raw.trim();
    if (source.isEmpty) return null;

    final normalized = _FormulaParser._normalizeNumber(
      source,
      preserveGrouping: true,
    );
    final decimalOnly = normalized != source || normalized.contains(',');
    if (decimalOnly && !_groupedDecimal.hasMatch(normalized)) return null;

    // As on Web, keep ungrouped ASCII radix strings separate from localized input.
    final base = !decimalOnly ? _asciiRadix.firstMatch(normalized) : null;
    final double? number;
    if (base != null) {
      final radix = switch (base.group(1)!.toLowerCase()) {
        'x' => 16,
        'b' => 2,
        _ => 8,
      };
      number = BigInt.tryParse(base.group(2)!, radix: radix)?.toDouble();
    } else {
      number = double.tryParse(normalized.replaceAll(',', ''));
    }
    return number != null && number.isFinite ? number : null;
  }

  /// Formula string conversion is distinct from localized cell presentation.
  /// Preserve boolean tokens, full numeric precision and list separators.
  static String formulaText(Object? value) {
    if (value == null) return '';
    if (value is bool) return value.toString();
    if (value is num) {
      if (value.isFinite && value == value.roundToDouble()) {
        return value.toInt().toString();
      }
      return value.toString();
    }
    if (value is Iterable) return value.map(formulaText).join(', ');
    return displayValue(value);
  }

  static String _displayDateWithoutTime(DateTime value) {
    if (_isPersianLocale) {
      final jalali = Jalali.fromDateTime(value);
      final date = jalali.formatter;
      return _toPersianDigits('${date.d} ${date.mN} ${jalali.year}');
    }
    return DateFormat.yMd(Intl.defaultLocale).format(value);
  }

  static String displayValue(Object? value) {
    if (value == null) return '';
    if (value is FormulaRichText) return value.text;
    if (value is bool) return value ? 'بله' : 'خیر';
    if (value is DateTime) {
      if (_isPersianLocale) {
        final formatter = Jalali.fromDateTime(value).formatter;
        final time = DateFormat.Hm(Intl.defaultLocale).format(value);
        return _toPersianDigits(
          '${formatter.d} ${formatter.mN} ${formatter.y}، $time',
        );
      }
      return DateFormat.yMd(Intl.defaultLocale).add_jm().format(value);
    }
    if (value is FormulaDateRangeValue) {
      final endValue = value.end;
      final start = value.includeTime == false
          ? _displayDateWithoutTime(value.start)
          : displayValue(value.start);
      if (endValue == null) return start;
      final end = value.includeTime == false
          ? _displayDateWithoutTime(endValue)
          : displayValue(endValue);
      return '$start – $end';
    }
    if (value is FormulaPageReference) {
      final primary = value.primaryValue;
      return primary == null ? value.id : displayValue(primary);
    }
    if (value is num) {
      if (!value.isFinite) return value.toString();
      if (value == value.roundToDouble()) return value.toInt().toString();
      return value
          .toStringAsFixed(8)
          .replaceFirst(RegExp(r'0+$'), '')
          .replaceFirst(RegExp(r'\.$'), '');
    }
    if (value is Iterable) {
      return value.map(displayValue).join('، ');
    }
    return value.toString();
  }

  static bool get _isPersianLocale =>
      (Intl.defaultLocale ?? '').toLowerCase().startsWith('fa');

  static String _toPersianDigits(String value) {
    const digits = '۰۱۲۳۴۵۶۷۸۹';
    return value.replaceAllMapped(RegExp(r'\d'), (match) {
      return digits[int.parse(match.group(0)!)];
    });
  }
}

/// Immutable text runs preserve formatting and links through concatenation.
class FormulaTextRun {
  const FormulaTextRun(this.text, {this.styles = const {}, this.url});

  final String text;
  final Set<String> styles;
  final String? url;
}

class FormulaRichText {
  FormulaRichText(Iterable<FormulaTextRun> runs)
      : runs = List.unmodifiable(runs);

  final List<FormulaTextRun> runs;
  String get text => runs.map((run) => run.text).join();

  static FormulaRichText fromValue(Object? value) => value is FormulaRichText
      ? value
      : FormulaRichText([FormulaTextRun(FormulaExpressionEvaluator.displayValue(value))]);

  static const styles = {'b', 'i', 'u', 's', 'c'};
  static const colors = {
    'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red',
  };

  static bool isStyle(String style) =>
      styles.contains(style) || colors.contains(style) ||
      (style.endsWith('_background') &&
          colors.contains(style.substring(0, style.length - 11)));

  FormulaRichText styled(List<String> requested) {
    return FormulaRichText(runs.map((run) {
      final result = {...run.styles};
      for (final style in requested) {
        if (colors.contains(style)) {
          result.removeWhere(colors.contains);
        } else if (style.endsWith('_background')) {
          result.removeWhere((value) => value.endsWith('_background'));
        }
        result.add(style);
      }
      return FormulaTextRun(run.text, styles: Set.unmodifiable(result), url: run.url);
    }));
  }

  FormulaRichText unstyled(List<String> requested) => FormulaRichText(
    runs.map((run) => FormulaTextRun(
      run.text,
      styles: Set.unmodifiable(requested.isEmpty
          ? <String>{}
          : run.styles.difference(requested.toSet())),
      url: run.url,
    )),
  );

  FormulaRichText linked(String url) => FormulaRichText(
    runs.map((run) => FormulaTextRun(run.text, styles: run.styles, url: url)),
  );

  @override
  String toString() => text;
}

class FormulaDateRangeValue {
  const FormulaDateRangeValue({required this.start, this.end, this.includeTime});

  final DateTime start;
  final DateTime? end;

  /// Null is a legacy/formula-created range whose precision is not known.
  final bool? includeTime;
}

/// Preserve an explicit date-only flag without changing the stored instant.
/// Legacy and timed single dates retain their existing DateTime representation.
Object formulaDateFromStorage(DateTime start, {DateTime? end, bool? includeTime}) {
  if (end == null && includeTime != false) return start;
  return FormulaDateRangeValue(start: start, end: end, includeTime: includeTime);
}

Object? _scalarDateInstant(Object? value) =>
    value is FormulaDateRangeValue && value.end == null ? value.start : value;

class FormulaPageReference {
  const FormulaPageReference({
    required this.id,
    required this.properties,
    this.primaryFieldId,
  });

  final String id;
  final Map<String, Object?> properties;
  final String? primaryFieldId;

  Object? property(String fieldId) => properties[fieldId];

  Object? get primaryValue =>
      primaryFieldId == null ? null : properties[primaryFieldId];
}

class _FormulaParser {
  _FormulaParser(
    this.source,
    this.propertyValue, {
    Map<String, Object?> variables = const {},
    this.pageId,
  })  : _tokens = _tokenize(source),
        _variables = variables;

  _FormulaParser._fromTokens(
    this._tokens,
    this.propertyValue,
    this._variables,
    this.pageId,
  ) : source = '';

  final String source;
  final Object? Function(String fieldId) propertyValue;
  final List<_Token> _tokens;
  final Map<String, Object?> _variables;
  final String? pageId;
  int _index = 0;

  Object? parse() {
    if (_tokens.isEmpty) {
      throw FormatException(_formulaError('databaseFormulaError.emptyExpression'));
    }
    final value = _parseExpression(0);
    if (!_isAtEnd) {
      throw FormatException(
        _formulaError(
          'databaseFormulaError.unknownExpression',
          namedArgs: {'expression': _peek.text},
        ),
      );
    }
    return value;
  }

  Object? _parseExpression(int minimumPrecedence) {
    var left = _parsePrefix();
    while (!_isAtEnd) {
      if (_match('.')) {
        final method = _advance();
        if (method.kind != _TokenKind.identifier) {
          throw FormatException(
            _formulaError('databaseFormulaError.invalidMethodName'),
          );
        }
        final methodName = method.text.toLowerCase();
        if (methodName == 'length' && !_check('(')) {
          left = _applyMethod(methodName, left, const []);
          continue;
        }
        _consume('(', 'databaseFormulaError.missingMethodOpenParen');
        if (methodName == 'prop') {
          if (left is! FormulaPageReference) {
            throw FormatException(
              _formulaError('databaseFormulaError.propertyRequiresPage'),
            );
          }
          final fieldId = _advance();
          if (fieldId.kind != _TokenKind.string) {
            throw FormatException(
              _formulaError('databaseFormulaError.propertyIdMustBeQuoted'),
            );
          }
          _consume(')', 'databaseFormulaError.missingPropCloseParen');
          left = left.property(fieldId.text);
          continue;
        }

        if (methodName == 'id' || methodName == 'name') {
          if (left is! FormulaPageReference) {
            throw FormatException(
              _formulaError(
                'databaseFormulaError.methodRequiresPage',
                namedArgs: {'name': methodName},
              ),
            );
          }
          _consume(')', 'databaseFormulaError.missingMethodCloseParen');
          left = methodName == 'id' ? left.id : left.primaryValue;
          continue;
        }

        if ({'map', 'filter', 'find', 'findindex', 'some', 'every'}
            .contains(methodName)) {
          left = _parseListLambdaFunction(
            methodName,
            source: left,
            sourceProvided: true,
          );
          continue;
        }

        final arguments = <Object?>[];
        if (!_check(')')) {
          do {
            arguments.add(_parseExpression(0));
          } while (_match(','));
        }
        _consume(')', 'databaseFormulaError.missingMethodCloseParen');
        left = _applyMethod(methodName, left, arguments);
        continue;
      }
      if (_check('?') && minimumPrecedence == 0) {
        final condition = _boolean(left);
        _advance();
        if (condition) {
          left = _parseExpression(0);
          _consume(':', 'databaseFormulaError.missingTernarySeparator');
          _skipUntilTopLevel({',', ')', ']'});
        } else {
          _skipUntilTopLevel({':'}, stopAtTernarySeparator: true);
          _consume(':', 'databaseFormulaError.missingTernarySeparator');
          left = _parseExpression(0);
        }
        continue;
      }
      final precedence = _peek.kind == _TokenKind.operator ||
          _peek.kind == _TokenKind.identifier ? _precedence(_peek.text.toLowerCase()) : -1;
      if (precedence < minimumPrecedence) break;
      final operator = _advance().text.toLowerCase();
      final right = _parseExpression(precedence + (operator == '^' ? 0 : 1));
      left = _apply(operator, left, right);
    }
    return left;
  }

  Object? _parsePrefix() {
    final token = _advance();
    switch (token.kind) {
      case _TokenKind.number:
        return num.parse(_normalizeNumber(token.text));
      case _TokenKind.string:
        return token.text;
      case _TokenKind.operator:
        if (token.text == '-') return -_number(_parseExpression(6));
        if (token.text == '+') return _number(_parseExpression(6));
        if (token.text == '!') return !_boolean(_parseExpression(7));
        throw FormatException(
          _formulaError(
            'databaseFormulaError.invalidPrefixOperator',
            namedArgs: {'operator': token.text},
          ),
        );
      case _TokenKind.identifier:
        if (token.text.toLowerCase() == 'true') return true;
        if (token.text.toLowerCase() == 'false') return false;
        if (token.text.toLowerCase() == 'null') return null;
        if (_variables.containsKey(token.text.toLowerCase())) {
          return _variables[token.text.toLowerCase()];
        }
        if (token.text.toLowerCase() == 'not') {
          return !_boolean(_parseExpression(7));
        }
        if (_match('(')) return _parseFunction(token.text);
        throw FormatException(
          _formulaError(
            'databaseFormulaError.unknownIdentifier',
            namedArgs: {'identifier': token.text},
          ),
        );
      case _TokenKind.leftParen:
        final value = _parseExpression(0);
        _consume(')', 'databaseFormulaError.missingCloseParen');
        return value;
      case _TokenKind.leftBracket:
        final values = <Object?>[];
        if (!_check(']')) {
          do {
            values.add(_parseExpression(0));
          } while (_match(','));
        }
        _consume(']', 'databaseFormulaError.missingCloseBracket');
        return values;
      case _TokenKind.rightParen:
      case _TokenKind.rightBracket:
        throw FormatException(
          _formulaError('databaseFormulaError.incompleteExpression'),
        );
    }
  }

  Object? _parseFunction(String functionName) {
    final name = functionName.toLowerCase();
    if (name == 'prop') {
      final fieldId = _advance();
      if (fieldId.kind != _TokenKind.string) {
        throw FormatException(
          _formulaError('databaseFormulaError.propertyIdMustBeQuoted'),
        );
      }
      _consume(')', 'databaseFormulaError.missingPropCloseParen');
      return propertyValue(fieldId.text);
    }
    if (name == 'if') return _parseIf();
    if (name == 'ifs') return _parseIfs();
    if (name == 'let') return _parseLet();
    if (name == 'lets') return _parseLets();
    if ({'map', 'filter', 'find', 'findindex', 'some', 'every'}
        .contains(name)) {
      return _parseListLambdaFunction(name);
    }

    final arguments = <Object?>[];
    if (!_check(')')) {
      do {
        arguments.add(_parseExpression(0));
      } while (_match(','));
    }
    _consume(')', 'databaseFormulaError.missingFunctionCloseParen');
    return _evaluateFunction(name, arguments, functionName);
  }

  Object? _evaluateFunction(
    String name,
    List<Object?> arguments,
    String functionName,
  ) {
    switch (name) {
      case 'and':
      case 'or':
        if (arguments.isEmpty) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.functionNeedsArgument',
              namedArgs: {'name': name},
            ),
          );
        }
        final values = arguments.map(_boolean);
        return name == 'and'
            ? values.every((value) => value)
            : values.any((value) => value);
      case 'not':
        _requireArgumentCount(name, arguments, 1);
        return !_boolean(arguments.single);
      case 'id':
        if (arguments.isEmpty) return pageId;
        _requireArgumentCount(name, arguments, 1);
        final page = arguments.single;
        if (page is! FormulaPageReference) {
          throw FormatException(
            _formulaError('databaseFormulaError.idRequiresPage'),
          );
        }
        return page.id;
      case 'equal':
      case 'unequal':
        _requireArgumentCount(name, arguments, 2);
        final equal = _sameValue(arguments[0], arguments[1]);
        return name == 'equal' ? equal : !equal;
      case 'style':
      case 'unstyle':
        if (arguments.isEmpty || (name == 'style' && arguments.length < 2)) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.styleRequiresTextAndStyle',
              namedArgs: {'name': name},
            ),
          );
        }
        final value = FormulaRichText.fromValue(arguments.first);
        final requested = arguments.skip(1).map((style) {
          if (style is! String || !FormulaRichText.isStyle(style)) {
            throw FormatException(
              _formulaError(
                'databaseFormulaError.unsupportedStyle',
                namedArgs: {'style': '$style'},
              ),
            );
          }
          return style;
        }).toList();
        return name == 'style'
            ? value.styled(requested)
            : value.unstyled(requested);
      case 'link':
        _requireArgumentCount(name, arguments, 2);
        final label = FormulaExpressionEvaluator.formulaText(arguments.first);
        final url = arguments[1];
        final uri = formulaLinkUri(
          url is String || url is FormulaRichText
              ? FormulaExpressionEvaluator.formulaText(url)
              : null,
        );
        if (uri == null || label.isEmpty) return label;
        return FormulaRichText.fromValue(arguments.first).linked(uri.toString());
      case 'empty':
        _requireArgumentCount(name, arguments, 1);
        final value = arguments.single;
        return value == null ||
            (value is num && value == 0) ||
            (value is String && value.isEmpty) ||
            (value is FormulaRichText && value.text.isEmpty) ||
            (value is Iterable && value.isEmpty);
      case 'length':
        _requireArgumentCount(name, arguments, 1);
        final value = arguments.single;
        if (value is FormulaRichText) return value.text.runes.length;
        if (value is String) return value.runes.length;
        if (value is Iterable) return value.length;
        throw FormatException(
          _formulaError('databaseFormulaError.lengthNeedsTextOrList'),
        );
      case 'contains':
      case 'includes':
      case 'startswith':
      case 'endswith':
        _requireArgumentCount(name, arguments, 2);
        final source = arguments[0];
        if ((name == 'contains' || name == 'includes') &&
            source is Iterable &&
            source is! String) {
          return source.any((value) => _sameValue(value, arguments[1]));
        }
        if (name == 'includes') {
          throw FormatException(
            _formulaError('databaseFormulaError.includesNeedsList'),
          );
        }
        final value = FormulaExpressionEvaluator.formulaText(arguments[0]);
        final search = FormulaExpressionEvaluator.formulaText(arguments[1]);
        return switch (name) {
          'contains' => value.contains(search),
          'startswith' => value.startsWith(search),
          'endswith' => value.endsWith(search),
          _ => false,
        };
      case 'replace':
      case 'replaceall':
        _requireArgumentCount(name, arguments, 3);
        final value = FormulaExpressionEvaluator.formulaText(arguments[0]);
        final search = FormulaExpressionEvaluator.formulaText(arguments[1]);
        final replacement =
            FormulaExpressionEvaluator.formulaText(arguments[2]);
        try {
          return name == 'replace'
              ? value.replaceFirst(RegExp(search), replacement)
              : value.replaceAll(RegExp(search), replacement);
        } on FormatException {
          throw FormatException(
            _formulaError('databaseFormulaError.invalidRegex'),
          );
        }
      case 'test':
      case 'match':
        _requireArgumentCount(name, arguments, 2);
        final value = FormulaExpressionEvaluator.formulaText(arguments[0]);
        final pattern = FormulaExpressionEvaluator.formulaText(arguments[1]);
        try {
          final expression = RegExp(pattern);
          if (name == 'test') return expression.hasMatch(value);
          return expression
              .allMatches(value)
              .map((match) => match.group(0)!)
              .toList(growable: false);
        } on FormatException {
          throw FormatException(
            _formulaError('databaseFormulaError.invalidRegex'),
          );
        }
      case 'split':
        _requireArgumentCount(name, arguments, 2);
        final value = FormulaExpressionEvaluator.formulaText(arguments[0]);
        final separator = FormulaExpressionEvaluator.formulaText(arguments[1]);
        if (separator.isEmpty) {
          return value.runes.map(String.fromCharCode).toList(growable: false);
        }
        return value.split(separator);
      case 'repeat':
        _requireArgumentCount(name, arguments, 2);
        final value = FormulaExpressionEvaluator.formulaText(arguments[0]);
        final count = _number(arguments[1]).toInt();
        if (count < 0 || count > 10000) {
          throw FormatException(
            _formulaError('databaseFormulaError.repeatCountOutOfRange'),
          );
        }
        return List<String>.filled(count, value).join();
      case 'trim':
        _requireArgumentCount(name, arguments, 1);
        return FormulaExpressionEvaluator.formulaText(arguments.single).trim();
      case 'join':
        _requireArgumentCount(name, arguments, 2);
        final value = arguments[0];
        if (value is! Iterable || value is String) {
          throw FormatException(
            _formulaError('databaseFormulaError.joinNeedsList'),
          );
        }
        final separator = FormulaExpressionEvaluator.formulaText(arguments[1]);
        return value
            .map(FormulaExpressionEvaluator.formulaText)
            .join(separator);
      case 'first':
      case 'last':
        _requireArgumentCount(name, arguments, 1);
        final value = arguments.single;
        if (value is String) {
          if (value.isEmpty) return '';
          final characters = value.runes.map(String.fromCharCode);
          return name == 'first' ? characters.first : characters.last;
        }
        if (value is Iterable) {
          if (value.isEmpty) return null;
          return name == 'first' ? value.first : value.last;
        }
        throw FormatException(
          _formulaError(
            'databaseFormulaError.functionNeedsTextOrList',
            namedArgs: {'name': name},
          ),
        );
      case 'slice':
      case 'substring':
        if (arguments.length < 2 || arguments.length > 3) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.functionNeedsTwoOrThreeArguments',
              namedArgs: {'name': name},
            ),
          );
        }
        final source = arguments[0];
        final start = _number(arguments[1]).toInt();
        final end =
            arguments.length == 3 ? _number(arguments[2]).toInt() : null;
        if (source is String) {
          final characters = source.runes.map(String.fromCharCode).toList();
          return _sliceList(characters, start, end).join();
        }
        if (source is Iterable && name == 'slice') {
          return _sliceList(source.toList(), start, end);
        }
        throw FormatException(
          _formulaError(
            name == 'slice'
                ? 'databaseFormulaError.sliceNeedsTextOrList'
                : 'databaseFormulaError.substringNeedsText',
          ),
        );
      case 'at':
        _requireArgumentCount(name, arguments, 2);
        final list = arguments[0];
        if (list is! Iterable || list is String) {
          throw FormatException(
            _formulaError('databaseFormulaError.atNeedsList'),
          );
        }
        final index = _number(arguments[1]).toInt();
        final values = list.toList(growable: false);
        if (index < 0 || index >= values.length) return null;
        return values[index];
      case 'sort':
      case 'reverse':
        _requireArgumentCount(name, arguments, 1);
        final value = arguments.single;
        if (value is! Iterable || value is String) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.functionNeedsList',
              namedArgs: {'name': name},
            ),
          );
        }
        final values = value.toList();
        if (name == 'sort') {
          values.sort(_compareValues);
        } else {
          return values.reversed.toList(growable: false);
        }
        return values;
      case 'unique':
        _requireArgumentCount(name, arguments, 1);
        final value = arguments.single;
        if (value is! Iterable || value is String) {
          throw FormatException(
            _formulaError('databaseFormulaError.uniqueNeedsList'),
          );
        }
        final values = <Object?>[];
        // Plain and styled strings compare by label, not by style or URL.
        // Keep the original item and the slow comparison for complex values.
        if (value is List && value.every(_isSimpleUniqueValue)) {
          final seen = <Object?>{};
          for (final Object? item in value) {
            final key = item is FormulaRichText ? item.text : item;
            if ((key is num && key.isNaN) || seen.add(key)) {
              values.add(item);
            }
          }
          return values;
        }

        for (final item in value) {
          if (!values.any((existing) => _sameValue(existing, item))) {
            values.add(item);
          }
        }
        return values;
      case 'flat':
        _requireArgumentCount(name, arguments, 1);
        final value = arguments.single;
        if (value is! Iterable || value is String) {
          throw FormatException(
            _formulaError('databaseFormulaError.flatNeedsList'),
          );
        }
        return _flatten(value);
      case 'tonumber':
        _requireArgumentCount(name, arguments, 1);
        return FormulaExpressionEvaluator._convertToNumber(arguments.single);
      case 'tostring':
      case 'format':
        _requireArgumentCount(name, arguments, 1);
        return FormulaExpressionEvaluator.formulaText(arguments.single);
      case 'formatnumber':
        if (arguments.isEmpty || arguments.length > 3) {
          throw FormatException(
            _formulaError('databaseFormulaError.formatNumberArgumentCount'),
          );
        }
        final number = _number(arguments[0]);
        final style = arguments.length >= 2
            ? FormulaExpressionEvaluator.formulaText(arguments[1])
                .trim()
                .toLowerCase()
            : 'number';
        final decimalPlaces =
            arguments.length == 3 ? _number(arguments[2]).toInt() : null;
        if (decimalPlaces != null &&
            (decimalPlaces < 0 || decimalPlaces > 10)) {
          throw FormatException(
            _formulaError('databaseFormulaError.decimalPlacesOutOfRange'),
          );
        }
        final NumberFormat numberFormat;
        if (style == 'percent' || style == '%') {
          numberFormat = NumberFormat.percentPattern(Intl.defaultLocale);
        } else if (style == 'number' || style.isEmpty) {
          numberFormat = NumberFormat.decimalPattern(Intl.defaultLocale);
        } else {
          numberFormat = NumberFormat.currency(
            locale: Intl.defaultLocale,
            name: style.toUpperCase(),
          );
        }
        if (decimalPlaces != null) {
          numberFormat
            ..minimumFractionDigits = decimalPlaces
            ..maximumFractionDigits = decimalPlaces;
        }
        return numberFormat.format(number);
      case 'add':
      case 'subtract':
      case 'multiply':
      case 'divide':
      case 'mod':
        _requireArgumentCount(name, arguments, 2);
        final left = _number(arguments[0]);
        final right = _number(arguments[1]);
        if ((name == 'divide' || name == 'mod') && right == 0) {
          throw FormatException(
            _formulaError('databaseFormulaError.divisionByZero'),
          );
        }
        return switch (name) {
          'add' => left + right,
          'subtract' => left - right,
          'multiply' => left * right,
          'divide' => left / right,
          'mod' => left % right,
          _ => null,
        };
      case 'abs':
        _requireArgumentCount(name, arguments, 1);
        return _number(arguments[0]).abs();
      case 'ceil':
        _requireArgumentCount(name, arguments, 1);
        return _number(arguments.single).ceil();
      case 'floor':
        _requireArgumentCount(name, arguments, 1);
        return _number(arguments.single).floor();
      case 'sqrt':
        _requireArgumentCount(name, arguments, 1);
        final value = _number(arguments.single);
        if (value < 0) {
          throw FormatException(
            _formulaError('databaseFormulaError.negativeSquareRoot'),
          );
        }
        return math.sqrt(value);
      case 'cbrt':
        _requireArgumentCount(name, arguments, 1);
        final value = _number(arguments.single);
        return value < 0 ? -math.pow(-value, 1 / 3) : math.pow(value, 1 / 3);
      case 'pow':
        _requireArgumentCount(name, arguments, 2);
        return math.pow(_number(arguments[0]), _number(arguments[1]));
      case 'ln':
      case 'log10':
      case 'log2':
        _requireArgumentCount(name, arguments, 1);
        final value = _number(arguments.single);
        if (value <= 0) {
          throw FormatException(
            _formulaError('databaseFormulaError.logarithmNeedsPositive'),
          );
        }
        return switch (name) {
          'ln' => math.log(value),
          'log10' => math.log(value) / math.ln10,
          'log2' => math.log(value) / math.ln2,
          _ => null,
        };
      case 'exp':
        _requireArgumentCount(name, arguments, 1);
        return math.exp(_number(arguments.single));
      case 'sign':
        _requireArgumentCount(name, arguments, 1);
        return _number(arguments.single).compareTo(0);
      case 'pi':
        _requireArgumentCount(name, arguments, 0);
        return math.pi;
      case 'e':
        _requireArgumentCount(name, arguments, 0);
        return math.e;
      case 'round':
        if (arguments.isEmpty || arguments.length > 2) {
          throw FormatException(
            _formulaError('databaseFormulaError.roundArgumentCount'),
          );
        }
        if (arguments[0] == null) return null;
        return _roundToDecimal(
          _number(arguments[0]),
          arguments.length == 2 ? _number(arguments[1]) : 0,
        );
      case 'sum':
        if (arguments.isEmpty) {
          throw FormatException('تابع $name دست‌کم یک ورودی می‌گیرد.');
        }
        return _arithmeticSum(_numericArguments(arguments));
      case 'min':
      case 'max':
      case 'mean':
      case 'average':
      case 'median':
        if (arguments.isEmpty) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.functionNeedsArgument',
              namedArgs: {'name': name},
            ),
          );
        }
        final numbers = _numericArguments(arguments);
        if (name != 'mean' && name != 'average') numbers.sort();
        if (numbers.isEmpty) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.functionNeedsNumber',
              namedArgs: {'name': name},
            ),
          );
        }
        return switch (name) {
          'min' => numbers.first,
          'max' => numbers.last,
          'mean' || 'average' => _arithmeticMean(numbers),
          'median' => numbers.length.isOdd
              ? numbers[numbers.length ~/ 2]
              : _midpoint(
                  numbers[(numbers.length ~/ 2) - 1],
                  numbers[numbers.length ~/ 2],
                ),
          _ => null,
        };
      case 'concat':
        if (arguments.isNotEmpty && arguments.every((value) => value is List)) {
          return arguments.expand((value) => value as List).toList();
        }
        return arguments.map(FormulaExpressionEvaluator.formulaText).join();
      case 'upper':
      case 'lower':
        _requireArgumentCount(name, arguments, 1);
        final text = FormulaExpressionEvaluator.formulaText(arguments.single);
        return name == 'upper' ? text.toUpperCase() : text.toLowerCase();
      case 'now':
        _requireArgumentCount(name, arguments, 0);
        return DateTime.now();
      case 'today':
        _requireArgumentCount(name, arguments, 0);
        final now = DateTime.now();
        return DateTime(now.year, now.month, now.day);
      case 'parsedate':
        _requireArgumentCount(name, arguments, 1);
        final source = arguments.single;
        return source is String ? _parseIsoCalendarDate(source) : null;
      case 'dateadd':
      case 'datesubtract':
        _requireArgumentCount(name, arguments, 3);
        final source = arguments[0];
        if (source == null || (source is num && source.abs() > 8640000000000000)) {
          return null;
        }
        final range = source is FormulaDateRangeValue ? source : null;
        final DateTime? date;
        try {
          date = range?.start ?? _date(source);
        } on ArgumentError {
          return null;
        }
        if (date == null) {
          throw FormatException(_formulaError('databaseFormulaError.invalidDate'));
        }
        final unit = _unit(arguments[2]);
        final numeric = _number(arguments[1]);
        if (!numeric.isFinite || numeric.abs() > _maxDateShift(unit)) {
          return null;
        }
        final amount = name == 'datesubtract' ? -numeric.round() : numeric.round();
        final isSubday = const {'hour', 'minute', 'second'}.contains(unit);

        DateTime shift(DateTime value) {
          final base = range?.includeTime == false
              ? (value.isUtc
                  ? DateTime.utc(value.year, value.month, value.day)
                  : DateTime(value.year, value.month, value.day))
              : value;
          return _addToDate(base, amount, unit);
        }

        try {
          final start = shift(date);
          if (range == null) return start;
          final end = range.end;
          return formulaDateFromStorage(
            start,
            end: end == null ? null : shift(end),
            includeTime: isSubday ? true : range.includeTime,
          );
        } on ArgumentError {
          return null;
        }
      case 'datebetween':
        _requireArgumentCount(name, arguments, 3);
        final start = _date(arguments[0]);
        final end = _date(arguments[1]);
        if (start == null || end == null) {
          throw FormatException(
            _formulaError('databaseFormulaError.dateBetweenNeedsTwoDates'),
          );
        }
        return _dateDifference(end, start, _unit(arguments[2]));
      case 'daterange':
        _requireArgumentCount(name, arguments, 2);
        final startValue = arguments[0];
        final endValue = arguments[1];
        final start = _date(startValue);
        final end = _date(endValue);
        if (start == null || end == null) {
          throw FormatException(
            _formulaError('databaseFormulaError.dateRangeNeedsTwoDates'),
          );
        }
        bool dateOnly(Object? value) =>
            value is FormulaDateRangeValue && value.includeTime == false;

        if (dateOnly(startValue) != dateOnly(endValue)) {
          // Like Web, a mixed range must not reveal a stored, hidden clock.
          return FormulaDateRangeValue(
            start: _visibleDate(startValue) ?? start,
            end: _visibleDate(endValue) ?? end,
            includeTime: true,
          );
        }
        return FormulaDateRangeValue(start: start, end: end);
      case 'datestart':
      case 'dateend':
        _requireArgumentCount(name, arguments, 1);
        final value = arguments.single;
        if (value is FormulaDateRangeValue) {
          final date = name == 'datestart' ? value.start : value.end ?? value.start;
          return formulaDateFromStorage(date, includeTime: value.includeTime);
        }
        final date = _date(value);
        if (date == null) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.invalidDate',
              namedArgs: {'value': '$value'},
            ),
          );
        }
        return date;
      case 'formatdate':
        _requireArgumentCount(name, arguments, 2);
        final date = _visibleDate(arguments[0]);
        if (date == null) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.invalidDate',
              namedArgs: {'value': '${arguments[0]}'},
            ),
          );
        }
        return _formatDate(
          date,
          FormulaExpressionEvaluator.formulaText(arguments[1]),
        );
      case 'year':
      case 'month':
      case 'day':
      case 'date':
      case 'week':
      case 'hour':
      case 'minute':
      case 'second':
        _requireArgumentCount(name, arguments, 1);
        final date = _visibleDate(arguments.single);
        if (date == null) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.invalidDate',
              namedArgs: {'value': '${arguments.single}'},
            ),
          );
        }
        return switch (name) {
          'year' => date.year,
          'month' => date.month,
          'day' => date.weekday,
          'date' => date.day,
          'week' => _isoWeek(date),
          'hour' => date.hour,
          'minute' => date.minute,
          'second' => date.second,
          _ => null,
        };
      case 'timestamp':
        if (arguments.isEmpty) {
          return DateTime.now().millisecondsSinceEpoch;
        }
        _requireArgumentCount(name, arguments, 1);
        if (arguments.single == null) return null;
        final date = _date(arguments.single);
        if (date == null) {
          throw FormatException(
            _formulaError(
              'databaseFormulaError.invalidDate',
              namedArgs: {'value': '${arguments.single}'},
            ),
          );
        }
        return date.millisecondsSinceEpoch;
      case 'fromtimestamp':
        _requireArgumentCount(name, arguments, 1);
        if (arguments.single == null) return null;
        final value = _number(arguments.single);
        const maxEpochMilliseconds = 8640000000000000;
        if (!value.isFinite || value.abs() > maxEpochMilliseconds) return null;

        final timestamp = value.toInt();
        const minute = Duration.millisecondsPerMinute;
        // Truncate the instant, not its local clock fields: rebuilding the
        // repeated fall-back hour can select the other offset.
        return DateTime.fromMillisecondsSinceEpoch(
          timestamp - timestamp % minute,
        );
      default:
        throw FormatException(
          _formulaError(
            'databaseFormulaError.unsupportedFunction',
            namedArgs: {'function': functionName},
          ),
        );
    }
  }

  List<T> _sliceList<T>(List<T> values, int start, int? end) {
    int normalize(int value) {
      final index = value < 0 ? values.length + value : value;
      return index.clamp(0, values.length).toInt();
    }

    final normalizedStart = normalize(start);
    final normalizedEnd = normalize(end ?? values.length);
    if (normalizedEnd <= normalizedStart) return <T>[];
    return values.sublist(normalizedStart, normalizedEnd);
  }

  Object? _parseIf() {
    final condition = _parseExpression(0);
    _consume(',', 'databaseFormulaError.ifNeedsThreeArguments');
    if (_boolean(condition)) {
      final value = _parseExpression(0);
      _consume(',', 'databaseFormulaError.ifNeedsThreeArguments');
      _skipUntilTopLevel({',', ')'});
      _consume(')', 'databaseFormulaError.ifNeedsExactlyThreeArguments');
      return value;
    }

    _skipUntilTopLevel({','});
    _consume(',', 'databaseFormulaError.ifNeedsThreeArguments');
    final value = _parseExpression(0);
    _consume(')', 'databaseFormulaError.ifNeedsExactlyThreeArguments');
    return value;
  }

  Object? _parseLet() {
    final variableName = _readVariableName();
    _consume(',', 'databaseFormulaError.letNeedsValue');
    final valueTokens = _takeUntilTopLevel({','});
    if (valueTokens.isEmpty) {
      throw FormatException(
        _formulaError('databaseFormulaError.letValueEmpty'),
      );
    }
    _consume(',', 'databaseFormulaError.letNeedsFinalExpression');
    final bodyTokens = _takeUntilTopLevel({')'});
    if (bodyTokens.isEmpty) {
      throw FormatException(
        _formulaError('databaseFormulaError.letFinalExpressionEmpty'),
      );
    }
    _consume(')', 'databaseFormulaError.letMissingCloseParen');

    final variables = Map<String, Object?>.from(_variables)
      ..[variableName] = _parseTokens(valueTokens, _variables);
    return _parseTokens(bodyTokens, variables);
  }

  Object? _parseLets() {
    final variables = Map<String, Object?>.from(_variables);
    var variableCount = 0;
    while (!_isAtEnd) {
      final nextIsComma =
          _index + 1 < _tokens.length && _tokens[_index + 1].text == ',';
      if (_peek.kind == _TokenKind.identifier && nextIsComma) {
        final variableName = _readVariableName();
        _consume(',', 'databaseFormulaError.letsNeedsCommaAfterName');
        final valueTokens = _takeUntilTopLevel({',', ')'});
        if (valueTokens.isEmpty) {
          throw FormatException(
            _formulaError('databaseFormulaError.letsValueEmpty'),
          );
        }
        variables[variableName] = _parseTokens(valueTokens, variables);
        variableCount++;
        if (_match(',')) continue;
        throw FormatException(
          _formulaError('databaseFormulaError.letsNeedsFinalExpression'),
        );
      }

      if (variableCount == 0) {
        throw FormatException(
          _formulaError('databaseFormulaError.letsNeedsNameValuePair'),
        );
      }
      final bodyTokens = _takeUntilTopLevel({')'});
      if (bodyTokens.isEmpty) {
        throw FormatException(
          _formulaError('databaseFormulaError.letsFinalExpressionEmpty'),
        );
      }
      _consume(')', 'databaseFormulaError.letsMissingCloseParen');
      return _parseTokens(bodyTokens, variables);
    }
    throw FormatException(
      _formulaError('databaseFormulaError.letsMissingCloseParen'),
    );
  }

  String _readVariableName() {
    final token = _advance();
    if (token.kind != _TokenKind.identifier ||
        {'true', 'false', 'null'}.contains(token.text.toLowerCase())) {
      throw FormatException(
        _formulaError('databaseFormulaError.invalidVariableName'),
      );
    }
    return token.text.toLowerCase();
  }

  Object? _parseTokens(List<_Token> tokens, Map<String, Object?> variables) =>
      _FormulaParser._fromTokens(tokens, propertyValue, variables, pageId)
          .parse();

  List<_Token> _takeUntilTopLevel(Set<String> delimiters) {
    final start = _index;
    _skipUntilTopLevel(delimiters);
    return _tokens.sublist(start, _index);
  }

  Object? _parseIfs() {
    while (!_isAtEnd && !_check(')')) {
      final conditionOrDefault = _parseExpression(0);
      if (_match(')')) return conditionOrDefault;
      _consume(',', 'databaseFormulaError.ifsNeedsConditionValuePair');
      if (_boolean(conditionOrDefault)) {
        final value = _parseExpression(0);
        _skipUntilTopLevel({')'});
        _consume(')', 'databaseFormulaError.ifsMissingCloseParen');
        return value;
      }

      _skipUntilTopLevel({',', ')'});
      if (_match(')')) return null;
      _consume(',', 'databaseFormulaError.ifsNeedsConditionValuePair');
    }
    throw FormatException(
      _formulaError('databaseFormulaError.ifsNeedsCondition'),
    );
  }

  Object? _parseListLambdaFunction(
    String name, {
    Object? source,
    bool sourceProvided = false,
  }) {
    final listSource = sourceProvided ? source : _parseExpression(0);
    if (listSource is! Iterable || listSource is String) {
      throw FormatException(
        _formulaError(
          'databaseFormulaError.lambdaNeedsList',
          namedArgs: {'name': name},
        ),
      );
    }
    if (!sourceProvided) {
      _consume(',', 'databaseFormulaError.lambdaNeedsExpression');
    }
    final bodyStart = _index;
    _skipUntilTopLevel({',', ')'});
    final bodyEnd = _index;
    if (bodyStart == bodyEnd) {
      throw FormatException(
        _formulaError(
          'databaseFormulaError.lambdaExpressionEmpty',
          namedArgs: {'name': name},
        ),
      );
    }
    if (_check(',')) {
      throw FormatException(
        _formulaError(
          'databaseFormulaError.functionNeedsExactlyTwoArguments',
          namedArgs: {'name': name},
        ),
      );
    }
    _consume(')', 'databaseFormulaError.lambdaMissingCloseParen');

    final body = _tokens.sublist(bodyStart, bodyEnd);
    final items = listSource.toList(growable: false);
    final result = <Object?>[];
    for (var index = 0; index < items.length; index++) {
      final variables = Map<String, Object?>.from(_variables)
        ..['current'] = items[index]
        ..['index'] = index;
      final value = _FormulaParser._fromTokens(
        body,
        propertyValue,
        variables,
        pageId,
      ).parse();
      switch (name) {
        case 'map':
          result.add(value);
          break;
        case 'filter':
          if (_boolean(value)) result.add(items[index]);
          break;
        case 'find':
          if (_boolean(value)) return items[index];
          break;
        case 'findindex':
          if (_boolean(value)) return index;
          break;
        case 'some':
          if (_boolean(value)) return true;
          break;
        case 'every':
          if (!_boolean(value)) return false;
          break;
      }
    }

    return switch (name) {
      'map' || 'filter' => result,
      'find' => null,
      'findindex' => -1,
      'some' => false,
      'every' => true,
      _ => null,
    };
  }

  Object? _applyMethod(
    String name,
    Object? receiver,
    List<Object?> arguments,
  ) {
    // All ordinary calls share one implementation, so f(x, y) and
    // x.f(y) cannot diverge. List lambdas and page access are parsed above.
    final value = receiver is FormulaRichText &&
        !{'style', 'unstyle', 'link'}.contains(name)
        ? receiver.text : receiver;
    return _evaluateFunction(name, [value, ...arguments], name);
  }

  void _skipUntilTopLevel(
    Set<String> delimiters, {
    bool stopAtTernarySeparator = false,
  }) {
    var parentheses = 0;
    var brackets = 0;
    var nestedTernaries = 0;
    while (!_isAtEnd) {
      final currentToken = _peek;
      final token = currentToken.text;
      if (parentheses == 0 && brackets == 0) {
        if (currentToken.kind == _TokenKind.operator && token == '?') {
          nestedTernaries++;
          _advance();
          continue;
        }
        if (currentToken.kind == _TokenKind.operator && token == ':') {
          if (nestedTernaries > 0) {
            nestedTernaries--;
            _advance();
            continue;
          }
          if (stopAtTernarySeparator) return;
        }
        final isDelimiter = switch (currentToken.kind) {
          _TokenKind.operator ||
          _TokenKind.rightParen ||
          _TokenKind.rightBracket =>
            delimiters.contains(token),
          _ => false,
        };
        if (nestedTernaries == 0 && isDelimiter) return;
      }

      if (currentToken.kind == _TokenKind.leftParen) {
        parentheses++;
      } else if (currentToken.kind == _TokenKind.rightParen) {
        if (parentheses > 0) {
          parentheses--;
        } else {
          return;
        }
      } else if (currentToken.kind == _TokenKind.leftBracket) {
        brackets++;
      } else if (currentToken.kind == _TokenKind.rightBracket) {
        if (brackets > 0) {
          brackets--;
        } else {
          return;
        }
      }
      _advance();
    }
  }

  double _compensatedSum(List<double> numbers, [double scale = 1]) {
    var sum = 0.0;
    var correction = 0.0;
    for (final value in numbers) {
      final term = value / scale;
      final next = sum + term;
      if (!next.isFinite) return next;
      correction += sum.abs() >= term.abs()
          ? (sum - next) + term
          : (term - next) + sum;
      sum = next;
    }
    return sum + correction;
  }

  double? _arithmeticSum(List<double> numbers) {
    final total = _compensatedSum(numbers);
    if (total.isFinite) return total;

    // Match the web power-of-two scaling when a partial sum overflows.
    final scale = math.pow(2, (numbers.length - 1).bitLength).toDouble();
    final result = _compensatedSum(numbers, scale) * scale;
    return result.isFinite ? result : null;
  }

  double _arithmeticMean(List<double> numbers) {
    final total = _compensatedSum(numbers);
    if (total.isFinite) return total / numbers.length;

    // The total can overflow even though the mean lies between its inputs.
    final scale = numbers.fold<double>(
      0.0,
      (largest, value) => math.max(largest, value.abs()),
    );
    final unitMean = _compensatedSum(numbers, scale) / numbers.length;
    return unitMean.clamp(-1.0, 1.0).toDouble() * scale;
  }

  double _midpoint(double left, double right) {
    final sum = left + right;
    return sum.isFinite ? sum / 2 : left / 2 + right / 2;
  }

  List<double> _numericArguments(List<Object?> arguments) =>
      _flatten(arguments).map(_number).toList(growable: false);

  List<Object?> _flatten(Iterable<Object?> values) =>
      values.expand(_flattenValue).toList(growable: false);

  Iterable<Object?> _flattenValue(Object? value) sync* {
    if (value is Iterable && value is! String) {
      for (final child in value) {
        yield* _flattenValue(child);
      }
    } else {
      yield value;
    }
  }

  bool _isSimpleUniqueValue(Object? value) =>
      value == null ||
      value is String ||
      value is FormulaRichText ||
      value is num ||
      value is bool;

  bool _sameValue(Object? left, Object? right) {
    left = _scalarDateInstant(left);
    right = _scalarDateInstant(right);
    if (left is FormulaRichText) left = left.text;
    if (right is FormulaRichText) right = right.text;
    if (left is FormulaPageReference && right is FormulaPageReference) {
      return left.id == right.id;
    }
    if (left is num && right is num) return left == right;
    if (left is DateTime && right is DateTime) return left.isAtSameMomentAs(right);
    if (left is List && right is List) {
      if (left.length != right.length) return false;
      for (var index = 0; index < left.length; index++) {
        if (!_sameValue(left[index], right[index])) return false;
      }
      return true;
    }
    return left == right;
  }

  int _compareValues(Object? left, Object? right) {
    left = _scalarDateInstant(left);
    right = _scalarDateInstant(right);
    if (left is num && right is num) return left.compareTo(right);
    if (left is DateTime && right is DateTime) return left.compareTo(right);
    return FormulaExpressionEvaluator.displayValue(left)
        .compareTo(FormulaExpressionEvaluator.displayValue(right));
  }

  DateTime? _date(Object? value) {
    value = _scalarDateInstant(value);
    if (value is DateTime) return value;
    if (value is num && value.isFinite) {
      final timestamp = value.toInt();
      final milliseconds =
          timestamp.abs() >= 100000000000 ? timestamp : timestamp * 1000;
      return DateTime.fromMillisecondsSinceEpoch(milliseconds);
    }
    if (value is String) return DateTime.tryParse(value.trim())?.toLocal();
    return null;
  }

  /// Explicit date-only fields may retain a hidden time in the raw instant.
  /// Display and clock extraction use midnight without rewriting that value.
  DateTime? _visibleDate(Object? value) {
    final date = _date(value);
    if (date == null ||
        value is! FormulaDateRangeValue ||
        value.includeTime != false) {
      return date;
    }
    return date.isUtc
        ? DateTime.utc(date.year, date.month, date.day)
        : DateTime(date.year, date.month, date.day);
  }

  String _unit(Object? value) {
    final unit =
        FormulaExpressionEvaluator.displayValue(value).trim().toLowerCase();
    return switch (unit) {
      'y' || 'yr' || 'year' || 'years' || 'سال' => 'year',
      'q' || 'quarter' || 'quarters' || 'فصل' => 'quarter',
      'mo' || 'month' || 'months' || 'ماه' => 'month',
      'w' || 'week' || 'weeks' || 'هفته' => 'week',
      'd' || 'day' || 'days' || 'روز' => 'day',
      'h' || 'hour' || 'hours' || 'ساعت' => 'hour',
      'm' || 'minute' || 'minutes' || 'دقیقه' => 'minute',
      's' || 'second' || 'seconds' || 'ثانیه' => 'second',
      _ => throw FormatException(
          _formulaError(
            'databaseFormulaError.unsupportedDateUnit',
            namedArgs: {'unit': '$value'},
          ),
        ),
    };
  }

  // Dart dates cover at most 200,000,000 days end to end. These
  // conservative unit limits avoid overflow before constructing a date.
  int _maxDateShift(String unit) => switch (unit) {
        'year' => 600000,
        'quarter' => 2400000,
        'month' => 7200000,
        'week' => 30000000,
        'day' => 200000000,
        'hour' => 4800000000,
        'minute' => 288000000000,
        _ => 17280000000000,
      };

  static final _dateLimitMicros = BigInt.from(8640000000000000000);

  DateTime _boundedDateShift(DateTime date, int amount, int microseconds) {
    final instant = BigInt.from(date.microsecondsSinceEpoch) +
        BigInt.from(amount) * BigInt.from(microseconds);
    if (instant.abs() > _dateLimitMicros) {
      throw RangeError('Formula date outside the supported range');
    }
    return DateTime.fromMicrosecondsSinceEpoch(
      instant.toInt(),
      isUtc: date.isUtc,
    );
  }

  DateTime _addToDate(DateTime date, int amount, String unit) {
    if (unit == 'year' || unit == 'quarter' || unit == 'month') {
      final monthDelta = switch (unit) {
        'year' => amount * 12,
        'quarter' => amount * 3,
        _ => amount,
      };
      final monthIndex = date.year * 12 + date.month - 1 + monthDelta;
      final year = (monthIndex / 12).floor();
      final month = monthIndex % 12 + 1;
      // Reject before Dart's internal microsecond arithmetic can wrap.
      if (year < -271821 || year > 275760) {
        throw RangeError('Formula date outside the supported range');
      }
      final leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
      final lastDay = switch (month) {
        2 => leap ? 29 : 28,
        4 || 6 || 9 || 11 => 30,
        _ => 31,
      };
      return _dateWithParts(date, year, month, math.min(date.day, lastDay));
    }

    if (unit == 'day' || unit == 'week') {
      // Move civil days first, then restore the endpoint's wall-clock time.
      final civil = _boundedDateShift(
        DateTime.utc(date.year, date.month, date.day),
        unit == 'week' ? amount * 7 : amount,
        Duration.microsecondsPerDay,
      );
      return _dateWithParts(date, civil.year, civil.month, civil.day);
    }

    final microseconds = switch (unit) {
      'hour' => Duration.microsecondsPerHour,
      'minute' => Duration.microsecondsPerMinute,
      'second' => Duration.microsecondsPerSecond,
      _ => throw FormatException(_formulaError(
          'databaseFormulaError.unsupportedDateUnit',
          namedArgs: {'unit': unit},
        )),
    };
    return _boundedDateShift(date, amount, microseconds);
  }

  DateTime _dateWithParts(DateTime date, int year, int month, int day) {
    final makeDate = date.isUtc ? DateTime.utc : DateTime.new;
    return makeDate(
      year, month, day, date.hour, date.minute, date.second,
      date.millisecond, date.microsecond,
    );
  }

  int _dateDifference(DateTime start, DateTime end, String unit) {
    final difference = end.difference(start);
    return switch (unit) {
      'second' => difference.inSeconds,
      'minute' => difference.inMinutes,
      'hour' => difference.inHours,
      'day' => difference.inDays,
      'week' => difference.inDays ~/ 7,
      'month' => _calendarMonthsBetween(start, end),
      'quarter' => _calendarMonthsBetween(start, end) ~/ 3,
      'year' => _calendarMonthsBetween(start, end) ~/ 12,
      _ => throw FormatException(
          _formulaError(
            'databaseFormulaError.unsupportedDateUnit',
            namedArgs: {'unit': unit},
          ),
        ),
    };
  }

  int _isoWeek(DateTime date) {
    final utcDate = DateTime.utc(date.year, date.month, date.day);
    final thursday = utcDate.add(Duration(days: 4 - utcDate.weekday));
    final januaryFourth = DateTime.utc(thursday.year, 1, 4);
    final firstThursday = januaryFourth.add(
      Duration(days: 4 - januaryFourth.weekday),
    );
    return 1 + thursday.difference(firstThursday).inDays ~/ 7;
  }

  int _calendarMonthsBetween(DateTime start, DateTime end) {
    final direction = end.isBefore(start) ? -1 : 1;
    final first = direction == 1 ? start : end;
    final last = direction == 1 ? end : start;
    var months = (last.year - first.year) * 12 + last.month - first.month;
    final firstTimeOfDay = Duration(
      hours: first.hour,
      minutes: first.minute,
      seconds: first.second,
      milliseconds: first.millisecond,
      microseconds: first.microsecond,
    );
    final lastTimeOfDay = Duration(
      hours: last.hour,
      minutes: last.minute,
      seconds: last.second,
      milliseconds: last.millisecond,
      microseconds: last.microsecond,
    );
    if (last.day < first.day ||
        (last.day == first.day && lastTimeOfDay < firstTimeOfDay)) {
      months--;
    }
    return months * direction;
  }

  String _formatDatePattern(String pattern) {
    const tokens = <String, String>{
      'YYYY': 'yyyy',
      'YY': 'yy',
      'Y': 'y',
      'MMMM': 'MMMM',
      'MMM': 'MMM',
      'MM': 'MM',
      'M': 'M',
      'dddd': 'EEEE',
      'ddd': 'EEE',
      'DD': 'dd',
      'D': 'd',
      'HH': 'HH',
      'H': 'H',
      'hh': 'hh',
      'h': 'h',
      'mm': 'mm',
      'm': 'm',
      'ss': 'ss',
      's': 's',
      'A': 'a',
      'a': 'a',
    };
    return pattern.replaceAllMapped(
      RegExp('YYYY|YY|Y|MMMM|MMM|MM|M|dddd|ddd|DD|D|HH|H|hh|h|mm|m|ss|s|A|a'),
      (match) => tokens[match.group(0)]!,
    );
  }

  String _formatDate(DateTime date, String pattern) {
    if (!FormulaExpressionEvaluator._isPersianLocale) {
      return DateFormat(
        _formatDatePattern(pattern),
        Intl.defaultLocale,
      ).format(date);
    }

    final jalali = Jalali.fromDateTime(date);
    final formatter = jalali.formatter;
    final tokens = <String, String>{
      'YYYY': jalali.year.toString().padLeft(4, '0'),
      'YY': (jalali.year % 100).toString().padLeft(2, '0'),
      'Y': jalali.year.toString(),
      'MMMM': formatter.mN,
      'MMM': formatter.mN,
      'MM': jalali.month.toString().padLeft(2, '0'),
      'M': jalali.month.toString(),
      'dddd': DateFormat('EEEE', Intl.defaultLocale).format(date),
      'ddd': DateFormat('EEE', Intl.defaultLocale).format(date),
      'DD': jalali.day.toString().padLeft(2, '0'),
      'D': jalali.day.toString(),
      'HH': date.hour.toString().padLeft(2, '0'),
      'H': date.hour.toString(),
      'hh': (date.hour % 12 == 0 ? 12 : date.hour % 12)
          .toString()
          .padLeft(2, '0'),
      'h': '${date.hour % 12 == 0 ? 12 : date.hour % 12}',
      'mm': date.minute.toString().padLeft(2, '0'),
      'm': date.minute.toString(),
      'ss': date.second.toString().padLeft(2, '0'),
      's': date.second.toString(),
      'A': date.hour < 12 ? 'ق.ظ' : 'ب.ظ',
      'a': date.hour < 12 ? 'ق.ظ' : 'ب.ظ',
    };
    final formatted = pattern.replaceAllMapped(
      RegExp('YYYY|YY|Y|MMMM|MMM|MM|M|dddd|ddd|DD|D|HH|H|hh|h|mm|m|ss|s|A|a'),
      (match) => tokens[match.group(0)]!,
    );
    return FormulaExpressionEvaluator._toPersianDigits(formatted);
  }

  Object? _apply(String operator, Object? left, Object? right) {
    switch (operator) {
      case '+':
        if (left is FormulaRichText || right is FormulaRichText) {
          return FormulaRichText([
            ...FormulaRichText.fromValue(left).runs,
            ...FormulaRichText.fromValue(right).runs,
          ]);
        }
        if (left is String || right is String) {
          return FormulaExpressionEvaluator.formulaText(left) +
              FormulaExpressionEvaluator.formulaText(right);
        }
        return _number(left) + _number(right);
      case '-':
        return _number(left) - _number(right);
      case '*':
        return _number(left) * _number(right);
      case '/':
        final divisor = _number(right);
        if (divisor == 0) {
          throw FormatException(
            _formulaError('databaseFormulaError.divisionByZero'),
          );
        }
        return _number(left) / divisor;
      case '%':
        final divisor = _number(right);
        if (divisor == 0) {
          throw FormatException(
            _formulaError('databaseFormulaError.remainderByZero'),
          );
        }
        return _number(left) % divisor;
      case '^':
        return math.pow(_number(left), _number(right));
      case '==':
      case '===':
        return _sameValue(left, right);
      case '!=':
      case '!==':
        return !_sameValue(left, right);
      case '>':
        return _compare(left, right) > 0;
      case '>=':
        return _compare(left, right) >= 0;
      case '<':
        return _compare(left, right) < 0;
      case '<=':
        return _compare(left, right) <= 0;
      case '&&':
      case 'and':
        return _boolean(left) && _boolean(right);
      case '||':
      case 'or':
        return _boolean(left) || _boolean(right);
      case 'equal':
        return _sameValue(left, right);
      case 'unequal':
        return !_sameValue(left, right);
      default:
        throw FormatException(
          _formulaError(
            'databaseFormulaError.unsupportedOperator',
            namedArgs: {'operator': operator},
          ),
        );
    }
  }

  int _compare(Object? left, Object? right) {
    left = _scalarDateInstant(left);
    right = _scalarDateInstant(right);
    if (left is DateTime && right is DateTime) return left.compareTo(right);
    if (left is num && right is num) return left.compareTo(right);
    if (left is String && right is String) return left.compareTo(right);
    return FormulaExpressionEvaluator.displayValue(left)
        .compareTo(FormulaExpressionEvaluator.displayValue(right));
  }

  // Match the Web evaluator's decimal rounding instead of scaling a
  // binary float (which moves close half ties and can overflow Dart int).
  double? _roundToDecimal(double value, double precision) {
    if (!value.isFinite || !precision.isFinite) return null;
    if (value == 0) return value;
    final places = precision.clamp(-309.0, 15.0).truncate();
    final notation = value.abs().toStringAsExponential().split('e');
    final digits = notation[0].replaceAll('.', '');
    final keep = int.parse(notation[1]) + 1 + places;
    if (keep >= digits.length) return value;
    if (keep < 0) return value < 0 ? -0.0 : 0.0;
    final discarded = digits.substring(keep);
    final first = discarded.codeUnitAt(0);
    final increase = first > 53 ||
        (first == 53 &&
            (value > 0 || RegExp(r'[1-9]').hasMatch(discarded.substring(1))));
    final retained =
        keep == 0 ? BigInt.zero : BigInt.parse(digits.substring(0, keep));
    final rounded = retained + (increase ? BigInt.one : BigInt.zero);
    final result = double.parse('${value < 0 ? '-' : ''}${rounded}e${-places}');
    return result.isFinite ? result : null;
  }

  double _number(Object? value) {
    final parsed = FormulaExpressionEvaluator.parseNumber(value);
    if (parsed == null) {
      throw FormatException(
        _formulaError(
          'databaseFormulaError.invalidNumber',
          namedArgs: {'value': '$value'},
        ),
      );
    }
    return parsed;
  }

  bool _boolean(Object? value) {
    if (value is bool) return value;
    if (value is num) return value != 0;
    if (value == null) return false;
    final normalized = value.toString().trim().toLowerCase();
    return normalized.isNotEmpty &&
        normalized != 'false' &&
        normalized != 'no' &&
        normalized != 'خیر' &&
        normalized != '0';
  }

  int _precedence(String operator) => switch (operator) {
        '||' || 'or' => 1,
        '&&' || 'and' => 2,
        '==' || '===' || '!=' || '!==' || '>' || '>=' || '<' || '<=' => 3,
        '+' || '-' => 4,
        '*' || '/' || '%' => 5,
        '^' => 6,
        _ => -1,
      };

  void _requireArgumentCount(String name, List<Object?> arguments, int count) {
    if (arguments.length != count) {
      throw FormatException(
        _formulaError(
          'databaseFormulaError.functionNeedsExactArgumentCount',
          namedArgs: {'name': name, 'count': '$count'},
        ),
      );
    }
  }

  bool get _isAtEnd => _index >= _tokens.length;
  _Token get _peek => _tokens[_index];

  _Token _advance() {
    if (_isAtEnd) {
      throw FormatException(_formulaError('databaseFormulaError.incompleteExpression'));
    }
    return _tokens[_index++];
  }

  bool _check(String text) =>
      !_isAtEnd && _peek.kind != _TokenKind.string && _peek.text == text;

  bool _match(String text) {
    if (!_check(text)) return false;
    _index++;
    return true;
  }

  void _consume(String text, String messageKey) {
    if (!_match(text)) throw FormatException(_formulaError(messageKey));
  }

  static List<_Token> _tokenize(String input) {
    final tokens = <_Token>[];
    var index = 0;
    while (index < input.length) {
      final character = input[index];
      if (character.trim().isEmpty) {
        index++;
        continue;
      }

      // Notion Formula 2.0 accepts block comments, including multiline text.
      // Keep offsets in the original source for the property-name binder.
      if (input.startsWith('/*', index)) {
        final end = input.indexOf('*/', index + 2);
        if (end < 0) {
          throw FormatException(
            _formulaError('databaseFormulaError.unclosedComment'),
          );
        }
        index = end + 2;
        continue;
      }

      if (character == '"' || character == "'") {
        final start = index;
        final quote = character;
        final value = StringBuffer();
        index++;
        var closed = false;
        while (index < input.length) {
          final current = input[index++];
          if (current == r'\' && index < input.length) {
            value.write(input[index++]);
          } else if (current == quote) {
            closed = true;
            break;
          } else {
            value.write(current);
          }
        }
        if (!closed) {
          throw FormatException(
            _formulaError('databaseFormulaError.unclosedString'),
          );
        }
        tokens.add(_Token(_TokenKind.string, value.toString(), start, index));
        continue;
      }

      final numberMatch = RegExp(
        '^[0-9۰-۹٠-٩]+(?:٬[0-9۰-۹٠-٩]{3})*(?:[.٫][0-9۰-۹٠-٩]+)?',
      ).firstMatch(input.substring(index));
      if (numberMatch != null) {
        tokens.add(_Token(_TokenKind.number, numberMatch.group(0)!));
        index += numberMatch.group(0)!.length;
        continue;
      }

      final identifierMatch =
          RegExp('^[A-Za-z_][A-Za-z0-9_]*').firstMatch(input.substring(index));
      if (identifierMatch != null) {
        tokens.add(_Token(_TokenKind.identifier, identifierMatch.group(0)!));
        index += identifierMatch.group(0)!.length;
        continue;
      }

      if (character == '(') {
        tokens.add(_Token(_TokenKind.leftParen, character));
        index++;
        continue;
      }
      if (character == ')') {
        tokens.add(_Token(_TokenKind.rightParen, character));
        index++;
        continue;
      }
      if (character == '[') {
        tokens.add(_Token(_TokenKind.leftBracket, character));
        index++;
        continue;
      }
      if (character == ']') {
        tokens.add(_Token(_TokenKind.rightBracket, character));
        index++;
        continue;
      }

      final operatorMatch =
          RegExp(r'^(?:===|!==|==|!=|>=|<=|&&|\|\||[+\-*/%^!<>?:.])')
              .firstMatch(input.substring(index));
      if (operatorMatch != null) {
        tokens.add(_Token(_TokenKind.operator, operatorMatch.group(0)!));
        index += operatorMatch.group(0)!.length;
        continue;
      }

      if (character == ',') {
        tokens.add(_Token(_TokenKind.operator, character));
        index++;
        continue;
      }
      throw FormatException(
        _formulaError(
          'databaseFormulaError.unsupportedCharacter',
          namedArgs: {'character': character},
        ),
      );
    }
    return tokens;
  }

  static String _normalizeNumber(
    String value, {
    bool preserveGrouping = false,
  }) {
    var normalized = _normalizeDecimalDigits(value).replaceAll('٫', '.');
    if (preserveGrouping) {
      return normalized.replaceAll('٬', ',').replaceAll('−', '-');
    }
    normalized = normalized.replaceAll('٬', '');
    if (RegExp(r'^\d{1,3}(,\d{3})+$').hasMatch(normalized)) {
      normalized = normalized.replaceAll(',', '');
    } else {
      normalized = normalized.replaceAll(',', '.');
    }
    return normalized;
  }
}

enum _TokenKind {
  number,
  string,
  identifier,
  operator,
  leftParen,
  rightParen,
  leftBracket,
  rightBracket,
}

class _Token {
  const _Token(this.kind, this.text, [this.start, this.end]);

  final _TokenKind kind;
  final String text;
  final int? start;
  final int? end;
}

enum _FormulaInferenceKind {
  number,
  date,
  text,
  boolean,
  other,
  nullValue,
  unknown,
}

class _FormulaTypeParser {
  _FormulaTypeParser(this._tokens, this._propertyType);

  final List<_Token> _tokens;
  final FormulaExpressionType? Function(String) _propertyType;
  int _index = 0;

  FormulaExpressionType? parse() {
    if (_tokens.isEmpty) return null;
    final result = _parseExpression(0);
    if (!_isAtEnd) return null;
    return switch (result) {
      _FormulaInferenceKind.number => FormulaExpressionType.number,
      _FormulaInferenceKind.date => FormulaExpressionType.date,
      _FormulaInferenceKind.text => FormulaExpressionType.text,
      _FormulaInferenceKind.boolean => FormulaExpressionType.boolean,
      _FormulaInferenceKind.other => null,
      _FormulaInferenceKind.nullValue || _FormulaInferenceKind.unknown => null,
    };
  }

  _FormulaInferenceKind _parseExpression(int minimumPrecedence) {
    var left = _parsePrefix();
    while (!_isAtEnd) {
      if (_match('.')) {
        final method = _advance();
        if (method.kind != _TokenKind.identifier) {
          return _FormulaInferenceKind.unknown;
        }
        final name = method.text.toLowerCase();
        if (name == 'length' && !_match('(')) {
          left = left == _FormulaInferenceKind.text
              ? _FormulaInferenceKind.number
              : _FormulaInferenceKind.unknown;
          continue;
        }
        if (!_previousWasOpenParen) return _FormulaInferenceKind.unknown;
        final arguments = _parseArguments();
        left = _functionType(name, [left, ...arguments]);
        continue;
      }

      if (_check('?') && minimumPrecedence == 0) {
        _advance();
        final whenTrue = _parseExpression(0);
        if (!_match(':')) return _FormulaInferenceKind.unknown;
        final whenFalse = _parseExpression(0);
        left = _merge(whenTrue, whenFalse);
        continue;
      }

      final operator = _peek.text.toLowerCase();
      final precedence = _precedence(operator);
      if (precedence < minimumPrecedence) break;
      _advance();
      final right = _parseExpression(precedence + (operator == '^' ? 0 : 1));
      left = _operatorType(operator, left, right);
    }
    return left;
  }

  _FormulaInferenceKind _parsePrefix() {
    final token = _advance();
    switch (token.kind) {
      case _TokenKind.number:
        return _FormulaInferenceKind.number;
      case _TokenKind.string:
        return _FormulaInferenceKind.text;
      case _TokenKind.operator:
        final operand = _parseExpression(token.text == '!' ? 7 : 6);
        if (token.text == '!') return _FormulaInferenceKind.boolean;
        return operand == _FormulaInferenceKind.number
            ? _FormulaInferenceKind.number
            : _FormulaInferenceKind.unknown;
      case _TokenKind.identifier:
        final name = token.text.toLowerCase();
        if (name == 'true' || name == 'false' || name == 'not') {
          if (name == 'not') _parseExpression(7);
          return _FormulaInferenceKind.boolean;
        }
        if (name == 'null') return _FormulaInferenceKind.nullValue;
        if (_match('(')) return _parseFunction(name);
        return _FormulaInferenceKind.unknown;
      case _TokenKind.leftParen:
        final value = _parseExpression(0);
        if (!_match(')')) return _FormulaInferenceKind.unknown;
        return value;
      case _TokenKind.leftBracket:
        while (!_isAtEnd && !_check(']')) {
          _parseExpression(0);
          if (!_match(',')) break;
        }
        if (!_match(']')) return _FormulaInferenceKind.unknown;
        return _FormulaInferenceKind.other;
      case _TokenKind.rightParen:
      case _TokenKind.rightBracket:
        return _FormulaInferenceKind.unknown;
    }
  }

  _FormulaInferenceKind _parseFunction(String name) {
    if (name == 'prop') {
      if (_isAtEnd || _peek.kind != _TokenKind.string) {
        return _FormulaInferenceKind.unknown;
      }
      final fieldId = _advance().text;
      if (!_match(')')) return _FormulaInferenceKind.unknown;
      return _fromPublicType(_propertyType(fieldId));
    }
    if (name == 'if') {
      _parseExpression(0);
      if (!_match(',')) return _FormulaInferenceKind.unknown;
      final whenTrue = _parseExpression(0);
      if (!_match(',')) return _FormulaInferenceKind.unknown;
      final whenFalse = _parseExpression(0);
      if (!_match(')')) return _FormulaInferenceKind.unknown;
      return _merge(whenTrue, whenFalse);
    }
    if (name == 'ifs') return _parseIfs();
    return _functionType(name, _parseArguments());
  }

  _FormulaInferenceKind _parseIfs() {
    var result = _FormulaInferenceKind.nullValue;
    while (!_isAtEnd && !_check(')')) {
      final conditionOrDefault = _parseExpression(0);
      if (_match(')')) return _merge(result, conditionOrDefault);
      if (!_match(',')) return _FormulaInferenceKind.unknown;
      final branch = _parseExpression(0);
      result = _merge(result, branch);
      if (_match(')')) return _merge(result, _FormulaInferenceKind.nullValue);
      if (!_match(',')) return _FormulaInferenceKind.unknown;
    }
    return _FormulaInferenceKind.unknown;
  }

  List<_FormulaInferenceKind> _parseArguments() {
    final arguments = <_FormulaInferenceKind>[];
    if (_match(')')) return arguments;
    do {
      arguments.add(_parseExpression(0));
    } while (_match(','));
    if (!_match(')')) return const [_FormulaInferenceKind.unknown];
    return arguments;
  }

  _FormulaInferenceKind _functionType(
    String name,
    List<_FormulaInferenceKind> arguments,
  ) {
    const numericFunctions = {
      'abs', 'ceil', 'floor', 'sqrt', 'cbrt', 'pow', 'ln', 'log10', 'log2',
      'exp', 'sign', 'pi', 'e', 'round', 'min', 'max', 'sum', 'mean',
      'average', 'median', 'add', 'subtract', 'multiply', 'divide', 'mod',
      'length', 'datebetween', 'year', 'month', 'day', 'date', 'week',
      'hour', 'minute', 'second', 'timestamp', 'tonumber',
    };
    const dateFunctions = {
      'now', 'today', 'parsedate', 'dateadd', 'datesubtract', 'datestart',
      'dateend', 'fromtimestamp',
    };
    const textFunctions = {
      'tostring', 'format', 'formatdate', 'formatnumber', 'upper', 'lower',
      'trim', 'replace', 'replaceall', 'substring', 'repeat', 'join',
    };
    const booleanFunctions = {
      'and', 'or', 'not', 'empty', 'contains', 'includes', 'startswith',
      'endswith', 'test', 'equal', 'unequal',
    };

    if (numericFunctions.contains(name)) return _FormulaInferenceKind.number;
    if (dateFunctions.contains(name)) return _FormulaInferenceKind.date;
    if (textFunctions.contains(name)) return _FormulaInferenceKind.text;
    if (booleanFunctions.contains(name)) return _FormulaInferenceKind.boolean;
    if (name == 'daterange') return _FormulaInferenceKind.date;
    if (name == 'style' || name == 'unstyle') {
      return _FormulaInferenceKind.other;
    }
    if (name == 'concat' && arguments.every(_isConcatScalar)) {
      return _FormulaInferenceKind.text;
    }
    return _FormulaInferenceKind.unknown;
  }

  static bool _isConcatScalar(_FormulaInferenceKind kind) => switch (kind) {
        _FormulaInferenceKind.number ||
        _FormulaInferenceKind.date ||
        _FormulaInferenceKind.text ||
        _FormulaInferenceKind.boolean ||
        _FormulaInferenceKind.nullValue => true,
        _ => false,
      };

  static _FormulaInferenceKind _operatorType(
    String operator,
    _FormulaInferenceKind left,
    _FormulaInferenceKind right,
  ) {
    if ({
      '==', '===', '!=', '!==', '>', '>=', '<', '<=', 'equal', 'unequal',
      '&&', 'and', '||', 'or',
    }.contains(operator)) {
      return _FormulaInferenceKind.boolean;
    }
    if (operator == '+' &&
        (left == _FormulaInferenceKind.text ||
            right == _FormulaInferenceKind.text)) {
      final other = left == _FormulaInferenceKind.text ? right : left;
      return switch (other) {
        _FormulaInferenceKind.number ||
        _FormulaInferenceKind.date ||
        _FormulaInferenceKind.text ||
        _FormulaInferenceKind.boolean ||
        _FormulaInferenceKind.nullValue => _FormulaInferenceKind.text,
        _ => _FormulaInferenceKind.unknown,
      };
    }
    if ({'+', '-', '*', '/', '%', '^'}.contains(operator) &&
        left == _FormulaInferenceKind.number &&
        right == _FormulaInferenceKind.number) {
      return _FormulaInferenceKind.number;
    }
    return _FormulaInferenceKind.unknown;
  }

  static _FormulaInferenceKind _merge(
    _FormulaInferenceKind first,
    _FormulaInferenceKind second,
  ) {
    if (first == second) return first;
    if (first == _FormulaInferenceKind.nullValue) return second;
    if (second == _FormulaInferenceKind.nullValue) return first;
    if (first == _FormulaInferenceKind.unknown ||
        second == _FormulaInferenceKind.unknown) {
      return _FormulaInferenceKind.unknown;
    }
    return _FormulaInferenceKind.other;
  }

  static _FormulaInferenceKind _fromPublicType(FormulaExpressionType? type) =>
      switch (type) {
        FormulaExpressionType.number => _FormulaInferenceKind.number,
        FormulaExpressionType.date => _FormulaInferenceKind.date,
        FormulaExpressionType.text => _FormulaInferenceKind.text,
        FormulaExpressionType.boolean => _FormulaInferenceKind.boolean,
        FormulaExpressionType.other => _FormulaInferenceKind.other,
        null => _FormulaInferenceKind.unknown,
      };

  int _precedence(String operator) => switch (operator.toLowerCase()) {
        '||' || 'or' => 1,
        '&&' || 'and' => 2,
        '==' || '===' || '!=' || '!==' || '>' || '>=' || '<' || '<=' => 3,
        '+' || '-' => 4,
        '*' || '/' || '%' => 5,
        '^' => 6,
        _ => -1,
      };

  bool get _isAtEnd => _index >= _tokens.length;

  _Token get _peek => _tokens[_index];

  _Token _advance() => _tokens[_index++];

  bool _check(String text) =>
      !_isAtEnd && _peek.kind != _TokenKind.string && _peek.text == text;

  bool _match(String text) {
    if (!_check(text)) return false;
    _advance();
    return true;
  }

  bool get _previousWasOpenParen =>
      _index > 0 && _tokens[_index - 1].text == '(';
}
