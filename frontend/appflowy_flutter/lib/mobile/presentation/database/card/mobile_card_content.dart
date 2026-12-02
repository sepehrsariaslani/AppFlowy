import 'package:flutter/material.dart';

import 'package:appflowy/plugins/database/widgets/card/card.dart';
import 'package:appflowy/plugins/database/widgets/card/card_bloc.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_builder.dart';
import 'package:appflowy/plugins/database/widgets/cell/card_cell_style_maps/mobile_board_card_cell_style.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/user_profile.pb.dart';

class MobileCardContent extends StatelessWidget {
  const MobileCardContent({
    super.key,
    required this.rowMeta,
    required this.cellBuilder,
    required this.cells,
    required this.styleConfiguration,
    required this.userProfile,
    this.showCover = true,
    this.compactDocumentPreview = false,
    this.documentPreview,
  });

  final RowMetaPB rowMeta;
  final CardCellBuilder cellBuilder;
  final List<CellMeta> cells;
  final RowCardStyleConfiguration styleConfiguration;
  final UserProfilePB? userProfile;
  final bool showCover;
  final bool compactDocumentPreview;
  final Widget? documentPreview;

  @override
  Widget build(BuildContext context) {
    Widget buildCell(CellMeta cellMeta) => cellBuilder.build(
          cellContext: cellMeta.cellContext(),
          styleMap: mobileBoardCardCellStyleMap(context),
          hasNotes: !rowMeta.isDocumentEmpty,
        );
    final titleCells = compactDocumentPreview
        ? cells.take(1).map(buildCell)
        : cells.map(buildCell);
    final propertyCells = compactDocumentPreview
        ? cells.skip(1).map(buildCell)
        : const <Widget>[];

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (!compactDocumentPreview && documentPreview != null)
          documentPreview!
        else if (!compactDocumentPreview &&
            showCover &&
            rowMeta.cover.data.isNotEmpty) ...[
          CardCover(cover: rowMeta.cover, userProfile: userProfile),
        ],
        if (compactDocumentPreview &&
            showCover &&
            rowMeta.cover.data.isNotEmpty)
          CardCover(
            cover: rowMeta.cover,
            userProfile: userProfile,
            isCompact: true,
          ),
        Padding(
          padding: styleConfiguration.cardPadding,
          child: Column(
            children: [
              ...titleCells,
              if (compactDocumentPreview && documentPreview != null)
                documentPreview!,
              ...propertyCells,
            ],
          ),
        ),
      ],
    );
  }
}
