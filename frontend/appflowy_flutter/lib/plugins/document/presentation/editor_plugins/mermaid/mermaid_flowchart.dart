import 'dart:math' as math;

import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:flutter/material.dart';

/// A deliberately small, local Mermaid flowchart reader.
///
/// It supports `graph`/`flowchart` with TD, TB, BT, LR, and RL direction,
/// simple node declarations, common edge styles/markers, and `|label|` edge
/// labels. Unsupported Mermaid statements are rejected so the editor can keep
/// the source visible instead of showing an incomplete or misleading diagram.
class MermaidFlowchart {
  const MermaidFlowchart({
    required this.direction,
    required this.nodes,
    required this.edges,
  });

  final MermaidFlowDirection direction;
  final List<MermaidFlowNode> nodes;
  final List<MermaidFlowEdge> edges;

  String get accessibilityDescription {
    final labels = nodes.map((node) => node.label).join(', ');
    final connections = edges.map((edge) {
      final from = _labelFor(edge.from);
      final to = _labelFor(edge.to);
      final label = edge.label?.trim();
      return label == null || label.isEmpty
          ? '$from to $to'
          : '$from to $to: $label';
    }).join('; ');
    return connections.isEmpty ? labels : '$labels. $connections';
  }

  String _labelFor(String id) =>
      nodes.firstWhere((node) => node.id == id).label;

  static MermaidFlowchart? parse(String source) {
    if (source.length > 50000) return null;
    final nodesById = <String, MermaidFlowNode>{};
    final edges = <MermaidFlowEdge>[];
    MermaidFlowDirection? direction;
    final edgeSeparator = RegExp(
      r'\s*(-->|---|==>|-.->|--x|--o)(?:\|([^|]*)\|)?\s*',
    );

    void rememberNode(MermaidFlowNode node) {
      final previous = nodesById[node.id];
      if (previous == null || node.hasExplicitShape) {
        nodesById[node.id] = node;
      }
    }

    for (final rawLine in source.split('\n')) {
      // Mermaid directives can change rendering semantics. Until they are
      // parsed and applied, preserve the complete source instead of silently
      // dropping the directive as if it were an ordinary comment.
      if (RegExp(r'%%\s*\{').hasMatch(rawLine)) return null;
      final commentStart = rawLine.indexOf('%%');
      final line =
          (commentStart < 0 ? rawLine : rawLine.substring(0, commentStart))
              .trim();
      if (line.isEmpty) continue;

      final header = RegExp(
        r'^(?:graph|flowchart)\s+(TD|TB|BT|LR|RL)\s*$',
        caseSensitive: false,
      ).firstMatch(line);
      if (header != null) {
        direction = switch (header.group(1)!.toUpperCase()) {
          'TD' => MermaidFlowDirection.topDown,
          'TB' => MermaidFlowDirection.topBottom,
          'BT' => MermaidFlowDirection.bottomTop,
          'LR' => MermaidFlowDirection.leftRight,
          'RL' => MermaidFlowDirection.rightLeft,
          _ => null,
        };
        continue;
      }

      // Subgraphs, classes, and directives need a full parser. Keep them as
      // source rather than pretending they rendered correctly.
      if (RegExp(r'^(?:subgraph|end|classDef|class|style|linkStyle|click)\b')
              .hasMatch(line)) {
        return null;
      }

      final separators = edgeSeparator.allMatches(line).toList();
      if (separators.isEmpty) {
        final node = _parseNode(line);
        if (node == null) return null;
        rememberNode(node);
        if (nodesById.length > 200) return null;
        continue;
      }

      final chain = <MermaidFlowNode>[];
      var previousEnd = 0;
      final segments = <String>[];
      for (final separator in separators) {
        segments.add(line.substring(previousEnd, separator.start).trim());
        previousEnd = separator.end;
      }
      segments.add(line.substring(previousEnd).trim());
      if (segments.any((segment) => segment.isEmpty)) return null;
      for (final segment in segments) {
        final node = _parseNode(segment);
        if (node == null) return null;
        rememberNode(node);
        if (nodesById.length > 200) return null;
        chain.add(nodesById[node.id]!);
      }
      if (separators.length != chain.length - 1) return null;
      for (var index = 0; index < separators.length; index++) {
        final operator = separators[index].group(1)!;
        edges.add(MermaidFlowEdge(
          from: chain[index].id,
          to: chain[index + 1].id,
          marker: switch (operator) {
            '---' => MermaidEdgeMarker.none,
            '--o' => MermaidEdgeMarker.circle,
            '--x' => MermaidEdgeMarker.cross,
            _ => MermaidEdgeMarker.arrow,
          },
          stroke: switch (operator) {
            '==>' => MermaidEdgeStroke.thick,
            '-.->' => MermaidEdgeStroke.dashed,
            _ => MermaidEdgeStroke.solid,
          },
          label: separators[index].group(2)?.trim(),
        ),);
      }
      if (edges.length > 500) return null;
    }

    if (direction == null || nodesById.isEmpty) return null;
    return MermaidFlowchart(
      direction: direction,
      nodes: List.unmodifiable(nodesById.values),
      edges: List.unmodifiable(edges),
    );
  }

