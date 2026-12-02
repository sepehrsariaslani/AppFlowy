import 'dart:convert';

import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';

const wikiVerificationExtraKey = 'wiki_verification';
const wikiVerificationVerifiedStatus = 'verified';
const wikiVerificationNeedsReviewStatus = 'needs_review';

/// Client UI gate for wiki review metadata until shared-workspace owner
/// authorization and current-permission checks are available from the server.
/// This deliberately allows mutations only in a local workspace with an
/// already-loaded editable, unlocked page state. It is not server ACL proof.
bool canEditWikiVerification({
  required WorkspaceTypePB? workspaceType,
  required bool isEditable,
  required bool isLoadingLockStatus,
}) =>
    workspaceType == WorkspaceTypePB.LocalW &&
    isEditable &&
    !isLoadingLockStatus;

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
    // DateTime.tryParse normalizes invalid civil dates (e.g. February 30)
    // and accepts timestamps. Verification metadata must be an exact date.
    if (raw.length != 10 || !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(raw)) {
      return null;
    }
    final parsed = DateTime.tryParse(raw);
    if (parsed == null || parsed.year < 1 || encodeDate(parsed) != raw) {
      return null;
    }
    return DateTime(parsed.year, parsed.month, parsed.day);
  }

  /// Use the next civil midnight rather than adding 24 hours, since
  /// local calendar days may be shorter or longer during DST changes.
  static Duration untilNextCivilDay(DateTime now) {
    final local = now.toLocal();
    final next = DateTime(local.year, local.month, local.day + 1);
    return next.difference(local);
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
