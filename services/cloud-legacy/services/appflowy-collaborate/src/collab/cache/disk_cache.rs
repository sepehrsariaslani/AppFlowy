use crate::collab::cache::encode_collab_from_bytes_with_thread_pool;
use crate::CollabMetrics;
use anyhow::{anyhow, Context};
use app_error::AppError;
use appflowy_proto::Rid;
use bytes::Bytes;
use chrono::{DateTime, Utc};
use collab::entity::{EncodedCollab, EncoderVersion};
use collab_entity::CollabType;
use database::collab::{
  claim_collab_snapshot, collab_write_revision, insert_into_af_collab,
  insert_into_af_collab_bulk_for_user, lock_collab_snapshot_claim,
  select_collab_storage_record, select_collabs_created_since, versioned_collab_key,
  advance_workspace_replay_anchor, read_workspace_replay_anchor,
  read_replay_coverage, record_replay_coverage, write_versioned_collab, AppResult,
  CollabStorageRecord, ReplayCoverage, SnapshotWriteCondition, WorkspaceReplayAnchor,
};
use database::file::s3_client_impl::AwsS3BucketClientImpl;
use database::file::{BucketClient, ResponseBlob};
use database_entity::dto::{
  CollabParams, CollabUpdateData, PendingCollabWrite, QueryCollab, QueryCollabResult,
  ZSTD_COMPRESSION_LEVEL,
};
use futures::{stream, StreamExt};
use infra::thread_pool::ThreadPoolNoAbort;
use sqlx::{Error, PgPool, Transaction};
use std::collections::HashMap;
use std::ops::DerefMut;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::task::JoinSet;
use tokio::time::sleep;
use tracing::{error, instrument, trace};
use uuid::Uuid;

#[derive(Clone)]
pub struct CollabDiskCache {
  thread_pool: Arc<ThreadPoolNoAbort>,
  pg_pool: PgPool,
  s3: AwsS3BucketClientImpl,
  s3_collab_threshold: usize,
  metrics: Arc<CollabMetrics>,
}

impl CollabDiskCache {
  /// Deployment gate, OFF by default. Never enable with legacy readers or
  /// writers, or before rehearsing migration/rollback and stream recovery.
  pub(crate) fn versioned_writes_enabled() -> bool {
    std::env::var("APPFLOWY_EXPERIMENTAL_VERSIONED_COLLAB_STORAGE")
      .ok()
      .as_deref() == Some("true")
  }

  pub fn new(
    thread_pool: Arc<ThreadPoolNoAbort>,
    pg_pool: PgPool,
    s3: AwsS3BucketClientImpl,
    s3_collab_threshold: usize,
    metrics: Arc<CollabMetrics>,
  ) -> Self {
    Self {
      thread_pool,
      pg_pool,
      s3,
      s3_collab_threshold,
      metrics,
    }
  }

  pub async fn is_exist(&self, workspace_id: &Uuid, object_id: &Uuid) -> AppResult<bool> {
    // An unreferenced S3 upload does not prove a collab exists. A tombstone
    // remains an existing identity, so callers cannot recreate its ACL.
    let workspace: Option<Uuid> = sqlx::query_scalar(
      "SELECT workspace_id FROM af_collab WHERE oid = $1",
    )
    .bind(object_id)
    .fetch_optional(&self.pg_pool)
    .await?;
    match workspace {
      None => Ok(false),
      Some(owner) if owner == *workspace_id => Ok(true),
      Some(_) => Err(AppError::Internal(anyhow!("Collab workspace scope conflict"))),
    }
  }

  pub async fn snapshot_write_condition(
    &self,
    workspace_id: &Uuid,
    object_id: &Uuid,
    collab_type: CollabType,
  ) -> AppResult<SnapshotWriteCondition> {
    if !Self::versioned_writes_enabled() {
      return Ok(SnapshotWriteCondition::Legacy);
    }
    claim_collab_snapshot(&self.pg_pool, workspace_id, object_id, &collab_type).await
  }

  pub async fn workspace_replay_anchor(
    &self, workspace_id: &Uuid,
  ) -> AppResult<WorkspaceReplayAnchor> {
    read_workspace_replay_anchor(&self.pg_pool, workspace_id).await
  }

