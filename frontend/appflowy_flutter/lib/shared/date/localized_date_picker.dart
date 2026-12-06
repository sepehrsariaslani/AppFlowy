import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:shamsi_date/shamsi_date.dart';

Future<DateTime?> showAppFlowyDatePicker({
  required BuildContext context,
  required DateTime initialDate,
  required DateTime firstDate,
  required DateTime lastDate,
  bool forcePersian = false,
  bool allowJalaliTextInput = false,
}) {
  final firstDateOnly = _dateOnly(firstDate);
  final lastDateOnly = _dateOnly(lastDate);
  final safeInitialDate = _clampDate(
    initialDate,
    firstDateOnly,
    lastDateOnly,
  );

  if (!forcePersian && context.locale.languageCode != 'fa') {
    return showDatePicker(
      context: context,
      initialDate: safeInitialDate,
      firstDate: firstDateOnly,
      lastDate: lastDateOnly,
    );
  }

  return showDialog<DateTime>(
    context: context,
    builder: (_) => _JalaliDatePickerDialog(
      initialDate: safeInitialDate,
      firstDate: firstDateOnly,
      lastDate: lastDateOnly,
      allowTextInput: allowJalaliTextInput,
    ),
  );
}

/// Parse an explicitly Jalali civil date without normalizing invalid days.
DateTime? parseAppFlowyJalaliDay(
  String input, {
  required DateTime firstDate,
  required DateTime lastDate,
}) {
  final text = input.trim();
  if (text.length > 10) return null;
  final ascii = text.replaceAllMapped(RegExp('[۰-۹٠-٩]'), (match) {
    final digit = match.group(0)!.codeUnitAt(0);
    return String.fromCharCode(0x30 + digit - (digit >= 0x06f0 ? 0x06f0 : 0x0660));
  });
  final match = RegExp(r'^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$').firstMatch(ascii);
  if (match == null) return null;
  final year = int.parse(match[1]!);
  final month = int.parse(match[2]!);
  final day = int.parse(match[3]!);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  try {
    final date = _dateOnly(Jalali(year, month, day).toDateTime());
    final roundTrip = Jalali.fromDateTime(date);
    if (roundTrip.year != year || roundTrip.month != month || roundTrip.day != day ||
        date.isBefore(_dateOnly(firstDate)) || date.isAfter(_dateOnly(lastDate))) {
      return null;
    }
    return date;
  } catch (_) {
    return null;
  }
}

String formatAppFlowyDate(BuildContext context, DateTime date) {
  if (context.locale.languageCode != 'fa') {
    return DateFormat.yMd(context.locale.toLanguageTag()).format(date);
  }

  final formatter = Jalali.fromDateTime(date).formatter;
  return _toPersianDigits('${formatter.d} ${formatter.mN} ${formatter.y}');
}

DateTime _dateOnly(DateTime date) => DateTime(date.year, date.month, date.day);

DateTime _clampDate(DateTime date, DateTime firstDate, DateTime lastDate) {
  final normalized = _dateOnly(date);
  if (normalized.isBefore(firstDate)) return firstDate;
  if (normalized.isAfter(lastDate)) return lastDate;
  return normalized;
}

String _toPersianDigits(String value) {
  const digits = '۰۱۲۳۴۵۶۷۸۹';
  return value.replaceAllMapped(RegExp(r'\d'), (match) {
    return digits[int.parse(match.group(0)!)];
  });
}

class _JalaliDatePickerDialog extends StatefulWidget {
  const _JalaliDatePickerDialog({
    required this.initialDate,
    required this.firstDate,
    required this.lastDate,
    required this.allowTextInput,
  });

  final DateTime initialDate;
  final DateTime firstDate;
  final DateTime lastDate;
  final bool allowTextInput;

  @override
  State<_JalaliDatePickerDialog> createState() =>
      _JalaliDatePickerDialogState();
}

class _JalaliDatePickerDialogState extends State<_JalaliDatePickerDialog> {
  static const _monthNames = [
    'فروردین',
    'اردیبهشت',
    'خرداد',
    'تیر',
    'مرداد',
    'شهریور',
    'مهر',
    'آبان',
    'آذر',
    'دی',
    'بهمن',
    'اسفند',
  ];