  static MermaidFlowNode? _parseNode(String token) {
    final match = RegExp(r'^([A-Za-z0-9_]+)\s*(.*?)\s*$').firstMatch(token);
    if (match == null) return null;

    final id = match.group(1)!;
    final shapeSource = match.group(2)!;
    if (shapeSource.isEmpty) {
      return MermaidFlowNode(
        id: id,
        label: id,
        shape: MermaidNodeShape.rectangle,
        hasExplicitShape: false,
      );
    }

    final shapes = <(RegExp, MermaidNodeShape)>[
      (RegExp(r'^\(\((.*?)\)\)$'), MermaidNodeShape.circle),
      (RegExp(r'^\{(.*?)\}$'), MermaidNodeShape.diamond),
      (RegExp(r'^\((.*?)\)$'), MermaidNodeShape.rounded),
      (RegExp(r'^\[(.*?)\]$'), MermaidNodeShape.rectangle),
    ];
    for (final (pattern, shape) in shapes) {
      final shaped = pattern.firstMatch(shapeSource);
      if (shaped != null) {
        final label = shaped.group(1)!.trim();
        return MermaidFlowNode(
          id: id,
          label: label.isEmpty ? id : label,
          shape: shape,
          hasExplicitShape: true,
        );
      }
    }
    return null;
  }

