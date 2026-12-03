use anyhow::{anyhow, Context};
use collab_entity::CollabType;
use database_entity::dto::{
  AFCollabEmbedInfo, AFSnapshotMeta, AFSnapshotMetas, CollabParams, QueryCollab, QueryCollabResult,
  RawData, RepeatedAFCollabEmbedInfo,
};
use shared_entity::dto::workspace_dto::{DatabaseRowUpdatedItem, EmbeddedCollabQuery};

use crate::collab::{partition_key_from_collab_type, AppResult, SNAPSHOT_PER_HOUR};
use crate::pg_row::AFSnapshotRow;
use crate::pg_row::{AFCollabData, AFCollabRowMeta};
use app_error::AppError;
use chrono::{DateTime, Duration, Utc};

use sqlx::{Error, Executor, PgPool, Postgres, Transaction};
use std::collections::{HashMap, HashSet};
use std::fmt::Debug;
use std::ops::DerefMut;
use tracing::{error, instrument};
use uuid::Uuid;

/// Inserts a new row into the `af_collab` table or updates an existing row if it matches the
/// provided `object_id`.Additionally, if the row is being inserted for the first time, a corresponding
/// entry will be added to the `af_collab_member` table.
///
/// # Arguments
///
/// * `tx` - A mutable reference to a PostgreSQL transaction.
/// * `params` - Parameters required for the insertion or update operation, encapsulated in
/// the `InsertCollabParams` struct.
///
/// # Returns
///
/// * `Ok(())` if the operation is successful.
/// * `Err(StorageError::Internal)` if there's an attempt to insert a row with an existing `object_id` but a different `workspace_id`.
/// * `Err(sqlx::Error)` for other database-related errors.
///
/// # Errors
///
/// This function will return an error if:
/// * There's a database operation failure.
/// * There's an attempt to insert a row with an existing `object_id` but a different `workspace_id`.
///
#[inline]
#[instrument(level = "trace", skip(tx, params), fields(oid=%params.object_id), err)]
pub async fn insert_into_af_collab(
  tx: &mut Transaction<'_, sqlx::Postgres>,
  uid: &i64,
  workspace_id: &Uuid,
  params: &CollabParams,
) -> Result<(), AppError> {
  let partition_key = crate::collab::partition_key_from_collab_type(&params.collab_type);
  tracing::trace!(
    "upsert collab:{}, len:{}, update_at:{:?}",
    params.object_id,
    params.encoded_collab_v1.len(),
    params.updated_at.map(|v| v.timestamp_millis())
  );

  let result = sqlx::query(
    r#"
      INSERT INTO af_collab (oid, blob, len, partition_key, owner_uid, workspace_id, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, NOW())) ON CONFLICT (oid)
      DO UPDATE SET blob = $2, len = $3, owner_uid = $5, updated_at = COALESCE($7, NOW())
      WHERE excluded.workspace_id = af_collab.workspace_id
        AND excluded.partition_key = af_collab.partition_key
        AND af_collab.deleted_at IS NULL
        AND af_collab.snapshot_s3_version IS NULL
        AND NOT af_collab.replay_protected
    "#,
  )
  .bind(params.object_id)
  .bind(params.encoded_collab_v1.as_ref())
  .bind(params.encoded_collab_v1.len() as i32)
  .bind(partition_key)
  .bind(uid)
  .bind(workspace_id)
  .bind(params.updated_at)
  .execute(tx.deref_mut())
  .await.map_err(|err| {
    AppError::Internal(anyhow!(
      "Update af_collab failed: workspace_id:{}, uid:{}, object_id:{}, collab_type:{}. error: {:?}",
      workspace_id, uid, params.object_id, params.collab_type, err,
    ))
  })?;
  if result.rows_affected() != 1 {
    return Err(AppError::Internal(anyhow!(
      "Collab write rejected: object, workspace, type, deletion or storage version conflict"
    )));
  }

  Ok(())
}

