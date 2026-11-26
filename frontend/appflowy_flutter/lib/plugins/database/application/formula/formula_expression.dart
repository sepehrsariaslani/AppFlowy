import 'dart:math' as math;

/// A small, side-effect-free expression evaluator for database formula cells.
///
/// Property references use stable field IDs (`prop("field-id")`) so renaming a
/// column does not silently change the meaning of a saved formula.
class FormulaExpressionEvaluator {
  const FormulaExpressionEvaluator();

  Object? evaluate(
    String expression, {
    required Object? Function(String fieldId) propertyValue,
  }) {
    return _FormulaParser(expression, propertyValue).parse();
  }

  Set<String> referencedFieldIds(String expression) {
    final references = RegExp(
      r'''prop\s*\(\s*(["'])(.*?)\1\s*\)''',
      caseSensitive: false,
    );
    return references
        .allMatches(expression)
        .map((match) => match.group(2)!)
        .toSet();
  }

  static double? parseNumber(Object? value) {
    if (value is num) return value.toDouble();
    if (value is bool) return value ? 1 : 0;
    if (value == null) return 0;
    final normalized = _FormulaParser._normalizeNumber(value.toString().trim());
    if (normalized.isEmpty) return 0;
    return double.tryParse(normalized);
  }

  static String displayValue(Object? value) {
    if (value == null) return '';
    if (value is bool) return value ? 'بله' : 'خیر';
    if (value is num) {
      if (!value.isFinite) return value.toString();
      if (value == value.roundToDouble()) return value.toInt().toString();
      return value
          .toStringAsFixed(8)
          .replaceFirst(RegExp(r'0+$'), '')
          .replaceFirst(RegExp(r'\.$'), '');
    }
    return value.toString();
  }
}

class _FormulaParser {
  _FormulaParser(this.source, this.propertyValue) : _tokens = _tokenize(source);

  final String source;
  final Object? Function(String fieldId) propertyValue;
  final List<_Token> _tokens;
  int _index = 0;

  Object? parse() {
    if (_tokens.isEmpty) throw const FormatException('فرمول خالی است.');
    final value = _parseExpression(0);
    if (!_isAtEnd) {
      throw FormatException('عبارت «${_peek.text}» شناخته نشد.');
    }
    return value;
  }

  Object? _parseExpression(int minimumPrecedence) {
    var left = _parsePrefix();
    while (!_isAtEnd) {
      final precedence = _precedence(_peek.text);
      if (precedence < minimumPrecedence) break;
      final operator = _advance().text;
      final right = _parseExpression(precedence + 1);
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
        if (token.text == '-') return -_number(_parsePrefix());
        if (token.text == '+') return _number(_parsePrefix());
        if (token.text == '!') return !_boolean(_parsePrefix());
        throw FormatException('عملگر «${token.text}» در اینجا مجاز نیست.');
      case _TokenKind.identifier:
        if (token.text.toLowerCase() == 'true') return true;
        if (token.text.toLowerCase() == 'false') return false;
        if (token.text.toLowerCase() == 'null') return null;
        if (_match('(')) return _parseFunction(token.text);
        throw FormatException('نام «${token.text}» شناخته نشد.');
      case _TokenKind.leftParen:
        final value = _parseExpression(0);
        _consume(')', 'پرانتز بسته نشده است.');
        return value;
      case _TokenKind.rightParen:
        throw const FormatException('عبارت ناقص است.');
    }
  }

  Object? _parseFunction(String functionName) {
    final name = functionName.toLowerCase();
    if (name == 'prop') {
      final fieldId = _advance();
      if (fieldId.kind != _TokenKind.string) {
        throw const FormatException('شناسهٔ ویژگی باید داخل کوتیشن باشد.');
      }
      _consume(')', 'پرانتز تابع prop بسته نشده است.');
      return propertyValue(fieldId.text);
    }

    final arguments = <Object?>[];
    if (!_check(')')) {
      do {
        arguments.add(_parseExpression(0));
      } while (_match(','));
    }
    _consume(')', 'پرانتز تابع بسته نشده است.');

    switch (name) {
      case 'if':
        _requireArgumentCount(name, arguments, 3);
        return _boolean(arguments[0]) ? arguments[1] : arguments[2];
      case 'abs':
        _requireArgumentCount(name, arguments, 1);
        return _number(arguments[0]).abs();
      case 'round':
        if (arguments.isEmpty || arguments.length > 2) {
          throw const FormatException('تابع round یک یا دو ورودی می‌گیرد.');
        }
        final places =
            arguments.length == 2 ? _number(arguments[1]).toInt() : 0;
        final scale = math.pow(10, places).toDouble();
        return (_number(arguments[0]) * scale).round() / scale;
      case 'min':
      case 'max':
        if (arguments.isEmpty) {
          throw FormatException('تابع $name دست‌کم یک ورودی می‌گیرد.');
        }
        final numbers = arguments.map(_number);
        return name == 'min'
            ? numbers.reduce(math.min)
            : numbers.reduce(math.max);
      case 'concat':
        return arguments.map(FormulaExpressionEvaluator.displayValue).join();
      case 'upper':
      case 'lower':
        _requireArgumentCount(name, arguments, 1);
        final text = FormulaExpressionEvaluator.displayValue(arguments.single);
        return name == 'upper' ? text.toUpperCase() : text.toLowerCase();
      default:
        throw FormatException('تابع «$functionName» پشتیبانی نمی‌شود.');
    }
  }