  pub async fn replay_coverage(
    &self,
    workspace_id: &Uuid,
    object_id: &Uuid,
    collab_type: &CollabType,
  ) -> AppResult<(Option<i64>, Option<ReplayCoverage>)> {
    read_replay_coverage(&self.pg_pool, workspace_id, object_id, collab_type).await
  }

  pub async fn upsert_snapshot(
    &self,
    workspace_id: &Uuid,
    uid: &i64,
    params: CollabParams,
    condition: SnapshotWriteCondition,
  ) -> AppResult<()> {
    if condition == SnapshotWriteCondition::Legacy {
      if Self::versioned_writes_enabled() {
        return Err(AppError::Internal(anyhow!("Storage mode changed during snapshot replay")));
      }
      return self.upsert_collab(workspace_id, uid, params).await;
    }
    if !Self::versioned_writes_enabled() {
      return Err(AppError::Internal(anyhow!("Storage mode changed during snapshot replay")));
    }

    let (expected, token, coverage, first) = match condition {
      SnapshotWriteCondition::Covered { revision, token, coverage, first } => (revision, token, coverage, first),
      _ => return Err(AppError::Internal(anyhow!("Snapshot has no claim with replay coverage"))),
    };
    let object_id = params.object_id;
    let mut tx = self.pg_pool.begin().await?;
    let current = collab_write_revision(
      tx.deref_mut(), workspace_id, &params.object_id, &params.collab_type, true,
    ).await?;
    if current != expected {
      return Err(AppError::Internal(anyhow!("Snapshot base changed during replay")));
    }
    Self::write_versioned_with_transaction(
      workspace_id, uid, params, &mut tx, self.s3.clone(),
      self.s3_collab_threshold, &self.metrics, expected, Some(token),
    ).await?;
    advance_workspace_replay_anchor(&mut tx, workspace_id, first, coverage).await?;
    record_replay_coverage(&mut tx, workspace_id, &object_id, coverage).await?;
    lock_collab_snapshot_claim(&mut tx, workspace_id, &object_id, &token).await?;
    tokio::time::timeout(Duration::from_secs(10), tx.commit())
      .await
      .map_err(|_| AppError::Internal(anyhow!("Snapshot commit outcome is unknown")))??;
    Ok(())
  }

  pub async fn upsert_collab(
    &self,
    workspace_id: &Uuid,
    uid: &i64,
    params: CollabParams,
  ) -> AppResult<()> {
    // Start a database transaction
    let mut transaction = self
      .pg_pool
      .begin()
      .await
      .context("Failed to acquire transaction for writing pending collaboration data")
      .map_err(AppError::from)?;

    let start = Instant::now();
    Self::upsert_collab_with_transaction(
      workspace_id,
      uid,
      params,
      &mut transaction,
      self.s3.clone(),
      self.s3_collab_threshold,
      &self.metrics,
    )
    .await?;

    tokio::time::timeout(Duration::from_secs(10), transaction.commit())
      .await
      .map_err(|_| {
        AppError::Internal(anyhow!(
          "Timeout when committing the transaction for pending collaboration data"
        ))
      })??;
    self.metrics.observe_pg_tx(start.elapsed());

    Ok(())
  }

  pub fn s3_client(&self) -> AwsS3BucketClientImpl {
    self.s3.clone()
  }