/// Inserts or updates multiple collaboration records for a specific user in bulk. It assumes you are the
/// owner of the workspace.
///
/// This function performs a bulk insert or update operation for collaboration records (`af_collab`)
/// and corresponding member records (`af_collab_member`) for a given user and workspace. It processes a
/// list of collaboration parameters (`CollabParams`) and ensures that the data is inserted efficiently.
///
/// It will return error: ON CONFLICT DO UPDATE command cannot affect row a second time, when you're
/// trying to insert duplicate rows with the same constrained values in a single INSERT statement.
/// PostgreSQL’s ON CONFLICT DO UPDATE cannot handle multiple duplicate rows within the same batch.
///
/// # Concurrency and Locking:
///
/// - **Row-level locks**: PostgreSQL acquires row-level locks during inserts or updates, especially with
///   the `ON CONFLICT` clause, which resolves conflicts by updating existing rows. If multiple transactions
///   attempt to modify the same rows (with the same `oid` and `partition_key`), PostgreSQL will serialize
///   access, allowing only one transaction to modify the rows at a time.
/// - **No table-wide locks**: Other inserts or updates on different rows can proceed concurrently without
///   locking the entire table.
/// - **Deadlock risk**: Deadlocks may occur when transactions attempt to modify the same rows concurrently,
///   but PostgreSQL automatically resolves them by aborting one of the transactions. To minimize this risk,
///   ensure transactions access rows in a consistent order.
///
/// # Best Practices for High Concurrency:
///
/// - **Batch inserts**: To reduce row-level contention, consider breaking large datasets into smaller batches
///   (e.g., 100 rows at a time) when performing bulk inserts.
/// | Row Size | Total Rows | Batch Insert Time | Chunked Insert Time (2000-row chunks) |
/// |----------|------------|-------------------|--------------------------------------|
/// | 1KB      | 500        | 41.43 ms          | 31.24 ms                             |
/// | 1KB      | 1000       | 79.30 ms          | 48.07 ms                             |
/// | 1KB      | 2000       | 129.50 ms         | 86.75 ms                             |
/// | 1KB      | 3000       | 153.59 ms         | 121.09 ms                            |
/// | 1KB      | 6000       | 427.08 ms         | 500.08 ms                            |
/// | 5KB      | 500        | 79.70 ms          | 66.98 ms                             |
/// | 5KB      | 1000       | 140.58 ms         | 121.60 ms                            |
/// | 5KB      | 2000       | 257.42 ms         | 245.02 ms                            |
/// | 5KB      | 3000       | 418.10 ms         | 380.64 ms                            |
/// | 5KB      | 6000       | 776.63 ms         | 730.69 ms                            |
/// For 1KB rows: Chunked inserts provide better performance for small datasets (up to 3000 rows), but batch inserts become more efficient for larger datasets (6000+ rows).
/// For 5KB rows: Chunked inserts consistently outperform or match batch inserts, making them the preferred method across different dataset sizes.
///
/// - **Consistent transaction ordering**: Access rows in a consistent order across transactions to reduce
///   the risk of deadlocks.
/// - **Optimistic concurrency control**: For highly concurrent environments, implement optimistic concurrency
///   control to handle conflicts after they occur rather than preventing them upfront.
///
/// # Why Use a Transaction Instead of `PgPool`:
///
/// -  Using a transaction ensures that all database operations (insert/update for both
///   `af_collab` and `af_collab_member`) succeed or fail together. This means that if any part of the
///   operation fails, all changes will be rolled back, ensuring data consistency.
///
///
#[inline]
#[instrument(level = "trace", skip_all, fields(uid=%uid, workspace_id=%workspace_id), err)]
pub async fn insert_into_af_collab_bulk_for_user(
  tx: &mut Transaction<'_, Postgres>,
  uid: &i64,
  workspace_id: Uuid,
  collab_params_list: &[CollabParams],
) -> Result<(), AppError> {
  if collab_params_list.is_empty() {
    return Ok(());
  }

  // Insert values into `af_collab` tables in bulk
  let len = collab_params_list.len();
  let mut object_ids = Vec::with_capacity(len);
  let mut blobs: Vec<Vec<u8>> = Vec::with_capacity(len);
  let mut lengths: Vec<i32> = Vec::with_capacity(len);
  let mut partition_keys: Vec<i32> = Vec::with_capacity(len);
  let mut visited = HashSet::with_capacity(len);
  let mut updated_at = Vec::with_capacity(len);
  let now = Utc::now();
  for params in collab_params_list.iter() {
    let oid = params.object_id;
    if !visited.insert(oid) {
      return Err(AppError::InvalidRequest("Duplicate collab object in bulk write".to_string()));
    }
    let partition_key = partition_key_from_collab_type(&params.collab_type);
    object_ids.push(oid);
    blobs.push(params.encoded_collab_v1.to_vec());
    lengths.push(i32::try_from(params.encoded_collab_v1.len())
      .map_err(|_| AppError::InvalidRequest("Collab inline length exceeds database limit".to_string()))?);
    partition_keys.push(partition_key);
    updated_at.push(params.updated_at.unwrap_or(now));
  }

  let uids: Vec<i64> = vec![*uid; object_ids.len()];
  let workspace_ids: Vec<Uuid> = vec![workspace_id; object_ids.len()];
  // Bulk insert into `af_collab` for the provided collab params
  let result = sqlx::query(
      r#"
        INSERT INTO af_collab (oid, blob, len, partition_key, owner_uid, workspace_id, updated_at)
        SELECT * FROM UNNEST($1::uuid[], $2::bytea[], $3::int[], $4::int[], $5::bigint[], $6::uuid[], $7::timestamp with time zone[])
        ON CONFLICT (oid)
        DO UPDATE SET blob = excluded.blob, len = excluded.len, updated_at = excluded.updated_at
        WHERE af_collab.workspace_id = excluded.workspace_id
          AND af_collab.partition_key = excluded.partition_key
          AND af_collab.deleted_at IS NULL
          AND af_collab.snapshot_s3_version IS NULL
          AND NOT af_collab.replay_protected
      "#,
    )
      .bind(&object_ids)
      .bind(&blobs)
      .bind(&lengths)
      .bind(&partition_keys)
      .bind(&uids)
      .bind(&workspace_ids)
      .bind(&updated_at)
      .execute(tx.deref_mut())
      .await
      .map_err(|err| {
        AppError::Internal(anyhow!(
            "Bulk insert/update into af_collab failed for uid: {}, error details: {:?}",
            uid,
            err
        ))
      })?;
  if result.rows_affected() != object_ids.len() as u64 {
    return Err(AppError::Internal(anyhow!(
      "Bulk collab write rejected one or more objects; transaction must roll back"
    )));
  }

  Ok(())
}

#[inline]
pub async fn select_collabs_created_since<'a, E>(
  conn: E,
  workspace_id: &Uuid,
  since: DateTime<Utc>,
  limit: usize,
) -> Result<Vec<AFCollabData>, sqlx::Error>
where
  E: Executor<'a, Database = Postgres>,
{
  let records = sqlx::query_as!(
    AFCollabData,
    r#"
        SELECT c.oid, c.partition_key, c.updated_at, c.blob
        FROM af_collab c
        WHERE c.workspace_id = $1
            AND c.deleted_at IS NULL
            AND c.created_at > $2
        ORDER BY updated_at
        LIMIT $3
        "#,
    workspace_id,
    since,
    limit as i64
  )
  .fetch_all(conn)
  .await?;
  Ok(records)
}

