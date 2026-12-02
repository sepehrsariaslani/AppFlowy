import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/cell/cell_controller.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_controller.dart';
import 'package:appflowy/plugins/database/application/field/field_info.dart';
import 'package:appflowy/plugins/database/domain/cell_service.dart';
import 'package:appflowy/plugins/database/domain/date_cell_service.dart';
import 'package:appflowy/plugins/database/domain/select_option_cell_service.dart';
import 'package:appflowy/plugins/document/application/document_bloc.dart';
import 'package:appflowy/plugins/document/application/document_data_pb_extension.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/actions/mobile_block_action_buttons.dart';
import 'package:appflowy/plugins/document/presentation/editor_plugins/sub_page/sub_page_block_component.dart';
import 'package:appflowy/shared/markdown_to_document.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-database2/protobuf.dart';
import 'package:appflowy_editor/appflowy_editor.dart';
import 'package:appflowy_ui/appflowy_ui.dart';
import 'package:collection/collection.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:universal_platform/universal_platform.dart';

class TemplateButtonBlockKeys {
  const TemplateButtonBlockKeys._();

  static const String type = 'template_button';
  static const String label = 'label';
  static const String markdown = 'markdown';
  static const String action = 'action';
  static const String pageTitle = 'page_title';
  static const String actions = 'actions';
}

class TemplateButtonAction {
  const TemplateButtonAction._();

  static const String insertContent = 'insert_content';
  static const String createChildPage = 'create_child_page';
  static const String setProperty = 'set_property';
  static const String showConfirmation = 'show_confirmation';
}

Node templateButtonNode({
  required String label,
  String markdown = '',
  String action = TemplateButtonAction.insertContent,
  String pageTitle = '',
}) {
  return Node(
    type: TemplateButtonBlockKeys.type,
    attributes: {
      TemplateButtonBlockKeys.label: label,
      TemplateButtonBlockKeys.markdown: markdown,
      TemplateButtonBlockKeys.action: action,
      TemplateButtonBlockKeys.pageTitle: pageTitle,
    },
  );
}

class TemplateButtonBlockComponentBuilder extends BlockComponentBuilder {
  TemplateButtonBlockComponentBuilder({super.configuration});

  @override
  BlockComponentWidget build(BlockComponentContext blockComponentContext) {
    final node = blockComponentContext.node;
    return TemplateButtonBlockComponentWidget(
      key: node.key,
      node: node,
      configuration: configuration,
      showActions: showActions(node),
      actionBuilder: (context, state) => actionBuilder(
        blockComponentContext,
        state,
      ),
      actionTrailingBuilder: (context, state) => actionTrailingBuilder(
        blockComponentContext,
        state,
      ),
    );
  }

  @override
  BlockComponentValidate get validate => (node) =>
      node.children.isEmpty &&
      node.attributes[TemplateButtonBlockKeys.label] is String &&
      (node.attributes[TemplateButtonBlockKeys.label] as String).trim().isNotEmpty &&
      (node.attributes[TemplateButtonBlockKeys.label] as String).length <= 120 &&
      node.attributes[TemplateButtonBlockKeys.markdown] is String &&
      _parseConfiguredActions(node.attributes) != null;
}

class TemplateButtonBlockComponentWidget extends BlockComponentStatefulWidget {
  const TemplateButtonBlockComponentWidget({
    super.key,
    required super.node,
    super.showActions,
    super.actionBuilder,
    super.actionTrailingBuilder,
    super.configuration = const BlockComponentConfiguration(),
  });

  @override
  State<TemplateButtonBlockComponentWidget> createState() =>
      TemplateButtonBlockComponentWidgetState();
}

