import 'dart:async';
import 'dart:convert';

import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/forms/form_response_receipts.dart';
import 'package:appflowy/plugins/database/forms/form_submission_session.dart';
import 'package:appflowy/plugins/database/forms/form_linked_source_guard.dart';
import 'package:appflowy/plugins/database/forms/presentation/form_question_report_dialog.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

class FormResponseReportDialog extends StatefulWidget {
  const FormResponseReportDialog({super.key, required this.viewId});

  final String viewId;

  @override
  State<FormResponseReportDialog> createState() =>
      _FormResponseReportDialogState();
}

class _FormResponseReportDialogState extends State<FormResponseReportDialog> {
  late Future<List<FormResponseReceipt>> _report;
  late final Future<FormSubmissionSession?> _session = FormSubmissionSession.capture();
  Timer? _monitor;
  bool _busy = false;
  final _seen = <String>{};
  bool _hasBaseline = false;
  int _newResponses = 0;

  @override
  void initState() {
    super.initState();
    _report = _loadTracked();
  }

  @override
  void dispose() {
    _monitor?.cancel();
    super.dispose();
  }

  void _toggleMonitor(bool enabled) {
    _monitor?.cancel();
    setState(() {
      _monitor = enabled ? Timer.periodic(const Duration(seconds: 30), (_) {
        if (mounted && !_busy && ModalRoute.of(context)?.isCurrent == true) _refresh();
      }) : null;
      _newResponses = 0;
      _hasBaseline = false;
      _seen.clear();
    });
    if (enabled && !_busy) _refresh();
  }

  Future<List<FormResponseReceipt>> _loadTracked() async {
    _busy = true;
    try {
      final rows = await _load();
      if (mounted && _monitor != null) {
        final ids = rows.map((row) => row.rowId).toSet();
        setState(() {
          if (_hasBaseline) _newResponses += ids.difference(_seen).length;
          _seen.addAll(ids);
          _hasBaseline = true;
        });
      }
      return rows;
    } catch (_) {
      if (mounted) {
        _monitor?.cancel();
        setState(() { _monitor = null; _newResponses = 0; _seen.clear(); _hasBaseline = false; });
      }
      rethrow;
    } finally {
      _busy = false;
    }
  }

  Future<List<FormResponseReceipt>> _load() async {
    final session = await _session;
    if (session == null || !await session.isCurrent()) throw StateError('Report session changed');
    final access = RustPageAccessLevelRepositoryImpl();
    final viewId = widget.viewId;
    if (!await access.canReadPage(viewId)) {
      throw StateError('Form response report is unavailable');
    }
    final before = await ViewBackendService.getView(viewId);
    if (before.isFailure) throw StateError('Could not read form metadata');
    if (!await canUseFormSource(before.getOrThrow(), write: false)) throw StateError('Linked source unavailable');
    final raw = before.getOrThrow().extra;
    final decoded = raw.isEmpty ? <String, dynamic>{} : jsonDecode(raw);
    if (decoded is! Map) throw const FormatException('Invalid view metadata');
    final receipts = FormResponseReceipts.read(decoded, viewId: viewId);
    final rows = await DatabaseViewBackendService(viewId: viewId).getReportRows();
    if (rows.isFailure || !await access.canReadPage(viewId)) {
      throw StateError('Could not read database rows');
    }
    final after = await ViewBackendService.getView(viewId);
    if (after.isFailure || after.getOrThrow().extra != raw) {
      throw StateError('View changed during report loading');
    }
    if (!await access.canReadPage(viewId)) {
      throw StateError('Form response report access changed');
    }
    if (!await canUseFormSource(after.getOrThrow(), write: false)) throw StateError('Linked source changed');
    if (!await session.isCurrent()) throw StateError('Report session changed');
    return receipts.matchingRows(rows.getOrThrow().items.map((row) => row.id));
  }

  void _refresh() {
    if (_busy || !mounted) return;
    setState(() => _report = _loadTracked());
  }