pub async fn select_collab_id_exists<'a, E>(conn: E, object_id: &Uuid) -> Result<bool, sqlx::Error>
where
  E: Executor<'a, Database = Postgres>,
{
  let exists = sqlx::query_scalar!(
    r#"
        SELECT EXISTS (
            SELECT 1 FROM af_collab
            WHERE oid = $1 AND deleted_at IS NULL
        )
        "#,
    object_id,
  )
  .fetch_one(conn)
  .await?;
  Ok(exists.unwrap_or(false))
}

#[inline]
pub async fn select_blob_from_af_collab<'a, E>(
  conn: E,
  collab_type: &CollabType,
  object_id: &Uuid,
) -> Result<(DateTime<Utc>, Vec<u8>), sqlx::Error>
where
  E: Executor<'a, Database = Postgres>,
{
  let partition_key = partition_key_from_collab_type(collab_type);
  let record = sqlx::query!(
    r#"
        SELECT updated_at, blob
        FROM af_collab
        WHERE oid = $1 AND partition_key = $2 AND deleted_at IS NULL;
        "#,
    object_id,
    partition_key,
  )
  .fetch_one(conn)
  .await?;
  Ok((record.updated_at, record.blob))
}

/// The database row, not the contents of the bucket, chooses the storage source.
#[derive(Debug)]
pub struct CollabStorageRecord {
  pub updated_at: DateTime<Utc>,
  pub blob: Vec<u8>,
  pub deleted_at: Option<DateTime<Utc>>,
  pub s3_version: Option<Uuid>,
  pub revision: i64,
}

impl CollabStorageRecord {
  pub fn same_external_revision(&self, current: &Self) -> bool {
    self.blob.is_empty()
      && current.blob.is_empty()
      && self.deleted_at.is_none()
      && current.deleted_at.is_none()
      && self.revision == current.revision
      && self.updated_at == current.updated_at
      && self.s3_version == current.s3_version
  }
}

/// Keep versioned keys in a separate namespace from the mutable legacy key.
/// The UUID is generated once per logical upload; retry only the same bytes.
pub fn versioned_collab_key(workspace: &Uuid, object: &Uuid, version: &Uuid) -> String {
  format!("collabs/{}/{}/versions/{}.encoded.zstd", workspace, object, version)
}

pub async fn select_collab_storage_record(
  pool: &PgPool,
  workspace_id: &Uuid,
  collab_type: &CollabType,
  object_id: &Uuid,
) -> Result<CollabStorageRecord, sqlx::Error> {
  let partition_key = partition_key_from_collab_type(collab_type);
  let (updated_at, blob, deleted_at, s3_version, revision) = sqlx::query_as(
    r#"
      SELECT updated_at, blob, deleted_at, snapshot_s3_version, storage_revision
      FROM af_collab
      WHERE workspace_id = $1 AND oid = $2 AND partition_key = $3
    "#,
  )
  .bind(workspace_id)
  .bind(object_id)
  .bind(partition_key)
  .fetch_one(pool)
  .await?;
  Ok(CollabStorageRecord { updated_at, blob, deleted_at, s3_version, revision })
}

/// Read a write precondition before external I/O. A missing row is different
/// from an existing row owned by another workspace/type or a tombstone.
pub async fn collab_write_revision<'a, E>(
  conn: E,
  workspace_id: &Uuid,
  object_id: &Uuid,
  collab_type: &CollabType,
  allow_versioned: bool,
) -> AppResult<Option<i64>>
where
  E: Executor<'a, Database = Postgres>,
{
  let row: Option<(Uuid, i32, Option<DateTime<Utc>>, i64, Option<Uuid>)> = sqlx::query_as(
    "SELECT workspace_id, partition_key, deleted_at, storage_revision, snapshot_s3_version FROM af_collab WHERE oid = $1",
  )
  .bind(object_id)
  .fetch_optional(conn)
  .await?;
  match row {
    None => Ok(None),
    Some((workspace, partition, deleted, revision, version))
      if workspace == *workspace_id
        && partition == partition_key_from_collab_type(collab_type)
        && deleted.is_none()
        && (allow_versioned || version.is_none()) =>
    {
      Ok(Some(revision))
    },
    Some(_) => Err(AppError::Internal(anyhow!("Collab write scope, deletion or storage version conflict"))),
  }
}

/// Issue a database-authoritative claim before reading/replaying a snapshot.
/// Any newer claim for the same object supersedes this one, even if it has
/// not committed a snapshot yet. Expiry uses the database clock.
pub async fn claim_collab_snapshot(
  pool: &PgPool,
  workspace_id: &Uuid,
  object_id: &Uuid,
  collab_type: &CollabType,
) -> AppResult<crate::collab::SnapshotWriteCondition> {
  let mut tx = pool.begin().await?;
  let token = Uuid::new_v4();
  sqlx::query(
    r#"
      INSERT INTO af_collab_snapshot_claim (workspace_id, object_id, token, expires_at)
      VALUES ($1, $2, $3, clock_timestamp() + interval '60 seconds')
      ON CONFLICT (workspace_id, object_id) DO UPDATE
      SET token = excluded.token, expires_at = clock_timestamp() + interval '60 seconds'
    "#,
  )
  .bind(workspace_id)
  .bind(object_id)
  .bind(token)
  .execute(tx.deref_mut())
  .await?;
  let revision = collab_write_revision(
    tx.deref_mut(), workspace_id, object_id, collab_type, true,
  ).await?;
  tx.commit().await?;
  Ok(crate::collab::SnapshotWriteCondition::Claimed { revision, token })
}