class TemplateButtonBlockComponentWidgetState
    extends State<TemplateButtonBlockComponentWidget>
    with BlockComponentConfigurable {
  @override
  BlockComponentConfiguration get configuration => widget.configuration;

  @override
  Node get node => widget.node;

  late final EditorState editorState = context.read<EditorState>();
  bool _isRunningAction = false;

  String get label =>
      node.attributes[TemplateButtonBlockKeys.label] as String? ??
      'notionTemplateButton.defaultLabel'.tr();

  String get markdown =>
      node.attributes[TemplateButtonBlockKeys.markdown] as String? ?? '';

  String get action =>
      node.attributes[TemplateButtonBlockKeys.action] as String? ??
      TemplateButtonAction.insertContent;

  String get pageTitle =>
      node.attributes[TemplateButtonBlockKeys.pageTitle] as String? ?? '';

  List<_TemplateButtonActionDraft>? get actions =>
      _parseConfiguredActions(node.attributes);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final appFlowyTheme = AppFlowyTheme.of(context);
    Widget child = Container(
      padding: EdgeInsets.all(appFlowyTheme.spacing.s),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerLow,
        border: Border.all(color: theme.dividerColor),
        borderRadius: BorderRadius.circular(appFlowyTheme.borderRadius.m),
      ),
      child: Wrap(
        spacing: 8,
        runSpacing: 8,
        crossAxisAlignment: WrapCrossAlignment.center,
        children: [
          FilledButton.icon(
            onPressed: editorState.editable && !_isRunningAction
                ? _runAction
                : null,
            icon: _isRunningAction
                ? const SizedBox.square(
                    dimension: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Icon(
                    switch (action) {
                      TemplateButtonAction.createChildPage =>
                        Icons.note_add_outlined,
                      TemplateButtonAction.showConfirmation =>
                        Icons.help_outline,
                      _ => Icons.add,
                    },
                    size: 18,
                  ),
            label: Text(label),
          ),
          if (editorState.editable)
            IconButton(
              tooltip: 'notionTemplateButton.configure'.tr(),
              onPressed: showEditingDialog,
              icon: const Icon(Icons.settings_outlined, size: 20),
            ),
        ],
      ),
    );

    if (widget.showActions && widget.actionBuilder != null) {
      child = BlockComponentActionWrapper(
        node: node,
        actionBuilder: widget.actionBuilder!,
        actionTrailingBuilder: widget.actionTrailingBuilder,
        child: child,
      );
    }

    if (UniversalPlatform.isMobile) {
      child = MobileBlockActionButtons(
        node: node,
        editorState: editorState,
        child: child,
      );
    }

    return Padding(padding: padding, child: child);
  }

  Future<void> _runAction() async {
    if (_isRunningAction || !editorState.editable) return;
    final buttonId = node.id;
    final selectedActions = actions;
    setState(() => _isRunningAction = true);
    try {
      final parentViewId = context.read<DocumentBloc>().documentId;
      final canEdit = await canWriteView(parentViewId);
      if (!mounted) return;
      if (!canEdit) {
        _showActionError('notionTemplateButton.permissionDenied');
        return;
      }
      if (selectedActions == null || selectedActions.isEmpty) {
        _showActionError('notionTemplateButton.invalidConfiguration');
        return;
      }

      var completedActions = 0;
      var insertionAnchorId = buttonId;
      for (final selectedAction in selectedActions) {
        if (!await canWriteView(parentViewId)) {
          _showActionError(completedActions > 0
              ? 'notionTemplateButton.partialFailure'
              : 'notionTemplateButton.permissionDenied');
          return;
        }

        if (selectedAction.type == TemplateButtonAction.showConfirmation) {
          if (!await _confirmAction(selectedAction)) {
            if (completedActions > 0) {
              _showActionError('notionTemplateButton.partialFailure');
            }
            return;
          }
          continue;
        }

        String? failureKey;
        if (selectedAction.type == TemplateButtonAction.setProperty) {
          failureKey = await _setRowProperty(selectedAction);
        } else if (selectedAction.type == TemplateButtonAction.createChildPage) {
          final result = await _createChildPage(
            parentViewId,
            insertionAnchorId,
            selectedAction,
          );
          insertionAnchorId = result.$1 ?? insertionAnchorId;
          failureKey = result.$2;
        } else {
          final result = await _insertTemplate(
            insertionAnchorId,
            selectedAction.markdown,
          );
          insertionAnchorId = result.$1 ?? insertionAnchorId;
          failureKey = result.$2;
        }

        if (failureKey != null) {
          _showActionError(
            completedActions > 0 &&
                    failureKey != 'notionTemplateButton.permissionDenied' &&
                    failureKey != 'notionTemplateButton.createPageRollbackFailed'
                ? 'notionTemplateButton.partialFailure'
                : failureKey,
          );
          return;
        }
        completedActions++;
      }
    } catch (_) {
      _showActionError('notionTemplateButton.partialFailure');
    } finally {
      if (mounted) setState(() => _isRunningAction = false);
    }
  }

  Future<bool> _confirmAction(_TemplateButtonActionDraft step) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text('notionTemplateButton.confirmationTitle'.tr()),
        content: Text(step.confirmationMessage),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text('cancel'.tr()),
          ),
          FilledButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text('notionTemplateButton.continueAction'.tr()),
          ),
        ],
      ),
    );
    return confirmed == true;
  }

  void _showActionError(String key) {
    if (!mounted) return;
    ScaffoldMessenger.maybeOf(context)?.showSnackBar(
      SnackBar(content: Text(key.tr())),
    );
  }

  List<Node> _markdownNodes(String markdownSource) {
    final source = markdownSource.trim();
    if (source.isEmpty) return const [];

    return customMarkdownToDocument(source)
        .root
        .children
        .map((child) => child.deepCopy())
        .toList();
  }

  Future<(String?, String?)> _insertTemplate(
    String afterNodeId,
    String sourceMarkdown,
  ) async {
    try {
      final nodes = _markdownNodes(sourceMarkdown);
      if (nodes.isEmpty) {
        return (null, 'notionTemplateButton.invalidConfiguration');
      }

      final currentNode =
          _findNodeById(editorState.document.root, afterNodeId);
      if (currentNode == null || !editorState.editable) {
        return (null, 'notionTemplateButton.insertFailed');
      }
      final insertPath = currentNode.path.next;
      final transaction = editorState.transaction
        ..insertNodes(insertPath, nodes)
        ..afterSelection = Selection.collapsed(
          Position(path: insertPath.nextNPath(nodes.length - 1)),
        );
      await editorState.apply(transaction);
      final lastNodeId = nodes.last.id;
      if (_findNodeById(editorState.document.root, lastNodeId) == null) {
        return (null, 'notionTemplateButton.insertFailed');
      }
      return (lastNodeId, null);
    } catch (_) {
      return (null, 'notionTemplateButton.insertFailed');
    }
  }

  Future<(String?, String?)> _createChildPage(
    String parentViewId,
    String afterNodeId,
    _TemplateButtonActionDraft step,
  ) async {
    if (step.pageTitle.trim().isEmpty) {
      return (null, 'notionTemplateButton.invalidConfiguration');
    }

    ViewPB? createdView;
    Node? pageReference;
    var referenceInsertAttempted = false;
    var failureKey = 'notionTemplateButton.createPageFailed';
    try {
      final markdownNodes = _markdownNodes(step.markdown);
      final document = Document.blank()..insert([0], markdownNodes);
      final createResult = await ViewBackendService.createView(
        parentViewId: parentViewId,
        name: step.pageTitle.trim(),
        layoutType: ViewLayoutPB.Document,
        initialDataBytes:
            DocumentDataPBFromTo.fromDocument(document)?.writeToBuffer(),
      );
      createdView = createResult.fold((view) => view, (_) => null);
      if (createdView == null) throw StateError('Child page creation failed.');
      if (!mounted) throw StateError('Template editor was closed.');

      // The parent permission may have changed while the page was created.
      final canEdit = await canWriteView(parentViewId);
      if (!mounted) throw StateError('Template editor was closed.');
      if (!canEdit) {
        failureKey = 'notionTemplateButton.permissionDenied';
        throw StateError('Parent page is no longer writable.');
      }

      final currentNode =
          _findNodeById(editorState.document.root, afterNodeId);
      if (currentNode == null || !editorState.editable) {
        throw StateError('Template button is no longer available.');
      }

      pageReference = Node(
        type: SubPageBlockKeys.type,
        attributes: {SubPageBlockKeys.viewId: createdView!.id},
      );
      final transaction = editorState.transaction
        ..insertNode(currentNode.path.next, pageReference!);
      referenceInsertAttempted = true;
      await editorState.apply(transaction);
      if (_findNodeById(editorState.document.root, pageReference!.id) == null) {
        throw StateError('Child page reference was not inserted.');
      }
      return (pageReference!.id, null);
    } catch (_) {
      // If the editor closed during apply, the reference may already have been
      // committed. Keep the child page instead of risking deletion of a linked
      // page when its final state can no longer be inspected.
      final referenceWasInserted = pageReference != null &&
          referenceInsertAttempted &&
          (!mounted ||
              _findNodeById(editorState.document.root, pageReference!.id) !=
                  null);
      if (referenceWasInserted) return (pageReference?.id, null);

      var rollbackFailed = false;
      if (createdView != null) {
        try {
          if (!await canWriteView(parentViewId)) {
            rollbackFailed = true;
          } else {
            rollbackFailed =
                (await ViewBackendService.deleteView(viewId: createdView!.id))
                    .isFailure;
          }
        } catch (_) {
          rollbackFailed = true;
        }
      }
      return (
        null,
        rollbackFailed
            ? 'notionTemplateButton.createPageRollbackFailed'
            : failureKey,
      );
    }
  }

  Future<String?> _setRowProperty(_TemplateButtonActionDraft step) async {
    final bloc = context.read<DocumentBloc>();
    final databaseViewId = bloc.databaseViewId;
    final rowId = bloc.rowId;
    final databaseController = Provider.maybeOf<DatabaseController>(
      context,
      listen: false,
    );
    final fieldController = Provider.maybeOf<FieldController>(
      context,
      listen: false,
    );
    if (databaseViewId == null ||
        rowId == null ||
        fieldController == null ||
        databaseController == null) {
      return 'notionTemplateButton.rowContextRequired';
    }
    if (!await canWriteView(databaseViewId)) {
      return 'notionTemplateButton.permissionDenied';
    }
    final field = fieldController.getField(step.fieldId);
    if (field == null || field.fieldType.value != step.fieldType) {
      return 'notionTemplateButton.fieldChanged';
    }
    if (databaseController.isFormulaField(field.id) ||
        databaseController.isRollupField(field.id) ||
        (field.fieldType == FieldType.RichText &&
            databaseController.shouldProtectRichTextField(field.id))) {
      return 'notionTemplateButton.fieldChanged';
    }

    final value = step.value;
    late final String data;
    switch (field.fieldType) {
      case FieldType.RichText:
      case FieldType.URL:
        if (value is! String) {
          return 'notionTemplateButton.invalidConfiguration';
        }
        data = value;
        break;
      case FieldType.Number:
        if (value is! String || !_isFiniteNumber(value)) {
          return 'notionTemplateButton.invalidConfiguration';
        }
        data = value.trim();
        break;
      case FieldType.DateTime:
        if (value is! int || !_isValidDateTimestamp(value)) {
          return 'notionTemplateButton.invalidConfiguration';
        }
        data = '';
        break;
      case FieldType.Checkbox:
        if (value is! bool) {
          return 'notionTemplateButton.invalidConfiguration';
        }
        data = value ? 'Yes' : 'No';
        break;
      case FieldType.SingleSelect:
        final options = _selectOptionsForField(field);
        final requestedId = value is String ? value : null;
        if (value != null && requestedId == null) {
          return 'notionTemplateButton.invalidConfiguration';
        }
        if (requestedId != null &&
            !options.any((option) => option.id == requestedId)) {
          return 'notionTemplateButton.fieldChanged';
        }
        data = '';
        break;
      case FieldType.MultiSelect:
        final options = _selectOptionsForField(field);
        if (value is! List || value.any((id) => id is! String)) {
          return 'notionTemplateButton.invalidConfiguration';
        }
        final requestedIds = value.cast<String>().toSet();
        if (requestedIds.length != value.length ||
            requestedIds.any(
              (id) => !options.any((option) => option.id == id),
            )) {
          return 'notionTemplateButton.fieldChanged';
        }
        data = '';
        break;
      default:
        return 'notionTemplateButton.fieldChanged';
    }

    if (!await canWriteView(databaseViewId) ||
        !await canWriteView(bloc.documentId)) {
      return 'notionTemplateButton.permissionDenied';
    }
    if (field.fieldType == FieldType.DateTime) {
      final result = await DateCellBackendService(
        viewId: databaseViewId,
        fieldId: field.id,
        rowId: rowId,
      ).update(
        date: DateTime.fromMillisecondsSinceEpoch((value as int) * 1000),
        includeTime: false,
      );
      return result.isFailure ? 'notionTemplateButton.setPropertyFailed' : null;
    }
    if (field.fieldType == FieldType.SingleSelect ||
        field.fieldType == FieldType.MultiSelect) {
      final selectedIds = switch (field.fieldType) {
        FieldType.SingleSelect => value is String ? [value] : const <String>[],
        FieldType.MultiSelect => (value as List).cast<String>(),
        _ => const <String>[],
      };
      final result = await SelectOptionCellBackendService(
        viewId: databaseViewId,
        fieldId: field.id,
        rowId: rowId,
      ).replaceSelection(optionIds: selectedIds);
      return result.isFailure ? 'notionTemplateButton.setPropertyFailed' : null;
    }
    final result = await CellBackendService.updateCell(
      viewId: databaseViewId,
      cellContext: CellContext(fieldId: field.id, rowId: rowId),
      data: data,
    );
    return result.isFailure ? 'notionTemplateButton.setPropertyFailed' : null;
  }

  Node? _findNodeById(Node root, String id) {
    if (root.id == id) return root;
    for (final child in root.children) {
      final found = _findNodeById(child, id);
      if (found != null) return found;
    }
    return null;
  }

  Future<void> showEditingDialog() async {
    if (!editorState.editable) return;
    final documentBloc = context.read<DocumentBloc>();
    final parentViewId = documentBloc.documentId;
    final databaseViewId = documentBloc.databaseViewId;
    final labelController = TextEditingController(text: label);
    final fieldController = Provider.maybeOf<FieldController>(
      context,
      listen: false,
    );
    final fields = fieldController?.fieldInfos ?? const [];
    final actionDrafts = List<_TemplateButtonActionDraft>.from(
      actions ?? const [],
    );
    String? saveErrorKey;
    final draft = await showDialog<_TemplateButtonDraft>(
      context: context,
      builder: (_) => StatefulBuilder(
        builder: (dialogContext, setDialogState) => AlertDialog(
          title: Text('notionTemplateButton.configure'.tr()),
          content: SizedBox(
            width: 520,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: labelController,
                    onChanged: (_) => setDialogState(() => saveErrorKey = null),
                    decoration: InputDecoration(
                      labelText: 'notionTemplateButton.buttonLabel'.tr(),
                      border: const OutlineInputBorder(),
                    ),
                  ),
                  SizedBox(
                    height: AppFlowyTheme.of(dialogContext).spacing.m,
                  ),
                  Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: Text(
                      'notionTemplateButton.actions'.tr(),
                      style: Theme.of(dialogContext).textTheme.titleSmall,
                    ),
                  ),
                  SizedBox(
                    height: AppFlowyTheme.of(dialogContext).spacing.s,
                  ),
                  if (actionDrafts.isEmpty)
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: Text('notionTemplateButton.noActions'.tr()),
                    ),
                  for (var index = 0; index < actionDrafts.length; index++)
                    Card(
                      color: Theme.of(dialogContext)
                          .colorScheme
                          .surfaceContainerLow,
                      child: ListTile(
                        title: Text(actionDrafts[index].localizedTitle),
                        subtitle: Text(
                          actionDrafts[index].summary(fields),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        leading: Text('${index + 1}'),
                        trailing: Wrap(
                          spacing: 0,
                          children: [
                            IconButton(
                              tooltip: 'notionTemplateButton.moveUp'.tr(),
                              onPressed: index == 0
                                  ? null
                                  : () => setDialogState(() {
                                        final action =
                                            actionDrafts.removeAt(index);
                                        actionDrafts.insert(index - 1, action);
                                      }),
                              icon: const Icon(Icons.arrow_upward),
                            ),
                            IconButton(
                              tooltip: 'notionTemplateButton.moveDown'.tr(),
                              onPressed: index == actionDrafts.length - 1
                                  ? null
                                  : () => setDialogState(() {
                                        final action =
                                            actionDrafts.removeAt(index);
                                        actionDrafts.insert(index + 1, action);
                                      }),
                              icon: const Icon(Icons.arrow_downward),
                            ),
                            IconButton(
                              tooltip: 'notionTemplateButton.editAction'.tr(),
                              onPressed: () async {
                                final edited = await _editAction(
                                  dialogContext,
                                  fields,
                                  actionDrafts[index],
                                );
                                if (edited != null) {
                                  setDialogState(
                                    () => actionDrafts[index] = edited,
                                  );
                                }
                              },
                              icon: const Icon(Icons.edit_outlined),
                            ),
                            IconButton(
                              tooltip: 'notionTemplateButton.removeAction'.tr(),
                              onPressed: () => setDialogState(
                                () => actionDrafts.removeAt(index),
                              ),
                              icon: const Icon(Icons.close),
                            ),
                          ],
                        ),
                      ),
                    ),
                  SizedBox(
                    height: AppFlowyTheme.of(dialogContext).spacing.s,
                  ),
                  OutlinedButton.icon(
                    onPressed: actionDrafts.length >= 8
                        ? null
                        : () async {
                            final added = await _editAction(
                              dialogContext,
                              fields,
                              const _TemplateButtonActionDraft.insertContent(),
                            );
                            if (added != null) {
                              setDialogState(() => actionDrafts.add(added));
                            }
                          },
                    icon: const Icon(Icons.add),
                    label: Text('notionTemplateButton.addAction'.tr()),
                  ),
                  if (saveErrorKey != null) ...[
                    SizedBox(
                      height: AppFlowyTheme.of(dialogContext).spacing.s,
                    ),
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: Text(
                        saveErrorKey!.tr(),
                        style: TextStyle(
                          color: Theme.of(dialogContext).colorScheme.error,
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: Text('cancel'.tr()),
            ),
            FilledButton(
              onPressed: () async {
                final trimmedLabel = labelController.text.trim();
                if (trimmedLabel.isEmpty ||
                    trimmedLabel.length > 120 ||
                    actionDrafts.isEmpty ||
                    actionDrafts.length > 8 ||
                    actionDrafts.any((step) => !step.isValid(fields)) ||
                    !_hasActionAfterEveryConfirmation(actionDrafts)) {
                  setDialogState(() {
                    saveErrorKey =
                        'notionTemplateButton.invalidConfiguration';
                  });
                  return;
                }
                if (!await canWriteView(parentViewId) || !mounted) {
                  Navigator.of(dialogContext).pop();
                  _showActionError('notionTemplateButton.permissionDenied');
                  return;
                }
                if (actionDrafts.any(
                  (step) => step.type == TemplateButtonAction.setProperty,
                )) {
                  if (databaseViewId == null ||
                      !await canWriteView(databaseViewId) ||
                      !mounted) {
                    Navigator.of(dialogContext).pop();
                    _showActionError('notionTemplateButton.permissionDenied');
                    return;
                  }
                }
                Navigator.of(dialogContext).pop(
                  _TemplateButtonDraft(
                    label: trimmedLabel,
                    actions: List.unmodifiable(actionDrafts),
                  ),
                );
              },
              child: Text('save'.tr()),
            ),
          ],
        ),
      ),
    );
    labelController.dispose();
    if (draft == null || !mounted) return;

    final firstAction = draft.actions.first;
    final currentNode = _findNodeById(editorState.document.root, node.id);
    if (currentNode == null || !editorState.editable ||
        !await canWriteView(parentViewId) || !mounted) {
      if (mounted) _showActionError('notionTemplateButton.permissionDenied');
      return;
    }
    final transaction = editorState.transaction
      ..updateNode(currentNode, {
        TemplateButtonBlockKeys.label: draft.label,
        TemplateButtonBlockKeys.markdown: firstAction.markdown,
        TemplateButtonBlockKeys.action: firstAction.type,
        TemplateButtonBlockKeys.pageTitle: firstAction.pageTitle,
        TemplateButtonBlockKeys.actions:
            draft.actions.map((step) => step.toJson()).toList(),
      });
    await editorState.apply(transaction);
  }

  Future<_TemplateButtonActionDraft?> _editAction(
    BuildContext dialogContext,
    List<FieldInfo> fields,
    _TemplateButtonActionDraft initial,
  ) {
    return showDialog<_TemplateButtonActionDraft>(
      context: dialogContext,
      builder: (_) => _TemplateButtonActionEditor(
        fields: fields,
        initial: initial,
      ),
    );
  }
}

