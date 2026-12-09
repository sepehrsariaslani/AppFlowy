import 'dart:convert';

import 'wiki_verification_metadata.dart';

const wikiPageSettingsKey = 'wiki_page_settings';

enum WikiPageReviewState { unreviewed, verified, needsReview, expired }

WikiPageReviewState wikiPageReviewState(String extra, {DateTime? now}) {
  final metadata = WikiVerificationMetadata.readFromExtra(extra);
  if (metadata['status'] == wikiVerificationNeedsReviewStatus) {
    return WikiPageReviewState.needsReview;
  }
  if (metadata['status'] != wikiVerificationVerifiedStatus) {
    return WikiPageReviewState.unreviewed;
  }
  if (metadata.containsKey('verified_until')) {
    final date = WikiVerificationMetadata.expirationDate(metadata);
    if (date == null || WikiVerificationMetadata.isExpired(date, now: now)) {
      return WikiPageReviewState.expired;
    }
  }
  return WikiPageReviewState.verified;
}

/// A local review responsibility, not an ACL, workspace role or transfer of
/// ownership. The page creator and backend permissions remain unchanged.
class WikiPageSettings {
  const WikiPageSettings({
    this.enabled = false,
    this.reviewOwnerId,
    this.reviewOwnerName,
  });

  final bool enabled;
  final String? reviewOwnerId;
  final String? reviewOwnerName;

  static WikiPageSettings? read(String extra) {
    try {
      final decoded = extra.isEmpty ? <String, dynamic>{} : jsonDecode(extra);
      if (decoded is! Map) return null;
      if (!decoded.containsKey(wikiPageSettingsKey)) {
        return const WikiPageSettings();
      }
      final raw = decoded[wikiPageSettingsKey];
      if (raw is! Map || raw['version'] != 1 ||
          (raw.containsKey('enabled') && raw['enabled'] is! bool)) {
        return null;
      }
      final owner = raw['review_owner'];
      if (owner != null && (owner is! Map ||
          owner['id'] is! String || (owner['id'] as String).isEmpty ||
          owner['name'] is! String)) {
        return null;
      }
      return WikiPageSettings(
        enabled: raw['enabled'] == true,
        reviewOwnerId: owner is Map ? owner['id'] as String : null,
        reviewOwnerName: owner is Map ? owner['name'] as String : null,
      );
    } catch (_) {
      return null;
    }
  }

  /// Update only the feature's own keys, preserving unknown sibling fields.
  /// Unknown schema versions and malformed existing settings fail closed.
  static void update(
    Map<String, dynamic> extra, {
    bool? enabled,
    String? ownerId,
    String? ownerName,
    bool clearOwner = false,
  }) {
    if (read(jsonEncode(extra)) == null) {
      throw const FormatException('Unknown or invalid wiki page settings');
    }
    final raw = extra[wikiPageSettingsKey];
    final settings = raw == null
        ? <String, dynamic>{'version': 1}
        : Map<String, dynamic>.from(raw as Map);
    if (enabled != null) settings['enabled'] = enabled;
    if (clearOwner) {
      settings.remove('review_owner');
    } else if (ownerId != null) {
      if (ownerId.isEmpty || ownerName == null) {
        throw const FormatException('Invalid review owner');
      }
      final old = settings['review_owner'];
      final owner = old is Map ? Map<String, dynamic>.from(old) : <String, dynamic>{};
      owner['id'] = ownerId;
      owner['name'] = ownerName;
      settings['review_owner'] = owner;
    }
    extra[wikiPageSettingsKey] = settings;
  }
}