  pub async fn upsert_collab_with_transaction(
    workspace_id: &Uuid,
    uid: &i64,
    mut params: CollabParams,
    transaction: &mut Transaction<'_, sqlx::Postgres>,
    s3: AwsS3BucketClientImpl,
    s3_collab_threshold: usize,
    metrics: &CollabMetrics,
  ) -> AppResult<()> {
    if Self::versioned_writes_enabled() {
      let expected = collab_write_revision(
        transaction.deref_mut(), workspace_id, &params.object_id, &params.collab_type, true,
      ).await?;
      return Self::write_versioned_with_transaction(
        workspace_id, uid, params, transaction, s3, s3_collab_threshold, metrics, expected, None,
      ).await;
    }

    // Reject scope collisions or versioned rows before touching the legacy
    // mutable S3 key. A mixed old-binary deployment is still unsupported.
    collab_write_revision(
      transaction.deref_mut(), workspace_id, &params.object_id, &params.collab_type, false,
    ).await?;
    let key = collab_key(workspace_id, &params.object_id);
    if params.encoded_collab_v1.len() > s3_collab_threshold {
      // put collab into S3
      let encoded_collab = std::mem::take(&mut params.encoded_collab_v1);
      // The caller must not commit the placeholder row or acknowledge a
      // snapshot before the blob upload has actually succeeded.
      Self::insert_blob_with_retries(s3.clone(), key, encoded_collab, 3).await?;
      metrics.s3_write_collab_count.inc();
    } else {
      // PostgreSQL is authoritative for inline rows. Do not delete the
      // mutable S3 key here: a later writer may need it.
      metrics.pg_write_collab_count.inc();
    }

    insert_into_af_collab(transaction, uid, workspace_id, &params).await?;
    Ok(())
  }

  async fn write_versioned_with_transaction(
    workspace_id: &Uuid,
    uid: &i64,
    mut params: CollabParams,
    transaction: &mut Transaction<'_, sqlx::Postgres>,
    s3: AwsS3BucketClientImpl,
    s3_collab_threshold: usize,
    metrics: &CollabMetrics,
    expected: Option<i64>,
    snapshot_claim: Option<Uuid>,
  ) -> AppResult<()> {
    // Match the legacy path's validation before selecting an external blob.
    // Preserve the full encoder payload rather than re-encoding it.
    if params.encoded_collab_v1.is_empty() {
      return Err(AppError::Internal(anyhow!("Cannot save an empty collab payload")));
    }
    let version = if params.encoded_collab_v1.len() > s3_collab_threshold {
      EncodedCollab::decode_from_bytes(&params.encoded_collab_v1)
        .map_err(|err| AppError::Internal(err.into()))?;
      let version = Uuid::new_v4();
      let key = versioned_collab_key(workspace_id, &params.object_id, &version);
      // Keep the entire EncodedCollab, including encoder version and vector.
      // Retry only the exact bytes under this upload's unique key.
      let compressed = zstd::encode_all(
        params.encoded_collab_v1.as_ref(), ZSTD_COMPRESSION_LEVEL,
      )?;
      Self::put_compressed_with_retries(s3, key, compressed.into(), 3).await?;
      params.encoded_collab_v1 = Bytes::new();
      metrics.s3_write_collab_count.inc();
      Some(version)
    } else {
      metrics.pg_write_collab_count.inc();
      None
    };
    if let Some(token) = snapshot_claim {
      lock_collab_snapshot_claim(transaction, workspace_id, &params.object_id, &token).await?;
    }
    write_versioned_collab(transaction, uid, workspace_id, &params, version, expected).await?;
    if let Some(token) = snapshot_claim {
      // The payload CAS may have waited for a conflicting row lock. Check
      // the deadline once more while the claim is still locked; on failure
      // the caller rolls back the entire snapshot transaction.
      lock_collab_snapshot_claim(transaction, workspace_id, &params.object_id, &token).await?;
    }
    Ok(())
  }