class _TemplateButtonDraft {
  const _TemplateButtonDraft({
    required this.label,
    required this.actions,
  });

  final String label;
  final List<_TemplateButtonActionDraft> actions;
}

class _TemplateButtonActionDraft {
  const _TemplateButtonActionDraft({
    required this.type,
    this.markdown = '',
    this.pageTitle = '',
    this.confirmationMessage = '',
    this.fieldId = '',
    this.fieldType = -1,
    this.value,
  });

  const _TemplateButtonActionDraft.insertContent()
      : this(type: TemplateButtonAction.insertContent);

  final String type;
  final String markdown;
  final String pageTitle;
  final String confirmationMessage;
  final String fieldId;
  final int fieldType;
  final dynamic value;

  String get localizedTitle => switch (type) {
        TemplateButtonAction.insertContent =>
          'notionTemplateButton.insertContentAction'.tr(),
        TemplateButtonAction.createChildPage =>
          'notionTemplateButton.createChildPageAction'.tr(),
        TemplateButtonAction.setProperty =>
          'notionTemplateButton.setPropertyAction'.tr(),
        TemplateButtonAction.showConfirmation =>
          'notionTemplateButton.showConfirmationAction'.tr(),
        _ => 'notionTemplateButton.invalidConfiguration'.tr(),
      };