  static const _weekDayNames = [
    'ش',
    'ی',
    'د',
    'س',
    'چ',
    'پ',
    'ج',
  ];

  late final DateTime _firstDate;
  late final DateTime _lastDate;
  late final Jalali _firstJalali;
  late final Jalali _lastJalali;
  late DateTime _selectedDate;
  late Jalali _visibleMonth;
  final _typedDate = TextEditingController();
  bool _invalidTypedDate = false;

  int get _firstMonthIndex => _firstJalali.year * 12 + _firstJalali.month - 1;

  int get _lastMonthIndex => _lastJalali.year * 12 + _lastJalali.month - 1;

  int get _visibleMonthIndex =>
      _visibleMonth.year * 12 + _visibleMonth.month - 1;

  @override
  void initState() {
    super.initState();
    _firstDate = _dateOnly(widget.firstDate);
    _lastDate = _dateOnly(widget.lastDate);
    assert(!_firstDate.isAfter(_lastDate));
    _firstJalali = Jalali.fromDateTime(_firstDate);
    _lastJalali = Jalali.fromDateTime(_lastDate);
    _selectedDate = _clampDate(widget.initialDate, _firstDate, _lastDate);
    final selectedJalali = Jalali.fromDateTime(_selectedDate);
    _visibleMonth = Jalali(selectedJalali.year, selectedJalali.month);
  }

  @override
  void dispose() {
    _typedDate.dispose();
    super.dispose();
  }

  void _confirmDate() {
    if (!widget.allowTextInput || _typedDate.text.trim().isEmpty) {
      Navigator.of(context).pop(_selectedDate);
      return;
    }
    final date = parseAppFlowyJalaliDay(
      _typedDate.text,
      firstDate: _firstDate,
      lastDate: _lastDate,
    );
    if (date == null) {
      setState(() => _invalidTypedDate = true);
      return;
    }
    Navigator.of(context).pop(date);
  }

  List<int> _monthsForYear(int year) {
    return List<int>.generate(12, (index) => index + 1).where((month) {
      final index = year * 12 + month - 1;
      return index >= _firstMonthIndex && index <= _lastMonthIndex;
    }).toList();
  }

  void _showMonth(int year, int month) {
    setState(() => _visibleMonth = Jalali(year, month));
  }

