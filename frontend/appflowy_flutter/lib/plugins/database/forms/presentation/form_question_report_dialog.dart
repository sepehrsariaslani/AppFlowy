import 'dart:typed_data';

import 'package:appflowy/plugins/database/forms/form_question_report_service.dart';
import 'package:appflowy/plugins/database/forms/form_report_values.dart';
import 'package:appflowy/plugins/database/forms/form_question_statistics.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy/shared/date/localized_date_picker.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/file_picker/file_picker_impl.dart';
import 'package:flowy_infra/file_picker/file_picker_service.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:universal_platform/universal_platform.dart';

import 'form_csv_file_stub.dart'
    if (dart.library.io) 'form_csv_file_io.dart'
    if (dart.library.html) 'form_csv_file_web.dart' as csv_file;

class FormQuestionReportDialog extends StatefulWidget {
  const FormQuestionReportDialog({super.key, required this.viewId});
  final String viewId;
  @override
  State<FormQuestionReportDialog> createState() => _FormQuestionReportDialogState();
}

class _FormQuestionReportDialogState extends State<FormQuestionReportDialog> {
  late final _service = FormQuestionReportService(widget.viewId);
  FormReportScope? _scope;
  FormReportSnapshot? _snapshot;
  String? _selected;
  String? _error;
  String _search = '';
  FormQuestionEligibility? _eligibilityFilter;
  int _shown = 25;
  int _generation = 0;
  bool _loading = true;
  bool _exporting = false;

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  @override
  void dispose() {
    _generation++;
    super.dispose();
  }

  bool _active(int generation) => mounted && generation == _generation;

  Future<void> _refresh() async {
    final generation = ++_generation;
    setState(() {
      _scope = null; _snapshot = null; _loading = true; _error = null;
    });
    try {
      final scope = await _service.loadScope();
      if (!_active(generation)) return;
      final selected = scope.questions.any((q) => q.id == _selected)
          ? _selected : (scope.questions.isEmpty ? null : scope.questions.first.id);
      setState(() { _scope = scope; _selected = selected; });
      if (selected == null) {
        setState(() => _loading = false);
      } else {
        await _loadQuestion(selected);
      }
    } catch (_) {
      if (_active(generation)) {
        setState(() {
          _loading = false; _error = 'databaseForm.reportLoadFailed'.tr();
        });
      }
    }
  }

  Future<void> _loadQuestion(String id) async {
    final scope = _scope;
    if (scope == null || _exporting) return;
    final generation = ++_generation;
    setState(() {
      _selected = id; _snapshot = null; _loading = true; _error = null;
      _search = ''; _shown = 25; _eligibilityFilter = null;
    });
    try {
      final snapshot = await _service.load(
        scope: scope, questionIds: {id},
        yes: 'databaseForm.checkboxYes'.tr(), no: 'databaseForm.checkboxNo'.tr(),
        active: () => _active(generation),
      );
      if (_active(generation)) setState(() => _snapshot = snapshot);
    } catch (_) {
      if (_active(generation)) setState(() => _error = 'databaseForm.reportLoadFailed'.tr());
    } finally {
      if (_active(generation)) setState(() => _loading = false);
    }
  }

