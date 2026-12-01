/// Creates a calendar cell by civil date so crossing a DST boundary cannot
/// repeat or skip a day due to a 23-hour or 25-hour local day.
DateTime calendarGridCellDate(DateTime gridStart, int dayOffset) =>
    DateTime(gridStart.year, gridStart.month, gridStart.day + dayOffset);