  void _moveMonth(int offset) {
    final nextIndex = _visibleMonthIndex + offset;
    if (nextIndex < _firstMonthIndex || nextIndex > _lastMonthIndex) return;
    _showMonth(nextIndex ~/ 12, nextIndex % 12 + 1);
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final years = List<int>.generate(
      _lastJalali.year - _firstJalali.year + 1,
      (index) => _firstJalali.year + index,
    );

    return AlertDialog(
      scrollable: true,
      title: Text('jalaliDatePicker.title'.tr()),
      content: SizedBox(
        width: 360,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (widget.allowTextInput) ...[
              TextField(
                key: const ValueKey('jalali-date-input'),
                controller: _typedDate,
                textDirection: TextDirection.ltr,
                textInputAction: TextInputAction.done,
                maxLength: 10,
                decoration: InputDecoration(
                  labelText: 'jalaliDatePicker.typedDate'.tr(),
                  hintText: '۱۴۰۴/۰۱/۰۱',
                  counterText: '',
                  errorText: _invalidTypedDate
                      ? 'jalaliDatePicker.invalidTypedDate'.tr()
                      : null,
                ),
                onChanged: (_) {
                  if (_invalidTypedDate) setState(() => _invalidTypedDate = false);
                },
                onSubmitted: (_) => _confirmDate(),
              ),
              const SizedBox(height: 12),
            ],
            Row(
              children: [
                Expanded(
                  flex: 2,
                  child: DropdownButtonFormField<int>(
                    value: _visibleMonth.month,
                    isExpanded: true,
                    decoration: InputDecoration(
                      labelText: 'jalaliDatePicker.month'.tr(),
                    ),
                    items: _monthsForYear(_visibleMonth.year)
                        .map(
                          (month) => DropdownMenuItem<int>(
                            value: month,
                            child: Text(_monthNames[month - 1]),
                          ),
                        )
                        .toList(),
                    onChanged: (month) {
                      if (month != null) _showMonth(_visibleMonth.year, month);
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: DropdownButtonFormField<int>(
                    value: _visibleMonth.year,
                    isExpanded: true,
                    decoration: InputDecoration(
                      labelText: 'jalaliDatePicker.year'.tr(),
                    ),
                    items: years
                        .map(
                          (year) => DropdownMenuItem<int>(
                            value: year,
                            child: Text(_toPersianDigits('$year')),
                          ),
                        )
                        .toList(),
                    onChanged: (year) {
                      if (year == null) return;
                      final months = _monthsForYear(year);
                      final month = months.contains(_visibleMonth.month)
                          ? _visibleMonth.month
                          : months.first;
                      _showMonth(year, month);
                    },
                  ),
                ),
              ],
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                IconButton(
                  tooltip: 'jalaliDatePicker.previousMonth'.tr(),
                  onPressed: _visibleMonthIndex > _firstMonthIndex
                      ? () => _moveMonth(-1)
                      : null,
                  icon: const Icon(Icons.chevron_left),
                ),
                Text(
                  '${_monthNames[_visibleMonth.month - 1]} '
                  '${_toPersianDigits('${_visibleMonth.year}')}',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                IconButton(
                  tooltip: 'jalaliDatePicker.nextMonth'.tr(),
                  onPressed: _visibleMonthIndex < _lastMonthIndex
                      ? () => _moveMonth(1)
                      : null,
                  icon: const Icon(Icons.chevron_right),
                ),
              ],
            ),
            Row(
              children: _weekDayNames
                  .map(
                    (day) => Expanded(
                      child: Center(
                        child: Text(
                          day,
                          style:
                              Theme.of(context).textTheme.bodySmall?.copyWith(
                                    color: colors.onSurfaceVariant,
                                  ),
                        ),
                      ),
                    ),
                  )
                  .toList(),
            ),
            const SizedBox(height: 4),
            SizedBox(
              height: 6 * 40,
              child: _buildDaysGrid(colors),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(
            _clampDate(DateTime.now(), _firstDate, _lastDate),
          ),
          child: Text('jalaliDatePicker.today'.tr()),
        ),
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text('jalaliDatePicker.cancel'.tr()),
        ),
        FilledButton(
          onPressed: _confirmDate,
          child: Text('jalaliDatePicker.select'.tr()),
        ),
      ],
    );
  }

  Widget _buildDaysGrid(ColorScheme colors) {
    final firstDay = Jalali(_visibleMonth.year, _visibleMonth.month);
    final gridStart = firstDay.toDateTime().subtract(
          Duration(days: firstDay.weekDay - 1),
        );

    return Column(
      children: List.generate(6, (row) {
        return Expanded(
          child: Row(
            children: List.generate(7, (column) {
              final dayIndex = row * 7 + column;
              final date = _dateOnly(
                gridStart.add(Duration(days: dayIndex)),
              );
              final jalaliDate = Jalali.fromDateTime(date);
              final isInMonth = jalaliDate.year == _visibleMonth.year &&
                  jalaliDate.month == _visibleMonth.month;
              final isEnabled = isInMonth &&
                  !date.isBefore(_firstDate) &&
                  !date.isAfter(_lastDate);
              final isSelected = date == _selectedDate;
              final today = _dateOnly(DateTime.now());
              final isToday = date == today;
              final background = isSelected ? colors.primary : null;
              final foreground = isSelected
                  ? colors.onPrimary
                  : !isEnabled || !isInMonth
                      ? colors.onSurface.withValues(alpha: 0.38)
                      : colors.onSurface;

              return Expanded(
                child: Center(
                  child: InkWell(
                    borderRadius: BorderRadius.circular(20),
                    onTap: isEnabled
                        ? () => setState(() {
                              _selectedDate = date;
                              _typedDate.clear();
                              _invalidTypedDate = false;
                            })
                        : null,
                    child: Container(
                      width: 36,
                      height: 36,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: background,
                        shape: BoxShape.circle,
                        border: isToday && !isSelected
                            ? Border.all(color: colors.primary)
                            : null,
                      ),
                      child: Text(
                        _toPersianDigits('${jalaliDate.day}'),
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                              color: foreground,
                              fontWeight: isSelected ? FontWeight.w600 : null,
                            ),
                      ),
                    ),
                  ),
                ),
              );
            }),
          ),
        );
      }),
    );
  }
}
