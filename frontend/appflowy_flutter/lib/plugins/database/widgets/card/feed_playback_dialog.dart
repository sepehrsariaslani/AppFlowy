import 'dart:async';
import 'dart:io';

import 'package:appflowy/workspace/application/view/view_listener.dart';
import 'package:easy_localization/easy_localization.dart' hide TextDirection;
import 'package:flutter/material.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';

import 'feed_playback_source.dart';

/// One user-initiated player at a time. Feed scrolling never creates decoders.
class FeedPlaybackDialog extends StatefulWidget {
  const FeedPlaybackDialog._({required this.request, required this.released});
  final FeedPlaybackRequest request;
  final Completer<void> released;

  static bool _open = false;

  static Future<void> show(BuildContext context, FeedPlaybackRequest request) async {
    if (_open || !context.mounted) return;
    _open = true;
    final released = Completer<void>();
    var built = false;
    try {
      await showDialog<void>(
        context: context,
        barrierDismissible: false,
        builder: (_) {
          built = true;
          return FeedPlaybackDialog._(request: request, released: released);
        },
      );
    } finally {
      if (built) await released.future;
      _open = false;
    }
  }

  @override
  State<FeedPlaybackDialog> createState() => _FeedPlaybackDialogState();
}

class _FeedPlaybackDialogState extends State<FeedPlaybackDialog>
    with WidgetsBindingObserver {
  late final ViewListener _viewListener = ViewListener(viewId: widget.request.viewId);
  ViewListener? _documentListener;
  FeedPlaybackSession? _session;
  FeedPlaybackStage? _stage;
  Player? _player;
  VideoController? _video;
  Future<void>? _preparation;
  Future<void>? _releaseTask;
  final List<StreamSubscription<dynamic>> _subscriptions = [];
  Timer? _timer;
  bool _checking = false;
  bool _background = false;
  bool _closed = false;
  bool _ready = false;
  bool _loading = true;
  bool _operating = false;
  bool _expanded = false;
  String? _errorKey;
  int _received = 0;
  int? _total;
  double? _scrub;
  double _volume = 100;
  double _rate = 1;
  final Stopwatch _positionUpdates = Stopwatch()..start();

  bool get _active => mounted && !_closed && _errorKey == null;
  bool get _isVideo => widget.request.kind == FeedPlaybackKind.video;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _viewListener.start(
      onViewUpdated: (_) => unawaited(_revalidate()),
      onViewDeleted: (_) => _fail('feedPlayback.forbidden'),
      onViewMoveToTrash: (_) => _fail('feedPlayback.forbidden'),
    );
    final document = widget.request.documentId;
    if (document != null && document.isNotEmpty) {
      _documentListener = ViewListener(viewId: document)
        ..start(
          onViewDeleted: (_) => _fail('feedPlayback.forbidden'),
          onViewMoveToTrash: (_) => _fail('feedPlayback.forbidden'),
        );
    }
    _timer = Timer.periodic(const Duration(seconds: 10), (_) => unawaited(_revalidate()));
    _preparation = _prepare();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _background = state != AppLifecycleState.resumed;
    if (_background) {
      final player = _player;
      if (player != null && _ready) unawaited(_pauseQuietly(player));
    } else {
      unawaited(_revalidate());
    }
  }

  Future<void> _pauseQuietly(Player player) async {
    try { await player.pause(); } catch (_) {}
  }

  String _failure(Object error) => switch (
    error is FeedPlaybackException ? error.reason : FeedPlaybackFailure.unavailable
  ) {
    FeedPlaybackFailure.forbidden => 'feedPlayback.forbidden',
    FeedPlaybackFailure.tooLarge => 'feedPlayback.tooLarge',
    FeedPlaybackFailure.unsupported => 'feedPlayback.unsupported',
    FeedPlaybackFailure.cancelled => 'feedPlayback.cancelled',
    FeedPlaybackFailure.unavailable => 'feedPlayback.failed',
  };

  Future<void> _prepare() async {
    try {
      if (!(Platform.isMacOS || Platform.isWindows || Platform.isLinux ||
          Platform.isAndroid || Platform.isIOS)) {
        throw const FeedPlaybackException(FeedPlaybackFailure.unsupported);
      }
      final session = await widget.request.authorize().timeout(const Duration(seconds: 20));
      if (!_active) return;
      _session = session;
      final stage = FeedPlaybackStage(widget.request, session);
      _stage = stage;
      final media = await stage.prepare((bytes, total) {
        if (_active) setState(() { _received = bytes; _total = total; });
      });
      if (!_active) return;

      // Lazy initialization isolates missing native libraries from startup.
      MediaKit.ensureInitialized();
      final player = Player(configuration: const PlayerConfiguration(
        title: 'AppFlowy Feed',
        protocolWhitelist: ['file'],
        bufferSize: 8 * 1024 * 1024,
      ),);
      _player = player;
      final platform = player.platform;
      if (platform is! NativePlayer) {
        throw const FeedPlaybackException(FeedPlaybackFailure.unsupported);
      }
      if (_isVideo) _video = VideoController(player);
      // A local, signature-checked binary only. Force its demuxer rather than
      // letting a malicious file trigger playlist or external URL processing.
      await platform.setProperty('autoload-files', 'no');
      await platform.setProperty('sub-auto', 'no');
      await platform.setProperty('audio-file-auto', 'no');
      await platform.setProperty('ytdl', 'no');
      await platform.setProperty('demuxer', 'lavf');
      await platform.setProperty('demuxer-lavf-format', media.format);
      if (!_active) return;
      _subscriptions.add(player.stream.error.listen((_) {
        _fail('feedPlayback.failed');
      }),);
      void refresh(dynamic _) {
        if (_active && _ready) setState(() {});
      }
      _subscriptions.addAll([
        player.stream.playing.listen(refresh),
        player.stream.buffering.listen(refresh),
        player.stream.completed.listen(refresh),
        player.stream.duration.listen(refresh),
        player.stream.position.listen((position) {
          if (_positionUpdates.elapsedMilliseconds >= 200) {
            _positionUpdates.reset();
            refresh(position);
          }
        }),
        player.stream.volume.listen(refresh),
        player.stream.rate.listen(refresh),
      ]);
      await player.open(Media(media.file.uri.toString()), play: false);
      if (!_active) return;
      await widget.request.check(session).timeout(const Duration(seconds: 15));
      if (!_active) return;
      setState(() {
        _ready = true;
        _loading = false;
        _volume = player.state.volume.clamp(0, 100).toDouble();
        _rate = player.state.rate;
      });
    } catch (error) {
      if (_active) _fail(_failure(error));
    }
  }

  Future<void> _revalidate() async {
    if (!_active || _checking || _session == null) return;
    _checking = true;
    try {
      await widget.request.check(_session!).timeout(const Duration(seconds: 15));
    } catch (_) {
      if (_active) _fail('feedPlayback.forbidden');
    } finally {
      _checking = false;
    }
  }

  void _fail(String key) {
    if (!_active) return;
    setState(() { _errorKey = key; _loading = false; _ready = false; });
    _stage?.cancel();
    final player = _player;
    if (player != null) unawaited(_pauseQuietly(player));
    unawaited(_release());
  }

  Future<void> _release() => _releaseTask ??= _releaseResources();

  Future<void> _releaseResources() async {
    _stage?.cancel();
    // Do not dispose the native handle while initialization is in flight.
    try { await _preparation; } catch (_) {}
    for (final subscription in _subscriptions) {
      try { await subscription.cancel(); } catch (_) {}
    }
    _subscriptions.clear();
    final player = _player;
    _player = null;
    _video = null;
    try { await player?.dispose(); } catch (_) {}
    try { await _stage?.dispose(); } catch (_) {}
    _stage = null;
  }

  @override
  void dispose() {
    _closed = true;
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    unawaited(_viewListener.stop());
    final doc = _documentListener;
    if (doc != null) unawaited(doc.stop());
    _stage?.cancel();
    unawaited(_release().whenComplete(() {
      if (!widget.released.isCompleted) widget.released.complete();
    }),);
    super.dispose();
  }

  Future<void> _action(Future<void> Function(Player player) action, {bool check = false}) async {
    final player = _player;
    if (!_active || !_ready || _operating || player == null) return;
    setState(() => _operating = true);
    try {
      if (check) {
        try {
          await widget.request.check(_session!).timeout(const Duration(seconds: 15));
        } catch (_) {
          if (_active) _fail('feedPlayback.forbidden');
          return;
        }
      }
      if (!_active || _background) return;
      await action(player);
      if (_background && player.state.playing) await _pauseQuietly(player);
    } catch (_) {
      if (_active) _fail('feedPlayback.failed');
    } finally {
      if (_active) setState(() => _operating = false);
    }
  }

  String _clock(Duration duration) {
    final seconds = duration.inSeconds.clamp(0, 3599999).toInt();
    String two(int value) => value.toString().padLeft(2, '0');
    final h = seconds ~/ 3600;
    final m = (seconds ~/ 60) % 60;
    final s = seconds % 60;
    final minutesAndSeconds = '${two(m)}:${two(s)}';
    return h > 0 ? '$h:$minutesAndSeconds' : minutesAndSeconds;
  }

  Widget _controls(Player player) {
    final state = player.state;
    final total = state.duration.inMilliseconds;
    final position = state.position.inMilliseconds.clamp(0, total > 0 ? total : 0).toDouble();
    final value = (_scrub ?? position).clamp(0, total > 0 ? total : 1).toDouble();
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (state.buffering) const LinearProgressIndicator(minHeight: 2),
        // Media time always increases left-to-right, independent of UI locale.
        Directionality(
          textDirection: TextDirection.ltr,
          child: Row(children: [
            Text(_clock(Duration(milliseconds: value.round()))),
            Expanded(child: Slider(
              value: value,
              max: total > 0 ? total.toDouble() : 1,
              onChanged: total <= 0 || _operating ? null :
                (value) => setState(() => _scrub = value),
              onChangeEnd: total <= 0 ? null : (value) {
                setState(() => _scrub = null);
                unawaited(_action((p) => p.seek(Duration(milliseconds: value.round()))));
              },
            ),),
            Text(_clock(state.duration)),
          ],),
        ),
        Wrap(
          alignment: WrapAlignment.center,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            IconButton(
              tooltip: 'feedPlayback.backTen'.tr(),
              onPressed: total <= 0 || _operating ? null : () {
                final target = (position - 10000).clamp(0, total).round();
                unawaited(_action((p) => p.seek(Duration(milliseconds: target))));
              },
              icon: const Icon(Icons.replay_10),
            ),
            IconButton.filled(
              tooltip: (state.playing ? 'feedPlayback.pause' : 'feedPlayback.play').tr(),
              onPressed: _operating ? null : () => unawaited(_action((p) async {
                if (p.state.playing) {
                  await p.pause();
                } else {
                  if (p.state.completed) await p.seek(Duration.zero);
                  await p.play();
                }
              }, check: !state.playing,),),
              icon: Icon(state.playing ? Icons.pause : Icons.play_arrow),
            ),
            IconButton(
              tooltip: 'feedPlayback.forwardTen'.tr(),
              onPressed: total <= 0 || _operating ? null : () {
                final target = (position + 10000).clamp(0, total).round();
                unawaited(_action((p) => p.seek(Duration(milliseconds: target))));
              },
              icon: const Icon(Icons.forward_10),
            ),
            IconButton(
              tooltip: (_volume == 0 ? 'feedPlayback.unmute' : 'feedPlayback.mute').tr(),
              onPressed: _operating ? null : () {
                final target = _volume == 0 ? 100.0 : 0.0;
                setState(() => _volume = target);
                unawaited(_action((p) => p.setVolume(target)));
              },
              icon: Icon(_volume == 0 ? Icons.volume_off : Icons.volume_up),
            ),
            SizedBox(width: 100, child: Slider(
              value: _volume,
              max: 100,
              onChanged: _operating ? null : (value) => setState(() => _volume = value),
              onChangeEnd: (value) => unawaited(_action((p) => p.setVolume(value))),
            ),),
            PopupMenuButton<double>(
              tooltip: 'feedPlayback.speed'.tr(),
              enabled: !_operating,
              onSelected: (rate) {
                setState(() => _rate = rate);
                unawaited(_action((p) => p.setRate(rate)));
              },
              itemBuilder: (_) => [
                for (final rate in [0.5, 0.75, 1.0, 1.25, 1.5, 2.0])
                  CheckedPopupMenuItem(value: rate, checked: _rate == rate, child: Text('$rate×')),
              ],
              child: Padding(padding: const EdgeInsets.all(12), child: Text('$_rate×')),
            ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final player = _player;
    final theme = Theme.of(context);
    final total = _total;
    final viewport = MediaQuery.sizeOf(context);
    return Dialog(
      insetPadding: _expanded ? EdgeInsets.zero : const EdgeInsets.all(12),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: _expanded ? viewport.width : 820),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(children: [
                  Expanded(child: Text(
                    widget.request.name.isEmpty ? 'feedPlayback.title'.tr() : widget.request.name,
                    maxLines: 2, overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleMedium,
                  ),),
                  if (_ready && _isVideo)
                    IconButton(
                      tooltip: (_expanded ? 'feedPlayback.restore' : 'feedPlayback.expand').tr(),
                      onPressed: () => setState(() => _expanded = !_expanded),
                      icon: Icon(_expanded ? Icons.fullscreen_exit : Icons.fullscreen),
                    ),
                  IconButton(
                    tooltip: 'feedPlayback.close'.tr(),
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close),
                  ),
                ],),
                if (_loading) ...[
                  const SizedBox(height: 32),
                  LinearProgressIndicator(
                    value: total != null && total > 0 ? (_received / total).clamp(0, 1).toDouble() : null,
                  ),
                  const SizedBox(height: 12),
                  Text('feedPlayback.preparing'.tr(), textAlign: TextAlign.center),
                  Text('feedPlayback.received'.tr(args: [(_received / 1048576).toStringAsFixed(1)]),
                    textAlign: TextAlign.center,),
                  const SizedBox(height: 32),
                ] else if (_errorKey != null) ...[
                  const SizedBox(height: 24),
                  Icon(Icons.error_outline, color: theme.colorScheme.error),
                  const SizedBox(height: 8),
                  Text(_errorKey!.tr(), textAlign: TextAlign.center),
                  const SizedBox(height: 24),
                ] else if (_ready && player != null) ...[
                  if (_isVideo && _video != null)
                    Center(child: ConstrainedBox(
                      constraints: BoxConstraints(maxHeight: viewport.height * (_expanded ? 0.78 : 0.60)),
                      child: AspectRatio(
                        aspectRatio: 16 / 9,
                        child: Video(controller: _video!, controls: NoVideoControls,
                          pauseUponEnteringBackgroundMode: true,
                          resumeUponEnteringForegroundMode: false,),
                      ),
                    ),)
                  else
                    Padding(
                      padding: const EdgeInsets.all(24),
                      child: Icon(Icons.headphones, size: 64, color: theme.colorScheme.primary),
                    ),
                  _controls(player),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
