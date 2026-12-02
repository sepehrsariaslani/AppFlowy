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
  insert_into_af_collab, insert_into_af_collab_bulk_for_user, is_collab_exists,
  select_collab_storage_record, select_collabs_created_since, AppResult,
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
    let dir = collab_key_prefix(workspace_id, object_id);
    let resp = self.s3.list_dir(&dir, 1).await?;
    if resp.is_empty() {
      // fallback to Postgres
      Ok(is_collab_exists(object_id, &self.pg_pool).await?)
    } else {
      Ok(true)
    }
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
    let (updated_at, data) = self.read_storage_record(workspace_id, &query).await?;
    if !data.is_empty() {
      return self.decode_postgres_snapshot(updated_at, data).await;
    }

    // Only a committed, non-deleted placeholder may select legacy S3.
    // The key is mutable; a second read detects observable transitions,
    // but does not prove that S3 belongs to this PostgreSQL revision.
    let key = collab_key(workspace_id, &query.object_id);
    let s3_result = Self::get_collab_from_s3(&self.s3, key).await;
    let (current_updated_at, current_data) =
      self.read_storage_record(workspace_id, &query).await?;

    if let Some(data) = resolve_s3_read(&updated_at, &current_updated_at, current_data)? {
      return self.decode_postgres_snapshot(current_updated_at, data).await;
    }

    let result = s3_result?;
    self.metrics.s3_read_collab_count.inc();
    Ok(result)
  }

  async fn decode_postgres_snapshot(
    &self,
    updated_at: DateTime<Utc>,
    data: Vec<u8>,
  ) -> AppResult<(Rid, EncodedCollab)> {
    let encoded = encode_collab_from_bytes_with_thread_pool(&self.thread_pool, data).await?;
    self.metrics.pg_read_collab_count.inc();
    Ok((Rid::new(updated_at.timestamp_millis() as u64, 0), encoded))
  }

  async fn read_storage_record(
    &self,
    workspace_id: &Uuid,
    query: &QueryCollab,
  ) -> AppResult<(DateTime<Utc>, Vec<u8>)> {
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
        Ok((updated_at, data, deleted_at)) => {
          if deleted_at.is_some() {
            return Err(AppError::RecordDeleted(format!(
              "{}/{} is deleted from db",
              query.collab_type, query.object_id
            )));
          }
          return Ok((updated_at, data));
        },
        Err(Error::RowNotFound) => {
          return Err(AppError::RecordNotFound(format!(
            "Can't find the row for query: {:?}", query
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

  pub async fn batch_insert_collab(
    &self,
    records: Vec<PendingCollabWrite>,
  ) -> Result<(), AppError> {
    if records.is_empty() {
      return Ok(());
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
    for (index, record) in records.into_iter().enumerate() {
      let params = record.params;
      action_description = format!("{}", params);
      let savepoint_name = format!("sp_{}", index);

      // using savepoint to rollback the transaction if the insert fails
      sqlx::query(&format!("SAVEPOINT {}", savepoint_name))
        .execute(transaction.deref_mut())
        .await?;
      if let Err(_err) = Self::upsert_collab_with_transaction(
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
        sqlx::query(&format!("ROLLBACK TO SAVEPOINT {}", savepoint_name))
          .execute(transaction.deref_mut())
          .await?;
      }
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
    Ok(())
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
    sqlx::query!(
      r#"
        UPDATE af_collab
        SET deleted_at = $2
        WHERE oid = $1;
        "#,
      object_id,
      chrono::Utc::now()
    )
    .execute(&self.pg_pool)
    .await?;

    trace!("record {}:{} marked as deleted", workspace_id, object_id);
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
    mut retries: usize,
  ) -> Result<(), AppError> {
    let doc_state = Self::compress_encoded_collab(blob)?;
    loop {
      match s3.put_blob(&key, doc_state.clone().into(), None).await {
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

/// After fetching S3, prefer a newly committed inline row even if the
/// timestamp is unchanged. For placeholders, a changed timestamp invalidates
/// the read; equal timestamps are only a best-effort check, not fencing.
fn resolve_s3_read(
  initial_updated_at: &DateTime<Utc>,
  current_updated_at: &DateTime<Utc>,
  current_blob: Vec<u8>,
) -> AppResult<Option<Vec<u8>>> {
  if !current_blob.is_empty() {
    return Ok(Some(current_blob));
  }
  if initial_updated_at != current_updated_at {
    return Err(AppError::Internal(anyhow!(
      "Collab storage changed during S3 read; retry the read"
    )));
  }
  Ok(None)
}

#[cfg(test)]
mod storage_selection_tests {
  use super::*;

  #[test]
  fn inline_commit_wins_over_s3_even_with_equal_timestamp() {
    let time = DateTime::from_timestamp_millis(1000).unwrap();
    let inline = vec![1, 2, 3];
    assert_eq!(
      resolve_s3_read(&time, &time, inline.clone()).unwrap(),
      Some(inline)
    );
  }

  #[test]
  fn changed_placeholder_rejects_s3_result() {
    let initial = DateTime::from_timestamp_millis(1000).unwrap();
    let current = DateTime::from_timestamp_millis(2000).unwrap();
    assert!(resolve_s3_read(&initial, &current, Vec::new()).is_err());
  }

  #[test]
  fn unchanged_placeholder_preserves_legacy_read() {
    let time = DateTime::from_timestamp_millis(1000).unwrap();
    assert_eq!(resolve_s3_read(&time, &time, Vec::new()).unwrap(), None);
  }
}

fn collab_key_prefix(workspace_id: &Uuid, object_id: &Uuid) -> String {
  format!("collabs/{}/{}/", workspace_id, object_id)
}

fn collab_key(workspace_id: &Uuid, object_id: &Uuid) -> String {
  format!(
    "collabs/{}/{}/encoded_collab.v1.zstd",
    workspace_id, object_id
  )
}
