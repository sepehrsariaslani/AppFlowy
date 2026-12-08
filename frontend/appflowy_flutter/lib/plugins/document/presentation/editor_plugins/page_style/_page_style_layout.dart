import 'package:appflowy/generated/flowy_svgs.g.dart';
import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/mobile/application/page_style/document_page_style_bloc.dart';
import 'package:appflowy/mobile/presentation/bottom_sheet/show_mobile_bottom_sheet.dart';
import 'package:appflowy/mobile/presentation/setting/font/font_picker_screen.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/page_style/_page_style_util.dart';
import 'package:appflowy/shared/feedback_gesture_detector.dart';
import 'package:appflowy/util/font_family_extension.dart';
import 'package:appflowy/workspace/application/settings/appearance/base_appearance.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra/theme_extension.dart';
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

const kPageStyleLayoutHeight = 52.0;

class PageStyleLayout extends StatelessWidget {
  const PageStyleLayout({
    super.key,
    this.enabled = true,
  });

  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<DocumentPageStyleBloc, DocumentPageStyleState>(
      builder: (context, state) {
        return Column(
          children: [
            PageStyleOptionGroups(
              first: _OptionGroup<PageStyleFontLayout>(
                label: 'notionUi.pageStyleFontSize'.tr(),
                options: const [
                  PageStyleFontLayout.small,
                  PageStyleFontLayout.normal,
                  PageStyleFontLayout.large,
                ],
                selectedOption: state.fontLayout,
                enabled: enabled,
                onTap: (option) => context
                    .read<DocumentPageStyleBloc>()
                    .add(DocumentPageStyleEvent.updateFont(option)),
              ),
              second: _OptionGroup<PageStyleLineHeightLayout>(
                label: 'notionUi.pageStyleLineSpacing'.tr(),
                options: const [
                  PageStyleLineHeightLayout.small,
                  PageStyleLineHeightLayout.normal,
                  PageStyleLineHeightLayout.large,
                ],
                selectedOption: state.lineHeightLayout,
                enabled: enabled,
                onTap: (option) => context
                    .read<DocumentPageStyleBloc>()
                    .add(DocumentPageStyleEvent.updateLineHeight(option)),
              ),
            ),
            const VSpace(12.0),
            _FontButton(enabled: enabled),
          ],
        );
      },
    );
  }
}

/// Keep each of the six segment targets at least 44 logical pixels
/// wide when the sheet is narrow or text is enlarged.
class PageStyleOptionGroups extends StatelessWidget {
  const PageStyleOptionGroups({
    super.key,
    required this.first,
    required this.second,
  });

  final Widget first;
  final Widget second;

  @override
  Widget build(BuildContext context) {
    final textScale = MediaQuery.textScalerOf(context).scale(14) / 14;
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth < 320 || textScale > 1.3) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [first, const SizedBox(height: 12), second],
          );
        }
        return Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: first),
            const SizedBox(width: 14),
            Expanded(child: second),
          ],
        );
      },
    );
  }
}

class _OptionGroup<T> extends StatelessWidget {
  const _OptionGroup({
    required this.label,
    required this.options,
    required this.selectedOption,
    required this.onTap,
    required this.enabled,
  });