  MermaidFlowLayout layout() {
    const nodeWidth = 136.0;
    const nodeHeight = 54.0;
    const margin = 24.0;
    final horizontal = direction == MermaidFlowDirection.leftRight ||
        direction == MermaidFlowDirection.rightLeft;
    final hasEdgeLabels =
        edges.any((edge) => edge.label?.trim().isNotEmpty ?? false);
    final gapX = horizontal && hasEdgeLabels ? 160.0 : 64.0;
    final gapY = !horizontal && hasEdgeLabels ? 64.0 : 48.0;

    final levels = {for (final node in nodes) node.id: 0};
    // Bounded relaxation also prevents cyclic input from causing an infinite
    // layout pass. If a cycle prevents convergence, place the nodes in one
    // layer so malformed or cyclic source cannot create an enormous canvas.
    var hasCycle = false;
    for (var pass = 0; pass <= nodes.length; pass++) {
      var changed = false;
      for (final edge in edges) {
        final from = levels[edge.from];
        final to = levels[edge.to];
        if (from != null && to != null && to <= from) {
          levels[edge.to] = from + 1;
          changed = true;
        }
      }
      if (!changed) break;
      if (pass == nodes.length) hasCycle = true;
    }
    if (hasCycle) {
      levels.updateAll((_, __) => 0);
    }

    final byLevel = <int, List<MermaidFlowNode>>{};
    for (final node in nodes) {
      byLevel.putIfAbsent(levels[node.id] ?? 0, () => []).add(node);
    }
    final maxLaneSize = byLevel.values.fold<int>(
      1,
      (maximum, layer) => math.max(maximum, layer.length).toInt(),
    );
    final maxLevel = byLevel.keys.fold<int>(
      0,
      (maximum, level) => math.max(maximum, level).toInt(),
    );
    final width = margin * 2 +
        (horizontal
            ? (maxLevel + 1) * nodeWidth + maxLevel * gapX
            : maxLaneSize * nodeWidth + (maxLaneSize - 1) * gapX);
    final height = margin * 2 +
        (horizontal
            ? maxLaneSize * nodeHeight + (maxLaneSize - 1) * gapY
            : (maxLevel + 1) * nodeHeight + maxLevel * gapY);
    final centers = <String, Offset>{};
    for (final entry in byLevel.entries) {
      for (var lane = 0; lane < entry.value.length; lane++) {
        final node = entry.value[lane];
        var level = entry.key;
        if ((direction == MermaidFlowDirection.bottomTop ||
                direction == MermaidFlowDirection.rightLeft) &&
            maxLevel > 0) {
          level = maxLevel - level;
        }
        centers[node.id] = horizontal
            ? Offset(
                margin + level * (nodeWidth + gapX) + nodeWidth / 2,
                margin + lane * (nodeHeight + gapY) + nodeHeight / 2,
              )
            : Offset(
                margin + lane * (nodeWidth + gapX) + nodeWidth / 2,
                margin + level * (nodeHeight + gapY) + nodeHeight / 2,
              );
      }
    }
    return MermaidFlowLayout(
      width: width,
      height: height,
      centers: centers,
      nodeWidth: nodeWidth,
      nodeHeight: nodeHeight,
    );
  }
}

enum MermaidFlowDirection {
  topDown,
  topBottom,
  bottomTop,
  leftRight,
  rightLeft,
}

enum MermaidNodeShape { rectangle, rounded, diamond, circle }
enum MermaidEdgeMarker { none, arrow, circle, cross }
enum MermaidEdgeStroke { solid, dashed, thick }

class MermaidFlowNode {
  const MermaidFlowNode({
    required this.id,
    required this.label,
    required this.shape,
    required this.hasExplicitShape,
  });

  final String id;
  final String label;
  final MermaidNodeShape shape;
  final bool hasExplicitShape;
}

class MermaidFlowEdge {
  const MermaidFlowEdge({
    required this.from,
    required this.to,
    required this.marker,
    required this.stroke,
    this.label,
  });

  final String from;
  final String to;
  final MermaidEdgeMarker marker;
  final MermaidEdgeStroke stroke;
  final String? label;
}

class MermaidFlowLayout {
  const MermaidFlowLayout({
    required this.width,
    required this.height,
    required this.centers,
    required this.nodeWidth,
    required this.nodeHeight,
  });

  final double width;
  final double height;
  final Map<String, Offset> centers;
  final double nodeWidth;
  final double nodeHeight;
}

class MermaidFlowchartPreview extends StatelessWidget {
  const MermaidFlowchartPreview({
    super.key,
    required this.diagram,
    required this.textDirection,
  });

  final MermaidFlowchart diagram;
  final TextDirection textDirection;