  String summary(List<FieldInfo> fields) {
    if (type == TemplateButtonAction.setProperty) {
      final field = fields.where((item) => item.id == fieldId).firstOrNull;
      var renderedValue = '$value';
      if (value is bool) {
        renderedValue = value ? '✓' : '—';
      } else if (value is int && field?.fieldType == FieldType.DateTime) {
        renderedValue = DateTime.fromMillisecondsSinceEpoch(value * 1000)
            .toIso8601String()
            .split('T')
            .first;
      } else if (field?.fieldType == FieldType.SingleSelect ||
          field?.fieldType == FieldType.MultiSelect) {
        try {
          final selectedIds = value is String
              ? {value}
              : value is List
                  ? value.whereType<String>().toSet()
                  : const <String>{};
          final selectedLabels = _selectOptionsForField(field!)
              .where((option) => selectedIds.contains(option.id))
              .map((option) => option.name)
              .toList();
          renderedValue = selectedLabels.isEmpty
              ? 'notionTemplateButton.clearSelection'.tr()
              : selectedLabels.join(', ');
        } catch (_) {
          renderedValue = 'notionTemplateButton.invalidConfiguration'.tr();
        }
      }
      return '${field?.name ?? fieldId}: $renderedValue';
    }
    if (type == TemplateButtonAction.createChildPage) return pageTitle;
    if (type == TemplateButtonAction.showConfirmation) {
      return confirmationMessage;
    }
    return markdown.replaceAll('\n', ' ').trim();
  }