  final String label;
  final List<T> options;
  final T selectedOption;
  final void Function(T option) onTap;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: Theme.of(context).textTheme.labelSmall?.copyWith(
                color: colors.onSurfaceVariant,
              ),
        ),
        const SizedBox(height: 4),
        Material(
          color: context.pageStyleBackgroundColor,
          borderRadius: BorderRadius.circular(8),
          child: Row(
            children: [
              for (var index = 0; index < options.length; index++)
                _buildOptionButton(
                  context,
                  _buildSvg(options[index]),
                  [
                    'notionUi.pageStyleSmall',
                    'notionUi.pageStyleNormal',
                    'notionUi.pageStyleLarge',
                  ][index].tr(),
                  selectedOption == options[index],
                  enabled,
                  () => onTap(options[index]),
                ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildOptionButton(BuildContext context, Widget child, String size,
      bool selected, bool enabled, VoidCallback onTap,) {
    final colors = Theme.of(context).colorScheme;
    final tooltip = '$label: $size';
    return Expanded(
      child: Tooltip(
        message: tooltip,
        child: Semantics(
          button: true,
          selected: selected,
          enabled: enabled,
          label: tooltip,
          child: InkWell(
            borderRadius: BorderRadius.circular(8),
            onTap: enabled
                ? () {
                    HapticFeedbackType.medium.call();
                    onTap();
                  }
                : null,
            child: AnimatedContainer(
              height: kPageStyleLayoutHeight,
              duration: MediaQuery.disableAnimationsOf(context)
                  ? Duration.zero
                  : Durations.medium1,
              decoration: BoxDecoration(
                color: selected ? colors.secondaryContainer : null,
                border: Border.all(
                  color: selected ? colors.primary : Colors.transparent,
                ),
                borderRadius: BorderRadius.circular(8),
              ),
              alignment: Alignment.center,
              child: IconTheme.merge(
                data: IconThemeData(
                  color: selected
                      ? colors.onSecondaryContainer
                      : colors.onSurfaceVariant,
                ),
                child: child,
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSvg(dynamic option) {
    if (option is PageStyleFontLayout) {
      return switch (option) {
        PageStyleFontLayout.small =>
          const FlowySvg(FlowySvgs.m_font_size_small_s),
        PageStyleFontLayout.normal =>
          const FlowySvg(FlowySvgs.m_font_size_normal_s),
        PageStyleFontLayout.large =>
          const FlowySvg(FlowySvgs.m_font_size_large_s),
      };
    } else if (option is PageStyleLineHeightLayout) {
      return switch (option) {
        PageStyleLineHeightLayout.small =>
          const FlowySvg(FlowySvgs.m_layout_small_s),
        PageStyleLineHeightLayout.normal =>
          const FlowySvg(FlowySvgs.m_layout_normal_s),
        PageStyleLineHeightLayout.large =>
          const FlowySvg(FlowySvgs.m_layout_large_s),
      };
    }
    throw ArgumentError('Invalid option type');
  }
}

class _FontButton extends StatelessWidget {
  const _FontButton({required this.enabled});

  final bool enabled;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<DocumentPageStyleBloc, DocumentPageStyleState>(
      builder: (context, state) {
        final fontFamilyDisplayName =
            (state.fontFamily ?? defaultFontFamily).fontFamilyDisplayName;
        return Semantics(
          button: true,
          enabled: enabled,
          child: InkWell(
            borderRadius: BorderRadius.circular(8),
            onTap: enabled ? () => _showFontSelector(context) : null,
            child: Container(
              constraints:
                  const BoxConstraints(minHeight: kPageStyleLayoutHeight),
              decoration: BoxDecoration(
                color: context.pageStyleBackgroundColor,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                children: [
                  const HSpace(16.0),
                  FlowyText(LocaleKeys.titleBar_font.tr()),
                  const HSpace(8.0),
                  Expanded(
                    child: Text(
                      fontFamilyDisplayName,
                      textAlign: TextAlign.end,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: context.pageStyleTextColor),
                    ),
                  ),
                  const HSpace(6.0),
                  Icon(
                    Directionality.of(context) == TextDirection.rtl
                        ? Icons.chevron_left
                        : Icons.chevron_right,
                    size: 18,
                    color: context.pageStyleTextColor,
                  ),
                  const HSpace(12.0),
                ],
              ),
            ),
          ),
        );
      },
    );
  }

  void _showFontSelector(BuildContext context) {
    final pageStyleBloc = context.read<DocumentPageStyleBloc>();
    // Keep the style sheet mounted; closing the font picker returns to it.
    showMobileBottomSheet(
      context,
      showDragHandle: true,
      showDivider: false,
      showDoneButton: true,
      showHeader: true,
      title: LocaleKeys.titleBar_font.tr(),
      backgroundColor: AFThemeExtension.of(context).background,
      enableDraggableScrollable: true,
      minChildSize: 0.6,
      initialChildSize: 0.61,
      scrollableWidgetBuilder: (_, controller) {
        return BlocProvider.value(
          value: pageStyleBloc,
          child: BlocBuilder<DocumentPageStyleBloc, DocumentPageStyleState>(
            builder: (context, state) {
              return Expanded(
                child: Scrollbar(
                  controller: controller,
                  child: FontSelector(
                    scrollController: controller,
                    selectedFontFamilyName:
                        state.fontFamily ?? defaultFontFamily,
                    onFontFamilySelected: (fontFamilyName) {
                      pageStyleBloc.add(
                        DocumentPageStyleEvent.updateFontFamily(
                          fontFamilyName,
                        ),
                      );
                    },
                  ),
                ),
              );
            },
          ),
        );
      },
      builder: (_) => const SizedBox.shrink(),
    );
  }
}
