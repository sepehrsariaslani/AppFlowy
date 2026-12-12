import 'dart:async';

import 'package:appflowy/plugins/database/application/row/row_comment_repository.dart';
import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';
import 'package:shamsi_date/shamsi_date.dart';
import '../card/feed_ui.dart';

/// Shared entry point for Feed and the native database row detail screens.
/// No per-card network request is made until the user opens a discussion.
class RowCommentButton extends StatelessWidget {
  const RowCommentButton({
    super.key, required this.viewId, required this.rowId, this.compact = false,
  });
  final String viewId, rowId;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final label = 'rowComments.title'.tr();
    void open() => unawaited(showDialog<void>(
      context: context,
      builder: (_) => RowCommentsPanel(viewId: viewId, rowId: rowId),
    ),);
    return compact
        ? IconButton(
            tooltip: label,
            icon: const Icon(Icons.chat_bubble_outline, size: 20),
            onPressed: open,
          )
        : TextButton.icon(
            onPressed: open,
            icon: const Icon(Icons.chat_bubble_outline, size: 18),
            label: Text(label),
          );
  }
}

/// Reuses the same private repository and permission-checked composer in
/// both a dialog and an explicitly expanded Feed discussion.
class RowCommentsPanel extends StatefulWidget {
  const RowCommentsPanel({
    super.key, required this.viewId, required this.rowId,
    this.inline = false, this.onClose,
  });
  final String viewId, rowId;
  final bool inline;
  final VoidCallback? onClose;

  @override
  State<RowCommentsPanel> createState() => _RowCommentsPanelState();
}

class _RowCommentsPanelState extends State<RowCommentsPanel> {
  late final RowCommentRepository _repository = RowCommentRepository(
    viewId: widget.viewId, rowId: widget.rowId,
  );
  late final ViewListener _viewListener = ViewListener(viewId: widget.viewId);
  final _draft = TextEditingController();
  final _focus = FocusNode();
  final _scroll = ScrollController();
  final List<String?> _history = [];
  Timer? _timer;
  RowCommentPage? _page;
  String? _cursor;
  RowComment? _reply;
  RowComment? _editing;
  String? _pendingId;
  String? _errorKey;
  bool _includeResolved = false;
  bool _loading = true;
  bool _saving = false;
  bool _reading = false;
  bool _invalidated = false;
  int _generation = 0;

