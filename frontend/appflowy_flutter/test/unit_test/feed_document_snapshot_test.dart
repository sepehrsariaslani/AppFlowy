import 'package:appflowy/plugins/database/widgets/card/feed_document_snapshot.dart';
import 'package:appflowy/plugins/database/widgets/card/feed_embed_preview.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('bounded text preserves Unicode and ignores non-text inserts', () {
    expect(feedBoundedText([{'insert': 'الف😀ب'}, {'insert': {'image': 'x'}}], 4), 'الف😀');
    expect(feedBoundedText([{'insert': 'abc'}], 0), '');
    expect(feedBoundedText('[{"insert":"abc"}]', 2), 'ab');
    expect(feedBoundedText({'insert': 'abc'}, 5), '');
  });
  test('unsupported blocks are retained as explicit reader fallbacks', () {
    expect(feedBlockNeedsFallback('paragraph'), isFalse);
    expect(feedBlockNeedsFallback('heading'), isFalse);
    expect(feedBlockNeedsFallback('grid'), isFalse);
    expect(feedBlockNeedsFallback('simple_columns'), isFalse);
    expect(feedBlockNeedsFallback('simple_table_cell'), isFalse);
    expect(feedBlockNeedsFallback('column'), isTrue);
    expect(feedBlockNeedsFallback('unknown_custom_block'), isTrue);
    expect(
      feedSnapshotShouldRetainBlock(
        type: 'unknown_custom_block',
        text: '',
        hasMarker: false,
      ),
      isTrue,
    );
    expect(
      feedSnapshotShouldRetainBlock(
        type: 'paragraph',
        text: '  ',
        hasMarker: false,
      ),
      isFalse,
    );
  });
  test('YouTube oEmbed accepts only canonical public video IDs', () {
    const id = 'dQw4w9WgXcQ';
    for (final url in [
      'https://www.youtube.com/watch?v=$id',
      'https://youtu.be/$id',
      'https://youtube.com/shorts/$id',
    ]) {
      expect(feedYouTubeVideoId(Uri.parse(url)), id);
    }
    for (final url in [
      'http://youtube.com/watch?v=$id',
      'https://youtube.com.evil.example/watch?v=$id',
      'https://youtube.com:444/watch?v=$id',
      'https://user@youtube.com/watch?v=$id',
      'https://youtu.be/short',
      'https://youtu.be/$id/other',
    ]) {
      expect(feedYouTubeVideoId(Uri.parse(url)), isNull);
    }
  });
}
