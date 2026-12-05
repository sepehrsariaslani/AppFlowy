import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../mobile/mobile_view_appearance.dart';

/// A personal display preference, deliberately independent of tab metadata.
class DesktopTabAppearance extends StatefulWidget {
  const DesktopTabAppearance({
    super.key,
    required this.storageKey,
    required this.read,
    required this.write,
    required this.builder,
  });

  final String? storageKey;
  final Future<String?> Function(String key) read;
  final Future<void> Function(String key, MobileViewAppearance value) write;
  final Widget Function(
    MobileViewAppearance mode,
    ValueChanged<MobileViewAppearance>? choose,
  ) builder;

  @override
  State<DesktopTabAppearance> createState() => _DesktopTabAppearanceState();
}

class _DesktopTabAppearanceState extends State<DesktopTabAppearance> {
  static final _pending = <String, Future<void>>{};
  Future<MobileViewAppearance>? _stored;
  MobileViewAppearance? _chosen;
  int _revision = 0;

  @override
  void initState() {
    super.initState();
    _bind();
  }

  @override
  void didUpdateWidget(DesktopTabAppearance oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.storageKey != widget.storageKey) _bind();
  }

  void _bind() {
    _revision++;
    _chosen = null;
    final key = widget.storageKey;
    _stored = key == null ? null : _read(key, widget.read);
  }

  Future<MobileViewAppearance> _read(
    String key,
    Future<String?> Function(String) read,
  ) async {
    try {
      await _pending[key];
      return MobileViewAppearance.read(await read(key));
    } catch (_) {
      return MobileViewAppearance.both;
    }
  }

  void _choose(String key, int revision, MobileViewAppearance mode) {
    if (!mounted || revision != _revision || key != widget.storageKey) return;
    setState(() => _chosen = mode);
    final write = widget.write;
    final pending = (_pending[key] ?? Future<void>.value()).then((_) async {
      try {
        await write(key, mode);
      } catch (_) {
        // The chosen value remains usable in this mounted tab if disk fails.
      }
    });
    _pending[key] = pending;
    unawaited(
      pending.whenComplete(() {
        if (identical(_pending[key], pending)) _pending.remove(key);
      }),
    );
  }

  @override
  Widget build(BuildContext context) {
    final key = widget.storageKey;
    final revision = _revision;
    return FutureBuilder<MobileViewAppearance>(
      key: ValueKey(revision),
      future: _stored,
      builder: (context, snapshot) {
        return widget.builder(
          _chosen ?? snapshot.data ?? MobileViewAppearance.both,
          key == null ? null : (mode) => _choose(key, revision, mode),
        );
      },
    );
  }
}

/// The focused database tab owns the context-menu shortcut, not the page.
class DesktopTabMenuShortcuts extends StatelessWidget {
  const DesktopTabMenuShortcuts({
    super.key,
    required this.onOpenMenu,
    required this.child,
  });

  final VoidCallback? onOpenMenu;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final openMenu = onOpenMenu;
    return CallbackShortcuts(
      bindings: {
        if (openMenu != null) ...{
          const SingleActivator(
            LogicalKeyboardKey.f10,
            shift: true,
            includeRepeats: false,
          ): openMenu,
          const SingleActivator(
            LogicalKeyboardKey.contextMenu,
            includeRepeats: false,
          ): openMenu,
        },
      },
      child: child,
    );
  }
}
