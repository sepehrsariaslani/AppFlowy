/// Keep the author's button label visible in preview; only clarify the fallback.
String databaseFormPrimaryActionLabel({
  required bool isEditing,
  required bool isPreview,
  required String authoredLabel,
  required String Function(String) localized,
}) {
  if (isEditing && !isPreview) return localized('databaseForm.saveForm');
  final customText = authoredLabel.trim();
  if (customText.isNotEmpty) return customText;
  return localized(
    isPreview ? 'databaseForm.checkPreviewAnswer' : 'databaseForm.submit',
  );
}