  bool isValid(List<FieldInfo> fields) {
    if (type == TemplateButtonAction.insertContent) {
      return markdown.trim().isNotEmpty && markdown.length <= 100000;
    }
    if (type == TemplateButtonAction.createChildPage) {
      return pageTitle.trim().isNotEmpty &&
          pageTitle.trim().length <= 120 &&
          markdown.length <= 100000;
    }
    if (type == TemplateButtonAction.showConfirmation) {
      return confirmationMessage.trim().isNotEmpty &&
          confirmationMessage.length <= 500;
    }
    if (type != TemplateButtonAction.setProperty || fieldId.isEmpty) {
      return false;
    }
    final field = fields.where((item) => item.id == fieldId).firstOrNull;
    if (field == null || field.fieldType.value != fieldType) return false;
    return switch (field.fieldType) {
      FieldType.RichText || FieldType.URL => value is String,
      FieldType.Number =>
        value is String && _isFiniteNumber(value),
      FieldType.DateTime =>
        value is int && _isValidDateTimestamp(value),
      FieldType.Checkbox => value is bool,
      FieldType.SingleSelect => _isValidSelectSelection(field, value),
      FieldType.MultiSelect => _isValidSelectSelection(field, value),
      _ => false,
    };
  }

  Map<String, dynamic> toJson() => switch (type) {
        TemplateButtonAction.insertContent => {
            'type': type,
            'markdown': markdown,
          },
        TemplateButtonAction.createChildPage => {
            'type': type,
            'page_title': pageTitle,
            'markdown': markdown,
          },
        TemplateButtonAction.showConfirmation => {
            'type': type,
            'message': confirmationMessage,
          },
        TemplateButtonAction.setProperty => {
            'type': type,
            'field_id': fieldId,
            'field_type': fieldType,
            'value': value,
          },
        _ => <String, dynamic>{},
      };