  #[instrument(level = "trace", skip_all)]
  pub async fn get_collabs_created_since(
    &self,
    workspace_id: Uuid,
    since: DateTime<Utc>,
    limit: usize,
  ) -> Result<Vec<CollabUpdateData>, AppError> {
    let mut placeholders = Vec::new();
    let mut collabs: HashMap<_, _> =
      select_collabs_created_since(&self.pg_pool, &workspace_id, since, limit)
        .await?
        .into_iter()
        .flat_map(|record| {
          let encoded_collab = if record.blob.is_empty() {
            placeholders.push(QueryCollab::new(
              record.oid,
              CollabType::from(record.partition_key),
            ));
            EncodedCollab {
              state_vector: Default::default(),
              doc_state: Default::default(),
              version: Default::default(),
            }
          } else {
            EncodedCollab::decode_from_bytes(&record.blob).ok()?
          };
          Some((
            record.oid,
            CollabUpdateData {
              object_id: record.oid,
              collab_type: CollabType::from(record.partition_key),
              encoded_collab,
              updated_at: Some(record.updated_at),
            },
          ))
        })
        .collect();
    tracing::debug!(
      "Found {} collabs created in workspace {} since {}",
      collabs.len(),
      workspace_id,
      since
    );
    let mut reads = stream::iter(placeholders)
      .map(|query| async move {
        let oid = query.object_id;
        (oid, self.get_encoded_collab_from_disk(&workspace_id, query).await)
      })
      .buffer_unordered(16);
    while let Some((oid, res)) = reads.next().await {
      match res {
        Ok((rid, encoded_collab)) => {
          if let Some(collab) = collabs.get_mut(&oid) {
            // A legacy S3 blob has no authoritative stream cursor. Preserve
            // the selected row's timestamp instead of reporting epoch zero.
            if rid.timestamp != 0 {
              collab.updated_at = DateTime::from_timestamp_millis(rid.timestamp as i64);
            }
            collab.encoded_collab = encoded_collab;
          }
        },
        Err(err) => {
          tracing::warn!("failed to get collab {} state from disk: {}", oid, err);
          collabs.remove(&oid);
        },
      }
    }
    Ok(collabs.into_values().collect())
  }

  async fn get_collab_from_s3(
    s3: &AwsS3BucketClientImpl,
    key: String,
  ) -> Result<(Rid, EncodedCollab), AppError> {
    match s3.get_blob(&key).await {
      Ok(resp) => {
        let blob = resp.to_blob();
        let now = Instant::now();
        let decompressed = zstd::decode_all(&*blob)?;
        tracing::trace!(
          "decompressed collab {}B -> {}B in {:?}",
          blob.len(),
          decompressed.len(),
          now.elapsed()
        );
        let encoded_collab = EncodedCollab {
          state_vector: Default::default(),
          doc_state: decompressed.into(),
          version: EncoderVersion::V1,
        };
        let rid = Rid::default(); //TODO: we need to store it somewhere
        Ok((rid, encoded_collab))
      },
      Err(err) => Err(err),
    }
  }

  #[instrument(level = "trace", skip_all)]
  pub async fn get_encoded_collab_from_disk(
    &self,
    workspace_id: &Uuid,
    query: QueryCollab,
  ) -> Result<(Rid, EncodedCollab), AppError> {
    let initial = self.read_storage_record(workspace_id, &query).await?;
    if !initial.blob.is_empty() {
      return self.decode_postgres_snapshot(initial.updated_at, initial.blob).await;
    }

    let s3_result = match initial.s3_version {
      Some(version) => self.read_versioned_s3(workspace_id, &query.object_id, &version).await,
      None => Self::get_collab_from_s3(&self.s3, collab_key(workspace_id, &query.object_id)).await,
    };
    let current = self.read_storage_record(workspace_id, &query).await?;
    if !current.blob.is_empty() {
      return self.decode_postgres_snapshot(current.updated_at, current.blob).await;
    }
    if !initial.same_external_revision(&current) {
      return Err(AppError::Internal(anyhow!("Collab storage changed during S3 read; retry the read")));
    }
    let result = s3_result?;
    self.metrics.s3_read_collab_count.inc();
    Ok(result)
  }

  async fn read_versioned_s3(
    &self,
    workspace_id: &Uuid,
    object_id: &Uuid,
    version: &Uuid,
  ) -> AppResult<(Rid, EncodedCollab)> {
    let response = self.s3.get_blob(&versioned_collab_key(workspace_id, object_id, version)).await?;
    let decoded = zstd::decode_all(&*response.to_blob())?;
    let encoded = encode_collab_from_bytes_with_thread_pool(&self.thread_pool, decoded).await?;
    // A storage revision is not a Redis stream cursor; do not invent one.
    Ok((Rid::default(), encoded))
  }

  async fn decode_postgres_snapshot(
    &self,
    updated_at: DateTime<Utc>,
    data: Vec<u8>,
  ) -> AppResult<(Rid, EncodedCollab)> {
    let encoded = encode_collab_from_bytes_with_thread_pool(&self.thread_pool, data).await?;
    self.metrics.pg_read_collab_count.inc();
    let rid = if Self::versioned_writes_enabled() {
      Rid::default()
    } else {
      Rid::new(updated_at.timestamp_millis() as u64, 0)
    };
    Ok((rid, encoded))
  }

