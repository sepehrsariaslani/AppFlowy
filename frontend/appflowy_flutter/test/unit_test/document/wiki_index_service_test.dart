import 'dart:convert';

import 'package:appflowy/plugins/document/application/backlinks_service.dart';
import 'package:appflowy/plugins/document/application/wiki_index_service.dart';
import 'package:appflowy/plugins/document/presentation/wiki_page_settings.dart';
import 'package:appflowy_backend/protobuf/flowy-folder/protobuf.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const scope = (workspaceId: 'local', userId: 'user');
  ViewPB page(String id, String parent, {bool wiki = false}) => ViewPB(
    id: id, parentViewId: parent, name: id, layout: ViewLayoutPB.Document,
    extra: wiki ? '{"wiki_page_settings":{"version":1,"enabled":true}}' : '',
  );

  test('wiki metadata preserves review and unrelated keys', () {
    final extra = <String, dynamic>{
      'wiki_verification': {'status': 'verified'},
      'other': {'keep': true},
    };
    WikiPageSettings.update(extra, enabled: true, ownerId: 'user', ownerName: 'Name');
    final settings = WikiPageSettings.read(jsonEncode(extra))!;
    expect(settings.enabled, isTrue);
    expect(settings.reviewOwnerId, 'user');
    WikiPageSettings.update(extra, clearOwner: true);
    expect(WikiPageSettings.read(jsonEncode(extra))?.reviewOwnerId, isNull);
    expect(extra['wiki_verification'], {'status': 'verified'});
    expect(extra['other'], {'keep': true});
    expect(() => WikiPageSettings.update(
      {'wiki_page_settings': {'version': 9}}, enabled: true,
    ), throwsFormatException,);
  });

  test('verification state distinguishes unreviewed, expired and verified', () {
    const verified = '{"wiki_verification":{"status":"verified","verified_until":"2026-12-03"}}';
    expect(wikiPageReviewState('', now: DateTime(2026, 12, 3)),
        WikiPageReviewState.unreviewed,);
    expect(wikiPageReviewState(verified, now: DateTime(2026, 12, 3)),
        WikiPageReviewState.verified,);
    expect(wikiPageReviewState(verified, now: DateTime(2026, 12, 4)),
        WikiPageReviewState.expired,);
  });

  test('indexes descendants without exposing denied branches or unrelated pages', () async {
    final views = [
      page('root', 'local', wiki: true), page('child', 'root'),
      page('nested', 'child'), page('denied', 'root'),
      page('hidden', 'denied'), page('outside', 'local'),
    ];
    final service = WikiIndexService(
      readScope: () async => scope, readViews: () async => views,
      canReadPage: (id) async => id != 'denied',
    );
    final result = await service.load('root');
    expect(result.entries.map((entry) => entry.view.id), ['child', 'nested']);
    expect(result.entries.map((entry) => entry.depth), [1, 2]);
    expect(result.incomplete, isTrue);
    expect(await service.canOpen('root', 'nested', scope), isTrue);
    expect(await service.canOpen('root', 'hidden', scope), isFalse);
    expect(await service.canOpen('root', 'outside', scope), isFalse);
  });

  test('refresh rejects a different workspace before enumerating pages', () async {
    final service = WikiIndexService(
      readScope: () async => (workspaceId: 'other', userId: 'user'),
      readViews: () async => throw StateError('must not enumerate'),
      canReadPage: (_) async => true,
    );
    await expectLater(service.load('root', expectedScope: scope), throwsStateError);
  });

  test('review queue filters by civil expiry and sorts dates deterministically', () {
    final a = page('a', 'root')..name = 'كاربرد';
    a.extra = '{"wiki_verification":{"status":"verified","verified_until":"2026-12-10"}}';
    final b = page('b', 'root');
    b.extra = '{"wiki_verification":{"status":"verified","verified_until":"2026-12-02"}}';
    final c = page('c', 'root');
    final result = WikiIndexResult(scope, [
      WikiIndexEntry(a, 1), WikiIndexEntry(c, 1), WikiIndexEntry(b, 1),
    ], false,);
    final now = DateTime(2026, 12, 3, 23, 59);
    List<String> select(WikiIndexFilter filter, WikiIndexSort sort, [String query = '']) =>
        selectWikiEntries(result, filter: filter, sort: sort, query: query, now: now)
            .map((entry) => entry.view.id).toList();
    expect(select(WikiIndexFilter.dueSoon, WikiIndexSort.expiration), ['a']);
    expect(select(WikiIndexFilter.needsReview, WikiIndexSort.expiration), ['b', 'c']);
    expect(select(WikiIndexFilter.all, WikiIndexSort.expiration), ['b', 'a', 'c']);
    expect(select(WikiIndexFilter.all, WikiIndexSort.title, 'کاربرد'), ['a']);
    expect(select(WikiIndexFilter.unassigned, WikiIndexSort.hierarchy), ['a', 'c', 'b']);
  });

  test('navigation rejects a move during permission lookup', () async {
    var views = [
      page('root', 'local', wiki: true), page('parent', 'root'),
      page('child', 'parent'),
    ];
    final service = WikiIndexService(
      readScope: () async => scope, readViews: () async => views,
      canReadPage: (id) async {
        if (id == 'root') {
          views = [
            page('root', 'local', wiki: true), page('parent', 'outside'),
            page('child', 'parent'),
          ];
        }
        return true;
      },
    );
    expect(await service.canOpen('root', 'child', scope), isFalse);
  });

  test('navigation rejects a wiki disabled during permission lookup', () async {
    var views = [page('root', 'local', wiki: true), page('child', 'root')];
    final service = WikiIndexService(
      readScope: () async => scope, readViews: () async => views,
      canReadPage: (id) async {
        if (id == 'root') {
          views = [page('root', 'local'), page('child', 'root')];
        }
        return true;
      },
    );
    expect(await service.canOpen('root', 'child', scope), isFalse);
  });

  test('rejects a workspace change and a moved page', () async {
    var views = [page('root', 'local', wiki: true), page('child', 'root')];
    BacklinkScope currentScope = scope;
    final service = WikiIndexService(
      readScope: () async => currentScope,
      readViews: () async => views,
      canReadPage: (_) async => true,
    );
    expect((await service.load('root')).entries.length, 1);
    views = [page('root', 'local', wiki: true), page('child', 'other')];
    expect(await service.canOpen('root', 'child', scope), isFalse);
    currentScope = (workspaceId: 'other', userId: 'user');
    expect(await service.canOpen('root', 'child', scope), isFalse);
  });
}
