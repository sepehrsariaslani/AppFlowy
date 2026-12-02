import 'dart:async';

import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/mobile_block_action_buttons.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flowy_infra_ui/flowy_infra_ui.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:universal_platform/universal_platform.dart';

import 'outline_headings.dart';

class OutlineBlockKeys {
  const OutlineBlockKeys._();

  static const String type = 'outline';
  static const String backgroundColor = blockComponentBackgroundColor;
  static const String depth = 'depth';
}

Node outlineBlockNode() {
  return Node(
    type: OutlineBlockKeys.type,
  );
}

enum _OutlineBlockStatus {
  noHeadings,
  noMatchHeadings,
  success;
}

final _availableBlockTypes = [
  HeadingBlockKeys.type,
  ToggleListBlockKeys.type,
];

class OutlineBlockComponentBuilder extends BlockComponentBuilder {
  OutlineBlockComponentBuilder({
    super.configuration,
  });

  @override
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return OutlineBlockWidget(
      key: node.key,
      node: node,
      configuration: configuration,
      showActions: showActions(node),
      actionBuilder: (context, state) => actionBuilder(
        blockComponentContext,
        state,
      ),
      actionTrailingBuilder: (context, state) => actionTrailingBuilder(
        blockComponentContext,
        state,
      ),
    );
  }

  @override
  BlockComponentValidate get validate => (node) => node.children.isEmpty;
}

class OutlineBlockWidget extends BlockComponentStatefulWidget {
  const OutlineBlockWidget({
    super.key,
    required super.node,
    super.showActions,
    super.actionBuilder,
    super.actionTrailingBuilder,
    super.configuration = const BlockComponentConfiguration(),
  });

  @override
  State<OutlineBlockWidget> createState() => _OutlineBlockWidgetState();
}

class _OutlineBlockWidgetState extends State<OutlineBlockWidget>
    with
        BlockComponentConfigurable,
        BlockComponentTextDirectionMixin,
        BlockComponentBackgroundColorMixin,
        DefaultSelectableMixin,
        SelectableMixin {
  // Change the value if the heading block type supports heading levels greater than '3'
  static const maxVisibleDepth = 6;

  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  Node get node => widget.node;

  @override
  late EditorState editorState = context.read<EditorState>();
  late Stream<EditorTransactionValue> stream = editorState.transactionStream;

  @override
  GlobalKey<State<StatefulWidget>> blockComponentKey = GlobalKey(
    debugLabel: OutlineBlockKeys.type,
  );

  @override
  GlobalKey<State<StatefulWidget>> get containerKey => widget.node.key;

  @override
  GlobalKey<State<StatefulWidget>> get forwardKey => widget.node.key;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder(
      stream: stream,
      builder: (context, snapshot) {
        Widget child = _buildOutlineBlock();

        child = BlockSelectionContainer(
          node: node,
          delegate: this,
          listenable: editorState.selectionNotifier,
          remoteSelection: editorState.remoteSelections,
          blockColor: editorState.editorStyle.selectionColor,
          selectionAboveBlock: true,
          supportTypes: const [
            BlockSelectionType.block,
          ],
          child: child,
        );

        if (UniversalPlatform.isDesktopOrWeb) {
          if (widget.showActions && widget.actionBuilder != null) {
            child = BlockComponentActionWrapper(
              node: widget.node,
              actionBuilder: widget.actionBuilder!,
              actionTrailingBuilder: widget.actionTrailingBuilder,
              child: child,
            );
          }
        } else {
          child = Padding(
            padding: padding,
            child: MobileBlockActionButtons(
              node: node,
              editorState: editorState,
              child: child,
            ),
          );
        }

        return child;
      },
    );
  }

  Widget _buildOutlineBlock() {
    final textDirection = calculateTextDirection(
      layoutDirection: Directionality.maybeOf(context),
    );
    final (status, headings) = getHeadingNodes();

    Widget child;

    switch (status) {
      case _OutlineBlockStatus.noHeadings:
        child = Align(
          alignment: AlignmentDirectional.centerStart,
          child: Text(
            LocaleKeys.document_plugins_outline_addHeadingToCreateOutline.tr(),
            style: configuration.placeholderTextStyle(node),
          ),
        );
      case _OutlineBlockStatus.noMatchHeadings:
        child = Align(
          alignment: AlignmentDirectional.centerStart,
          child: Text(
            LocaleKeys.document_plugins_outline_noMatchHeadings.tr(),
            style: configuration.placeholderTextStyle(node),
          ),
        );
      case _OutlineBlockStatus.success:
        final children = headings
            .map(
              (e) => Container(
                padding: const EdgeInsets.only(
                  bottom: 4.0,
                ),
                width: double.infinity,
                child: OutlineItemWidget(
                  node: e,
                  textDirection: textDirection,
                ),
              ),
            )
            .toList();
        child = Padding(
          padding: const EdgeInsetsDirectional.only(start: 15.0),
          child: Column(
            children: children,
          ),
        );
    }

    return Container(
      key: blockComponentKey,
      constraints: const BoxConstraints(
        minHeight: 40.0,
      ),
      padding: UniversalPlatform.isMobile ? EdgeInsets.zero : padding,
      child: Container(
        padding: const EdgeInsets.symmetric(
          vertical: 2.0,
          horizontal: 5.0,
        ),
        decoration: BoxDecoration(
          borderRadius: const BorderRadius.all(Radius.circular(8.0)),
          color: backgroundColor,
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          textDirection: textDirection,
          children: [
            Text(
              LocaleKeys.document_outlineBlock_placeholder.tr(),
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const VSpace(8.0),
            child,
          ],
        ),
      ),
    );
  }

  (_OutlineBlockStatus, Iterable<Node>) getHeadingNodes() {
    final level = node.attributes[OutlineBlockKeys.depth] ?? maxVisibleDepth;
    final result = collectOutlineHeadings(
      editorState.document,
      level is num ? level : maxVisibleDepth,
    );
    if (!result.hasHeadings) {
      return (_OutlineBlockStatus.noHeadings, []);
    }
    if (result.visible.isEmpty) {
      return (_OutlineBlockStatus.noMatchHeadings, []);
    }
    return (_OutlineBlockStatus.success, result.visible);
  }
}