  String _count(BuildContext context, int value) =>
      NumberFormat.decimalPattern(context.locale.toLanguageTag()).format(value);

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    return Dialog(
      insetPadding: const EdgeInsets.all(12),
      child: SizedBox(
        width: (size.width - 24).clamp(0, 620).toDouble(),
        height: (size.height - 24).clamp(1, 680).toDouble(),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(20, 12, 12, 12),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      'databaseForm.responseReport'.tr(),
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                  IconButton(
                    tooltip: 'databaseForm.refreshReport'.tr(),
                    onPressed: _refresh,
                    icon: const Icon(Icons.refresh),
                  ),
                  IconButton(
                    tooltip: 'databaseForm.close'.tr(),
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: FutureBuilder<List<FormResponseReceipt>>(
                future: _report,
                builder: (context, snapshot) {
                  // FutureBuilder retains old data during refresh. Never show
                  // that data before the new authorization check completes.
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const Center(
                      child: CircularProgressIndicator.adaptive(),
                    );
                  }
                  if (snapshot.hasError || !snapshot.hasData) {
                    return Center(
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              'databaseForm.reportLoadFailed'.tr(),
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                color: Theme.of(context).colorScheme.error,
                              ),
                            ),
                            TextButton(
                              onPressed: _refresh,
                              child: Text('databaseForm.retryLoad'.tr()),
                            ),
                          ],
                        ),
                      ),
                    );
                  }
                  return _buildReport(context, snapshot.data!);
                },
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildReport(
    BuildContext context,
    List<FormResponseReceipt> receipts,
  ) {
    final theme = Theme.of(context);
    final days = formResponseLastSevenDays(receipts, DateTime.now());
    final peak = days.fold<int>(0, (max, day) => day.count > max ? day.count : max);
    final weekCount = days.fold<int>(0, (sum, day) => sum + day.count);
    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'databaseForm.reportScope'.tr(),
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 12),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text('databaseForm.watchResponses'.tr()),
          subtitle: Text('databaseForm.watchResponsesScope'.tr()),
          value: _monitor != null,
          onChanged: _toggleMonitor,
        ),
        if (_monitor != null && _newResponses > 0)
          Semantics(liveRegion: true, child: ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.notifications_active_outlined),
            title: Text('databaseForm.newResponsesVisible'.tr(namedArgs: {'count': _count(context, _newResponses)})),
            trailing: TextButton(onPressed: () => setState(() => _newResponses = 0),
              child: Text('databaseForm.markResponsesSeen'.tr()),),
          ),),
        OutlinedButton.icon(
          onPressed: () => showDatabaseFeatureDialog<void>(
            context: context,
            builder: (_) => FormQuestionReportDialog(viewId: widget.viewId),
          ),
          icon: const Icon(Icons.analytics_outlined),
          label: Text('databaseForm.questionAnalysis'.tr()),
        ),
        const SizedBox(height: 20),
        Text(
          'databaseForm.reportResponseCount'.tr(),
          style: theme.textTheme.titleMedium,
        ),
        Text(
          _count(context, receipts.length),
          style: theme.textTheme.headlineMedium,
        ),
        const SizedBox(height: 16),
        if (receipts.isEmpty)
          Text('databaseForm.noTrackedResponses'.tr())
        else ...[
          Text(
            'databaseForm.reportLatestResponse'.tr(),
            style: theme.textTheme.titleSmall,
          ),
          Text(formatAppFlowyDate(context, receipts.first.submittedAt.toLocal())),
        ],
        const SizedBox(height: 20),
        Text(
          'databaseForm.reportLastSevenDays'.tr(),
          style: theme.textTheme.titleMedium,
        ),
        Text(_count(context, weekCount), style: theme.textTheme.headlineSmall),
        const SizedBox(height: 12),
        for (final day in days)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(child: Text(formatAppFlowyDate(context, day.date))),
                    Text(_count(context, day.count)),
                  ],
                ),
                const SizedBox(height: 4),
                LinearProgressIndicator(
                  value: peak == 0 ? 0 : day.count / peak,
                  semanticsLabel: formatAppFlowyDate(context, day.date),
                  semanticsValue: _count(context, day.count),
                ),
              ],
            ),
          ),
        const SizedBox(height: 12),
        Text('databaseForm.reportLimit'.tr(), style: theme.textTheme.bodySmall),
      ],
    );
  }
}
