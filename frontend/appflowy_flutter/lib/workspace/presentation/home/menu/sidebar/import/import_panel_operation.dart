/// Tracks user intent for one local import dialog. Closing the dialog does not
/// roll back work already handed to Rust, but it does cancel future UI actions.
class ImportPanelOperation {
  int _revision = 0;
  bool _running = false;

  int? start() {
    if (_running) return null;
    _running = true;
    return ++_revision;
  }

  bool isCurrent(int revision) => _running && _revision == revision;

  Future<T?> whileActive<T>(int revision, Future<T> Function() work) async {
    if (!isCurrent(revision)) return null;
    final result = await work();
    return isCurrent(revision) ? result : null;
  }

  bool finish(int revision) {
    if (!isCurrent(revision)) return false;
    _running = false;
    return true;
  }

  void cancel() {
    _running = false;
    _revision++;
  }
}