/// Validate the claim under a database row lock after external upload and
/// before the snapshot CAS. A concurrent claimant must wait for this
/// transaction to commit or roll back. This is not a Redis-generation fence.
pub async fn lock_collab_snapshot_claim(
  tx: &mut Transaction<'_, Postgres>,
  workspace_id: &Uuid,
  object_id: &Uuid,
  token: &Uuid,
) -> AppResult<()> {
  let owner: Option<Uuid> = sqlx::query_scalar(
    "SELECT token FROM af_collab_snapshot_claim WHERE workspace_id = $1 AND object_id = $2 FOR UPDATE",
  )
  .bind(workspace_id)
  .bind(object_id)
  .fetch_optional(tx.deref_mut())
  .await?;
  if owner != Some(*token) {
    return Err(AppError::Internal(anyhow!("Snapshot claim superseded")));
  }
  // Evaluate expiry after acquiring the row lock, not before waiting for it.
  let valid: bool = sqlx::query_scalar(
    "SELECT expires_at > clock_timestamp() FROM af_collab_snapshot_claim WHERE workspace_id = $1 AND object_id = $2",
  )
  .bind(workspace_id)
  .bind(object_id)
  .fetch_one(tx.deref_mut())
  .await?;
  if !valid {
    return Err(AppError::Internal(anyhow!("Snapshot claim expired")));
  }
  Ok(())
}

/// Return only a maintenance-enrolled workspace generation. A missing row
/// is an explicit recovery requirement, not permission to adopt Redis.
pub async fn read_workspace_replay_anchor(
  pool: &PgPool,
  workspace_id: &Uuid,
) -> AppResult<crate::collab::WorkspaceReplayAnchor> {
  let row: Option<(Uuid, i64, i32, i64, i32)> = sqlx::query_as(
    "SELECT generation, first_ms, first_seq, high_water_ms, high_water_seq FROM af_workspace_replay_anchor WHERE workspace_id = $1",
  )
  .bind(workspace_id)
  .fetch_optional(pool)
  .await?;
  let (generation, first_ms, first_seq, high_ms, high_seq) =
    row.ok_or_else(|| AppError::Internal(anyhow!("Workspace replay enrollment required")))?;
  fn rid(ms: i64, seq: i32) -> AppResult<appflowy_proto::Rid> {
    Ok(appflowy_proto::Rid::new(
      u64::try_from(ms).map_err(|_| AppError::Internal(anyhow!("Invalid workspace cursor")))?,
      u16::try_from(seq).map_err(|_| AppError::Internal(anyhow!("Invalid workspace sequence")))?,
    ))
  }
  let anchor = crate::collab::WorkspaceReplayAnchor {
    generation, first: rid(first_ms, first_seq)?, high_water: rid(high_ms, high_seq)?,
  };
  if !anchor.accepts(anchor.first, &crate::collab::ReplayCoverage {
    generation: anchor.generation, cursor: anchor.high_water,
  }) {
    return Err(AppError::Internal(anyhow!("Invalid workspace replay anchor")));
  }
  Ok(anchor)
}

/// Advance the observed high-water in the same transaction as the payload
/// and object coverage. Do not silently adopt a generation after restore.
/// A concurrent commit with a newer observation rejects an older attempt.
pub async fn advance_workspace_replay_anchor(
  tx: &mut Transaction<'_, Postgres>,
  workspace_id: &Uuid,
  first: appflowy_proto::Rid,
  coverage: crate::collab::ReplayCoverage,
) -> AppResult<()> {
  let first_ms = i64::try_from(first.timestamp)
    .map_err(|_| AppError::Internal(anyhow!("Workspace first cursor exceeds storage range")))?;
  let ms = i64::try_from(coverage.cursor.timestamp)
    .map_err(|_| AppError::Internal(anyhow!("Workspace high-water exceeds storage range")))?;
  if coverage.generation.is_nil() || first == appflowy_proto::Rid::default() || coverage.cursor < first {
    return Err(AppError::Internal(anyhow!("Invalid workspace replay boundary")));
  }
  let result = sqlx::query(
    r#"
      UPDATE af_workspace_replay_anchor SET high_water_ms = $5, high_water_seq = $6
      WHERE workspace_id = $1 AND generation = $2
        AND (first_ms, first_seq) = ($3, $4)
        AND (high_water_ms, high_water_seq) <= ($5, $6)
    "#,
  )
  .bind(workspace_id).bind(coverage.generation)
  .bind(first_ms).bind(i32::from(first.seq_no))
  .bind(ms).bind(i32::from(coverage.cursor.seq_no))
  .execute(tx.deref_mut()).await?;
  if result.rows_affected() != 1 {
    return Err(AppError::Internal(anyhow!("Workspace replay anchor conflict; recovery required")));
  }
  Ok(())
}

/// Read coverage and the current storage revision in a single query.
/// A previous certificate with a different revision must never be treated
/// as an unbound legacy row: a non-replay writer changed its bytes.
pub async fn read_replay_coverage(
  pool: &PgPool,
  workspace_id: &Uuid,
  object_id: &Uuid,
  collab_type: &CollabType,
) -> AppResult<(Option<i64>, Option<crate::collab::ReplayCoverage>)> {
  type Row = (i64, bool, Option<i64>, Option<Uuid>, Option<i64>, Option<i32>);
  let row: Option<Row> = sqlx::query_as(
    r#"
      SELECT a.storage_revision, a.replay_protected, c.storage_revision, c.generation, c.cursor_ms, c.cursor_seq
      FROM af_collab a LEFT JOIN af_collab_replay_coverage c
        ON a.oid = c.object_id AND a.workspace_id = c.workspace_id
      WHERE a.workspace_id = $1 AND a.oid = $2 AND a.partition_key = $3
        AND a.deleted_at IS NULL
    "#,
  )
  .bind(workspace_id)
  .bind(object_id)
  .bind(partition_key_from_collab_type(collab_type))
  .fetch_optional(pool)
  .await?;
  match row {
    None => {
      // Distinguish a missing object from a tombstone or scope collision.
      let revision = collab_write_revision(pool, workspace_id, object_id, collab_type, true).await?;
      if revision.is_some() {
        return Err(AppError::Internal(anyhow!("Snapshot changed during coverage read")));
      }
      Ok((None, None))
    },
    Some((revision, false, None, None, None, None)) => Ok((Some(revision), None)),
    Some((revision, true, Some(cert_revision), Some(generation), Some(ms), Some(seq)))
      if revision == cert_revision && !generation.is_nil() => {
        let ms = u64::try_from(ms).map_err(|_| AppError::Internal(anyhow!("Invalid replay cursor")))?;
        let seq = u16::try_from(seq).map_err(|_| AppError::Internal(anyhow!("Invalid replay sequence")))?;
        Ok((Some(revision), Some(crate::collab::ReplayCoverage {
          generation, cursor: appflowy_proto::Rid::new(ms, seq),
        })))
      },
    _ => Err(AppError::Internal(anyhow!("Snapshot replay coverage invalidated; recovery required"))),
  }
}

