//! Database-only regression tests for the storage pointer and write condition.
//! These do not simulate S3 availability or Redis fencing.
use crate::sql_test::util::{create_test_user, setup_db};
use bytes::Bytes;
use chrono::Utc;
use collab_entity::CollabType;
use database::collab::{
  collab_write_revision, insert_into_af_collab, insert_into_af_collab_bulk_for_user,
  select_collab_storage_record, write_versioned_collab,
};
use database_entity::dto::CollabParams;
use sqlx::PgPool;
use uuid::Uuid;

fn inline(oid: Uuid, bytes: &'static [u8]) -> CollabParams {
  CollabParams {
    object_id: oid,
    encoded_collab_v1: Bytes::from_static(bytes),
    collab_type: CollabType::Document,
    updated_at: Some(Utc::now()),
  }
}

#[sqlx::test(migrations = false)]
async fn versioned_collab_concurrent_writers_and_rollback(pool: PgPool) {
  setup_db(&pool).await.unwrap();
  let user = create_test_user(&pool, Uuid::new_v4(), "storage@appflowy.io", "storage")
    .await.unwrap();
  let workspace = user.workspace_id;
  let oid = Uuid::new_v4();
  let initial = inline(oid, b"initial");
  let mut create = pool.begin().await.unwrap();
  insert_into_af_collab(&mut create, &user.uid, &workspace, &initial).await.unwrap();
  create.commit().await.unwrap();

  let base = select_collab_storage_record(&pool, &workspace, &CollabType::Document, &oid)
    .await.unwrap();
  assert_eq!(base.blob, b"initial");
  assert_eq!(base.s3_version, None);

  // Both writers observe the same revision, before their independent uploads.
  let mut first = pool.begin().await.unwrap();
  let mut second = pool.begin().await.unwrap();
  let expected_a = collab_write_revision(
    &mut *first, &workspace, &oid, &CollabType::Document, true,
  ).await.unwrap();
  let expected_b = collab_write_revision(
    &mut *second, &workspace, &oid, &CollabType::Document, true,
  ).await.unwrap();
  assert_eq!(expected_a, expected_b);
  let pointer = inline(oid, b"");
  let a = Uuid::new_v4();
  let b = Uuid::new_v4();
  write_versioned_collab(&mut first, &user.uid, &workspace, &pointer, Some(a), expected_a)
    .await.unwrap();
  first.commit().await.unwrap();
  assert!(write_versioned_collab(&mut second, &user.uid, &workspace, &pointer, Some(b), expected_b)
    .await.is_err());
  second.rollback().await.unwrap();
  let committed = select_collab_storage_record(&pool, &workspace, &CollabType::Document, &oid)
    .await.unwrap();
  assert_eq!(committed.s3_version, Some(a));
  assert!(committed.blob.is_empty());

  // A later uploaded key whose database transaction fails/rolls back does
  // not replace the committed pointer. The object itself is not GC'd here.
  let mut failed = pool.begin().await.unwrap();
  write_versioned_collab(
    &mut failed, &user.uid, &workspace, &pointer, Some(b), Some(committed.revision),
  ).await.unwrap();
  failed.rollback().await.unwrap();
  let unchanged = select_collab_storage_record(&pool, &workspace, &CollabType::Document, &oid)
    .await.unwrap();
  assert_eq!(unchanged.s3_version, Some(a));
  assert_eq!(unchanged.revision, committed.revision);

  // A legacy SQL writer that does not change the pointer must fail.
  let legacy = sqlx::query("UPDATE af_collab SET blob = $1, len = $2 WHERE oid = $3")
    .bind(b"legacy".as_slice()).bind(6i32).bind(oid).execute(&pool).await;
  assert!(legacy.is_err());

  // A reference-aware transition back to inline is a conditional update.
  let mut transition = pool.begin().await.unwrap();
  write_versioned_collab(
    &mut transition, &user.uid, &workspace, &inline(oid, b"new inline"),
    None, Some(unchanged.revision),
  ).await.unwrap();
  transition.commit().await.unwrap();
  let current = select_collab_storage_record(&pool, &workspace, &CollabType::Document, &oid)
    .await.unwrap();
  assert_eq!(current.blob, b"new inline");
  assert_eq!(current.s3_version, None);
  assert!(!unchanged.same_external_revision(&current));
}

