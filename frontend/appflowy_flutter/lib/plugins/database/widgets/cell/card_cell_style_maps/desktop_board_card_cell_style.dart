import 'package:flutter/material.dart';

import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';

import '../card_cell_builder.dart';
import '../card_cell_skeleton/checkbox_card_cell.dart';
import '../card_cell_skeleton/checklist_card_cell.dart';
import '../card_cell_skeleton/date_card_cell.dart';
import '../card_cell_skeleton/media_card_cell.dart';
import '../card_cell_skeleton/number_card_cell.dart';
import '../card_cell_skeleton/relation_card_cell.dart';
import '../card_cell_skeleton/select_option_card_cell.dart';
import '../card_cell_skeleton/summary_card_cell.dart';
import '../card_cell_skeleton/text_card_cell.dart';
import '../card_cell_skeleton/time_card_cell.dart';
import '../card_cell_skeleton/timestamp_card_cell.dart';
import '../card_cell_skeleton/translate_card_cell.dart';
import '../card_cell_skeleton/url_card_cell.dart';

CardCellStyleMap desktopBoardCardCellStyleMap(BuildContext context, {bool feed = false, bool showPageIcon = true}) {
  final EdgeInsetsGeometry padding = feed ? EdgeInsets.zero : const EdgeInsets.all(4);
  final TextStyle textStyle = Theme.of(context).textTheme.bodyMedium!.copyWith(
        fontSize: feed ? 13 : 11,
        overflow: TextOverflow.ellipsis,
      );

  return {
    FieldType.Checkbox: CheckboxCardCellStyle(
      padding: padding,
      iconSize: const Size.square(16),
      showFieldName: !feed,
      textStyle: textStyle,
    ),
    FieldType.Checklist: ChecklistCardCellStyle(
      padding: padding,
      textStyle: textStyle.copyWith(color: Theme.of(context).hintColor),
    ),
    FieldType.CreatedTime: TimestampCardCellStyle(
      padding: padding,
      textStyle: textStyle,
    ),
    FieldType.DateTime: DateCardCellStyle(
      padding: padding,
      textStyle: textStyle,
    ),
    FieldType.LastEditedTime: TimestampCardCellStyle(
      padding: padding,
      textStyle: textStyle,
    ),
    FieldType.MultiSelect: SelectOptionCardCellStyle(
      padding: padding,
      tagFontSize: feed ? 12 : 11,
      wrap: true,
      tagPadding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
    ),
    FieldType.Number: NumberCardCellStyle(
      padding: padding,
      textStyle: textStyle,
    ),
    FieldType.RichText: TextCardCellStyle(
      padding: padding,
      showPageIcon: showPageIcon,
      textStyle: textStyle,
      maxLines: 2,
      titleTextStyle: Theme.of(context).textTheme.bodyMedium!.copyWith(
            fontSize: feed ? 20 : null,
            fontWeight: feed ? FontWeight.w600 : null,
            height: feed ? 1.4 : null,
            overflow: TextOverflow.ellipsis,
          ),
    ),
    FieldType.SingleSelect: SelectOptionCardCellStyle(
      padding: padding,
      tagFontSize: feed ? 12 : 11,
      wrap: true,
      tagPadding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
    ),
    FieldType.URL: URLCardCellStyle(
      padding: padding,
      textStyle: textStyle.copyWith(
        color: Theme.of(context).colorScheme.primary,
        decoration: TextDecoration.underline,
      ),
    ),
    FieldType.Relation: RelationCardCellStyle(
      padding: padding,
      wrap: true,
      textStyle: textStyle,
    ),
    FieldType.Summary: SummaryCardCellStyle(
      padding: padding,
      textStyle: textStyle,
    ),
    FieldType.Time: TimeCardCellStyle(
      padding: padding,
      textStyle: textStyle,
    ),
    FieldType.Translate: TranslateCardCellStyle(
      padding: padding,
      textStyle: textStyle,
    ),
    FieldType.Media: MediaCardCellStyle(
      padding: padding,
      textStyle: textStyle,
    ),
  };
}
