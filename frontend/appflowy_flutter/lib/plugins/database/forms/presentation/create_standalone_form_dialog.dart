import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/domain/database_view_service.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flowy_infra/uuid.dart';
import 'package:flutter/material.dart';

/// Creates a separate native database, not a linked view of the source.
class CreateStandaloneFormDialog extends StatefulWidget {
  const CreateStandaloneFormDialog({super.key, required this.sourceViewId});
  final String sourceViewId;

  @override
  State<CreateStandaloneFormDialog> createState() => _CreateStandaloneFormDialogState();
}

class _CreateStandaloneFormDialogState extends State<CreateStandaloneFormDialog> {
  final _name = TextEditingController();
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
      final sourceResult = await ViewBackendService.getView(widget.sourceViewId);
      if (sourceResult.isFailure) throw StateError('Source unavailable');
      final source = sourceResult.getOrThrow();
      final parentId = source.parentViewId;
      if (parentId.isEmpty || parentId == source.id) {
        throw StateError('Parent unavailable');
      }
      final parentResult = await ViewBackendService.getView(parentId);
      if (parentResult.isFailure) throw StateError('Parent unavailable');
      final parent = parentResult.getOrThrow();
      // A child of a database would be interpreted as a linked database tab.
      // Only a document/space parent is supported for this creation entry.
      if (parent.layout != ViewLayoutPB.Document ||
          !await RustPageAccessLevelRepositoryImpl().canReadPage(parentId) ||
          !await canWriteView(parentId) ||
          !await canWriteView(source.id)) {
        throw StateError('Creation permission unavailable');
      }
      final fresh = await ViewBackendService.getView(source.id);
      if (fresh.isFailure || fresh.getOrThrow().parentViewId != parentId) {
        throw StateError('Source moved');
      }
      if (!mounted) return;
      if (!await canWriteView(parentId) || !mounted) {
        throw StateError('Parent permission changed');
      }

      requested = true;
      // Use the ordinary create path without database_id. Keep the requested
      // ID to verify an ambiguous create result, never retry create blindly.
      try {
        await ViewBackendService.createView(
          layoutType: ViewLayoutPB.Grid,
          parentViewId: parentId,
          name: title,
          extra: standaloneFormViewExtra(),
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
      final originalDatabase = await DatabaseViewBackendService(viewId: source.id).getDatabaseId();
      final newDatabase = await DatabaseViewBackendService(viewId: created.id).getDatabaseId();
      if (originalDatabase.isFailure || newDatabase.isFailure ||
          newDatabase.getOrThrow().isEmpty ||
          originalDatabase.getOrThrow() == newDatabase.getOrThrow() ||
          !await RustPageAccessLevelRepositoryImpl().canReadPage(created.id)) {
        throw StateError('Independent database could not be verified');
      }
      if (mounted) Navigator.of(context).pop(created);
    } catch (_) {
      if (mounted) setState(() {
        _outcomeUnknown = requested;
        _error = (requested
            ? 'databaseForm.standaloneOutcomeUnknown'
            : 'databaseForm.standaloneParentUnavailable').tr();
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: AlertDialog(
      title: Text('databaseForm.createStandalone'.tr()),
      content: SizedBox(
        width: 420,
        child: SingleChildScrollView(child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('databaseForm.standaloneCreateDescription'.tr()),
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
        )),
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
              : Text('databaseForm.createStandalone'.tr()),
        ),
      ],
    ),
  );
}