  Future<void> _export({required bool all}) async {
    final scope = _scope;
    final id = _selected;
    if (_loading || _exporting || scope == null || id == null) return;
    final generation = ++_generation;
    final ids = all ? scope.questions.map((q) => q.id).toSet() : {id};
    setState(() { _exporting = true; _error = null; _snapshot = null; });
    String? error;
    try {
      final picker = FilePicker();
      String? path;
      const name = 'appflowy-form-responses.csv';
      if (!UniversalPlatform.isWeb && !UniversalPlatform.isMobile) {
        path = await picker.saveFile(
          dialogTitle: 'databaseForm.exportResponses'.tr(), fileName: name,
          type: FileType.custom, allowedExtensions: const ['csv'],
        );
        if (path == null || path.trim().isEmpty || !_active(generation)) return;
      }
      final fresh = await _service.load(
        scope: scope, questionIds: ids,
        yes: 'databaseForm.checkboxYes'.tr(), no: 'databaseForm.checkboxNo'.tr(),
        active: () => _active(generation),
      );
      final records = <List<String>>[
        [
          'databaseForm.reportRowId'.tr(), 'databaseForm.reportSubmittedAt'.tr(),
          'databaseForm.reportRespondentId'.tr(), 'databaseForm.activeQuestionsAtSubmit'.tr(),
          for (final q in fresh.questions) '${q.title} [${q.id}]',
        ],
        for (final row in fresh.responses)
          [
            row.receipt.rowId, row.receipt.submittedAt.toUtc().toIso8601String(),
            row.receipt.respondentId ?? '',
            row.receipt.activeQuestionIds?.join(' | ') ?? '',
            for (final q in fresh.questions) row.values[q.id]!.text,
          ],
      ];
      final bytes = Uint8List.fromList(encodeFormReportCsv(records));
      await _service.authorize();
      if (!_active(generation)) return;
      if (UniversalPlatform.isWeb) {
        await csv_file.writeCsv(name, bytes);
      } else if (UniversalPlatform.isMobile) {
        final saved = await picker.saveFile(
          dialogTitle: 'databaseForm.exportResponses'.tr(), fileName: name,
          type: FileType.custom, allowedExtensions: const ['csv'], bytes: bytes,
        );
        if (saved == null || saved.trim().isEmpty) return;
      } else {
        await csv_file.writeCsv(path!, bytes);
      }
      if (_active(generation)) {
        ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(
          content: Text('databaseForm.exportReportSuccess'.tr()),
        ),);
      }
    } on FormReportTooLarge {
      error = 'databaseForm.exportReportTooLarge'.tr();
    } catch (_) {
      error = 'databaseForm.exportReportFailed'.tr();
    } finally {
      if (_active(generation)) {
        setState(() { _exporting = false; _error = error; });
        // Do not restore the previous answers after an export/access failure.
        if (error == null) await _loadQuestion(id);
      }
    }
  }

  String _count(num n) => NumberFormat.decimalPattern(context.locale.toLanguageTag()).format(n);

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    final scope = _scope;
    final snapshot = _snapshot;
    return Dialog(
      insetPadding: const EdgeInsets.all(12),
      child: SizedBox(
        width: (size.width - 24).clamp(0, 720).toDouble(),
        height: (size.height - MediaQuery.viewInsetsOf(context).bottom - 24).clamp(1, 780).toDouble(),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 8, 8),
            child: Row(children: [
              Expanded(child: Text('databaseForm.questionAnalysis'.tr(),
                  style: Theme.of(context).textTheme.titleLarge,),),
              IconButton(onPressed: _exporting ? null : _refresh,
                tooltip: 'databaseForm.refreshReport'.tr(), icon: const Icon(Icons.refresh),),
              IconButton(onPressed: () => Navigator.of(context).pop(),
                tooltip: 'databaseForm.close'.tr(), icon: const Icon(Icons.close),),
            ],),
          ),
          const Divider(height: 1),
          if (scope != null && scope.questions.isNotEmpty)
            Padding(
              padding: const EdgeInsets.all(12),
              child: DropdownButton<String>(
                isExpanded: true, value: _selected,
                items: [
                  for (final q in scope.questions)
                    DropdownMenuItem(value: q.id, child: Text(q.title, overflow: TextOverflow.ellipsis)),
                ],
                onChanged: _exporting ? null : (value) {
                  if (value != null) _loadQuestion(value);
                },
              ),
            ),
          if (_error != null)
            Padding(padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),),
          Expanded(
            child: _loading || _exporting
                ? const Center(child: CircularProgressIndicator.adaptive())
                : snapshot != null
                    ? _buildResults(snapshot)
                    : Center(child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: scope?.questions.isEmpty == true
                            ? Text('databaseForm.noReportQuestions'.tr())
                            : TextButton(onPressed: _refresh, child: Text('databaseForm.retryLoad'.tr())),
                      ),),
          ),
          if (snapshot != null && snapshot.responses.isNotEmpty && !_loading && !_exporting)
            Padding(padding: const EdgeInsets.all(12), child: Wrap(
              spacing: 8, runSpacing: 8, alignment: WrapAlignment.end,
              children: [
                OutlinedButton(onPressed: () => _export(all: false),
                  child: Text('databaseForm.exportQuestion'.tr()),),
                FilledButton.icon(onPressed: () => _export(all: true),
                  icon: const Icon(Icons.download_outlined),
                  label: Text('databaseForm.exportResponses'.tr()),),
              ],
            ),),
        ],),
      ),
    );
  }

  String _eligibilityLabel(FormQuestionEligibility status) => switch (status) {
    FormQuestionEligibility.active => 'databaseForm.eligibilityActive'.tr(),
    FormQuestionEligibility.inactive => 'databaseForm.eligibilityInactive'.tr(),
    FormQuestionEligibility.unknown => 'databaseForm.eligibilityUnknown'.tr(),
  };

  Widget _buildResults(FormReportSnapshot snapshot) {
    final question = snapshot.questions.single;
    final responses = snapshot.responses;
    final eligible = responses.where((row) => _eligibilityFilter == null ||
        formQuestionEligibility(row.receipt, question.id) == _eligibilityFilter,).toList();
    final values = eligible.map((row) => row.values[question.id]!);
    final populated = values.where((v) => v.hasValue).length;
    final choices = countFormReportChoices(values);
    final coverage = countQuestionEligibility(responses.map((row) => row.receipt), question.id);
    final numbers = question.type == FieldType.Number ? summarizeFormNumbers(values) : null;
    final search = _search.trim().toLowerCase();
    final matches = eligible.where((row) =>
        search.isEmpty || row.values[question.id]!.text.toLowerCase().contains(search) ||
        row.receipt.rowId.toLowerCase().contains(search) ||
        (row.receipt.respondentId?.contains(search) ?? false),).toList();
    final theme = Theme.of(context);
    return ListView(padding: const EdgeInsets.all(16), children: [
      Text('databaseForm.questionReportScope'.tr(), style: theme.textTheme.bodySmall),
      const SizedBox(height: 12),
      Text('databaseForm.historicalQuestionCoverage'.tr(), style: theme.textTheme.titleMedium),
      Wrap(spacing: 8, runSpacing: 4, children: [
        for (final status in FormQuestionEligibility.values)
          Chip(label: Text('${_eligibilityLabel(status)}: ${_count(coverage[status] ?? 0)}')),
      ],),
      const SizedBox(height: 4),
      Text('databaseForm.historicalCoverageNotice'.tr(), style: theme.textTheme.bodySmall),
      DropdownButton<FormQuestionEligibility?>(
        isExpanded: true,
        value: _eligibilityFilter,
        items: [
          DropdownMenuItem<FormQuestionEligibility?>(value: null,
            child: Text('databaseForm.allEligibility'.tr()),),
          for (final status in FormQuestionEligibility.values)
            DropdownMenuItem<FormQuestionEligibility?>(value: status, child: Text(_eligibilityLabel(status))),
        ],
        onChanged: (value) => setState(() { _eligibilityFilter = value; _shown = 25; }),
      ),
      const SizedBox(height: 12),
      Text('databaseForm.populatedCells'.tr(), style: theme.textTheme.titleMedium),
      Text('${_count(populated)} / ${_count(eligible.length)}', style: theme.textTheme.headlineSmall),
      Text('databaseForm.emptyCells'.tr(namedArgs: {'count': _count(eligible.length - populated)})),
      if (numbers != null) ...[
        const SizedBox(height: 16),
        Text('databaseForm.numericStatistics'.tr(), style: theme.textTheme.titleMedium),
        Text('databaseForm.numericStatisticsScope'.tr(namedArgs: {
          'count': _count(numbers.count), 'excluded': _count(numbers.excluded),
        },),),
        if (numbers.count > 0) ...[
          for (final entry in {
            'databaseForm.numericMin': numbers.minimum,
            'databaseForm.numericMax': numbers.maximum,
            'databaseForm.numericMean': numbers.mean,
            'databaseForm.numericMedian': numbers.median,
          }.entries)
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              title: Text(entry.key.tr()),
              trailing: Text(entry.value == null ? '—' : _count(entry.value!)),
            ),
        ],
      ],
      if (choices.isNotEmpty) ...[
        const SizedBox(height: 16),
        Text('databaseForm.choiceBreakdown'.tr(), style: theme.textTheme.titleMedium),
        for (final choice in choices)
          Padding(padding: const EdgeInsets.symmetric(vertical: 4),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [Expanded(child: Text(choice.label)), Text(_count(choice.count))]),
              LinearProgressIndicator(
                value: eligible.isEmpty ? 0 : choice.count / eligible.length,
                semanticsLabel: choice.label, semanticsValue: _count(choice.count),
              ),
            ],),),
      ],
      const SizedBox(height: 16),
      TextFormField(
        key: ValueKey(question.id), initialValue: _search,
        decoration: InputDecoration(prefixIcon: const Icon(Icons.search),
          hintText: 'databaseForm.searchResponses'.tr(),),
        onChanged: (value) => setState(() { _search = value; _shown = 25; }),
      ),
      const SizedBox(height: 8),
      if (matches.isEmpty) Text('databaseForm.noMatchingResponses'.tr()),
      for (final row in matches.take(_shown))
        ListTile(contentPadding: EdgeInsets.zero,
          title: SelectableText(row.values[question.id]!.hasValue
              ? row.values[question.id]!.text : 'databaseForm.emptyCell'.tr(),),
          subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(formatAppFlowyDate(context, row.receipt.submittedAt.toLocal())),
            Text(row.receipt.respondentId == null
                ? 'databaseForm.respondentNotRecorded'.tr()
                : '${'databaseForm.reportRespondentId'.tr()}: ${row.receipt.respondentId}',),
            if (row.receipt.activeQuestionIds != null)
              Text((row.receipt.activeQuestionIds!.contains(question.id)
                  ? 'databaseForm.questionWasActive'
                  : 'databaseForm.questionWasInactive').tr(),),
          ],),),
      if (matches.length > _shown)
        TextButton(onPressed: () => setState(() => _shown += 25),
          child: Text('databaseForm.loadMoreResponses'.tr()),),
    ],);
  }
}
