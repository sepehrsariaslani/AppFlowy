import 'dart:io';
import 'dart:ui' as ui;

import 'package:appflowy/generated/locale_keys.g.dart';
import 'package:appflowy/plugins/database/widgets/card/feed_media_source.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;

import 'image_util.dart';

/// Map normalized slider ranges to integral source pixels.
Rect notionCropRect(int width, int height, RangeValues x, RangeValues y) {
  if (width <= 0 || height <= 0) return Rect.zero;
  final left = (x.start.clamp(0, 1) * width).floor().clamp(0, width - 1);
  final top = (y.start.clamp(0, 1) * height).floor().clamp(0, height - 1);
  final right = (x.end.clamp(0, 1) * width).ceil().clamp(left + 1, width);
  final bottom = (y.end.clamp(0, 1) * height).ceil().clamp(top + 1, height);
  return Rect.fromLTRB(left.toDouble(), top.toDouble(), right.toDouble(), bottom.toDouble());
}

/// Decode only an authorized file in managed local storage, with bounded size.
Future<String?> showNotionImageCrop(BuildContext context, String source, UserProfilePB? profile) async {
  ui.Image? image;
  ui.ImmutableBuffer? buffer;
  ui.ImageDescriptor? descriptor;
  ui.Codec? codec;
  Directory? temporary;
  try {
    final file = await FeedMediaSource(source, FileUploadTypePB.LocalFile, profile).localFile();
    if (file == null || await file.length() > 24 * 1024 * 1024) throw StateError('unsupported');
    final bytes = await file.readAsBytes();
    if (bytes.length > 24 * 1024 * 1024) throw StateError('too large');
    buffer = await ui.ImmutableBuffer.fromUint8List(bytes);
    descriptor = await ui.ImageDescriptor.encoded(buffer);
    if (descriptor.width * descriptor.height > 16000000) throw StateError('too large');
    codec = await descriptor.instantiateCodec();
    if (codec.frameCount != 1) throw StateError('animated');
    image = (await codec.getNextFrame()).image;
    if (!context.mounted) return null;
    final decoded = image;
    final route = DialogRoute<Rect>(context: context,
      builder: (_) => _CropDialog(image: decoded),);
    final rect = await Navigator.of(context, rootNavigator: true).push(route);
    await route.completed;
    if (rect == null || !context.mounted) return null;
    if (rect == Rect.fromLTWH(0, 0, decoded.width.toDouble(), decoded.height.toDouble())) return null;
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder);
    canvas.drawImageRect(decoded, rect, Rect.fromLTWH(0, 0, rect.width, rect.height), Paint());
    final picture = recorder.endRecording();
    try {
      final cropped = await picture.toImage(rect.width.toInt(), rect.height.toInt());
      try {
        final bytes = await cropped.toByteData(format: ui.ImageByteFormat.png);
        if (bytes == null) throw StateError('encode');
        temporary = await Directory.systemTemp.createTemp('af-image-crop-');
        final output = File(p.join(temporary.path, 'crop.png'));
        await output.writeAsBytes(bytes.buffer.asUint8List(bytes.offsetInBytes, bytes.lengthInBytes));
        if (!context.mounted) return null;
        final saved = await saveImageToLocalStorage(output.path);
        if (saved == null) throw StateError('save');
        return saved;
      } finally {
        cropped.dispose();
      }
    } finally {
      picture.dispose();
    }
  } catch (_) {
    if (context.mounted) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(
        SnackBar(content: Text('notionUi.cropFailed'.tr())),);
    }
    return null;
  } finally {
    image?.dispose();
    codec?.dispose();
    descriptor?.dispose();
    buffer?.dispose();
    try { await temporary?.delete(recursive: true); } catch (_) {}
  }
}

class _CropDialog extends StatefulWidget {
  const _CropDialog({required this.image});
  final ui.Image image;
  @override
  State<_CropDialog> createState() => _CropDialogState();
}

class _CropDialogState extends State<_CropDialog> {
  RangeValues x = const RangeValues(0, 1);
  RangeValues y = const RangeValues(0, 1);

  @override
  Widget build(BuildContext context) {
    final crop = notionCropRect(widget.image.width, widget.image.height, x, y);
    return AlertDialog(
      scrollable: true,
      title: Text('notionUi.imageCrop'.tr()),
      content: SizedBox(width: 440, child: Column(mainAxisSize: MainAxisSize.min, children: [
        SizedBox(height: 220, child: Center(
          child: AspectRatio(aspectRatio: widget.image.width / widget.image.height,
            child: Stack(fit: StackFit.expand, children: [
              RawImage(image: widget.image, fit: BoxFit.fill),
              CustomPaint(painter: _CropMask(x: x, y: y)),
            ],),
          ),
        ),),
        const SizedBox(height: 12),
        Text('notionUi.cropHorizontal'.tr()),
        Directionality(textDirection: TextDirection.ltr, child: RangeSlider(
          values: x, onChanged: (value) { if (value.end - value.start >= .02) setState(() => x = value); },
        ),),
        Text('notionUi.cropVertical'.tr()),
        Directionality(textDirection: TextDirection.ltr, child: RangeSlider(
          values: y, onChanged: (value) { if (value.end - value.start >= .02) setState(() => y = value); },
        ),),
        Text('${crop.width.toInt()} × ${crop.height.toInt()}', textDirection: TextDirection.ltr),
      ],),),
      actions: [
        TextButton(onPressed: () => Navigator.pop(context), child: Text(LocaleKeys.button_cancel.tr())),
        FilledButton(onPressed: () => Navigator.pop(context, crop), child: Text(LocaleKeys.button_done.tr())),
      ],
    );
  }
}

class _CropMask extends CustomPainter {
  const _CropMask({required this.x, required this.y});
  final RangeValues x, y;
  @override
  void paint(Canvas canvas, Size size) {
    final rect = Rect.fromLTRB(x.start * size.width, y.start * size.height, x.end * size.width, y.end * size.height);
    final path = Path()..fillType = PathFillType.evenOdd
      ..addRect(Offset.zero & size)..addRect(rect);
    canvas.drawPath(path, Paint()..color = Colors.black54);
    canvas.drawRect(rect, Paint()..color = Colors.white..style = PaintingStyle.stroke..strokeWidth = 2);
  }
  @override
  bool shouldRepaint(covariant _CropMask oldDelegate) => oldDelegate.x != x || oldDelegate.y != y;
}