#[sqlx::test(migrations = false)]
async fn versioned_collab_missing_row_conflict_and_deleted_scope(pool: PgPool) {
  setup_db(&pool).await.unwrap();
  let user = create_test_user(&pool, Uuid::new_v4(), "scope@appflowy.io", "scope")
    .await.unwrap();
  let workspace = user.workspace_id;
  let oid = Uuid::new_v4();
  let params = inline(oid, b"data");
  let mut a = pool.begin().await.unwrap();
  let mut b = pool.begin().await.unwrap();
  assert_eq!(collab_write_revision(&mut *a, &workspace, &oid, &CollabType::Document, true).await.unwrap(), None);
  assert_eq!(collab_write_revision(&mut *b, &workspace, &oid, &CollabType::Document, true).await.unwrap(), None);
  write_versioned_collab(&mut a, &user.uid, &workspace, &params, None, None).await.unwrap();
  a.commit().await.unwrap();
  assert!(write_versioned_collab(&mut b, &user.uid, &workspace, &params, None, None).await.is_err());
  b.rollback().await.unwrap();

  let record = select_collab_storage_record(&pool, &workspace, &CollabType::Document, &oid)
    .await.unwrap();
  sqlx::query("UPDATE af_collab SET deleted_at = NOW() WHERE oid = $1")
    .bind(oid).execute(&pool).await.unwrap();
  let deleted = select_collab_storage_record(&pool, &workspace, &CollabType::Document, &oid)
    .await.unwrap();
  assert!(deleted.deleted_at.is_some());
  assert_ne!(record.revision, deleted.revision);

  let mut stale = pool.begin().await.unwrap();
  assert!(write_versioned_collab(
    &mut stale, &user.uid, &workspace, &params, None, Some(record.revision),
  ).await.is_err());
  stale.rollback().await.unwrap();
  assert!(collab_write_revision(&pool, &workspace, &oid, &CollabType::Document, true).await.is_err());
  assert!(select_collab_storage_record(&pool, &Uuid::new_v4(), &CollabType::Document, &oid).await.is_err());
}

#[sqlx::test(migrations = false)]
async fn versioned_collab_bulk_scope_conflict_rolls_back(pool: PgPool) {
  setup_db(&pool).await.unwrap();
  let user = create_test_user(&pool, Uuid::new_v4(), "bulk@appflowy.io", "bulk")
    .await.unwrap();
  let other = create_test_user(&pool, Uuid::new_v4(), "other@appflowy.io", "other")
    .await.unwrap();
  let existing = Uuid::new_v4();
  let fresh = Uuid::new_v4();
  let mut initial = pool.begin().await.unwrap();
  insert_into_af_collab(&mut initial, &other.uid, &other.workspace_id, &inline(existing, b"other"))
    .await.unwrap();
  initial.commit().await.unwrap();
  let mut bulk = pool.begin().await.unwrap();
  let result = insert_into_af_collab_bulk_for_user(
    &mut bulk, &user.uid, user.workspace_id, &[inline(fresh, b"fresh"), inline(existing, b"overwrite")],
  ).await;
  assert!(result.is_err());
  bulk.rollback().await.unwrap();
  assert!(select_collab_storage_record(&pool, &user.workspace_id, &CollabType::Document, &fresh).await.is_err());
  let preserved = select_collab_storage_record(&pool, &other.workspace_id, &CollabType::Document, &existing)
    .await.unwrap();
  assert_eq!(preserved.blob, b"other");
}

#[sqlx::test(migrations = false)]
async fn versioned_collab_snapshot_claim_supersession_and_expiry(pool: PgPool) {
  use database::collab::{claim_collab_snapshot, lock_collab_snapshot_claim, SnapshotWriteCondition};
  setup_db(&pool).await.unwrap();
  let user = create_test_user(&pool, Uuid::new_v4(), "claim@appflowy.io", "claim")
    .await.unwrap();
  let workspace = user.workspace_id;
  let oid = Uuid::new_v4();
  let first = claim_collab_snapshot(&pool, &workspace, &oid, &CollabType::Document).await.unwrap();
  let second = claim_collab_snapshot(&pool, &workspace, &oid, &CollabType::Document).await.unwrap();
  let SnapshotWriteCondition::Claimed { revision: None, token: old } = first else { panic!("missing claim") };
  let SnapshotWriteCondition::Claimed { revision: None, token: new } = second else { panic!("missing claim") };
  assert_ne!(old, new);
  let mut stale = pool.begin().await.unwrap();
  assert!(lock_collab_snapshot_claim(&mut stale, &workspace, &oid, &old).await.is_err());
  stale.rollback().await.unwrap();
  let mut current = pool.begin().await.unwrap();
  lock_collab_snapshot_claim(&mut current, &workspace, &oid, &new).await.unwrap();
  current.rollback().await.unwrap();
  sqlx::query("UPDATE af_collab_snapshot_claim SET expires_at = clock_timestamp() - interval '1 second' WHERE workspace_id = $1 AND object_id = $2")
    .bind(workspace).bind(oid).execute(&pool).await.unwrap();
  let mut expired = pool.begin().await.unwrap();
  assert!(lock_collab_snapshot_claim(&mut expired, &workspace, &oid, &new).await.is_err());
  expired.rollback().await.unwrap();
  assert!(select_collab_storage_record(&pool, &workspace, &CollabType::Document, &oid).await.is_err());
}

