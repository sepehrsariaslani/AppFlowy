import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

/// Loads another page from this Feed's current row scope.
class FeedLoadMoreButton extends StatelessWidget {
  const FeedLoadMoreButton({
    super.key,
    required this.remainingRows,
    required this.onPressed,
  });

  final int remainingRows;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final count = context.locale.languageCode == 'fa'
        ? NumberFormat('0', 'fa').format(remainingRows)
        : remainingRows.toString();
    final title = 'databaseGallery.loadMore'.tr(context: context);

    return TextButton(
      onPressed: onPressed,
      child: Text('$title ($count)', textAlign: TextAlign.center),
    );
  }
}
