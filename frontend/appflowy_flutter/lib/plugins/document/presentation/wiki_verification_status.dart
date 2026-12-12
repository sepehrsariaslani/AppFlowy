import 'dart:async';

import 'package:appflowy/features/page_access_level/logic/page_access_level_bloc.dart';
import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/backlinks_service.dart';
import 'package:appflowy/plugins/document/presentation/wiki_page_settings.dart';
import 'package:appflowy/plugins/document/presentation/wiki_verification_metadata.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/user/application/user_service.dart';
import 'package:appflowy/workspace/application/view/prelude.dart';
import 'package:appflowy_backend/log.dart';
import 'package:appflowy_backend/protobuf/flowy-user/protobuf.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

/// Review metadata for reference pages, persisted in View.extra.
/// The expiry indicator is local UI state, not server-side enforcement.
class WikiVerificationStatus extends StatefulWidget {
  const WikiVerificationStatus({super.key});

  @override
  State<WikiVerificationStatus> createState() => _WikiVerificationStatusState();
}

class _WikiVerificationStatusState extends State<WikiVerificationStatus>
    with WidgetsBindingObserver {
  Timer? _civilDayTimer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scheduleCivilDayRefresh();
  }

  void _scheduleCivilDayRefresh() {
    _civilDayTimer?.cancel();
    _civilDayTimer = Timer(
      WikiVerificationMetadata.untilNextCivilDay(DateTime.now()),
      () {
        if (!mounted) return;
        setState(() {});
        _scheduleCivilDayRefresh();
      },
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed && mounted) {
      setState(() {});
      _scheduleCivilDayRefresh();
    }
  }

  @override
  void dispose() {
    _civilDayTimer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<ViewBloc, ViewState>(
      buildWhen: (previous, current) =>
          previous.view.id != current.view.id ||
          previous.view.extra != current.view.extra,
      builder: (context, viewState) {
        final metadata =
            WikiVerificationMetadata.readFromExtra(viewState.view.extra);
        final settings = WikiPageSettings.read(viewState.view.extra);
        final status = metadata['status']?.toString();
        final isVerified = status == wikiVerificationVerifiedStatus;
        final hasExpiry = metadata.containsKey('verified_until');
        final expiryDate = WikiVerificationMetadata.expirationDate(metadata);
        final isExpired = isVerified &&
            hasExpiry &&
            (expiryDate == null ||
                WikiVerificationMetadata.isExpired(expiryDate));
        final needsReview =
            status == wikiVerificationNeedsReviewStatus || isExpired;
        final userName = (isVerified
                ? metadata['verified_by']
                : metadata['review_requested_by'])
            ?.toString();
        final verifiedAt = DateTime.tryParse(
          metadata['verified_at']?.toString() ?? '',
        );

        return BlocBuilder<PageAccessLevelBloc, PageAccessLevelState>(
          builder: (context, accessState) {
            final workspaceType =
                context.select<DocumentBloc, WorkspaceTypePB?>(
              (bloc) => bloc.state.userProfilePB?.workspaceType,
            );
            final canEdit = canEditWikiVerification(
              workspaceType: workspaceType,
              isEditable: accessState.isEditable,
              isLoadingLockStatus: accessState.isLoadingLockStatus,
            );
            final colors = Theme.of(context).colorScheme;
            final foreground = needsReview
                ? colors.error
                : isVerified
                    ? colors.primary
                    : colors.onSurfaceVariant;
            final background = needsReview
                ? colors.errorContainer
                : isVerified
                    ? colors.primaryContainer
                    : colors.surfaceContainerHighest;
            final label = isExpired
                ? 'wikiVerification.expired'.tr()
                : isVerified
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
                : formatAppFlowyDate(context, verifiedAt.toLocal());
            final expiryLabel = expiryDate == null
                ? null
                : formatAppFlowyDate(context, expiryDate);
            final String tooltip;
            if (expiryLabel != null) {
              tooltip = 'wikiVerification.expiresOn'.tr(args: [expiryLabel]);
            } else if (isExpired) {
              tooltip = 'wikiVerification.expirationInvalid'.tr();
            } else if (verifiedDate != null) {
              tooltip = 'wikiVerification.verifiedOn'.tr(args: [verifiedDate]);
            } else {
              tooltip = label;
            }

            final pill = DecoratedBox(
              decoration: BoxDecoration(
                color: background,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(10, 6, 8, 6),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      isExpired
                          ? Icons.event_busy
                          : isVerified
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
                    if (canEdit) ...[
                      const SizedBox(width: 2),
                      Icon(Icons.arrow_drop_down, size: 18, color: foreground),
                    ],
                  ],
                ),
              ),
            );

            final Widget reviewControl;
            final String reviewControlHint;
            if (canEdit) {
              reviewControlHint = tooltip;
              reviewControl = PopupMenuButton<String>(
                padding: EdgeInsets.zero,
                onSelected: (action) => _applyAction(
                  context,
                  viewState.view.id,
                  action,
                  currentExpiry: expiryDate,
                ),
                itemBuilder: (context) => [
                  if (settings != null) ...[
                    PopupMenuItem(
                      value: settings.enabled ? 'disable_wiki' : 'enable_wiki',
                      child: Text((settings.enabled
                          ? 'wikiIndex.disable' : 'wikiIndex.enable').tr(),),
                    ),
                    PopupMenuItem(
                      value: 'assign_owner',
                      child: Text('wikiIndex.assignMe'.tr()),
                    ),
                    if (settings.reviewOwnerId != null)
                      PopupMenuItem(
                        value: 'clear_owner',
                        child: Text('wikiIndex.clearOwner'.tr()),
                      ),
                    const PopupMenuDivider(),
                  ],
                  if (!isVerified || isExpired)
                    PopupMenuItem(
                      value: 'verify',
                      child: Text('wikiVerification.markVerified'.tr()),
                    ),
                  if (status != wikiVerificationNeedsReviewStatus)
                    PopupMenuItem(
                      value: 'review',
                      child: Text('wikiVerification.markNeedsReview'.tr()),
                    ),
                  if (isVerified && !isExpired)
                    PopupMenuItem(
                      value: 'set_expiry',
                      child: Text('wikiVerification.setExpiration'.tr()),
                    ),
                  if (hasExpiry)
                    PopupMenuItem(
                      value: 'clear_expiry',
                      child: Text('wikiVerification.clearExpiration'.tr()),
                    ),
                  if (isVerified ||
                      status == wikiVerificationNeedsReviewStatus)
                    PopupMenuItem(
                      value: 'clear',
                      child: Text('wikiVerification.clearStatus'.tr()),
                    ),
                ],
                child: pill,
              );
            } else {
              reviewControlHint = workspaceType == WorkspaceTypePB.LocalW
                  ? 'wikiVerification.readOnlyHint'.tr()
                  : 'wikiVerification.sharedReadOnlyHint'.tr();
              reviewControl = Semantics(
                button: false,
                label: label,
                hint: reviewControlHint,
                child: pill,
              );
            }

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
                      message: reviewControlHint,
                      child: Wrap(
                        spacing: 10,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          reviewControl,
                          if (workspaceType == WorkspaceTypePB.LocalW &&
                              settings?.reviewOwnerId != null)
                            Text('wikiIndex.owner'.tr(args: [
                              settings?.reviewOwnerName ?? '',
                            ],), style: Theme.of(context).textTheme.labelSmall,),
                        ],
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

  Future<void> _applyAction(
    BuildContext context,
    String viewId,
    String action, {
    DateTime? currentExpiry,
  }) async {
    if (!_canEditInCurrentContext(context, viewId)) return;
    try {
      final wikiAction = const {'enable_wiki', 'disable_wiki',
        'assign_owner', 'clear_owner',}.contains(action);
      final scope = await BacklinksService.currentLocalScope();
      if (!context.mounted || scope == null ||
          !_canEditInCurrentContext(context, viewId) ||
          context.read<DocumentBloc>().state.userProfilePB?.id.toString() != scope.userId) {
        return;
      }
      String? expiration;
      if (action == 'set_expiry') {
        final now = DateTime.now();
        final today = DateTime(now.year, now.month, now.day);
        final selected = await showAppFlowyDatePicker(
          context: context,
          initialDate: currentExpiry ?? today.add(const Duration(days: 180)),
          firstDate: today,
          lastDate: DateTime(2100, 12, 31),
        );
        if (!context.mounted || selected == null) return;
        expiration = WikiVerificationMetadata.encodeDate(selected);
      }

      String? userName;
      String? userId;
      if (action == 'verify' || action == 'review' || action == 'assign_owner') {
        final profile =
            (await UserBackendService.getCurrentUserProfile()).toNullable();
        if (profile == null || profile.id.toString() != scope.userId ||
            profile.workspaceType != WorkspaceTypePB.LocalW) {
          throw StateError('Could not load the current user profile');
        }
        userName = profile.name.isEmpty ? 'defaultUsername'.tr() : profile.name;
        userId = profile.id.toString();
      }

      // Recheck after dialogs/profile reads so a stale popup cannot write
      // review metadata after the local page became read-only or locked.
      if (!await RustPageAccessLevelRepositoryImpl().canReadPage(viewId) ||
          await BacklinksService.currentLocalScope() != scope ||
          !context.mounted || !_canEditInCurrentContext(context, viewId)) {
        return;
      }

      final now = DateTime.now().toUtc().toIso8601String();
      final result = await ViewBackendService.updateViewExtra(
        viewId: viewId,
        update: (extra) {
          // This callback runs after the queued read of View.extra. Recheck
          // the live page/lock again rather than trusting the old popup.
          if (!context.mounted || !_canEditInCurrentContext(context, viewId)) {
            throw StateError('Wiki verification context changed');
          }
          if (context.read<DocumentBloc>().state.userProfilePB?.id.toString() != scope.userId) {
            throw StateError('Wiki account changed');
          }
          if (wikiAction) {
            WikiPageSettings.update(extra,
              enabled: action == 'enable_wiki' ? true : action == 'disable_wiki' ? false : null,
              ownerId: action == 'assign_owner' ? userId : null,
              ownerName: action == 'assign_owner' ? userName : null,
              clearOwner: action == 'clear_owner',
            );
            return;
          }
          if (action == 'clear') {
            extra.remove(wikiVerificationExtraKey);
            return;
          }

          final current = extra[wikiVerificationExtraKey];
          if (current != null && current is! Map) {
            throw const FormatException(
              'Wiki verification metadata must be an object',
            );
          }
          final metadata = current == null
              ? <String, dynamic>{}
              : Map<String, dynamic>.from(current as Map);

          if (action == 'clear_expiry') {
            metadata.remove('verified_until');
            extra[wikiVerificationExtraKey] = metadata;
            return;
          }
          if (action == 'set_expiry') {
            if (metadata['status'] != wikiVerificationVerifiedStatus) {
              throw StateError('The page is no longer marked as verified');
            }
            final selectedExpiry = expiration;
            final selectedDate = WikiVerificationMetadata.expirationDate(
              {'verified_until': selectedExpiry},
            );
            if (selectedDate == null ||
                WikiVerificationMetadata.isExpired(selectedDate)) {
              throw StateError('No valid verification expiration date was selected');
            }
            metadata['verified_until'] = selectedExpiry;
            extra[wikiVerificationExtraKey] = metadata;
            return;
          }
          if (action == 'verify') {
            metadata
              ..['status'] = wikiVerificationVerifiedStatus
              ..['verified_at'] = now
              ..['verified_by'] = userName
              ..['verified_by_user_id'] = userId
              ..remove('review_requested_at')
              ..remove('review_requested_by')
              ..remove('review_requested_by_user_id')
              ..remove('verified_until');
          } else if (action == 'review') {
            metadata
              ..['status'] = wikiVerificationNeedsReviewStatus
              ..['review_requested_at'] = now
              ..['review_requested_by'] = userName
              ..['review_requested_by_user_id'] = userId
              ..remove('verified_until');
          }
          extra[wikiVerificationExtraKey] = metadata;
        },
      );

      if (!context.mounted || context.read<ViewBloc>().state.view.id != viewId) {
        return;
      }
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

  bool _canEditInCurrentContext(BuildContext context, String viewId) {
    try {
      if (context.read<ViewBloc>().state.view.id != viewId ||
          context.read<DocumentBloc>().documentId != viewId ||
          context.read<DocumentBloc>().state.isDeleted) {
        return false;
      }
      final workspaceType = context
          .read<DocumentBloc>()
          .state
          .userProfilePB
          ?.workspaceType;
      final accessState = context.read<PageAccessLevelBloc>().state;
      return canEditWikiVerification(
        workspaceType: workspaceType,
        isEditable: accessState.isEditable,
        isLoadingLockStatus: accessState.isLoadingLockStatus,
      );
    } catch (_) {
      return false;
    }
  }
}
