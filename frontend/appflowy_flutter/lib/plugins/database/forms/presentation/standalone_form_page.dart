import 'package:appflowy/features/page_access_level/data/repositories/rust_page_access_level_repository_impl.dart';
import 'package:appflowy/features/page_access_level/data/view_write_guard.dart';
import 'package:appflowy/plugins/database/application/database_controller.dart';
import 'package:appflowy/plugins/database/forms/form_standalone_metadata.dart';
import 'package:appflowy/plugins/database/forms/form_linked_source_guard.dart';
import 'package:appflowy/plugins/database/forms/presentation/database_form_dialog.dart';
import 'package:appflowy/plugins/database/widgets/formula/computed_property_dialog_theme.dart';
import 'package:appflowy/workspace/application/view/view_service.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/view.pb.dart';
import 'package:easy_localization/easy_localization.dart';
import 'package:flutter/material.dart';

/// The tab owns its controller. This page borrows it and never disposes it.
class StandaloneFormPage extends StatefulWidget {
  const StandaloneFormPage({
    super.key,
    required this.view,
    required this.controller,
    required this.shrinkWrap,
    required this.tableBuilder,
    this.initialRowId,
  });

  final ViewPB view;
  final DatabaseController controller;
  final bool shrinkWrap;
  final WidgetBuilder tableBuilder;
  final String? initialRowId;

  @override
  State<StandaloneFormPage> createState() => _StandaloneFormPageState();
}

class _StandaloneFormPageState extends State<StandaloneFormPage> {
  late Future<bool> _ready;
  late bool _table;

  @override
  void initState() {
    super.initState();
    _table = widget.initialRowId != null;
    _ready = _prepare();
  }

  Future<bool> _prepare() async {
    try {
      final controller = widget.controller;
      final access = RustPageAccessLevelRepositoryImpl();
      if (controller.isDisposed || !await access.canReadPage(widget.view.id) ||
          !await canWriteView(widget.view.id)) {
        return false;
      }
      final latest = await ViewBackendService.getView(widget.view.id);
      if (latest.isFailure || !isStandaloneFormView(latest.getOrThrow()) ||
          !await canUseFormSource(latest.getOrThrow(), write: true) ||
          !mounted || controller.isDisposed) {
        return false;
      }
      // The form needs actual database fields before reading configuration.
      // The GridPage itself opens the controller when table mode is selected.
      if (!_table) {
        final opened = await controller.open();
        if (opened.isFailure || !mounted || controller.isDisposed) return false;
      }
      if (!await access.canReadPage(widget.view.id) ||
          !await canWriteView(widget.view.id) || !mounted || controller.isDisposed) {
        return false;
      }
      if (!_table) controller.setIsLoading(false);
      return true;
    } catch (_) {
      return false;
    }
  }

  void _switch(bool table) {
    setState(() {
      _table = table;
      _ready = _prepare();
    });
  }

  @override
  Widget build(BuildContext context) {
    final child = FutureBuilder<bool>(
      future: _ready,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator.adaptive());
        }
        if (snapshot.data != true) {
          return Center(child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Text('databaseForm.standaloneUnavailable'.tr(), textAlign: TextAlign.center),
              TextButton(onPressed: () => _switch(_table),
                child: Text('databaseForm.retryLoad'.tr()),),
            ],),
          ),);
        }
        if (_table) {
          final grid = widget.tableBuilder(context);
          return Column(
            mainAxisSize: widget.shrinkWrap ? MainAxisSize.min : MainAxisSize.max,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(12, 4, 12, 4),
                child: Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: TextButton.icon(
                    onPressed: () => _switch(false),
                    icon: const Icon(Icons.dynamic_form_outlined),
                    label: Text('databaseForm.standaloneOpenForm'.tr()),
                  ),
                ),
              ),
              if (widget.shrinkWrap) grid else Expanded(child: grid),
            ],
          );
        }
        final form = Center(child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 760),
          child: Theme(
            data: databaseFeatureTheme(context),
            child: DatabaseFormDialog(
              controller: widget.controller,
              onShowTable: () => _switch(true),
            ),
          ),
        ),);
        return widget.shrinkWrap
            ? SizedBox(height: 680, child: form)
            : form;
      },
    );
    // Avoid an unbounded Column in embedded documents while loading.
    if (widget.shrinkWrap) {
      return ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 120),
        child: child,
      );
    }
    return child;
  }
}
