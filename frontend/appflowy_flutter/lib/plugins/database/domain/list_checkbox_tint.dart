/// Reads the Web List tint marker only for the selected color field.
bool listColorMatchesUnchecked({
  required Object? colorFieldId,
  required Object? uncheckedForFieldId,
}) =>
    colorFieldId is String &&
    colorFieldId.isNotEmpty &&
    colorFieldId == uncheckedForFieldId;

enum ListCheckboxTint { checked, unchecked }

/// A missing cell value cannot be distinguished from pending data here.
ListCheckboxTint? listCheckboxTint({
  required bool? checked,
  required bool matchUnchecked,
}) {
  if (checked == null || checked == matchUnchecked) return null;
  return checked ? ListCheckboxTint.checked : ListCheckboxTint.unchecked;
}