  static _TemplateButtonActionDraft? fromJson(Map<String, dynamic> json) {
    final type = json['type'];
    if (type == TemplateButtonAction.insertContent &&
        _hasOnlyKeys(json, const {'type', 'markdown'}) &&
        json['markdown'] is String &&
        (json['markdown'] as String).length <= 100000) {
      return _TemplateButtonActionDraft(
        type: type as String,
        markdown: json['markdown'] as String,
      );
    }
    if (type == TemplateButtonAction.createChildPage &&
        _hasOnlyKeys(json, const {'type', 'page_title', 'markdown'}) &&
        json['page_title'] is String &&
        (json['page_title'] as String).trim().isNotEmpty &&
        (json['page_title'] as String).length <= 120 &&
        json['markdown'] is String &&
        (json['markdown'] as String).length <= 100000) {
      return _TemplateButtonActionDraft(
        type: type as String,
        pageTitle: json['page_title'] as String,
        markdown: json['markdown'] as String,
      );
    }
    if (type == TemplateButtonAction.showConfirmation &&
        _hasOnlyKeys(json, const {'type', 'message'}) &&
        json['message'] is String &&
        (json['message'] as String).trim().isNotEmpty &&
        (json['message'] as String).length <= 500) {
      return _TemplateButtonActionDraft(
        type: type as String,
        confirmationMessage: json['message'] as String,
      );
    }
    if (type == TemplateButtonAction.setProperty &&
        _hasOnlyKeys(json, const {'type', 'field_id', 'field_type', 'value'}) &&
        json.containsKey('value') &&
        json['field_id'] is String &&
        (json['field_id'] as String).isNotEmpty &&
        json['field_id'].length <= 256 &&
        json['field_type'] is int &&
        const {0, 1, 2, 3, 4, 5, 6}.contains(json['field_type']) &&
        ((json['field_type'] == 5 &&
                json['value'] is bool) ||
            (json['field_type'] == 2 &&
                json['value'] is int &&
                _isValidDateTimestamp(json['value'] as int)) ||
            (json['field_type'] == 3 &&
                (json['value'] == null ||
                    json['value'] is String &&
                        (json['value'] as String).length <= 256)) ||
            (json['field_type'] == 4 &&
                json['value'] is List &&
                (json['value'] as List).length <= 100 &&
                (json['value'] as List).every(
                  (id) => id is String && id.isNotEmpty && id.length <= 256,
                ) &&
                (json['value'] as List).toSet().length ==
                    (json['value'] as List).length) ||
            (json['field_type'] != 2 &&
                json['field_type'] != 3 &&
                json['field_type'] != 4 &&
                json['field_type'] != 5 &&
                json['value'] is String &&
                (json['value'] as String).length <= 100000)) &&
        (json['field_type'] != 1 ||
            _isFiniteNumber(json['value'] as String))) {
      return _TemplateButtonActionDraft(
        type: type as String,
        fieldId: json['field_id'] as String,
        fieldType: json['field_type'] as int,
        value: json['value'],
      );
    }
    return null;
  }
}

List<_TemplateButtonActionDraft>? _parseConfiguredActions(
  Map<dynamic, dynamic> attributes,
) {
  final rawActions = attributes[TemplateButtonBlockKeys.actions];
  if (rawActions == null) {
    final legacyType = attributes[TemplateButtonBlockKeys.action];
    final legacyMarkdown = attributes[TemplateButtonBlockKeys.markdown];
    final legacyPageTitle = attributes[TemplateButtonBlockKeys.pageTitle];
    if (legacyType == TemplateButtonAction.insertContent &&
        legacyMarkdown is String && legacyMarkdown.length <= 100000) {
      return [
        _TemplateButtonActionDraft(
          type: TemplateButtonAction.insertContent,
          markdown: legacyMarkdown,
        ),
      ];
    }
    if (legacyType == TemplateButtonAction.createChildPage &&
        legacyMarkdown is String &&
        legacyMarkdown.length <= 100000 &&
        legacyPageTitle is String &&
        legacyPageTitle.trim().isNotEmpty &&
        legacyPageTitle.length <= 120) {
      return [
        _TemplateButtonActionDraft(
          type: TemplateButtonAction.createChildPage,
          markdown: legacyMarkdown,
          pageTitle: legacyPageTitle,
        ),
      ];
    }
    return null;
  }
  if (rawActions is! List || rawActions.isEmpty || rawActions.length > 8) {
    return null;
  }
  final result = <_TemplateButtonActionDraft>[];
  for (final raw in rawActions) {
    if (raw is! Map) return null;
    _TemplateButtonActionDraft? step;
    try {
      step = _TemplateButtonActionDraft.fromJson(
        Map<String, dynamic>.from(raw),
      );
    } catch (_) {
      return null;
    }
    if (step == null) return null;
    result.add(step);
  }
  return _hasActionAfterEveryConfirmation(result) ? result : null;
}

bool _hasOnlyKeys(Map<String, dynamic> json, Set<String> allowed) =>
    json.keys.every(allowed.contains);

bool _isFiniteNumber(String value) {
  final number = double.tryParse(value.trim());
  return number != null && number.isFinite;
}

List<SelectOptionPB> _selectOptionsForField(FieldInfo field) =>
    switch (field.fieldType) {
      FieldType.SingleSelect =>
        SingleSelectTypeOptionPB.fromBuffer(field.field.typeOptionData).options,
      FieldType.MultiSelect =>
        MultiSelectTypeOptionPB.fromBuffer(field.field.typeOptionData).options,
      _ => const <SelectOptionPB>[],
    };

bool _isValidSelectSelection(FieldInfo field, Object? value) {
  Set<String>? requestedIds;
  if (field.fieldType == FieldType.SingleSelect) {
    if (value == null) {
      requestedIds = const {};
    } else if (value is String && value.isNotEmpty && value.length <= 256) {
      requestedIds = {value};
    }
  } else if (field.fieldType == FieldType.MultiSelect &&
      value is List &&
      value.length <= 100) {
    if (value.every(
      (id) => id is String && id.isNotEmpty && id.length <= 256,
    )) {
      final ids = value.cast<String>().toSet();
      if (ids.length == value.length) requestedIds = ids;
    }
  }
  if (requestedIds == null) return false;
  try {
    final availableIds = _selectOptionsForField(field)
        .map((option) => option.id)
        .where((id) => id.isNotEmpty)
        .toSet();
    return availableIds.containsAll(requestedIds);
  } catch (_) {
    return false;
  }
}

bool _isValidDateTimestamp(int value) =>
    value >= -62135596800 && value <= 253402300799;

class _TemplateButtonActionEditor extends StatefulWidget {
  const _TemplateButtonActionEditor({
    required this.fields,
    required this.initial,
  });

  final List<FieldInfo> fields;
  final _TemplateButtonActionDraft initial;

  @override
  State<_TemplateButtonActionEditor> createState() =>
      _TemplateButtonActionEditorState();
}

