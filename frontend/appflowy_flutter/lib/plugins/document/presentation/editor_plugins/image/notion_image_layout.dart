import 'dart:math' as math;

double clampNotionImageWidth(double requested, double available) {
  if (!available.isFinite || available <= 0) return 0;
  final minimum = math.min(30.0, available);
  if (!requested.isFinite) return available;
  return requested.clamp(minimum, available).toDouble();
}

int clampNotionImageIndex(int index, int length) =>
    length <= 0 ? 0 : index.clamp(0, length - 1).toInt();