/// Call only in the same transaction after a successful payload CAS.
/// Read the new revision from the row that the CAS has already locked.
/// Do not advance to another generation or regress the observed boundary.
pub async fn record_replay_coverage(
  tx: &mut Transaction<'_, Postgres>,
  workspace_id: &Uuid,
  object_id: &Uuid,
  coverage: crate::collab::ReplayCoverage,
) -> AppResult<()> {
  let ms = i64::try_from(coverage.cursor.timestamp)
    .map_err(|_| AppError::Internal(anyhow!("Replay cursor exceeds storage range")))?;
  if coverage.generation.is_nil() || coverage.cursor == appflowy_proto::Rid::default() {
    return Err(AppError::Internal(anyhow!("Invalid replay coverage")));
  }
  // Mark the current payload as protected in the same transaction.
  // Updating only this marker does not bump the storage revision.
  let marked = sqlx::query(
    "UPDATE af_collab SET replay_protected = true WHERE workspace_id = $1 AND oid = $2 AND deleted_at IS NULL",
  )
  .bind(workspace_id).bind(object_id).execute(tx.deref_mut()).await?;
  if marked.rows_affected() != 1 {
    return Err(AppError::Internal(anyhow!("Cannot protect missing replay payload")));
  }
  let affected = sqlx::query(
    r#"
      INSERT INTO af_collab_replay_coverage
        (workspace_id, object_id, storage_revision, generation, cursor_ms, cursor_seq)
      SELECT workspace_id, oid, storage_revision, $3, $4, $5 FROM af_collab
      WHERE workspace_id = $1 AND oid = $2 AND deleted_at IS NULL
      ON CONFLICT (workspace_id, object_id) DO UPDATE
      SET storage_revision = excluded.storage_revision, cursor_ms = excluded.cursor_ms,
          cursor_seq = excluded.cursor_seq
      WHERE af_collab_replay_coverage.generation = excluded.generation
        AND (af_collab_replay_coverage.cursor_ms, af_collab_replay_coverage.cursor_seq)
            <= (excluded.cursor_ms, excluded.cursor_seq)
    "#,
  )
  .bind(workspace_id)
  .bind(object_id)
  .bind(coverage.generation)
  .bind(ms)
  .bind(i32::from(coverage.cursor.seq_no))
  .execute(tx.deref_mut())
  .await?
  .rows_affected();
  if affected != 1 {
    return Err(AppError::Internal(anyhow!("Replay coverage conflict")));
  }
  Ok(())
}

/// Install an uploaded immutable reference (or inline data) only when the
/// observed database revision is unchanged. The S3 upload must already have
/// succeeded. A conflict leaves an unreferenced object, never deletes it.
/// This CAS covers the upload-to-row window, not the earlier CRDT replay.
pub async fn write_versioned_collab(
  tx: &mut Transaction<'_, Postgres>,
  uid: &i64,
  workspace_id: &Uuid,
  params: &CollabParams,
  version: Option<Uuid>,
  expected_revision: Option<i64>,
) -> AppResult<()> {
  write_versioned_collab_inner(tx, uid, workspace_id, params, version, expected_revision, false).await
}

/// Only the snapshot writer with a valid claim may update a protected row.
/// The deferred database guard still requires matching coverage at commit.
pub async fn write_claimed_versioned_collab(
  tx: &mut Transaction<'_, Postgres>,
  uid: &i64,
  workspace_id: &Uuid,
  params: &CollabParams,
  version: Option<Uuid>,
  expected_revision: Option<i64>,
  token: &Uuid,
) -> AppResult<()> {
  lock_collab_snapshot_claim(tx, workspace_id, &params.object_id, token).await?;
  write_versioned_collab_inner(tx, uid, workspace_id, params, version, expected_revision, true).await?;
  lock_collab_snapshot_claim(tx, workspace_id, &params.object_id, token).await
}

/// Reject a non-replay writer before any S3 upload; SQL's row predicate and
/// deferred constraint still protect against a concurrent coverage commit.
pub async fn reject_protected_collab_write(
  tx: &mut Transaction<'_, Postgres>,
  workspace_id: &Uuid,
  object_id: &Uuid,
) -> AppResult<()> {
  let protected: Option<bool> = sqlx::query_scalar(
    "SELECT replay_protected FROM af_collab WHERE workspace_id = $1 AND oid = $2",
  )
  .bind(workspace_id).bind(object_id).fetch_optional(tx.deref_mut()).await?;
  if protected == Some(true) {
    return Err(AppError::Internal(anyhow!("Protected collab requires a claimed replay writer")));
  }
  Ok(())
}