class _TemplateButtonActionEditorState
    extends State<_TemplateButtonActionEditor> {
  String? _errorKey;
  late final TextEditingController _markdownController =
      TextEditingController(text: widget.initial.markdown);
  late final TextEditingController _pageTitleController =
      TextEditingController(text: widget.initial.pageTitle);
  late final TextEditingController _confirmationController =
      TextEditingController(text: widget.initial.confirmationMessage);
  late final TextEditingController _propertyValueController =
      TextEditingController(
        text: widget.initial.value is String ? widget.initial.value as String : '',
      );
  late String _type = widget.initial.type;
  late String? _fieldId = widget.initial.fieldId.isNotEmpty
      ? widget.initial.fieldId
      : _supportedFields.firstOrNull?.id;
  late bool _checkboxValue = widget.initial.value == true;
  late String? _singleSelectOptionId = widget.initial.value is String
      ? widget.initial.value as String
      : null;
  late Set<String> _multiSelectOptionIds = widget.initial.value is List
      ? (widget.initial.value as List).whereType<String>().toSet()
      : <String>{};
  late DateTime? _dateValue = widget.initial.value is int &&
          _isValidDateTimestamp(widget.initial.value as int)
      ? DateTime.fromMillisecondsSinceEpoch(
          (widget.initial.value as int) * 1000,
        )
      : null;

  List<FieldInfo> get _supportedFields => widget.fields
      .where((field) => const {
            FieldType.RichText,
            FieldType.Number,
            FieldType.DateTime,
            FieldType.Checkbox,
            FieldType.URL,
            FieldType.SingleSelect,
            FieldType.MultiSelect,
          }.contains(field.fieldType))
      .toList();

  List<SelectOptionPB> _optionsFor(FieldInfo? field) {
    if (field == null) return const [];
    try {
      return _selectOptionsForField(field);
    } catch (_) {
      return const [];
    }
  }

  @override
  void dispose() {
    _markdownController.dispose();
    _pageTitleController.dispose();
    _confirmationController.dispose();
    _propertyValueController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final appFlowyTheme = AppFlowyTheme.of(context);
    final selectedField = _supportedFields
        .where((field) => field.id == _fieldId)
        .firstOrNull;
    final selectedFieldOptions = _optionsFor(selectedField);
    final actionTypes = [
      TemplateButtonAction.insertContent,
      TemplateButtonAction.createChildPage,
      TemplateButtonAction.showConfirmation,
      if (_supportedFields.isNotEmpty) TemplateButtonAction.setProperty,
    ];
    return AlertDialog(
      title: Text('notionTemplateButton.action'.tr()),
      content: SizedBox(
        width: 440,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              DropdownButtonFormField<String>(
                value: actionTypes.contains(_type) ? _type : actionTypes.first,
                decoration: InputDecoration(
                  labelText: 'notionTemplateButton.action'.tr(),
                  border: const OutlineInputBorder(),
                ),
                items: [
                  for (final type in actionTypes)
                    DropdownMenuItem(
                      value: type,
                      child: Text(_actionTitle(type)),
                    ),
                ],
                onChanged: (value) {
                  if (value != null) setState(() => _type = value);
                },
              ),
              if (_type == TemplateButtonAction.setProperty) ...[
                SizedBox(height: appFlowyTheme.spacing.m),
                DropdownButtonFormField<String>(
                  value: _supportedFields.any((field) => field.id == _fieldId)
                      ? _fieldId
                      : null,
                  decoration: InputDecoration(
                    labelText: 'notionTemplateButton.property'.tr(),
                    border: const OutlineInputBorder(),
                  ),
                  items: [
                    for (final field in _supportedFields)
                      DropdownMenuItem(
                        value: field.id,
                        child: Text(field.name),
                      ),
                  ],
                  onChanged: (value) => setState(() {
                    _fieldId = value;
                    _checkboxValue = false;
                    _singleSelectOptionId = null;
                    _multiSelectOptionIds = <String>{};
                    _dateValue = null;
                    _propertyValueController.clear();
                  }),
                ),
                SizedBox(height: appFlowyTheme.spacing.m),
              if (selectedField?.fieldType == FieldType.SingleSelect)
                DropdownButtonFormField<String>(
                  value: selectedFieldOptions
                          .any((option) => option.id == _singleSelectOptionId)
                      ? _singleSelectOptionId
                      : '',
                  decoration: InputDecoration(
                    labelText: 'notionTemplateButton.selectOption'.tr(),
                    border: const OutlineInputBorder(),
                  ),
                  items: [
                    DropdownMenuItem(
                      value: '',
                      child: Text('notionTemplateButton.clearSelection'.tr()),
                    ),
                    for (final option in selectedFieldOptions)
                      DropdownMenuItem(
                        value: option.id,
                        child: Text(option.name),
                      ),
                  ],
                  onChanged: (value) => setState(
                    () => _singleSelectOptionId =
                        value == null || value.isEmpty ? null : value,
                  ),
                )
              else if (selectedField?.fieldType == FieldType.MultiSelect)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: Text('notionTemplateButton.selectOptions'.tr()),
                    ),
                    SizedBox(height: appFlowyTheme.spacing.xs),
                    _MultiSelectOptionPicker(
                      options: selectedFieldOptions,
                      selectedIds: _multiSelectOptionIds,
                      onChanged: (value) => setState(
                        () => _multiSelectOptionIds = value,
                      ),
                    ),
                  ],
                )
              else if (selectedField?.fieldType == FieldType.Checkbox)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _checkboxValue,
                  title: Text('notionTemplateButton.checkboxValue'.tr()),
                  onChanged: (value) => setState(
                    () => _checkboxValue = value ?? false,
                  ),
                )
              else if (selectedField?.fieldType == FieldType.DateTime)
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      final today = DateTime.now();
                      final date = await showDatePicker(
                        context: context,
                        initialDate: _dateValue ?? today,
                        firstDate: DateTime(1),
                        lastDate: DateTime(9999, 12, 31),
                      );
                      if (date != null && mounted) {
                        setState(() => _dateValue = date);
                      }
                    },
                    icon: const Icon(Icons.calendar_today_outlined),
                    label: Text(
                      _dateValue == null
                          ? 'notionTemplateButton.selectDate'.tr()
                          : MaterialLocalizations.of(context)
                              .formatMediumDate(_dateValue!),
                    ),
                  ),
                )
              else
                TextField(
                  controller: _propertyValueController,
                  keyboardType: selectedField?.fieldType == FieldType.Number
                      ? const TextInputType.numberWithOptions(decimal: true)
                      : TextInputType.text,
                  decoration: InputDecoration(
                    labelText: 'notionTemplateButton.propertyValue'.tr(),
                    helperText: selectedField?.fieldType == FieldType.Number
                        ? 'notionTemplateButton.numberHint'.tr()
                        : null,
                    border: const OutlineInputBorder(),
                  ),
                ),
              ],
              if (_type == TemplateButtonAction.createChildPage) ...[
                SizedBox(height: appFlowyTheme.spacing.m),
                TextField(
                  controller: _pageTitleController,
                  decoration: InputDecoration(
                    labelText: 'notionTemplateButton.pageTitle'.tr(),
                    border: const OutlineInputBorder(),
                  ),
                ),
              ],
              if (_type == TemplateButtonAction.showConfirmation) ...[
                SizedBox(height: appFlowyTheme.spacing.m),
                TextField(
                  controller: _confirmationController,
                  maxLength: 500,
                  minLines: 2,
                  maxLines: 5,
                  keyboardType: TextInputType.multiline,
                  decoration: InputDecoration(
                    labelText: 'notionTemplateButton.confirmationPrompt'.tr(),
                    border: const OutlineInputBorder(),
                  ),
                ),
              ],
              if (_type == TemplateButtonAction.insertContent ||
                  _type == TemplateButtonAction.createChildPage) ...[
                SizedBox(height: appFlowyTheme.spacing.m),
                TextField(
                  controller: _markdownController,
                  minLines: 5,
                  maxLines: 12,
                  keyboardType: TextInputType.multiline,
                  decoration: InputDecoration(
                    labelText: _type == TemplateButtonAction.createChildPage
                        ? 'notionTemplateButton.pageContent'.tr()
                        : 'notionTemplateButton.templateContent'.tr(),
                    helperText: 'notionTemplateButton.markdownHint'.tr(),
                    alignLabelWithHint: true,
                    border: const OutlineInputBorder(),
                  ),
                ),
              ],
              if (_errorKey != null) ...[
                SizedBox(height: appFlowyTheme.spacing.s),
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    _errorKey!.tr(),
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: Text('cancel'.tr()),
        ),
        FilledButton(
          onPressed: () {
            final field = _supportedFields
                .where((item) => item.id == _fieldId)
                .firstOrNull;
            final value = switch (field?.fieldType) {
              FieldType.Checkbox => _checkboxValue,
              FieldType.Number => _propertyValueController.text.trim(),
              FieldType.DateTime =>
                _dateValue?.millisecondsSinceEpoch == null
                    ? null
                    : _dateValue!.millisecondsSinceEpoch ~/ 1000,
              FieldType.SingleSelect => _singleSelectOptionId,
              FieldType.MultiSelect => _multiSelectOptionIds.toList()..sort(),
              FieldType.RichText || FieldType.URL =>
                _propertyValueController.text,
              _ => null,
            };
            final draft = _TemplateButtonActionDraft(
              type: _type,
              markdown: _markdownController.text,
              pageTitle: _pageTitleController.text.trim(),
              confirmationMessage: _confirmationController.text.trim(),
              fieldId: field?.id ?? '',
              fieldType: field?.fieldType.value ?? -1,
              value: value,
            );
            if (!draft.isValid(widget.fields)) {
              setState(
                () => _errorKey = 'notionTemplateButton.invalidConfiguration',
              );
              return;
            }
            Navigator.pop(context, draft);
          },
          child: Text('save'.tr()),
        ),
      ],
    );
  }
}