#[sqlx::test(migrations = false)]
async fn versioned_collab_replay_coverage_tracks_committed_revision(pool: PgPool) {
  use database::collab::{read_replay_coverage, record_replay_coverage, ReplayCoverage};
  use appflowy_proto::Rid;
  setup_db(&pool).await.unwrap();
  let user = create_test_user(&pool, Uuid::new_v4(), "coverage@appflowy.io", "coverage").await.unwrap();
  let workspace = user.workspace_id;
  let oid = Uuid::new_v4();
  let initial = inline(oid, b"initial");
  let mut tx = pool.begin().await.unwrap();
  insert_into_af_collab(&mut tx, &user.uid, &workspace, &initial).await.unwrap();
  tx.commit().await.unwrap();
  let (revision, previous) = read_replay_coverage(&pool, &workspace, &oid, &CollabType::Document).await.unwrap();
  assert!(previous.is_none());
  let coverage = ReplayCoverage { generation: Uuid::new_v4(), cursor: Rid::new(1000, 7) };
  let mut tx = pool.begin().await.unwrap();
  write_versioned_collab(&mut tx, &user.uid, &workspace, &inline(oid, b"next"), None, revision).await.unwrap();
  record_replay_coverage(&mut tx, &workspace, &oid, coverage).await.unwrap();
  tx.rollback().await.unwrap();
  assert_eq!(read_replay_coverage(&pool, &workspace, &oid, &CollabType::Document).await.unwrap(), (revision, None));
  let mut tx = pool.begin().await.unwrap();
  write_versioned_collab(&mut tx, &user.uid, &workspace, &inline(oid, b"next"), None, revision).await.unwrap();
  record_replay_coverage(&mut tx, &workspace, &oid, coverage).await.unwrap();
  tx.commit().await.unwrap();
  let (new_revision, observed) = read_replay_coverage(&pool, &workspace, &oid, &CollabType::Document).await.unwrap();
  assert_ne!(revision, new_revision);
  assert_eq!(observed, Some(coverage));
  let mut tx = pool.begin().await.unwrap();
  assert!(record_replay_coverage(&mut tx, &workspace, &oid, ReplayCoverage {
    generation: coverage.generation, cursor: Rid::new(1000, 6),
  }).await.is_err());
  assert!(record_replay_coverage(&mut tx, &workspace, &oid, ReplayCoverage {
    generation: Uuid::new_v4(), cursor: Rid::new(2000, 0),
  }).await.is_err());
  tx.rollback().await.unwrap();
  let mut tx = pool.begin().await.unwrap();
  assert!(insert_into_af_collab(&mut tx, &user.uid, &workspace, &inline(oid, b"ordinary write")).await.is_err());
  tx.rollback().await.unwrap();
  assert_eq!(read_replay_coverage(&pool, &workspace, &oid, &CollabType::Document).await.unwrap(), (new_revision, Some(coverage)));

  // An old binary bypassing the application predicates still fails at
  // transaction commit because the payload revision no longer matches.
  let mut raw = pool.begin().await.unwrap();
  sqlx::query("UPDATE af_collab SET blob = $1, len = $2 WHERE oid = $3")
    .bind(b"old writer".as_slice()).bind(10i32).bind(oid)
    .execute(&mut *raw).await.unwrap();
  assert!(raw.commit().await.is_err());
  assert_eq!(read_replay_coverage(&pool, &workspace, &oid, &CollabType::Document).await.unwrap(), (new_revision, Some(coverage)));

  // The actual claimed path can advance the payload and its coverage.
  use database::collab::{claim_collab_snapshot, write_claimed_versioned_collab, SnapshotWriteCondition};
  let condition = claim_collab_snapshot(&pool, &workspace, &oid, &CollabType::Document).await.unwrap();
  let SnapshotWriteCondition::Claimed { revision, token } = condition else { panic!("missing claim") };
  let advanced = ReplayCoverage { generation: coverage.generation, cursor: Rid::new(1000, 8) };
  let mut tx = pool.begin().await.unwrap();
  write_claimed_versioned_collab(&mut tx, &user.uid, &workspace, &inline(oid, b"replayed"), None, revision, &token).await.unwrap();
  record_replay_coverage(&mut tx, &workspace, &oid, advanced).await.unwrap();
  tx.commit().await.unwrap();
  assert_eq!(read_replay_coverage(&pool, &workspace, &oid, &CollabType::Document).await.unwrap().1, Some(advanced));
}