async fn write_versioned_collab_inner(
  tx: &mut Transaction<'_, Postgres>,
  uid: &i64,
  workspace_id: &Uuid,
  params: &CollabParams,
  version: Option<Uuid>,
  expected_revision: Option<i64>,
  allow_protected: bool,
) -> AppResult<()> {
  let partition = partition_key_from_collab_type(&params.collab_type);
  if version.is_some() != params.encoded_collab_v1.is_empty() {
    return Err(AppError::Internal(anyhow!("Invalid versioned collab storage shape")));
  }
  let length = i32::try_from(params.encoded_collab_v1.len())
    .map_err(|_| AppError::Internal(anyhow!("Collab inline length exceeds database limit")))?;
  let affected = match expected_revision {
    Some(revision) => sqlx::query(
      r#"
        UPDATE af_collab
        SET blob = $1, len = $2, owner_uid = $3,
            updated_at = COALESCE($4, NOW()), snapshot_s3_version = $5
        WHERE oid = $6 AND workspace_id = $7 AND partition_key = $8
          AND deleted_at IS NULL AND storage_revision = $9
          AND ($10 OR NOT replay_protected)
      "#,
    )
    .bind(params.encoded_collab_v1.as_ref())
    .bind(length)
    .bind(uid)
    .bind(params.updated_at)
    .bind(version)
    .bind(params.object_id)
    .bind(workspace_id)
    .bind(partition)
    .bind(revision)
    .bind(allow_protected)
    .execute(tx.deref_mut())
    .await?
    .rows_affected(),
    None => sqlx::query(
      r#"
        INSERT INTO af_collab
          (oid, blob, len, owner_uid, updated_at, snapshot_s3_version, workspace_id, partition_key)
        VALUES ($1, $2, $3, $4, COALESCE($5, NOW()), $6, $7, $8)
        ON CONFLICT (oid) DO NOTHING
      "#,
    )
    .bind(params.object_id)
    .bind(params.encoded_collab_v1.as_ref())
    .bind(length)
    .bind(uid)
    .bind(params.updated_at)
    .bind(version)
    .bind(workspace_id)
    .bind(partition)
    .execute(tx.deref_mut())
    .await?
    .rows_affected(),
  };
  if affected != 1 {
    return Err(AppError::Internal(anyhow!("Collab storage revision changed; recompute before retry")));
  }
  Ok(())
}

#[cfg(test)]
mod versioned_storage_tests {
  use super::*;

  fn placeholder(revision: i64, version: Option<Uuid>) -> CollabStorageRecord {
    CollabStorageRecord {
      updated_at: DateTime::from_timestamp_millis(1000).unwrap(),
      blob: Vec::new(),
      deleted_at: None,
      s3_version: version,
      revision,
    }
  }

  #[test]
  fn equal_timestamp_does_not_hide_revision_change() {
    let v = Some(Uuid::new_v4());
    assert!(!placeholder(1, v).same_external_revision(&placeholder(2, v)));
  }

  #[test]
  fn different_reference_and_tombstone_are_not_same_snapshot() {
    let v = Some(Uuid::new_v4());
    let first = placeholder(1, v);
    assert!(!first.same_external_revision(&placeholder(1, Some(Uuid::new_v4()))));
    let mut deleted = placeholder(1, v);
    deleted.deleted_at = Some(Utc::now());
    assert!(!first.same_external_revision(&deleted));
    assert!(first.same_external_revision(&placeholder(1, v)));
  }

  #[test]
  fn inline_record_never_matches_an_external_revision() {
    let v = Some(Uuid::new_v4());
    let first = placeholder(1, v);
    let mut inline = placeholder(2, None);
    inline.blob = vec![1, 2, 3];
    assert!(!first.same_external_revision(&inline));
  }

  #[test]
  fn keys_do_not_alias_other_versions_or_legacy_key() {
    let w = Uuid::new_v4();
    let o = Uuid::new_v4();
    let a = Uuid::new_v4();
    let b = Uuid::new_v4();
    assert_ne!(versioned_collab_key(&w, &o, &a), versioned_collab_key(&w, &o, &b));
    assert_ne!(versioned_collab_key(&w, &o, &a), format!("collabs/{}/{}/encoded_collab.v1.zstd", w, o));
  }
}

#[inline]
pub async fn select_collab_meta_from_af_collab<'a, E>(
  conn: E,
  object_id: &Uuid,
  collab_type: &CollabType,
) -> Result<Option<AFCollabRowMeta>, sqlx::Error>
where
  E: Executor<'a, Database = Postgres>,
{
  let partition_key = partition_key_from_collab_type(collab_type);
  sqlx::query_as!(
    AFCollabRowMeta,
    r#"
        SELECT oid,workspace_id,owner_uid,deleted_at,created_at,updated_at
        FROM af_collab
        WHERE oid = $1 AND partition_key = $2 AND deleted_at IS NULL;
        "#,
    object_id,
    partition_key,
  )
  .fetch_optional(conn)
  .await
}

#[inline]
pub async fn batch_select_collab_blob(
  pg_pool: &PgPool,
  queries: Vec<QueryCollab>,
  results: &mut HashMap<Uuid, QueryCollabResult>,
) {
  let mut object_ids_by_collab_type: HashMap<CollabType, Vec<Uuid>> = HashMap::new();
  for params in queries {
    object_ids_by_collab_type
      .entry(params.collab_type)
      .or_default()
      .push(params.object_id);
  }

  for (_collab_type, mut object_ids) in object_ids_by_collab_type.into_iter() {
    let par_results: Result<Vec<QueryCollabData>, sqlx::Error> = sqlx::query_as!(
      QueryCollabData,
      r#"
       SELECT oid, blob
       FROM af_collab
       WHERE oid = ANY($1) AND deleted_at IS NULL;
    "#,
      &object_ids
    )
    .fetch_all(pg_pool)
    .await;

    match par_results {
      Ok(par_results) => {
        object_ids.retain(|oid| !par_results.iter().any(|par_result| par_result.oid == *oid));

        results.extend(par_results.into_iter().map(|par_result| {
          (
            par_result.oid,
            QueryCollabResult::Success {
              encode_collab_v1: par_result.blob,
            },
          )
        }));

        results.extend(object_ids.into_iter().map(|oid| {
          (
            oid,
            QueryCollabResult::Failed {
              error: "Record not found".to_string(),
            },
          )
        }));
      },
      Err(err) => error!("Batch get collab errors: {}", err),
    }
  }
}

