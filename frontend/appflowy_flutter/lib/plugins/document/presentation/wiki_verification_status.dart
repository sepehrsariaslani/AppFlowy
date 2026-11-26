import 'dart:convert';

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/prelude.dart';
import 'package:appflowy_backend/log.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart';

const _verificationExtraKey = 'wiki_verification';
const _verifiedStatus = 'verified';
const _needsReviewStatus = 'needs_review';

/// Review metadata for reference pages, persisted in the view's shared extra
/// JSON so collaborators see the same verification state.
class WikiVerificationStatus extends StatelessWidget {
  const WikiVerificationStatus({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<ViewBloc, ViewState>(
      buildWhen: (previous, current) =>
          previous.view.extra != current.view.extra,
      builder: (context, viewState) {
        final metadata = _readMetadata(viewState.view.extra);
        final status = metadata['status']?.toString();
        final isVerified = status == _verifiedStatus;
        final needsReview = status == _needsReviewStatus;
        final userName = (isVerified
                ? metadata['verified_by']
                : metadata['review_requested_by'])
            ?.toString();
        final verifiedAt = DateTime.tryParse(
          metadata['verified_at']?.toString() ?? '',
        );

        return BlocBuilder<PageAccessLevelBloc, PageAccessLevelState>(
          builder: (context, accessState) {
            final colors = Theme.of(context).colorScheme;
            final foreground = isVerified
                ? colors.primary
                : needsReview
                    ? colors.error
                    : colors.onSurfaceVariant;
            final background = isVerified
                ? colors.primaryContainer
                : needsReview
                    ? colors.errorContainer
                    : colors.surfaceContainerHighest;
            final label = isVerified
                ? 'wikiVerification.verified'.tr()
                : needsReview
                    ? 'wikiVerification.needsReview'.tr()
                    : 'wikiVerification.pageReview'.tr();
            final detail = userName == null || userName.isEmpty
                ? null
                : (isVerified
                    ? 'wikiVerification.verifiedBy'.tr(args: [userName])
                    : 'wikiVerification.requestedBy'.tr(args: [userName]));
            final verifiedDate = verifiedAt == null
                ? null
                : DateFormat.yMMMd(context.locale.toLanguageTag())
                    .format(verifiedAt.toLocal());
            final tooltip = verifiedDate == null
                ? label
                : 'wikiVerification.verifiedOn'.tr(args: [verifiedDate]);

            return Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 760),
                child: Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Padding(
                    padding: const EdgeInsetsDirectional.only(
                      start: 44,
                      end: 44,
                      top: 8,
                      bottom: 12,
                    ),
                    child: Tooltip(
                      message: tooltip,
                      child: PopupMenuButton<String>(
                        padding: EdgeInsets.zero,
                        enabled: !accessState.isLoadingLockStatus &&
                            accessState.isEditable,
                        onSelected: (action) => _applyAction(
                          context,
                          viewState.view.id,
                          action,
                        ),
                        itemBuilder: (context) => [
                          if (!isVerified)
                            PopupMenuItem(
                              value: 'verify',
                              child: Text('wikiVerification.markVerified'.tr()),
                            ),
                          if (!needsReview)
                            PopupMenuItem(
                              value: 'review',
                              child:
                                  Text('wikiVerification.markNeedsReview'.tr()),
                            ),
                          if (isVerified || needsReview)
                            PopupMenuItem(
                              value: 'clear',
                              child: Text('wikiVerification.clearStatus'.tr()),
                            ),
                        ],
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            color: background,
                            borderRadius: BorderRadius.circular(20),
                          ),
                          child: Padding(
                            padding: const EdgeInsetsDirectional.fromSTEB(
                              10,
                              6,
                              8,
                              6,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  isVerified
                                      ? Icons.verified_outlined
                                      : needsReview
                                          ? Icons.rate_review_outlined
                                          : Icons.fact_check_outlined,
                                  size: 16,
                                  color: foreground,
                                ),
                                const SizedBox(width: 6),
                                Text(
                                  label,
                                  style: Theme.of(context)
                                      .textTheme
                                      .labelMedium
                                      ?.copyWith(color: foreground),
                                ),
                                if (detail != null) ...[
                                  const SizedBox(width: 6),
                                  Text(
                                    '· $detail',
                                    style: Theme.of(context)
                                        .textTheme
                                        .labelSmall
                                        ?.copyWith(color: foreground),
                                  ),
                                ],
                                const SizedBox(width: 2),
                                Icon(
                                  Icons.arrow_drop_down,
                                  size: 18,
                                  color: foreground,
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }

  Map<String, dynamic> _readMetadata(String extra) {
    try {
      final decoded = extra.isEmpty ? <String, dynamic>{} : jsonDecode(extra);
      if (decoded is! Map) return const {};
      final metadata = decoded[_verificationExtraKey];
      return metadata is Map ? Map<String, dynamic>.from(metadata) : const {};
    } catch (error) {
      Log.error('Failed to read wiki verification metadata: $error');
      return const {};
    }
  }

  Future<void> _applyAction(
    BuildContext context,
    String viewId,
    String action,
  ) async {
    try {
      String? userName;
      if (action != 'clear') {
        final profile =
            (await UserBackendService.getCurrentUserProfile()).toNullable();
        if (profile == null) {
          throw StateError('Could not load the current user profile');
        }
        userName = profile.name.isEmpty ? 'defaultUsername'.tr() : profile.name;
      }

      final now = DateTime.now().toUtc().toIso8601String();
      final result = await ViewBackendService.updateViewExtra(
        viewId: viewId,
        update: (extra) {
          if (action == 'clear') {
            extra.remove(_verificationExtraKey);
            return;
          }

          final current = extra[_verificationExtraKey];
          if (current != null && current is! Map) {
            throw const FormatException(
              'Wiki verification metadata must be an object',
            );
          }
          final metadata = current == null
              ? <String, dynamic>{}
              : Map<String, dynamic>.from(current as Map);

          if (action == 'verify') {
            metadata
              ..['status'] = _verifiedStatus
              ..['verified_at'] = now
              ..['verified_by'] = userName;
          } else {
            metadata
              ..['status'] = _needsReviewStatus
              ..['review_requested_at'] = now
              ..['review_requested_by'] = userName;
          }
          extra[_verificationExtraKey] = metadata;
        },
      );

      if (!context.mounted) return;
      final updatedView = result.toNullable();
      if (updatedView == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('wikiVerification.updateFailed'.tr())),
        );
        return;
      }
      context.read<ViewBloc>().add(ViewEvent.viewDidUpdate(result));
    } catch (error) {
      Log.error('Failed to update wiki verification status: $error');
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('wikiVerification.updateFailed'.tr())),
      );
    }
  }
}
