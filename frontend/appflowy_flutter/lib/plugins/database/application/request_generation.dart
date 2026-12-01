/// Applies the completion of an async request only while its generation is
/// still current. Starting another request supersedes both values and errors
/// from all earlier requests.
class RequestGeneration {
  int _generation = 0;
  bool _disposed = false;

  Future<void> run<T>({
    required Future<T> Function() load,
    required bool Function() isActive,
    required void Function(T) onValue,
    required void Function(Object) onError,
  }) async {
    final requestGeneration = ++_generation;

    bool canCommit() =>
        !_disposed && requestGeneration == _generation && isActive();

    late final T value;
    try {
      value = await load();
    } catch (error) {
      if (canCommit()) onError(error);
      return;
    }

    if (canCommit()) onValue(value);
  }

  void dispose() {
    _disposed = true;
    _generation++;
  }
}
