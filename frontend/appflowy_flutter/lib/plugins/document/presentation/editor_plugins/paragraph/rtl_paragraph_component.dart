// Adapted from AppFlowy Editor paragraph_block_component.dart, commit 470c4e7.
// Retains the upstream block and selection behavior; corrects paragraph-local
// coordinates at the selection overlay boundary. See upstream license.
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:flutter/material.dart';

class RtlParagraphComponentBuilder extends ParagraphBlockComponentBuilder {
  RtlParagraphComponentBuilder({super.configuration, super.showPlaceholder});

  @override
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return RtlParagraphComponentWidget(
      node: node,
      key: node.key,
      configuration: configuration,
      showActions: showActions(node),
      showPlaceholder: showPlaceholder,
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
  BlockComponentValidate get validate => (node) => node.delta != null;
}

class RtlParagraphComponentWidget extends BlockComponentStatefulWidget {
  const RtlParagraphComponentWidget({
    super.key,
    required super.node,
    super.showActions,
    super.actionBuilder,
    super.actionTrailingBuilder,
    super.configuration = const BlockComponentConfiguration(),
    this.showPlaceholder,
  });

  final ShowPlaceholder? showPlaceholder;

  @override
  State<RtlParagraphComponentWidget> createState() =>
      _RtlParagraphComponentWidgetState();
}

class _RtlParagraphComponentWidgetState
    extends State<RtlParagraphComponentWidget>
    with
        SelectableMixin,
        DefaultSelectableMixin,
        BlockComponentConfigurable,
        BlockComponentBackgroundColorMixin,
        NestedBlockComponentStatefulWidgetMixin,
        BlockComponentTextDirectionMixin,
        BlockComponentAlignMixin {
  @override
  final forwardKey = GlobalKey(debugLabel: 'flowy_rich_text');

  @override
  GlobalKey<State<StatefulWidget>> get containerKey => widget.node.key;

  @override
  GlobalKey<State<StatefulWidget>> blockComponentKey = GlobalKey(
    debugLabel: ParagraphBlockKeys.type,
  );

  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  Node get node => widget.node;

  bool _showPlaceholder = false;

  // RenderParagraph caret coordinates are local to the text, while the
  // selection layer is local to the rich-text Stack. In RTL the text can
  // start at a nonzero x because the invisible placeholder is wider.
  Offset _paragraphOrigin() {
    final box = forwardKey.currentContext?.findRenderObject();
    if (box is! RenderBox || !box.hasSize || forwardKey.currentState == null) {
      return Offset.zero;
    }
    final offset = box.globalToLocal(forward.localToGlobal(Offset.zero));
    return offset.isFinite ? offset : Offset.zero;
  }

  @override
  Rect? getCursorRectInPosition(Position position, {bool shiftWithBaseOffset = false}) {
    if (forwardKey.currentState == null) return null;
    final rect = forward.getCursorRectInPosition(position);
    if (rect == null) return null;
    final origin = node.delta?.isEmpty == true ? Offset.zero : _paragraphOrigin();
    return rect.shift(origin + baseOffset(shiftWithBaseOffset: shiftWithBaseOffset));
  }

  @override
  List<Rect> getRectsInSelection(Selection selection, {bool shiftWithBaseOffset = false}) {
    if (forwardKey.currentState == null) return [];
    final offset = _paragraphOrigin() + baseOffset(shiftWithBaseOffset: shiftWithBaseOffset);
    return forward.getRectsInSelection(selection).map((rect) => rect.shift(offset)).toList(growable: false);
  }

  @override
  Offset localToGlobal(Offset offset, {bool shiftWithBaseOffset = false}) {
    if (forwardKey.currentState == null) return Offset.zero;
    return forward.localToGlobal(offset - _paragraphOrigin()) - baseOffset(shiftWithBaseOffset: shiftWithBaseOffset);
  }

  @override
  void initState() {
    super.initState();
    editorState.selectionNotifier.addListener(_onSelectionChange);
    _onSelectionChange();
  }

  @override
  void dispose() {
    editorState.selectionNotifier.removeListener(_onSelectionChange);
    super.dispose();
  }

  void _onSelectionChange() {
    final selection = editorState.selection;

    if (widget.showPlaceholder != null) {
      setState(() {
        _showPlaceholder = widget.showPlaceholder!(editorState, node);
      });
    } else {
      final showPlaceholder = selection != null &&
          (selection.isSingle && selection.start.path.equals(node.path));
      if (showPlaceholder != _showPlaceholder) {
        setState(() => _showPlaceholder = showPlaceholder);
      }
    }
  }

  @override
  Widget buildComponent(
    BuildContext context, {
    bool withBackgroundColor = true,
  }) {
    final textDirection = calculateTextDirection(
      layoutDirection: Directionality.maybeOf(context),
    );

    Widget child = Container(
      width: double.infinity,
      alignment: alignment,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        textDirection: textDirection,
        children: [
          AppFlowyRichText(
            key: forwardKey,
            delegate: this,
            node: widget.node,
            editorState: editorState,
            textAlign: alignment?.toTextAlign ?? textAlign,
            placeholderText: _showPlaceholder ? placeholderText : ' ',
            textSpanDecorator: (textSpan) => textSpan.updateTextStyle(
              textStyleWithTextSpan(
                textSpan: textSpan,
              ),
            ),
            placeholderTextSpanDecorator: (textSpan) =>
                textSpan.updateTextStyle(
              placeholderTextStyleWithTextSpan(textSpan: textSpan),
            ),
            textDirection: textDirection,
            cursorColor: editorState.editorStyle.cursorColor,
            selectionColor: editorState.editorStyle.selectionColor,
            cursorWidth: editorState.editorStyle.cursorWidth,
          ),
        ],
      ),
    );

    child = Container(
      color: withBackgroundColor ? backgroundColor : null,
      child: Padding(
        key: blockComponentKey,
        padding: padding,
        child: child,
      ),
    );

    child = BlockSelectionContainer(
      node: node,
      delegate: this,
      listenable: editorState.selectionNotifier,
      remoteSelection: editorState.remoteSelections,
      blockColor: editorState.editorStyle.selectionColor,
      supportTypes: const [
        BlockSelectionType.block,
      ],
      child: child,
    );

    if (widget.showActions && widget.actionBuilder != null) {
      child = BlockComponentActionWrapper(
        node: node,
        actionBuilder: widget.actionBuilder!,
        actionTrailingBuilder: widget.actionTrailingBuilder,
        child: child,
      );
    }

    return child;
  }
}