#[derive(Debug, sqlx::FromRow)]
struct QueryCollabData {
  oid: Uuid,
  blob: RawData,
}

pub async fn create_snapshot(
  pg_pool: &PgPool,
  object_id: &str,
  encoded_collab_v1: &[u8],
  workspace_id: &Uuid,
) -> Result<(), sqlx::Error> {
  let encrypt = 0;

  sqlx::query!(
    r#"
        INSERT INTO af_collab_snapshot (oid, blob, len, encrypt, workspace_id)
        VALUES ($1, $2, $3, $4, $5)
        "#,
    object_id,
    encoded_collab_v1,
    encoded_collab_v1.len() as i32,
    encrypt,
    workspace_id,
  )
  .execute(pg_pool)
  .await?;
  Ok(())
}

/// Determines whether a new snapshot should be created for the given `oid`.
///
/// This asynchronous function checks the most recent snapshot creation time for the specified `oid`.
/// It compares the creation time of the latest snapshot with the current time to decide whether a new
/// snapshot should be created, based on a predefined interval (SNAPSHOT_PER_HOUR).
///
#[inline]
pub async fn latest_snapshot_time<'a, E: Executor<'a, Database = Postgres>>(
  oid: &Uuid,
  executor: E,
) -> Result<Option<chrono::DateTime<Utc>>, sqlx::Error> {
  let latest_snapshot_time: Option<chrono::DateTime<Utc>> = sqlx::query_scalar(
    "SELECT created_at FROM af_collab_snapshot
         WHERE oid = $1 ORDER BY created_at DESC LIMIT 1",
  )
  .bind(oid)
  .fetch_optional(executor)
  .await?;
  Ok(latest_snapshot_time)
}
#[inline]
pub async fn should_create_snapshot2<'a, E: Executor<'a, Database = Postgres>>(
  oid: &Uuid,
  executor: E,
) -> Result<bool, sqlx::Error> {
  let hours = Utc::now() - Duration::hours(SNAPSHOT_PER_HOUR);
  let latest_snapshot_time: Option<chrono::DateTime<Utc>> = sqlx::query_scalar(
    "SELECT created_at FROM af_collab_snapshot
         WHERE oid = $1 ORDER BY created_at DESC LIMIT 1",
  )
  .bind(oid)
  .fetch_optional(executor)
  .await?;
  Ok(latest_snapshot_time.map(|t| t < hours).unwrap_or(true))
}

/// Creates a new snapshot in the `af_collab_snapshot` table and maintains the total number of snapshots
/// within a specified limit for a given object ID (`oid`).
///
/// This asynchronous function inserts a new snapshot into the database and ensures that the total number
/// of snapshots stored for the specified `oid` does not exceed the provided `snapshot_limit`. If the limit
/// is exceeded, the oldest snapshots are deleted to maintain the limit.
///
pub async fn create_snapshot_and_maintain_limit(
  mut transaction: Transaction<'_, Postgres>,
  workspace_id: &Uuid,
  oid: &Uuid,
  encoded_collab_v1: &[u8],
  snapshot_limit: i64,
) -> Result<AFSnapshotMeta, AppError> {
  let snapshot_meta = sqlx::query_as!(
    AFSnapshotMeta,
    r#"
      INSERT INTO af_collab_snapshot (oid, blob, len, encrypt, workspace_id)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING sid AS snapshot_id, oid AS object_id, created_at
    "#,
    oid.to_string(),
    encoded_collab_v1,
    encoded_collab_v1.len() as i64,
    0,
    workspace_id,
  )
  .fetch_one(transaction.deref_mut())
  .await?;

  // When a new snapshot is created that surpasses the preset limit, older snapshots will be deleted to maintain the limit
  sqlx::query(
    r#"
       DELETE FROM af_collab_snapshot
       WHERE oid = $1 AND sid NOT IN ( SELECT sid FROM af_collab_snapshot WHERE oid = $1 ORDER BY created_at DESC LIMIT $2)
      "#,
    )
    .bind(oid)
    .bind(snapshot_limit)
    .execute(transaction.deref_mut())
    .await?;

  transaction
    .commit()
    .await
    .context("fail to commit the transaction to insert collab snapshot")?;

  Ok(snapshot_meta)
}

#[inline]
pub async fn select_snapshot(
  pg_pool: &PgPool,
  workspace_id: &Uuid,
  object_id: &Uuid,
  snapshot_id: &i64,
) -> Result<Option<AFSnapshotRow>, Error> {
  let row = sqlx::query_as!(
    AFSnapshotRow,
    r#"
      SELECT * FROM af_collab_snapshot
      WHERE sid = $1 AND oid = $2 AND workspace_id = $3 AND deleted_at IS NULL;
    "#,
    snapshot_id,
    object_id.to_string(),
    workspace_id
  )
  .fetch_optional(pg_pool)
  .await?;
  Ok(row)
}

