import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/base/selectable_svg_widget.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart';

import '../../video/video_block_component.dart';
import 'slash_menu_item_builder.dart';

final videoSlashMenuItem = SelectionMenuItem.node(
  getName: () => 'notionUi.videoBlock'.tr(),
  keywords: ['video', 'movie', 'mp4', 'ویدئو', 'فیلم'],
  nodeBuilder: (_, __) => notionVideoNode(),
  replace: (_, node) => node.delta?.isEmpty ?? false,
  nameBuilder: slashMenuItemNameBuilder,
  iconBuilder: (_, selected, style) => SelectableSvgWidget(
    data: FlowySvgs.slash_menu_icon_file_s,
    isSelected: selected,
    style: style,
  ),
);