  @override
  void initState() {
    super.initState();
    _viewListener.start(
      onViewUpdated: (_) => unawaited(_refresh()),
      onViewDeleted: (_) => _invalidate(),
      onViewMoveToTrash: (_) => _invalidate(),
    );
    _timer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (!_saving && !_reading) unawaited(_refresh());
    });
    unawaited(_refresh());
  }

  @override
  void dispose() {
    _generation++;
    _timer?.cancel();
    unawaited(_viewListener.stop());
    _draft.dispose();
    _focus.dispose();
    _scroll.dispose();
    super.dispose();
  }

  void _invalidate() {
    if (!mounted) return;
    _invalidated = true;
    _generation++;
    _timer?.cancel();
    setState(() {
      _page = null;
      _loading = false;
      _saving = false;
      _errorKey = 'rowComments.forbidden';
      _reply = null;
      _editing = null;
      _draft.clear();
    });
  }

  String _failure(Object error) => switch (
    error is RowCommentException ? error.reason : RowCommentFailure.unavailable
  ) {
    RowCommentFailure.forbidden => 'rowComments.forbidden',
    RowCommentFailure.notSupported => 'rowComments.cloudUnavailable',
    RowCommentFailure.invalid => 'rowComments.invalid',
    RowCommentFailure.limit => 'rowComments.limit',
    RowCommentFailure.unavailable => 'rowComments.failed',
  };

  Future<void> _refresh({bool showLoading = false}) async {
    if (!mounted || _invalidated || _saving || _reading) return;
    _reading = true;
    final generation = ++_generation;
    if (showLoading) setState(() { _loading = true; _errorKey = null; });
    try {
      final result = await _repository.list(before: _cursor, includeResolved: _includeResolved);
      if (!mounted || generation != _generation || _invalidated) return;
      setState(() {
        _page = result;
        _errorKey = null;
        _loading = false;
        if (!result.canComment) {
          _reply = null;
          _editing = null;
        }
      });
    } catch (error) {
      if (!mounted || generation != _generation || _invalidated) return;
      setState(() {
        // Do not retain potentially revoked discussion content.
        _page = null;
        _loading = false;
        _errorKey = _failure(error);
        if (_errorKey == 'rowComments.forbidden') {
          _draft.clear();
          _reply = null;
          _editing = null;
          _pendingId = null;
        }
      });
    } finally {
      _reading = false;
    }
  }

  void _navigate(String? cursor, {bool back = false, bool latest = false}) {
    if (_saving || _reading || _invalidated) return;
    if (latest) {
      _history.clear();
    } else if (back) {
      if (_history.isEmpty) return;
      _history.removeLast();
    } else {
      _history.add(_cursor);
    }
    _cursor = cursor;
    if (_scroll.hasClients) _scroll.jumpTo(0);
    unawaited(_refresh(showLoading: true));
  }

  void _cancelDraft() {
    setState(() {
      _reply = null;
      _editing = null;
      _pendingId = null;
      _draft.clear();
    });
  }

  void _beginReply(RowComment comment) {
    if (_saving || _page?.canComment != true) return;
    setState(() {
      if (_editing != null) _draft.clear();
      _editing = null;
      _reply = comment;
      _pendingId = null;
    });
    _focus.requestFocus();
  }

  void _beginEdit(RowComment comment) {
    if (_saving || _page?.canComment != true) return;
    setState(() {
      _reply = null;
      _editing = comment;
      _pendingId = null;
      _draft.text = comment.body;
      _draft.selection = TextSelection.collapsed(offset: _draft.text.length);
    });
    _focus.requestFocus();
  }

  Future<void> _send() async {
    final body = _draft.text.trim();
    if (_saving || _reading || _page?.canComment != true || body.isEmpty) return;
    final edit = _editing;
    final reply = _reply;
    final id = _pendingId ??= RowCommentRepository.newCommentId();
    setState(() { _saving = true; _errorKey = null; });
    try {
      if (edit != null) {
        await _repository.edit(edit.id, body);
      } else {
        await _repository.create(id: id, body: body, replyTo: reply?.id);
      }
      if (!mounted || _invalidated) return;
      _cancelDraft();
      _history.clear();
      _cursor = null;
    } catch (error) {
      if (!mounted || _invalidated) return;
      setState(() => _errorKey = _failure(error));
      if (_errorKey == 'rowComments.forbidden') {
        setState(() { _page = null; _draft.clear(); _reply = null; _editing = null; });
      }
      return;
    } finally {
      if (mounted && !_invalidated) setState(() => _saving = false);
    }
    await _refresh(showLoading: true);
  }

  Future<void> _remove(RowComment comment) async {
    if (_saving || _reading || _page?.canComment != true) return;
    final confirm = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('rowComments.delete'.tr()),
        content: Text('rowComments.deleteConfirm'.tr()),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false),
            child: Text('rowComments.cancel'.tr()),),
          TextButton(onPressed: () => Navigator.pop(context, true),
            child: Text('rowComments.delete'.tr()),),
        ],
      ),
    );
    if (confirm != true || !mounted || _invalidated ||
        _reading || _saving || _page?.canComment != true) {
      return;
    }
    setState(() { _saving = true; _errorKey = null; });
    try {
      await _repository.remove(comment.id);
      if (!mounted || _invalidated) return;
      if (_reply?.id == comment.id || _editing?.id == comment.id) _cancelDraft();
    } catch (error) {
      if (!mounted || _invalidated) return;
      setState(() => _errorKey = _failure(error));
      if (_errorKey == 'rowComments.forbidden') {
        setState(() { _page = null; _draft.clear(); _reply = null; _editing = null; });
      }
      return;
    } finally {
      if (mounted && !_invalidated) setState(() => _saving = false);
    }
    await _refresh();
  }

  Future<void> _resolve(RowComment comment) async {
    if (_saving || _reading || _page?.canComment != true) return;
    setState(() { _saving = true; _errorKey = null; });
    try {
      await _repository.resolve(comment.id, !comment.resolved);
      if (!mounted || _invalidated) return;
      if (_reply?.threadId == comment.threadId || _editing?.threadId == comment.threadId) {
        _cancelDraft();
      }
      _history.clear();
      _cursor = null;
    } catch (error) {
      if (!mounted || _invalidated) return;
      setState(() => _errorKey = _failure(error));
      if (_errorKey == 'rowComments.forbidden') setState(() { _page = null; _draft.clear(); });
      return;
    } finally {
      if (mounted && !_invalidated) setState(() => _saving = false);
    }
    await _refresh();
  }

  String _date(DateTime date) {
    final local = date.toLocal();
    if (context.locale.languageCode == 'fa') {
      try {
        final jalali = Jalali.fromDateTime(local);
        String two(int value) => value.toString().padLeft(2, '0');
        return '${jalali.year}/${two(jalali.month)}/${two(jalali.day)}  '
            '${two(local.hour)}:${two(local.minute)}';
      } catch (_) {
        // Fallback for an out-of-range date.
      }
    }
    return DateFormat.yMMMd().add_Hm().format(local);
  }

  Widget _comment(RowComment comment, RowCommentPage page) {
    final theme = Theme.of(context);
    final own = comment.authorId == page.currentUserId;
    final canReply = page.canComment && !comment.deleted && !comment.resolved;
    final canEdit = page.canComment && !comment.deleted && own;
    final canDelete = page.canComment && !comment.deleted && (own || page.canModerate);
    final canResolve = page.canComment && comment.id == comment.threadId && (own || page.canModerate);
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 3),
      decoration: BoxDecoration(
        border: Border(bottom: BorderSide(color: theme.dividerColor)),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 10),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(children: [
              CircleAvatar(
                radius: 14,
                backgroundColor: theme.colorScheme.surfaceContainerHighest,
                foregroundColor: theme.colorScheme.onSurfaceVariant,
                child: Text(comment.authorName.trim().isEmpty ? '?' :
                  String.fromCharCodes(comment.authorName.trim().runes.take(1)),
                  style: FeedUi.meta(context)?.copyWith(fontWeight: FontWeight.w600),),
              ),
              const SizedBox(width: 8),
              Expanded(child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(comment.authorName.trim().isEmpty
                      ? 'rowComments.unknownAuthor'.tr() : comment.authorName,
                    style: theme.textTheme.titleSmall, maxLines: 1,
                    overflow: TextOverflow.ellipsis,),
                  Text(
                    '${_date(comment.createdAt)}'
                    '${comment.updatedAt.isAfter(comment.createdAt) && !comment.deleted ? ' · ${'rowComments.edited'.tr()}' : ''}',
                    style: FeedUi.meta(context),
                  ),
                ],
              ),),
              if (canEdit || canDelete || canResolve)
                PopupMenuButton<String>(
                  enabled: !_saving && !_reading,
                  tooltip: 'rowComments.actions'.tr(),
                  onSelected: (action) {
                    if (action == 'edit') _beginEdit(comment);
                    if (action == 'delete') unawaited(_remove(comment));
                    if (action == 'resolve') unawaited(_resolve(comment));
                  },
                  itemBuilder: (_) => [
                    if (canEdit) PopupMenuItem(value: 'edit', child: Text('rowComments.edit'.tr())),
                    if (canDelete) PopupMenuItem(value: 'delete', child: Text('rowComments.delete'.tr())),
                    if (canResolve) PopupMenuItem(value: 'resolve', child: Text(
                      (comment.resolved ? 'rowComments.reopen' : 'rowComments.resolve').tr(),),),
                  ],
                ),
            ],),
            if (comment.resolved)
              Text('rowComments.resolved'.tr(), style: theme.textTheme.labelSmall),
            if (comment.replyTo != null)
              Container(
                margin: const EdgeInsets.only(top: 8),
                padding: const EdgeInsets.all(8),
                decoration: BoxDecoration(
                  color: theme.colorScheme.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(6),
                ),
                child: Text(comment.replyPreview ?? 'rowComments.replyUnavailable'.tr(),
                  maxLines: 3, overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall,),
              ),
            const SizedBox(height: 8),
            if (comment.deleted)
              Text('rowComments.deleted'.tr(), style: theme.textTheme.bodySmall)
            else SelectableText(comment.body, style: FeedUi.body(context)),
            if (canReply)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: FeedAction(
                  onPressed: _saving ? null : () => _beginReply(comment),
                  icon: Icons.reply,
                  label: 'rowComments.reply'.tr(),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _composer(RowCommentPage page) {
    if (!page.canComment) {
      return Padding(
        padding: const EdgeInsets.all(12),
        child: Text('rowComments.readOnly'.tr()),
      );
    }
    return Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_reply != null || _editing != null)
            Row(children: [
              Expanded(child: Text(
                _editing != null ? 'rowComments.edit'.tr() :
                  'rowComments.replying'.tr(args: [_reply!.authorName]),
                maxLines: 1, overflow: TextOverflow.ellipsis,
              ),),
              IconButton(
                tooltip: 'rowComments.cancel'.tr(),
                onPressed: _saving ? null : _cancelDraft,
                icon: const Icon(Icons.close, size: 18),
              ),
            ],),
          TextField(
            controller: _draft,
            focusNode: _focus,
            enabled: !_saving,
            minLines: 1,
            maxLines: 3,
            maxLength: 4000,
            onChanged: (_) => setState(() => _pendingId = null),
            decoration: InputDecoration(
              hintText: 'rowComments.placeholder'.tr(),
              border: const OutlineInputBorder(),
            ),
          ),
          Align(
            alignment: AlignmentDirectional.centerEnd,
            child: FilledButton.icon(
              onPressed: _saving || _reading || _draft.text.trim().isEmpty
                  ? null : _send,
              icon: _saving
                  ? const SizedBox.square(dimension: 16,
                      child: CircularProgressIndicator(strokeWidth: 2),)
                  : const Icon(Icons.send_outlined, size: 18),
              label: Text((_editing == null ? 'rowComments.send' : 'rowComments.save').tr()),
            ),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final page = _page;
    final theme = Theme.of(context);
    final media = MediaQuery.of(context);
    final panel = SizedBox(
        width: widget.inline ? double.infinity : 680,
        height: widget.inline
            ? (media.size.height * 0.65).clamp(360.0, 580.0).toDouble()
            : (media.size.height * 0.85).clamp(280.0, 780.0).toDouble(),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsetsDirectional.fromSTEB(16, 8, 8, 8),
              child: Row(children: [
                Expanded(child: Text('rowComments.title'.tr(),
                  style: theme.textTheme.titleLarge,),),
                IconButton(
                  tooltip: 'rowComments.refresh'.tr(),
                  onPressed: _reading || _saving || _invalidated ? null :
                    () => _navigate(null, latest: true),
                  icon: const Icon(Icons.refresh),
                ),
                IconButton(
                  tooltip: 'rowComments.close'.tr(),
                  onPressed: widget.inline ? widget.onClose : () => Navigator.pop(context),
                  icon: const Icon(Icons.close),
                ),
              ],),
            ),
            const Divider(height: 1),
            if (page != null)
              SwitchListTile.adaptive(
                dense: true,
                title: Text('rowComments.showResolved'.tr()),
                value: _includeResolved,
                onChanged: _saving || _reading ? null : (value) {
                  setState(() => _includeResolved = value);
                  _navigate(null, latest: true);
                },
              ),
            if (page?.localOnly == true)
              Padding(
                padding: const EdgeInsets.all(8),
                child: Text('rowComments.localOnly'.tr(),
                  style: theme.textTheme.bodySmall,),
              ),
            if (_errorKey != null)
              Padding(
                padding: const EdgeInsets.all(8),
                child: Text(_errorKey!.tr(),
                  style: TextStyle(color: theme.colorScheme.error),),
              ),
            Expanded(
              child: _loading
                  ? const Center(child: CircularProgressIndicator.adaptive())
                  : page == null
                      ? Center(child: TextButton(
                          onPressed: _invalidated || _reading ? null : () => _refresh(showLoading: true),
                          child: Text('rowComments.retry'.tr()),
                        ),)
                      : page.comments.isEmpty
                          ? Center(child: Text('rowComments.empty'.tr()))
                          : ListView.builder(
                              controller: _scroll,
                              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                              itemCount: page.comments.length,
                              itemBuilder: (context, index) => _comment(page.comments[index], page),
                            ),
            ),
            if (page != null && (_history.isNotEmpty || page.nextCursor != null))
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                TextButton(
                  onPressed: _history.isEmpty || _saving || _reading ? null :
                    () => _navigate(_history.last, back: true),
                  child: Text('rowComments.newer'.tr()),
                ),
                TextButton(
                  onPressed: page.nextCursor == null || _saving || _reading ? null :
                    () => _navigate(page.nextCursor),
                  child: Text('rowComments.older'.tr()),
                ),
              ],),
            if (page != null) ...[
              const Divider(height: 1),
              _composer(page),
            ],
          ],
        ),
      );
    final themed = Theme(data: FeedUi.theme(context), child: panel);
    if (widget.inline) return themed;
    return Dialog(insetPadding: const EdgeInsets.all(12),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(FeedUi.radius)),
      child: themed,);
  }
}
