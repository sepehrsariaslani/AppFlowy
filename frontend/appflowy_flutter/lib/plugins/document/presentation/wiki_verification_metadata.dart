import 'dart:convert';

import 'package:appflowy_backend/log.dart';

const wikiVerificationExtraKey = 'wiki_verification';
const wikiVerificationVerifiedStatus = 'verified';
const wikiVerificationNeedsReviewStatus = 'needs_review';

/// Reads verification state stored in a page's `ViewPB.extra` JSON.
///
/// Expiration is a calendar date, so it remains the same date for readers in
/// different time zones. It affects the displayed review state only; it is
/// not a server-side permission or access-control rule.
class WikiVerificationMetadata {
  const WikiVerificationMetadata._();

  static Map<String, dynamic> readFromExtra(String extra) {
    try {
      final decoded = extra.isEmpty ? <String, dynamic>{} : jsonDecode(extra);
      if (decoded is! Map) return const {};
      final metadata = decoded[wikiVerificationExtraKey];
      if (metadata is! Map) return const {};
      return Map<String, dynamic>.from(metadata);
    } catch (error) {
      Log.error('Failed to read wiki verification metadata: $error');
      return const {};
    }
  }

  static DateTime? expirationDate(Map<String, dynamic> metadata) {
    final raw = metadata['verified_until'];
    if (raw is! String || raw.isEmpty) return null;
    final parsed = DateTime.tryParse(raw);
    if (parsed == null) return null;
    return DateTime(parsed.year, parsed.month, parsed.day);
  }

  static bool isExpired(DateTime expiration, {DateTime? now}) {
    final today = now ?? DateTime.now();
    final expirationDay = DateTime(
      expiration.year,
      expiration.month,
      expiration.day,
    );
    final todayDay = DateTime(today.year, today.month, today.day);
    return expirationDay.isBefore(todayDay);
  }

  static String encodeDate(DateTime date) {
    final year = date.year.toString().padLeft(4, '0');
    final month = date.month.toString().padLeft(2, '0');
    final day = date.day.toString().padLeft(2, '0');
    return '$year-$month-$day';
  }
}