  async fn read_storage_record(
    &self,
    workspace_id: &Uuid,
    query: &QueryCollab,
  ) -> AppResult<CollabStorageRecord> {
    const MAX_ATTEMPTS: usize = 3;
    let mut attempts = 0;
    loop {
      match select_collab_storage_record(
        &self.pg_pool,
        workspace_id,
        &query.collab_type,
        &query.object_id,
      )
      .await
      {
        Ok(record) => {
          if record.deleted_at.is_some() {
            return Err(AppError::RecordDeleted(format!(
              "{}/{} is deleted from db",
              query.collab_type, query.object_id
            )));
          }
          return Ok(record);
        },
        Err(Error::RowNotFound) => {
          // A scoped miss may be a foreign object or a type mismatch.
          // Only a genuinely missing identity may fall back to stream replay.
          if self.is_exist(workspace_id, &query.object_id).await? {
            return Err(AppError::InvalidRequest("Collab type or storage scope changed".to_string()));
          }
          return Err(AppError::RecordNotFound(format!(
            "Collab not found for object_id: {}", query.object_id
          )));
        },
        Err(Error::PoolTimedOut) if attempts < MAX_ATTEMPTS - 1 => {
          attempts += 1;
          sleep(Duration::from_millis(500 * attempts as u64)).await;
        },
        Err(err) => return Err(err.into()),
      }
    }
  }

  //FIXME: this and `batch_insert_collab` duplicate similar logic.
  pub async fn bulk_insert_collab(
    &self,
    workspace_id: Uuid,
    uid: &i64,
    mut params_list: Vec<CollabParams>,
  ) -> Result<(), AppError> {
    if params_list.is_empty() {
      return Ok(());
    }

    // A duplicate object would otherwise select different payloads in the
    // PostgreSQL and S3 maps. Reject rather than publish an ambiguous batch.
    let mut seen = std::collections::HashSet::new();
    if params_list.iter().any(|params| !seen.insert(params.object_id)) {
      return Err(AppError::Internal(anyhow!("Duplicate collab object in bulk write")));
    }

    if Self::versioned_writes_enabled() {
      let mut tx = self.pg_pool.begin().await?;
      for params in params_list {
        Self::upsert_collab_with_transaction(
          &workspace_id, uid, params, &mut tx, self.s3.clone(),
          self.s3_collab_threshold, &self.metrics,
        ).await?;
      }
      tx.commit().await?;
      return Ok(());
    }

    let mut pg_count = 0;
    let mut blobs = HashMap::new();
    for param in params_list.iter_mut() {
      let key = collab_key(&workspace_id, &param.object_id);
      if param.encoded_collab_v1.len() > self.s3_collab_threshold {
        let blob = std::mem::take(&mut param.encoded_collab_v1);
        blobs.insert(key, blob);
      } else {
        // Do not schedule deletion of the mutable key. It may be
        // reused by another writer after this transaction commits.
        pg_count += 1;
      }
    }
    let s3_count = blobs.len() as u64;

    let mut transaction = self.pg_pool.begin().await?;
    let start = Instant::now();
    insert_into_af_collab_bulk_for_user(&mut transaction, uid, workspace_id, &params_list).await?;
    transaction.commit().await?;
    self.metrics.observe_pg_tx(start.elapsed());

    batch_put_collab_to_s3(&self.s3, blobs).await?;
    self.metrics.s3_write_collab_count.inc_by(s3_count);
    self.metrics.pg_write_collab_count.inc_by(pg_count);
    Ok(())
  }

