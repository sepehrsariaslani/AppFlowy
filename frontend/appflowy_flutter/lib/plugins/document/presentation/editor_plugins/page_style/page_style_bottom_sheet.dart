import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/page_style/_page_style_cover_image.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/page_style/_page_style_icon.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/page_style/_page_style_layout.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/page_style/_page_style_util.dart';
import 'package:appflowy/shared/icon_emoji_picker/tab.dart';
import 'package:appflowy/workspace/presentation/widgets/more_view_actions/widgets/full_width_action.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

class PageStyleBottomSheet extends StatelessWidget {
  const PageStyleBottomSheet({
    super.key,
    required this.view,
    required this.tabs,
  });

  final ViewPB view;
  final List<PickerTabType> tabs;

  @override
  Widget build(BuildContext context) {
    final access = context.watch<PageAccessLevelBloc>().state;
    final canEdit = !access.isLoadingLockStatus && access.isEditable;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16.0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // cover image
          FlowyText(
            LocaleKeys.pageStyle_coverImage.tr(),
            color: context.pageStyleTextColor,
            fontSize: 14.0,
          ),
          const VSpace(8.0),
          PageStyleCoverImage(documentId: view.id, enabled: canEdit),
          const VSpace(20.0),
          // layout: font size, line height and font family.
          FlowyText(
            LocaleKeys.pageStyle_layout.tr(),
            color: context.pageStyleTextColor,
            fontSize: 14.0,
          ),
          const VSpace(8.0),
          PageStyleLayout(enabled: canEdit),
          const VSpace(12.0),
          FullWidthAction(viewId: view.id, compact: false),
          const VSpace(20.0),
          // icon
          FlowyText(
            LocaleKeys.pageStyle_pageIcon.tr(),
            color: context.pageStyleTextColor,
            fontSize: 14.0,
          ),
          const VSpace(8.0),
          PageStyleIcon(
            view: view,
            tabs: tabs,
            enabled: canEdit,
          ),
        ],
      ),
    );
  }
}
