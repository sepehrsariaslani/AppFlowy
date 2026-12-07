import 'package:appflowy/plugins/document/presentation/editor_plugins/columns/simple_columns_block_constant.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/plugins.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:collection/collection.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:universal_platform/universal_platform.dart';

import 'column_resize_logic.dart';

// if the children is not provided, it will create two columns by default.
// if the columnCount is provided, it will create the specified number of columns.
Node simpleColumnsNode({
  List<Node>? children,
  int? columnCount,
  double? ratio,
}) {
  columnCount ??= 2;
  children ??= List.generate(
    columnCount,
    (index) => simpleColumnNode(
      ratio: ratio,
      children: [paragraphNode()],
    ),
  );

  // check the type of children
  for (final child in children) {
    if (child.type != SimpleColumnBlockKeys.type) {
      Log.error('the type of children must be column, but got ${child.type}');
    }
  }

  return Node(
    type: SimpleColumnsBlockKeys.type,
    children: children,
  );
}

class SimpleColumnsBlockKeys {
  const SimpleColumnsBlockKeys._();

  static const String type = 'simple_columns';
}

class SimpleColumnsBlockComponentBuilder extends BlockComponentBuilder {
  SimpleColumnsBlockComponentBuilder({super.configuration});

  @override
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return ColumnsBlockComponent(
      key: node.key,
      node: node,
      showActions: showActions(node),
      configuration: configuration,
      actionBuilder: (_, state) => actionBuilder(blockComponentContext, state),
    );
  }

  @override
  BlockComponentValidate get validate => (node) => node.children.isNotEmpty;
}

class ColumnsBlockComponent extends BlockComponentStatefulWidget {
  const ColumnsBlockComponent({
    super.key,
    required super.node,
    super.showActions,
    super.actionBuilder,
    super.actionTrailingBuilder,
    super.configuration = const BlockComponentConfiguration(),
  });

  @override
  State<ColumnsBlockComponent> createState() => ColumnsBlockComponentState();
}

class ColumnsBlockComponentState extends State<ColumnsBlockComponent>
    with SelectableMixin, BlockComponentConfigurable {
  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  Node get node => widget.node;

  RenderBox? get _renderBox => context.findRenderObject() as RenderBox?;

  final columnsKey = GlobalKey();

  late final EditorState editorState = context.read<EditorState>();

  final ScrollController scrollController = ScrollController();

  final ValueNotifier<double?> heightValueNotifier = ValueNotifier(null);

  Map<String, double>? _previewRatios;

  void _setPreview(Map<String, double>? ratios) {
    if (mounted) setState(() => _previewRatios = ratios);
  }

  @override
  void dispose() {
    scrollController.dispose();
    heightValueNotifier.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    Widget child = LayoutBuilder(
      builder: (context, constraints) {
        final gapWidth = UniversalPlatform.isMobile
            ? 0.0 : 8.0 * (node.children.length - 1).clamp(0, node.children.length);
        final width = (constraints.maxWidth - gapWidth)
            .clamp(0.0, double.infinity).toDouble();
        return Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: _buildChildren(width),
        );
      },
    );

    child = Align(
      alignment: AlignmentDirectional.topStart,
      child: child,
    );

    child = Padding(
      key: columnsKey,
      padding: padding,
      child: child,
    );

    if (SimpleColumnsBlockConstants.enableDebugBorder) {
      child = DecoratedBox(
        decoration: BoxDecoration(
          border: Border.all(
            color: Colors.red,
            width: 3.0,
          ),
        ),
        child: child,
      );
    }

    // the columns block does not support the block actions and selection
    // because the columns block is a layout wrapper, it does not have a content
    return NotificationListener<SizeChangedLayoutNotification>(
      onNotification: (v) => updateHeightValueNotifier(v),
      child: SizeChangedLayoutNotifier(child: child),
    );
  }

  List<Widget> _buildChildren(double availableWidth) {
    final length = node.children.length;
    final children = <Widget>[];
    final ratios = normalizedColumnRatios(node.children.map(
      (child) => child.attributes[SimpleColumnBlockKeys.ratio],
    ),);
    final preview = _previewRatios;
    final hasPreview = preview != null &&
        preview.length == length &&
        node.children.every((child) => preview.containsKey(child.id));
    for (var i = 0; i < length; i++) {
      final childNode = node.children[i];
      final ratio = hasPreview ? preview[childNode.id]! : ratios[i];

      Widget child = editorState.renderer.build(context, childNode);

      child = Expanded(
        key: ValueKey(childNode.id),
        flex: (ratio * 10000).round().clamp(1, 10000).toInt(),
        child: child,
      );

      children.add(child);

      if (i != length - 1) {
        children.add(
          ValueListenableBuilder(
            valueListenable: heightValueNotifier,
            builder: (context, height, child) {
              return SimpleColumnBlockWidthResizer(
                key: ValueKey('resize-${childNode.id}'),
                columnNode: childNode,
                editorState: editorState,
                availableWidth: availableWidth,
                onPreview: _setPreview,
                height: height,
              );
            },
          ),
        );
      }
    }
    return children;
  }

  bool updateHeightValueNotifier(SizeChangedLayoutNotification notification) {
    if (!mounted) return true;
    final height = _renderBox?.size.height;
    if (heightValueNotifier.value == height) return true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) heightValueNotifier.value = height;
    });
    return true;
  }

  @override
  Position start() => Position(path: widget.node.path);

  @override
  Position end() => Position(path: widget.node.path, offset: 1);

  @override
  Position getPositionInOffset(Offset start) => end();

  @override
  bool get shouldCursorBlink => false;

  @override
  CursorStyle get cursorStyle => CursorStyle.cover;

  @override
  Rect getBlockRect({
    bool shiftWithBaseOffset = false,
  }) {
    return getRectsInSelection(Selection.invalid()).first;
  }

  @override
  Rect? getCursorRectInPosition(
    Position position, {
    bool shiftWithBaseOffset = false,
  }) {
    final rects = getRectsInSelection(
      Selection.collapsed(position),
      shiftWithBaseOffset: shiftWithBaseOffset,
    );
    return rects.firstOrNull;
  }

  @override
  List<Rect> getRectsInSelection(
    Selection selection, {
    bool shiftWithBaseOffset = false,
  }) {
    if (_renderBox == null) {
      return [];
    }
    final parentBox = context.findRenderObject();
    final renderBox = columnsKey.currentContext?.findRenderObject();
    if (parentBox is RenderBox && renderBox is RenderBox) {
      return [
        renderBox.localToGlobal(Offset.zero, ancestor: parentBox) &
            renderBox.size,
      ];
    }
    return [Offset.zero & _renderBox!.size];
  }

  @override
  Selection getSelectionInRange(Offset start, Offset end) =>
      Selection.single(path: widget.node.path, startOffset: 0, endOffset: 1);

  @override
  Offset localToGlobal(Offset offset, {bool shiftWithBaseOffset = false}) =>
      _renderBox!.localToGlobal(offset);
}