class OutlineItemWidget extends StatelessWidget {
  OutlineItemWidget({
    super.key,
    required this.node,
    required this.textDirection,
  }) {
    assert(_availableBlockTypes.contains(node.type));
  }

  final Node node;
  final TextDirection textDirection;

  @override
  Widget build(BuildContext context) {
    return FlowyButton(
      onTap: () => scrollToBlock(context),
      text: Row(
        textDirection: textDirection,
        children: [
          HSpace(node.leftIndent),
          Flexible(
            child: buildOutlineItemWidget(context),
          ),
        ],
      ),
    );
  }

  void scrollToBlock(BuildContext context) {
    unawaited(_scrollToBlock(context));
  }

  Future<void> _scrollToBlock(BuildContext context) async {
    final editorState = context.read<EditorState>();
    final path = node.path;
    if (editorState.isDisposed || path.isEmpty ||
        editorState.getNodeAtPath(path)?.id != node.id) {
      return;
    }

    // The outline also lists headings inside toggles. Reveal every collapsed
    // ancestor first so the destination can actually be brought into view.
    final collapsedAncestors = <Node>[];
    for (var depth = 1; depth < path.length; depth++) {
      final ancestor = editorState.getNodeAtPath(path.sublist(0, depth));
      if (ancestor?.type == ToggleListBlockKeys.type &&
          ancestor?.attributes[ToggleListBlockKeys.collapsed] == true) {
        collapsedAncestors.add(ancestor!);
      }
    }
    if (collapsedAncestors.isNotEmpty) {
      // A read-only editor cannot reveal hidden children without changing the
      // stored toggle state. Avoid moving the caret to an invisible heading.
      if (!editorState.editable) return;
      final transaction = editorState.transaction;
      for (final ancestor in collapsedAncestors) {
        transaction.updateNode(
          ancestor,
          {ToggleListBlockKeys.collapsed: false},
        );
      }
      await editorState.apply(transaction);
    }

    if (!context.mounted || editorState.isDisposed ||
        editorState.getNodeAtPath(path)?.id != node.id) {
      return;
    }
    await WidgetsBinding.instance.endOfFrame;
    if (!context.mounted || editorState.isDisposed) return;

    final targetNode = editorState.getNodeAtPath(path);
    if (targetNode == null || targetNode.id != node.id) return;
    final targetContext = targetNode.key.currentContext;
    if (targetContext != null) {
      await Scrollable.ensureVisible(
        targetContext,
        alignment: 0.5,
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOut,
      );
    } else {
      context.read<EditorScrollController>().itemScrollController.jumpTo(
            index: path.first,
            alignment: 0.5,
          );
    }

    if (!context.mounted || editorState.isDisposed ||
        editorState.getNodeAtPath(path)?.id != node.id) {
      return;
    }

    editorState.selection = Selection.collapsed(
      Position(path: path, offset: targetNode.delta?.length ?? 0),
    );
  }

  Widget buildOutlineItemWidget(BuildContext context) {
    final editorState = context.read<EditorState>();
    final textStyle = editorState.editorStyle.textStyleConfiguration;
    final style = textStyle.href.combine(textStyle.text);

    final textInserted = node.delta?.whereType<TextInsert>();
    if (textInserted == null) {
      return const SizedBox.shrink();
    }

    final children = <InlineSpan>[];

    var i = 0;
    for (final e in textInserted) {
      final mentionAttribute = e.attributes?[MentionBlockKeys.mention];
      final mention =
          mentionAttribute is Map<String, dynamic> ? mentionAttribute : null;
      final text = e.text;
      if (mention != null) {
        final type = mention[MentionBlockKeys.type];
        children.add(
          WidgetSpan(
            alignment: PlaceholderAlignment.middle,
            child: MentionBlock(
              key: ValueKey(type),
              node: node,
              index: i,
              mention: mention,
              textStyle: style,
            ),
          ),
        );
      } else {
        children.add(
          TextSpan(
            text: text,
            style: style,
          ),
        );
      }

      i += text.length;
    }

    return IgnorePointer(
      child: Text.rich(
        TextSpan(
          children: children,
          style: style,
        ),
      ),
    );
  }
}

extension on Node {
  double get leftIndent {
    assert(_availableBlockTypes.contains(type));

    if (!_availableBlockTypes.contains(type)) {
      return 0.0;
    }

    final level = attributes[HeadingBlockKeys.level] ??
        attributes[ToggleListBlockKeys.level];
    if (level != null) {
      final indent = (level - 1) * 15.0;
      return indent;
    }

    return 0.0;
  }
}