#[sqlx::test(migrations = false)]
async fn versioned_collab_workspace_anchor_requires_explicit_enrollment(pool: PgPool) {
  use database::collab::{advance_workspace_replay_anchor, read_workspace_replay_anchor, ReplayCoverage};
  use appflowy_proto::Rid;
  setup_db(&pool).await.unwrap();
  let user = create_test_user(&pool, Uuid::new_v4(), "anchor@appflowy.io", "anchor").await.unwrap();
  let workspace = user.workspace_id;
  assert!(read_workspace_replay_anchor(&pool, &workspace).await.is_err());
  let generation = Uuid::new_v4();
  let first = Rid::new(1000, 1);
  let observed = ReplayCoverage { generation, cursor: Rid::new(1000, 4) };
  sqlx::query("INSERT INTO af_workspace_replay_anchor (workspace_id, generation, first_ms, first_seq, high_water_ms, high_water_seq, baseline_reference) VALUES ($1, $2, 1000, 1, 1000, 2, 'test baseline')")
    .bind(workspace).bind(generation).execute(&pool).await.unwrap();
  let initial = read_workspace_replay_anchor(&pool, &workspace).await.unwrap();
  assert!(initial.accepts(first, &observed));
  let mut tx = pool.begin().await.unwrap();
  advance_workspace_replay_anchor(&mut tx, &workspace, first, observed).await.unwrap();
  tx.rollback().await.unwrap();
  assert_eq!(read_workspace_replay_anchor(&pool, &workspace).await.unwrap(), initial);
  let mut tx = pool.begin().await.unwrap();
  advance_workspace_replay_anchor(&mut tx, &workspace, first, observed).await.unwrap();
  tx.commit().await.unwrap();
  assert_eq!(read_workspace_replay_anchor(&pool, &workspace).await.unwrap().high_water, observed.cursor);
  let mut tx = pool.begin().await.unwrap();
  for (start, candidate) in [
    (first, ReplayCoverage { generation, cursor: Rid::new(1000, 3) }),
    (first, ReplayCoverage { generation: Uuid::new_v4(), cursor: Rid::new(2000, 0) }),
    (Rid::new(1000, 2), observed),
  ] {
    assert!(advance_workspace_replay_anchor(&mut tx, &workspace, start, candidate).await.is_err());
  }
  tx.rollback().await.unwrap();
  assert_eq!(read_workspace_replay_anchor(&pool, &workspace).await.unwrap().high_water, observed.cursor);
}

#[sqlx::test(migrations = false)]
async fn versioned_collab_protected_bulk_and_unclaimed_write_fail(pool: PgPool) {
  use database::collab::{read_replay_coverage, record_replay_coverage, ReplayCoverage};
  use appflowy_proto::Rid;
  setup_db(&pool).await.unwrap();
  let user = create_test_user(&pool, Uuid::new_v4(), "protected@appflowy.io", "protected").await.unwrap();
  let workspace = user.workspace_id;
  let oid = Uuid::new_v4();
  let fresh = Uuid::new_v4();
  let coverage = ReplayCoverage { generation: Uuid::new_v4(), cursor: Rid::new(1000, 1) };
  let mut tx = pool.begin().await.unwrap();
  insert_into_af_collab(&mut tx, &user.uid, &workspace, &inline(oid, b"base")).await.unwrap();
  record_replay_coverage(&mut tx, &workspace, &oid, coverage).await.unwrap();
  tx.commit().await.unwrap();
  let (revision, _) = read_replay_coverage(&pool, &workspace, &oid, &CollabType::Document).await.unwrap();

  let mut tx = pool.begin().await.unwrap();
  assert!(write_versioned_collab(&mut tx, &user.uid, &workspace, &inline(oid, b"unclaimed"), None, revision).await.is_err());
  tx.rollback().await.unwrap();

  let mut tx = pool.begin().await.unwrap();
  assert!(insert_into_af_collab_bulk_for_user(&mut tx, &user.uid, workspace,
    &[inline(fresh, b"fresh"), inline(oid, b"import overwrite")]).await.is_err());
  tx.rollback().await.unwrap();
  assert!(select_collab_storage_record(&pool, &workspace, &CollabType::Document, &fresh).await.is_err());
  assert_eq!(read_replay_coverage(&pool, &workspace, &oid, &CollabType::Document).await.unwrap(), (revision, Some(coverage)));

  let mut tx = pool.begin().await.unwrap();
  assert!(sqlx::query("UPDATE af_collab SET replay_protected = false WHERE oid = $1")
    .bind(oid).execute(&mut *tx).await.is_err());
  tx.rollback().await.unwrap();
}