  @override
  Widget build(BuildContext context) {
    final layout = diagram.layout();
    final appFlowyTheme = AppFlowyTheme.of(context);
    final colors = Theme.of(context).colorScheme;
    return Semantics(
      container: true,
      image: true,
      label: diagram.accessibilityDescription,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: math.min(layout.height, 480.0)),
        child: SingleChildScrollView(
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: CustomPaint(
              size: Size(layout.width, layout.height),
              painter: _MermaidFlowchartPainter(
                diagram: diagram,
                layout: layout,
                textDirection: textDirection,
                nodeFill: colors.surface,
                nodeBorder: colors.primary,
                edgeColor: colors.onSurfaceVariant,
                labelStyle: appFlowyTheme.textStyle.caption.standard(
                  color: colors.onSurface,
                ),
                nodeCornerRadius: appFlowyTheme.borderRadius.l,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _MermaidFlowchartPainter extends CustomPainter {
  const _MermaidFlowchartPainter({
    required this.diagram,
    required this.layout,
    required this.textDirection,
    required this.nodeFill,
    required this.nodeBorder,
    required this.edgeColor,
    required this.labelStyle,
    required this.nodeCornerRadius,
  });

  final MermaidFlowchart diagram;
  final MermaidFlowLayout layout;
  final TextDirection textDirection;
  final Color nodeFill;
  final Color nodeBorder;
  final Color edgeColor;
  final TextStyle labelStyle;
  final double nodeCornerRadius;

  @override
  void paint(Canvas canvas, Size size) {
    final edgePaint = Paint()
      ..color = edgeColor
      ..strokeWidth = 1.5
      ..style = PaintingStyle.stroke;
    for (final edge in diagram.edges) {
      final from = layout.centers[edge.from];
      final to = layout.centers[edge.to];
      if (from == null || to == null) continue;
      final delta = to - from;
      final distance = delta.distance;
      if (distance == 0) continue;
      final direction = delta / distance;
      final startOffset =
          _edgeOffset(direction, layout.nodeWidth, layout.nodeHeight);
      final endOffset =
          _edgeOffset(-direction, layout.nodeWidth, layout.nodeHeight);
      final start = from + startOffset;
      final end = to + endOffset;
      switch (edge.stroke) {
        case MermaidEdgeStroke.solid:
        case MermaidEdgeStroke.thick:
          edgePaint.strokeWidth =
              edge.stroke == MermaidEdgeStroke.thick ? 3.0 : 1.5;
          canvas.drawLine(start, end, edgePaint);
          break;
        case MermaidEdgeStroke.dashed:
          edgePaint.strokeWidth = 1.5;
          _drawDashedLine(canvas, start, end, edgePaint);
          break;
      }
      _drawEdgeMarker(canvas, end, direction, edge.marker, edgePaint);
      final label = edge.label?.trim();
      if (label != null && label.isNotEmpty) {
        _drawEdgeLabel(canvas, (start + end) / 2, label);
      }
    }

    final fill = Paint()..color = nodeFill;
    final border = Paint()
      ..color = nodeBorder
      ..strokeWidth = 1.5
      ..style = PaintingStyle.stroke;
    for (final node in diagram.nodes) {
      final center = layout.centers[node.id];
      if (center == null) continue;
      final rect = Rect.fromCenter(
        center: center,
        width: layout.nodeWidth,
        height: layout.nodeHeight,
      );
      switch (node.shape) {
        case MermaidNodeShape.rectangle:
          canvas.drawRect(rect, fill);
          canvas.drawRect(rect, border);
          break;
        case MermaidNodeShape.rounded:
          final shape =
              RRect.fromRectAndRadius(rect, Radius.circular(nodeCornerRadius));
          canvas.drawRRect(shape, fill);
          canvas.drawRRect(shape, border);
          break;
        case MermaidNodeShape.diamond:
          final path = Path()
            ..moveTo(center.dx, rect.top)
            ..lineTo(rect.right, center.dy)
            ..lineTo(center.dx, rect.bottom)
            ..lineTo(rect.left, center.dy)
            ..close();
          canvas.drawPath(path, fill);
          canvas.drawPath(path, border);
          break;
        case MermaidNodeShape.circle:
          canvas.drawOval(rect, fill);
          canvas.drawOval(rect, border);
          break;
      }
      final text = TextPainter(
        text: TextSpan(
          text: node.label,
          style: labelStyle,
        ),
        textDirection: textDirection,
        textAlign: TextAlign.center,
        maxLines: 2,
        ellipsis: '…',
      )..layout(maxWidth: layout.nodeWidth - 20);
      text.paint(
        canvas,
        Offset(center.dx - text.width / 2, center.dy - text.height / 2),
      );
    }
  }

  Offset _edgeOffset(Offset direction, double width, double height) {
    final dx = direction.dx.abs();
    final dy = direction.dy.abs();
    if (dx == 0) return Offset(0, direction.dy.sign * height / 2);
    if (dy == 0) return Offset(direction.dx.sign * width / 2, 0);
    final horizontal = width / 2 / dx;
    final vertical = height / 2 / dy;
    final distance = math.min(horizontal, vertical).toDouble();
    return direction * distance;
  }

  void _drawEdgeLabel(Canvas canvas, Offset center, String label) {
    final text = TextPainter(
      text: TextSpan(text: label, style: labelStyle),
      textDirection: textDirection,
      textAlign: TextAlign.center,
      maxLines: 2,
      ellipsis: '…',
    )..layout(maxWidth: 140);
    final rect = Rect.fromCenter(
      center: center,
      width: text.width + 8,
      height: text.height + 4,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(rect, Radius.circular(nodeCornerRadius)),
      Paint()..color = nodeFill,
    );
    text.paint(canvas, Offset(rect.left + 4, rect.top + 2));
  }

  void _drawDashedLine(Canvas canvas, Offset start, Offset end, Paint paint) {
    final delta = end - start;
    final distance = delta.distance;
    if (distance == 0) return;
    final direction = delta / distance;
    for (var offset = 0.0; offset < distance; offset += 10.0) {
      final segmentEnd = math.min(offset + 6.0, distance).toDouble();
      canvas.drawLine(
        start + direction * offset,
        start + direction * segmentEnd,
        paint,
      );
    }
  }

  void _drawEdgeMarker(
    Canvas canvas,
    Offset end,
    Offset direction,
    MermaidEdgeMarker marker,
    Paint paint,
  ) {
    switch (marker) {
      case MermaidEdgeMarker.none:
        return;
      case MermaidEdgeMarker.arrow:
        _drawArrow(canvas, end, direction, paint);
        return;
      case MermaidEdgeMarker.circle:
        final center = end - direction * 3.5;
        canvas.drawCircle(center, 3.5, Paint()..color = nodeFill);
        canvas.drawCircle(
          center,
          3.5,
          Paint()
            ..color = edgeColor
            ..strokeWidth = 1.5
            ..style = PaintingStyle.stroke,
        );
        return;
      case MermaidEdgeMarker.cross:
        final center = end - direction * 3.5;
        final along = direction * 3.5;
        final across = Offset(-direction.dy, direction.dx) * 3.5;
        canvas.drawLine(
          center - along - across,
          center + along + across,
          paint,
        );
        canvas.drawLine(
          center - along + across,
          center + along - across,
          paint,
        );
        return;
    }
  }

  void _drawArrow(Canvas canvas, Offset tip, Offset direction, Paint paint) {
    const size = 7.0;
    final base = tip - direction * size;
    final side = Offset(-direction.dy, direction.dx) * (size * .55);
    final arrow = Path()
      ..moveTo(tip.dx, tip.dy)
      ..lineTo((base + side).dx, (base + side).dy)
      ..lineTo((base - side).dx, (base - side).dy)
      ..close();
    canvas.drawPath(arrow, Paint()..color = paint.color);
  }

  @override
  bool shouldRepaint(covariant _MermaidFlowchartPainter oldDelegate) =>
      oldDelegate.diagram != diagram ||
      oldDelegate.layout != layout ||
      oldDelegate.nodeFill != nodeFill ||
      oldDelegate.nodeBorder != nodeBorder ||
      oldDelegate.edgeColor != edgeColor ||
      oldDelegate.labelStyle != labelStyle ||
      oldDelegate.nodeCornerRadius != nodeCornerRadius ||
      oldDelegate.textDirection != textDirection;
}