  /// Returns exactly the input indices whose savepoints survived a confirmed
  /// transaction commit. The cache must not publish failed/unknown writes.
  pub async fn batch_insert_collab(
    &self,
    records: Vec<PendingCollabWrite>,
  ) -> Result<Vec<usize>, AppError> {
    if records.is_empty() {
      return Ok(Vec::new());
    }

    let s3 = self.s3.clone();
    // Start a database transaction
    let mut transaction = self
      .pg_pool
      .begin()
      .await
      .context("Failed to acquire transaction for writing pending collaboration data")
      .map_err(AppError::from)?;
    let start = Instant::now();

    // Insert each record into the database within the transaction context
    let mut action_description = String::new();
    let mut committed_indices = Vec::new();
    for (index, record) in records.into_iter().enumerate() {
      let params = record.params;
      action_description = format!("{}", params);
      let savepoint_name = format!("sp_{}", index);

      // using savepoint to rollback the transaction if the insert fails
      sqlx::query(&format!("SAVEPOINT {}", savepoint_name))
        .execute(transaction.deref_mut())
        .await?;
      if let Err(err) = Self::upsert_collab_with_transaction(
        &record.workspace_id,
        &record.uid,
        params,
        &mut transaction,
        s3.clone(),
        self.s3_collab_threshold,
        &self.metrics,
      )
      .await
      {
        tracing::warn!("Collab batch record {} was rejected: {}", index, err);
        sqlx::query(&format!("ROLLBACK TO SAVEPOINT {}", savepoint_name))
          .execute(transaction.deref_mut())
          .await?;
      } else {
        committed_indices.push(index);
      }
      sqlx::query(&format!("RELEASE SAVEPOINT {}", savepoint_name))
        .execute(transaction.deref_mut())
        .await?;
    }

    // Commit the transaction to finalize all writes
    match tokio::time::timeout(Duration::from_secs(10), transaction.commit()).await {
      Ok(result) => {
        self.metrics.observe_pg_tx(start.elapsed());
        result.map_err(AppError::from)?;
      },
      Err(_) => {
        error!(
          "Timeout waiting for committing the transaction for pending write:{}",
          action_description
        );
        return Err(AppError::Internal(anyhow!(
          "Timeout when committing the transaction for pending collaboration data"
        )));
      },
    }
    Ok(committed_indices)
  }

  /// Batch retrieves collaboration data for multiple queries.
  ///
  /// Each result uses the same workspace/type-scoped committed storage
  /// selector as a single read. An orphaned S3 blob cannot satisfy a query.
  pub async fn batch_get_collab(
    &self,
    workspace_id: &Uuid,
    queries: Vec<QueryCollab>,
  ) -> HashMap<Uuid, QueryCollabResult> {
    // Use the same scoped source-selection policy as a single read.
    // Bound the number of concurrent database/S3 requests; errors stay
    // associated with their object rather than silently dropping a result.
    stream::iter(queries)
      .map(|query| async move {
        let oid = query.object_id;
        let result = match self.get_encoded_collab_from_disk(workspace_id, query).await {
          Ok((_, encoded)) => match encoded.encode_to_bytes() {
            Ok(encode_collab_v1) => QueryCollabResult::Success { encode_collab_v1 },
            Err(err) => QueryCollabResult::Failed {
              error: err.to_string(),
            },
          },
          Err(err) => QueryCollabResult::Failed {
            error: err.to_string(),
          },
        };
        (oid, result)
      })
      .buffer_unordered(16)
      .collect()
      .await
  }

  pub async fn delete_collab(&self, workspace_id: &Uuid, object_id: &Uuid) -> AppResult<()> {
    let row: Option<(Option<Uuid>,)> = sqlx::query_as(
      "UPDATE af_collab SET deleted_at = $3 WHERE oid = $1 AND workspace_id = $2 RETURNING snapshot_s3_version",
    )
    .bind(object_id)
    .bind(workspace_id)
    .bind(Utc::now())
    .fetch_optional(&self.pg_pool)
    .await?;
    let Some((version,)) = row else {
      return Err(AppError::RecordNotFound("Collab not found in workspace".to_string()));
    };

    trace!("record {}:{} marked as deleted", workspace_id, object_id);
    // Keep immutable objects for audited GC. During the experimental mode
    // keep the legacy object as well for a rehearsed rollback; no physical
    // erasure of those versions is claimed.
    if version.is_some() || Self::versioned_writes_enabled() {
      return Ok(());
    }
    let key = collab_key(workspace_id, object_id);
    match self.s3.delete_blob(&key).await {
      Ok(_) | Err(AppError::RecordNotFound(_)) => Ok(()),
      Err(err) => Err(err),
    }
  }

