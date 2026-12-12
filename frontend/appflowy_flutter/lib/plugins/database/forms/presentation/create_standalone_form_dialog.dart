import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/plugins/database/forms/form_linked_source_guard.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/uuid.dart';
import 'package:flutter/material.dart';

/// Creates a separate native database, not a linked view of the source.
class CreateStandaloneFormDialog extends StatefulWidget {
  const CreateStandaloneFormDialog({super.key, this.sourceViewId, this.parentViewId, this.linked = false, this.initialName})
      : assert((sourceViewId == null) != (parentViewId == null)),
        assert(!linked || sourceViewId != null);
  final String? sourceViewId;
  final String? parentViewId;
  final bool linked;
  final String? initialName;

  @override
  State<CreateStandaloneFormDialog> createState() => _CreateStandaloneFormDialogState();
}

class _CreateStandaloneFormDialogState extends State<CreateStandaloneFormDialog> {
  late final _name = TextEditingController(text: widget.initialName);
  late final String _newViewId = uuid();
  bool _busy = false;
  bool _outcomeUnknown = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    if (_busy || _outcomeUnknown) return;
    final title = _name.text.trim();
    if (title.isEmpty || title.runes.length > 200) {
      setState(() => _error = 'databaseForm.standaloneNameRequired'.tr());
      return;
    }
    setState(() { _busy = true; _error = null; });
    var requested = false;
    try {
      final access = RustPageAccessLevelRepositoryImpl();
      final sourceId = widget.sourceViewId;
      ViewPB? source;
      if (sourceId != null) {
        final result = await ViewBackendService.getView(sourceId);
        if (result.isFailure || !await access.canReadPage(sourceId) ||
            !await canWriteView(sourceId)) {
          throw StateError('Source unavailable');
        }
        source = result.getOrThrow();
      }
      final parentId = widget.linked ? source!.id : (widget.parentViewId ?? source!.parentViewId);
      if (parentId.isEmpty || (!widget.linked && parentId == source?.id)) {
        throw StateError('Parent unavailable');
      }
      final parentResult = await ViewBackendService.getView(parentId);
      if (parentResult.isFailure || !await access.canReadPage(parentId) ||
          !await canWriteView(parentId)) {
        throw StateError('Parent unavailable');
      }
      if (!widget.linked && parentResult.getOrThrow().layout != ViewLayoutPB.Document) {
        throw StateError('Parent must be a document or space');
      }
      String? sourceDatabaseId;
      if (source != null) {
        final database = await DatabaseViewBackendService(viewId: source.id).getDatabaseId();
        if (database.isFailure || database.getOrThrow().isEmpty) {
          throw StateError('Source database unavailable');
        }
        sourceDatabaseId = database.getOrThrow();
        final fresh = await ViewBackendService.getView(source.id);
        if (fresh.isFailure || fresh.getOrThrow().parentViewId != source.parentViewId) {
          throw StateError('Source moved');
        }
      }
      if (widget.linked && !await canUseLinkedFormSource(parentId, write: true)) {
        throw StateError('Linked form source unavailable');
      }
      if (!mounted || !await canWriteView(parentId) || !mounted) return;

      requested = true;
      // Use the ordinary create path without database_id. Keep the requested
      // ID to verify an ambiguous create result, never retry create blindly.
      try {
        await ViewBackendService.createView(
          layoutType: ViewLayoutPB.Grid,
          parentViewId: parentId,
          name: title,
          ext: widget.linked ? {'database_id': sourceDatabaseId!} : const {},
          extra: standaloneFormViewExtra(linkedSourceId: widget.linked ? parentId : null),
          viewId: _newViewId,
        );
      } catch (_) {
        // The native create can have committed before returning an error.
      }
      final verify = await ViewBackendService.getView(_newViewId);
      if (verify.isFailure) throw StateError('Creation outcome unknown');
      final created = verify.getOrThrow();
      if (created.id != _newViewId || created.parentViewId != parentId ||
          !isStandaloneFormView(created)) {
        throw StateError('Unexpected created view');
      }
      final newDatabase = await DatabaseViewBackendService(viewId: created.id).getDatabaseId();
      if (newDatabase.isFailure || newDatabase.getOrThrow().isEmpty ||
          (widget.linked
              ? newDatabase.getOrThrow() != sourceDatabaseId || linkedFormSourceId(created) != parentId
              : newDatabase.getOrThrow() == sourceDatabaseId || linkedFormSourceId(created) != null) ||
          !await access.canReadPage(created.id) ||
          !await canUseFormSource(created, write: true)) {
        throw StateError('Database identity could not be verified');
      }
      if (mounted) Navigator.of(context).pop(created);
    } catch (_) {
      if (mounted) {
        setState(() {
          _outcomeUnknown = requested;
          _error = (requested
              ? 'databaseForm.standaloneOutcomeUnknown'
              : widget.linked ? 'databaseForm.linkedFormUnavailable' : 'databaseForm.standaloneParentUnavailable').tr();
        });
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: AlertDialog(
      title: Text((widget.linked ? 'databaseForm.createLinkedForm' : 'databaseForm.createStandalone').tr()),
      content: SizedBox(
        width: 420,
        child: SingleChildScrollView(child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text((widget.linked ? 'databaseForm.linkedFormDescription' : 'databaseForm.standaloneCreateDescription').tr()),
            const SizedBox(height: 12),
            TextField(
              controller: _name,
              enabled: !_busy && !_outcomeUnknown,
              decoration: InputDecoration(labelText: 'databaseForm.standaloneName'.tr()),
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _create(),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
            ],
          ],
        ),),
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: Text('databaseForm.close'.tr()),
        ),
        FilledButton(
          onPressed: _busy || _outcomeUnknown ? null : _create,
          child: _busy
              ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : Text((widget.linked ? 'databaseForm.createLinkedForm' : 'databaseForm.createStandalone').tr()),
        ),
      ],
    ),
  );
}