  Object? _apply(String operator, Object? left, Object? right) {
    switch (operator) {
      case '+':
        if (left is String || right is String) {
          return FormulaExpressionEvaluator.displayValue(left) +
              FormulaExpressionEvaluator.displayValue(right);
        }
        return _number(left) + _number(right);
      case '-':
        return _number(left) - _number(right);
      case '*':
        return _number(left) * _number(right);
      case '/':
        final divisor = _number(right);
        if (divisor == 0) {
          throw const FormatException('تقسیم بر صفر ممکن نیست.');
        }
        return _number(left) / divisor;
      case '%':
        final divisor = _number(right);
        if (divisor == 0) {
          throw const FormatException('باقی‌مانده بر صفر ممکن نیست.');
        }
        return _number(left) % divisor;
      case '==':
        return left == right;
      case '!=':
        return left != right;
      case '>':
        return _compare(left, right) > 0;
      case '>=':
        return _compare(left, right) >= 0;
      case '<':
        return _compare(left, right) < 0;
      case '<=':
        return _compare(left, right) <= 0;
      case '&&':
        return _boolean(left) && _boolean(right);
      case '||':
        return _boolean(left) || _boolean(right);
      default:
        throw FormatException('عملگر «$operator» پشتیبانی نمی‌شود.');
    }
  }

  int _compare(Object? left, Object? right) {
    if (left is num && right is num) return left.compareTo(right);
    if (left is String && right is String) {
      final leftNumber = double.tryParse(_normalizeNumber(left.trim()));
      final rightNumber = double.tryParse(_normalizeNumber(right.trim()));
      if (leftNumber != null && rightNumber != null) {
        return leftNumber.compareTo(rightNumber);
      }
    }
    return FormulaExpressionEvaluator.displayValue(left)
        .compareTo(FormulaExpressionEvaluator.displayValue(right));
  }

  double _number(Object? value) {
    final parsed = FormulaExpressionEvaluator.parseNumber(value);
    if (parsed == null) {
      throw FormatException('«$value» عدد نیست.');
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
        '||' => 1,
        '&&' => 2,
        '==' || '!=' || '>' || '>=' || '<' || '<=' => 3,
        '+' || '-' => 4,
        '*' || '/' || '%' => 5,
        _ => -1,
      };

  void _requireArgumentCount(String name, List<Object?> arguments, int count) {
    if (arguments.length != count) {
      throw FormatException('تابع $name دقیقاً $count ورودی می‌گیرد.');
    }
  }

  bool get _isAtEnd => _index >= _tokens.length;
  _Token get _peek => _tokens[_index];

  _Token _advance() {
    if (_isAtEnd) throw const FormatException('فرمول ناقص است.');
    return _tokens[_index++];
  }

  bool _check(String text) => !_isAtEnd && _peek.text == text;

  bool _match(String text) {
    if (!_check(text)) return false;
    _index++;
    return true;
  }

  void _consume(String text, String message) {
    if (!_match(text)) throw FormatException(message);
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

      if (character == '"' || character == "'") {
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
        if (!closed) throw const FormatException('کوتیشن بسته نشده است.');
        tokens.add(_Token(_TokenKind.string, value.toString()));
        continue;
      }

      final numberMatch = RegExp(
        '^[0-9۰-۹٠-٩]+(?:[.٫][0-9۰-۹٠-٩]+)?',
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

      final operatorMatch = RegExp(r'^(?:==|!=|>=|<=|&&|\|\||[+\-*/%!<>])')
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
      throw FormatException('نویسهٔ «$character» پشتیبانی نمی‌شود.');
    }
    return tokens;
  }

  static String _normalizeNumber(String value) {
    const digits = <String, String>{
      '۰': '0',
      '۱': '1',
      '۲': '2',
      '۳': '3',
      '۴': '4',
      '۵': '5',
      '۶': '6',
      '۷': '7',
      '۸': '8',
      '۹': '9',
      '٠': '0',
      '١': '1',
      '٢': '2',
      '٣': '3',
      '٤': '4',
      '٥': '5',
      '٦': '6',
      '٧': '7',
      '٨': '8',
      '٩': '9',
    };
    var normalized = value
        .replaceAllMapped(
          RegExp('[۰-۹٠-٩]'),
          (match) => digits[match.group(0)]!,
        )
        .replaceAll('٫', '.')
        .replaceAll('٬', '');
    if (RegExp(r'^\d{1,3}(,\d{3})+$').hasMatch(normalized)) {
      normalized = normalized.replaceAll(',', '');
    } else {
      normalized = normalized.replaceAll(',', '.');
    }
    return normalized;
  }
}

enum _TokenKind { number, string, identifier, operator, leftParen, rightParen }

class _Token {
  const _Token(this.kind, this.text);

  final _TokenKind kind;
  final String text;
}