#[inline]
pub async fn select_latest_snapshot(
  pg_pool: &PgPool,
  workspace_id: &Uuid,
  object_id: &str,
) -> Result<Option<AFSnapshotRow>, Error> {
  let row = sqlx::query_as!(
    AFSnapshotRow,
    r#"
      SELECT * FROM af_collab_snapshot
      WHERE workspace_id = $1 AND oid = $2 AND deleted_at IS NULL
      ORDER BY created_at DESC
      LIMIT 1;
    "#,
    workspace_id,
    object_id
  )
  .fetch_optional(pg_pool)
  .await?;
  Ok(row)
}

/// Returns list of snapshots for given object_id in descending order of creation time.
pub async fn get_all_collab_snapshot_meta(
  pg_pool: &PgPool,
  object_id: &Uuid,
) -> Result<AFSnapshotMetas, Error> {
  let snapshots: Vec<AFSnapshotMeta> = sqlx::query_as!(
    AFSnapshotMeta,
    r#"
    SELECT sid as "snapshot_id", oid as "object_id", created_at
    FROM af_collab_snapshot
    WHERE oid = $1 AND deleted_at IS NULL
    ORDER BY created_at DESC;
    "#,
    object_id.to_string()
  )
  .fetch_all(pg_pool)
  .await?;
  Ok(AFSnapshotMetas(snapshots))
}

#[inline]
fn transform_record_not_found_error(
  result: Result<Option<bool>, sqlx::Error>,
) -> Result<bool, sqlx::Error> {
  match result {
    Ok(value) => Ok(value.unwrap_or(false)),
    Err(err) => {
      if let Error::RowNotFound = err {
        Ok(false)
      } else {
        Err(err)
      }
    },
  }
}

/// Checks for the existence of a collaboration entry in the `af_collab` table using a specified `oid`.
/// Use this method to verify if a specific collaboration object is already registered in the database.
/// For a more efficient lookup, especially in frequent checks, consider using the cached method [CollabCache::is_exist].
#[inline]
pub async fn is_collab_exists<'a, E: Executor<'a, Database = Postgres>>(
  oid: &Uuid,
  executor: E,
) -> Result<bool, sqlx::Error> {
  let result = sqlx::query_scalar!(
    r#"
      SELECT EXISTS (SELECT 1 FROM af_collab WHERE oid = $1 LIMIT 1)
    "#,
    &oid,
  )
  .fetch_one(executor)
  .await;
  transform_record_not_found_error(result)
}

pub async fn select_workspace_database_oid<'a, E: Executor<'a, Database = Postgres>>(
  executor: E,
  workspace_id: &Uuid,
) -> Result<Uuid, sqlx::Error> {
  let partition_key = partition_key_from_collab_type(&CollabType::WorkspaceDatabase);
  sqlx::query_scalar!(
    r#"
      SELECT oid
      FROM af_collab
      WHERE workspace_id = $1
        AND partition_key = $2
    "#,
    &workspace_id,
    &partition_key,
  )
  .fetch_one(executor)
  .await
}

pub async fn select_last_updated_database_row_ids(
  pg_pool: &PgPool,
  workspace_id: &Uuid,
  row_ids: &[Uuid],
  after: &DateTime<Utc>,
) -> Result<Vec<DatabaseRowUpdatedItem>, sqlx::Error> {
  let updated_row_items = sqlx::query_as!(
    DatabaseRowUpdatedItem,
    r#"
      SELECT
        updated_at as updated_at,
        oid as row_id
      FROM af_collab
      WHERE workspace_id = $1
        AND oid = ANY($2)
        AND updated_at > $3
    "#,
    workspace_id,
    row_ids,
    after,
  )
  .fetch_all(pg_pool)
  .await?;
  Ok(updated_row_items)
}

pub async fn select_collab_embed_info<'a, E>(
  tx: E,
  object_id: &Uuid,
) -> Result<Option<AFCollabEmbedInfo>, sqlx::Error>
where
  E: Executor<'a, Database = Postgres>,
{
  tracing::info!("select_collab_embed_info: object_id: {}", object_id);
  let record = sqlx::query!(
    r#"
      SELECT
          ac.oid as object_id,
          ace.partition_key,
          ac.indexed_at,
          ace.updated_at
      FROM af_collab_embeddings ac
      JOIN af_collab ace ON ac.oid = ace.oid
      WHERE ac.oid = $1
    "#,
    object_id
  )
  .fetch_optional(tx)
  .await?;

  let result = record.map(|row| AFCollabEmbedInfo {
    object_id: row.object_id,
    indexed_at: DateTime::<Utc>::from_naive_utc_and_offset(row.indexed_at, Utc),
    updated_at: row.updated_at,
  });

  Ok(result)
}

pub async fn batch_select_collab_embed<'a, E>(
  executor: E,
  embedded_collab: Vec<EmbeddedCollabQuery>,
) -> Result<RepeatedAFCollabEmbedInfo, sqlx::Error>
where
  E: Executor<'a, Database = Postgres>,
{
  let object_ids: Vec<_> = embedded_collab
    .into_iter()
    .map(|query| query.object_id)
    .collect();

  // Execute the query to fetch all matching rows
  let records = sqlx::query!(
    r#"
      SELECT
          ac.oid as object_id,
          ace.partition_key,
          ac.indexed_at,
          ace.updated_at
      FROM af_collab_embeddings ac
      JOIN af_collab ace ON ac.oid = ace.oid
      WHERE ac.oid = ANY($1)
    "#,
    &object_ids
  )
  .fetch_all(executor)
  .await?;

  // Organize the results by object_id
  let mut items = vec![];
  for row in records {
    let embed_info = AFCollabEmbedInfo {
      object_id: row.object_id,
      indexed_at: DateTime::<Utc>::from_naive_utc_and_offset(row.indexed_at, Utc),
      updated_at: row.updated_at,
    };
    items.push(embed_info);
  }
  Ok(RepeatedAFCollabEmbedInfo(items))
}