  pub async fn is_collab_deleted(&self, object_id: &Uuid) -> AppResult<bool> {
    let result = sqlx::query!(
      r#"
        SELECT deleted_at IS NOT NULL AS is_deleted
        FROM af_collab
        WHERE oid = $1;
      "#,
      object_id
    )
    .fetch_one(&self.pg_pool)
    .await?;

    Ok(result.is_deleted.unwrap_or(false))
  }

  pub async fn batch_is_collab_deleted(
    &self,
    object_ids: &[Uuid],
  ) -> AppResult<HashMap<Uuid, bool>> {
    if object_ids.is_empty() {
      return Ok(HashMap::new());
    }

    let results = sqlx::query!(
      r#"
        SELECT oid, deleted_at IS NOT NULL AS is_deleted
        FROM af_collab
        WHERE oid = ANY($1);
      "#,
      object_ids
    )
    .fetch_all(&self.pg_pool)
    .await?;

    let mut deletion_status = HashMap::new();
    for result in results {
      deletion_status.insert(result.oid, result.is_deleted.unwrap_or(false));
    }

    // For object_ids not found in the database, consider them as not deleted (they might not exist yet)
    for &object_id in object_ids {
      deletion_status.entry(object_id).or_insert(false);
    }

    Ok(deletion_status)
  }

  async fn insert_blob_with_retries(
    s3: AwsS3BucketClientImpl,
    key: String,
    blob: Bytes,
    retries: usize,
  ) -> Result<(), AppError> {
    let doc_state = Self::compress_encoded_collab(blob)?;
    Self::put_compressed_with_retries(s3, key, doc_state, retries).await
  }

  async fn put_compressed_with_retries(
    s3: AwsS3BucketClientImpl,
    key: String,
    compressed: Bytes,
    mut retries: usize,
  ) -> Result<(), AppError> {
    loop {
      match s3.put_blob(&key, compressed.clone().into(), None).await {
        Ok(()) => {
          tracing::trace!("saved collab to S3: {}", key);
          return Ok(());
        },
        Err(AppError::ServiceTemporaryUnavailable(err)) if retries > 0 => {
          tracing::debug!(
            "S3 service is temporarily unavailable: {}. Remaining retries: {}",
            err,
            retries
          );
          retries -= 1;
          sleep(Duration::from_secs(5)).await;
        },
        Err(err) => {
          tracing::error!("Failed to save collab to S3: {}", err);
          return Err(err);
        },
      }
    }
  }

  fn compress_encoded_collab(encoded_collab_v1: Bytes) -> Result<Bytes, AppError> {
    let encoded_collab = EncodedCollab::decode_from_bytes(&encoded_collab_v1)
      .map_err(|err| AppError::Internal(err.into()))?;
    let now = Instant::now();
    let doc_state = zstd::encode_all(&*encoded_collab.doc_state, ZSTD_COMPRESSION_LEVEL)?;
    tracing::trace!(
      "compressed collab {}B -> {}B in {:?}",
      encoded_collab_v1.len(),
      doc_state.len(),
      now.elapsed()
    );
    Ok(doc_state.into())
  }
}

async fn batch_put_collab_to_s3(
  s3: &AwsS3BucketClientImpl,
  collabs: HashMap<String, Bytes>,
) -> Result<(), AppError> {
  let mut join_set = JoinSet::<Result<(), AppError>>::new();
  let mut i = 0;
  for (key, blob) in collabs {
    let s3 = s3.clone();
    join_set.spawn(async move {
      let compressed = CollabDiskCache::compress_encoded_collab(blob)?;
      s3.put_blob(&key, compressed.into(), None).await?;
      Ok(())
    });
    i += 1;
    if i % 500 == 0 {
      while let Some(result) = join_set.join_next().await {
        result.map_err(|err| AppError::Internal(err.into()))??;
      }
    }
  }

  while let Some(result) = join_set.join_next().await {
    result.map_err(|err| AppError::Internal(err.into()))??;
  }

  Ok(())
}

fn collab_key(workspace_id: &Uuid, object_id: &Uuid) -> String {
  format!(
    "collabs/{}/{}/encoded_collab.v1.zstd",
    workspace_id, object_id
  )
}
