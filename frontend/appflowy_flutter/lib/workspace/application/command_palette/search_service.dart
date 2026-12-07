import 'dart:async';
import 'dart:ffi';
import 'dart:isolate';
import 'dart:typed_data';

import 'package:appflowy_backend/dispatch/dispatch.dart';
import 'package:appflowy_backend/protobuf/flowy-error/errors.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-search/notification.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-search/query.pb.dart';
import 'package:appflowy_backend/protobuf/flowy-search/result.pb.dart';
import 'package:appflowy_result/appflowy_result.dart';
import 'package:fixnum/fixnum.dart';

class SearchBackendService {
  static int _sequence = 0;
  static Future<FlowyResult<SearchResponseStream, FlowyError>> performSearch(
    String keyword,
  ) async {
    final searchId = '${DateTime.now().microsecondsSinceEpoch}-${++_sequence}';
    final stream = SearchResponseStream(searchId: searchId);

    final request = SearchQueryPB(
      search: keyword,
      searchId: searchId,
      streamPort: Int64(stream.nativePort),
    );

    unawaited(SearchEventStreamSearch(request).send().then((result) {
      if (result.isFailure) stream.finish();
    }),);
    return FlowyResult.success(stream);
  }
}

class SearchResponseStream {
  SearchResponseStream({required this.searchId}) {
    _port.handler = _controller.add;
    _subscription = _controller.stream.listen(
      (Uint8List data) => _onResultsChanged(data),
    );
  }

  final String searchId;
  final RawReceivePort _port = RawReceivePort();
  final StreamController<Uint8List> _controller = StreamController.broadcast();
  late StreamSubscription<Uint8List> _subscription;
  void Function(
    List<SearchResponseItemPB> items,
    String searchId,
    bool searching,
    bool generatingAIOverview,
  )? _onServerItems;
  void Function(
    List<SearchSummaryPB> summaries,
    String searchId,
    bool searching,
    bool generatingAIOverview,
  )? _onSummaries;

  void Function(
    List<LocalSearchResponseItemPB> items,
    String searchId,
  )? _onLocalItems;

  void Function(String searchId)? _onFinished;
  int get nativePort => _port.sendPort.nativePort;

  bool _disposed = false;
  bool _finished = false;
  bool _attached = false;
  final _pending = <Uint8List>[];
  void finish() {
    if (_disposed || _finished) return;
    _finished = true;
    _onFinished?.call(searchId);
  }
  Future<void> dispose() async {
    if (_disposed) return;
    _disposed = true;
    _port.close();
    _pending.clear();
    await _subscription.cancel();
    await _controller.close();
  }

  void _onResultsChanged(Uint8List data) {
    if (_disposed) return;
    if (!_attached) {
      _pending.add(data);
      return;
    }
    final SearchStatePB searchState;
    try {
      searchState = SearchStatePB.fromBuffer(data);
    } catch (_) {
      finish();
      return;
    }

    if (searchState.hasResponse()) {
      if (searchState.response.hasSearchResult()) {
        _onServerItems?.call(
          searchState.response.searchResult.items,
          searchId,
          searchState.response.searching,
          searchState.response.generatingAiSummary,
        );
      }
      if (searchState.response.hasSearchSummary()) {
        _onSummaries?.call(
          searchState.response.searchSummary.items,
          searchId,
          searchState.response.searching,
          searchState.response.generatingAiSummary,
        );
      }

      if (searchState.response.hasLocalSearchResult()) {
        _onLocalItems?.call(
          searchState.response.localSearchResult.items,
          searchId,
        );
      }
    } else {
      finish();
    }
  }

  void listen({
    required void Function(
      List<SearchResponseItemPB> items,
      String searchId,
      bool isLoading,
      bool generatingAIOverview,
    )? onServerItems,
    required void Function(
      List<SearchSummaryPB> summaries,
      String searchId,
      bool isLoading,
      bool generatingAIOverview,
    )? onSummaries,
    required void Function(
      List<LocalSearchResponseItemPB> items,
      String searchId,
    )? onLocalItems,
    required void Function(String searchId)? onFinished,
  }) {
    _onServerItems = onServerItems;
    _onSummaries = onSummaries;
    _onLocalItems = onLocalItems;
    _onFinished = onFinished;
    if (_disposed) return;
    _attached = true;
    final pending = List<Uint8List>.of(_pending);
    _pending.clear();
    final finishedBeforeAttach = _finished;
    for (final data in pending) {
      _onResultsChanged(data);
    }
    if (finishedBeforeAttach) _onFinished?.call(searchId);
  }
}