class _MultiSelectOptionPicker extends StatelessWidget {
  const _MultiSelectOptionPicker({
    required this.options,
    required this.selectedIds,
    required this.onChanged,
  });

  final List<SelectOptionPB> options;
  final Set<String> selectedIds;
  final ValueChanged<Set<String>> onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = AppFlowyTheme.of(context);
    if (options.isEmpty) {
      return Align(
        alignment: AlignmentDirectional.centerStart,
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: theme.spacing.s),
          child: Text('notionTemplateButton.noSelectOptions'.tr()),
        ),
      );
    }

    return ConstrainedBox(
      constraints: const BoxConstraints(maxHeight: 220),
      child: ListView.builder(
        shrinkWrap: true,
        itemCount: options.length,
        itemBuilder: (context, index) {
          final option = options[index];
          return CheckboxListTile(
            dense: true,
            contentPadding: EdgeInsetsDirectional.only(
              start: theme.spacing.xs,
              end: theme.spacing.xs,
            ),
            value: selectedIds.contains(option.id),
            title: Text(option.name),
            onChanged: (selected) {
              final next = Set<String>.from(selectedIds);
              if (selected == true) {
                next.add(option.id);
              } else {
                next.remove(option.id);
              }
              onChanged(next);
            },
          );
        },
      ),
    );
  }
}

String _actionTitle(String type) => switch (type) {
      TemplateButtonAction.insertContent =>
        'notionTemplateButton.insertContentAction'.tr(),
      TemplateButtonAction.createChildPage =>
        'notionTemplateButton.createChildPageAction'.tr(),
      TemplateButtonAction.setProperty =>
        'notionTemplateButton.setPropertyAction'.tr(),
      TemplateButtonAction.showConfirmation =>
        'notionTemplateButton.showConfirmationAction'.tr(),
      _ => 'notionTemplateButton.invalidConfiguration'.tr(),
    };

bool _hasActionAfterEveryConfirmation(
  List<_TemplateButtonActionDraft> actions,
) {
  for (var index = 0; index < actions.length; index++) {
    if (actions[index].type == TemplateButtonAction.showConfirmation &&
        !actions.skip(index + 1).any(
          (action) => action.type != TemplateButtonAction.showConfirmation,
        )) {
      return false;
    }
  }
  return true;
}
