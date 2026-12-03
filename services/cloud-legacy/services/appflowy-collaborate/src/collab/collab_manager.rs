use crate::collab::cache::mem_cache::MillisSeconds;
use crate::collab::cache::CollabCache;
use access_control::act::Action;
use access_control::collab::CollabAccessControl;
use anyhow::anyhow;
use app_error::AppError;
use appflowy_proto::{ObjectId, Rid, TimestampedEncodedCollab, UpdateFlags, WorkspaceId};
use bytes::Bytes;
use chrono::{DateTime, Utc};
use collab::core::collab::{default_client_id, CollabOptions};
use collab::core::origin::CollabOrigin;
use collab::entity::{EncodedCollab, EncoderVersion};
use collab::preclude::Collab;
use collab_document::document::DocumentBody;
use collab_entity::CollabType;
use collab_folder::Folder;
use collab_stream::awareness_gossip::AwarenessGossip;
use collab_stream::lease::{Lease, LeaseAcquisition};
use collab_stream::model::{AwarenessStreamUpdate, MessageId, UpdateStreamMessage};
use collab_stream::stream_router::StreamRouter;
use database::collab::AppResult;
use database_entity::dto::{CollabParams, CollabUpdateData, QueryCollab};
use indexer::scheduler::{IndexerScheduler, UnindexedCollabTask, UnindexedData};
use infra::thread_pool::ThreadPoolNoAbort;
use itertools::Itertools;
use redis::aio::ConnectionManager;
use std::str::FromStr;
use std::sync::Arc;
use std::time::Duration;
use tracing::{instrument, trace, warn};
use uuid::Uuid;
use yrs::block::ClientID;
use yrs::sync::AwarenessUpdate;
use yrs::updates::decoder::Decode;
use yrs::updates::encoder::Encode;
use yrs::{ReadTxn, StateVector, Update};

pub struct CollabManager {
  collab_cache: Arc<CollabCache>,
  access_control: Arc<dyn CollabAccessControl>,
  update_streams: Arc<StreamRouter>,
  awareness_broadcast: Arc<AwarenessGossip>,
  connection_manager: ConnectionManager,
  indexer_scheduler: Arc<IndexerScheduler>,
  snapshot_thread_pool: Arc<ThreadPoolNoAbort>,
}

impl CollabManager {
  #[allow(clippy::too_many_arguments)]
  pub fn new(
    thread_pool: Arc<ThreadPoolNoAbort>,
    access_control: Arc<dyn CollabAccessControl>,
    collab_cache: Arc<CollabCache>,
    connection_manager: ConnectionManager,
    update_streams: Arc<StreamRouter>,
    awareness_broadcast: Arc<AwarenessGossip>,
    indexer_scheduler: Arc<IndexerScheduler>,
  ) -> Arc<Self> {
    Arc::new(Self {
      access_control,
      collab_cache,
      update_streams,
      awareness_broadcast,
      connection_manager,
      indexer_scheduler,
      snapshot_thread_pool: thread_pool,
    })
  }

  pub fn updates(&self) -> &StreamRouter {
    &self.update_streams
  }

  pub fn awareness(&self) -> &AwarenessGossip {
    &self.awareness_broadcast
  }

  pub async fn build_folder(&self, workspace_id: WorkspaceId) -> AppResult<Folder> {
    let query = QueryCollab::new(workspace_id, CollabType::Folder);
    let encoded_collab = self
      .collab_cache
      .get_full_collab(&workspace_id, query, None, EncoderVersion::V1)
      .await?
      .encoded_collab;

    let folder = tokio::task::spawn_blocking(move || {
      Folder::from_collab_doc_state(
        CollabOrigin::Server,
        encoded_collab.into(),
        &workspace_id.to_string(),
        default_client_id(),
      )
      .map_err(|e| {
        AppError::Internal(anyhow::anyhow!(
          "Unable to decode workspace folder {}: {}",
          workspace_id,
          e
        ))
      })
    })
    .await??;
    Ok(folder)
  }

  async fn get_snapshot(
    &self,
    workspace_id: WorkspaceId,
    object_id: ObjectId,
    collab_type: CollabType,
  ) -> AppResult<(Rid, Bytes)> {
    match self
      .collab_cache
      .get_persisted_snapshot(&workspace_id, QueryCollab::new(object_id, collab_type))
      .await
    {
      Ok((rid, collab)) => Ok((rid, collab.doc_state)),
      Err(AppError::RecordNotFound(_)) => Ok((Rid::default(), Bytes::from_static(&[0, 0]))),
      Err(err) => Err(err),
    }
  }

  pub async fn enforce_read_collab(
    &self,
    workspace_id: &WorkspaceId,
    uid: &i64,
    object_id: &ObjectId,
  ) -> AppResult<()> {
    let collab_exists = self.collab_cache.is_exist(workspace_id, object_id).await?;
    if !collab_exists {
      // If the collab does not exist, we should not enforce the access control. We consider the user
      // has the permission to read the collab
      return Ok(());
    }
    self
      .access_control
      .enforce_action(workspace_id, uid, object_id, Action::Read)
      .await
  }

  pub async fn enforce_write_collab(
    &self,
    workspace_id: &WorkspaceId,
    uid: &i64,
    object_id: &ObjectId,
  ) -> AppResult<()> {
    let collab_exists = self.collab_cache.is_exist(workspace_id, object_id).await?;
    if !collab_exists {
      // If the collab does not exist, we should not enforce the access control. we consider the user
      // has the permission to write the collab
      return Ok(());
    }
    self
      .access_control
      .enforce_action(workspace_id, uid, object_id, Action::Write)
      .await
  }

  pub async fn get_collabs_created_since(
    &self,
    workspace_id: Uuid,
    since: DateTime<Utc>,
    limit: usize,
  ) -> Result<Vec<CollabUpdateData>, AppError> {
    self
      .collab_cache
      .get_collabs_created_since(workspace_id, since, limit)
      .await
  }

  /// Returns the latest full state of an object (including all updates).
  #[instrument(level = "trace", skip_all)]
  pub async fn get_latest_state(
    &self,
    workspace_id: WorkspaceId,
    object_id: ObjectId,
    collab_type: CollabType,
    user_id: i64,
    state_vector: StateVector,
  ) -> AppResult<CollabState> {
    let params = QueryCollab::new(object_id, collab_type);
    let collab_exists = self
      .collab_cache
      .is_exist(&workspace_id, &object_id)
      .await?;
    if collab_exists {
      self
        .access_control
        .enforce_action(&workspace_id, &user_id, &object_id, Action::Read)
        .await?;
    }

    let TimestampedEncodedCollab {
      encoded_collab,
      rid,
    } = self
      .collab_cache
      .get_full_collab(
        &workspace_id,
        params,
        Some(state_vector),
        EncoderVersion::V1,
      )
      .await?;

    Ok(CollabState {
      rid,
      flags: UpdateFlags::Lib0v1,
      update: encoded_collab.doc_state,
      state_vector: encoded_collab.state_vector.into(),
    })
  }

  pub async fn get_workspace_updates(
    &self,
    workspace_id: &WorkspaceId,
    since: MessageId,
  ) -> AppResult<Vec<UpdateStreamMessage>> {
    self
      .collab_cache
      .get_workspace_updates(workspace_id, None, Some(since.into()), None)
      .await
  }

  #[instrument(level = "trace", skip_all, err)]
  pub async fn publish_update(
    &self,
    workspace_id: WorkspaceId,
    object_id: ObjectId,
    collab_type: CollabType,
    sender: &CollabOrigin,
    update: Vec<u8>,
  ) -> anyhow::Result<Rid> {
    trace!(
      "publish_update({:?}, {}/{}, update: {:#?})",
      workspace_id,
      object_id,
      collab_type,
      yrs::Update::decode_v1(&update)
    );

    let key = UpdateStreamMessage::stream_key(&workspace_id);
    let mut conn = self.connection_manager.clone();
    let rid: String = UpdateStreamMessage::prepare_command(
      &key,
      &object_id,
      collab_type,
      sender,
      update,
      UpdateFlags::Lib0v1.into(),
    )
    .query_async(&mut conn)
    .await?;
    let rid = Rid::from_str(&rid).map_err(|err| anyhow!("failed to parse rid: {}", err))?;
    self
      .collab_cache
      .mark_as_dirty(object_id, MillisSeconds::from(rid.timestamp));
    trace!(
      "published update to '{}' (object id: {}), rid:{}",
      key,
      object_id,
      rid
    );
    Ok(rid)
  }

  pub fn mark_as_dirty(&self, object_id: ObjectId, millis_secs: u64) {
    self
      .collab_cache
      .mark_as_dirty(object_id, MillisSeconds::from(millis_secs));
  }

  #[instrument(level = "trace", skip_all, err)]
  pub async fn publish_awareness_update(
    &self,
    workspace_id: WorkspaceId,
    object_id: ObjectId,
    sender: CollabOrigin,
    update: AwarenessUpdate,
  ) -> anyhow::Result<()> {
    let msg = AwarenessStreamUpdate {
      data: update,
      sender,
    };
    trace!("broadcast {} awareness update", object_id);
    self
      .awareness_broadcast
      .send(&workspace_id.to_string(), &object_id.to_string(), &msg)
      .await?;
    Ok(())
  }

  /// Persist each selected collab under its per-object lease and (in the
  /// experimental mode) a PostgreSQL claim acquired before snapshot replay.
  /// Never trim a workspace-wide prefix: a failed/missing collab or a recreated
  /// stream can make a numeric prefix unsafe even after other writes succeed.
  #[instrument(level = "trace", skip_all)]
  pub async fn snapshot_workspace(
    &self,
    workspace_id: WorkspaceId,
    up_to: Rid,
  ) -> anyhow::Result<()> {
    let Some(workspace_lease) = self.acquire_workspace_lock(workspace_id).await? else {
      return Ok(());
    };
    // Read only after acquiring the workspace lease.
    let all_object_updates = self
      .collab_cache
      .get_workspace_updates(&workspace_id, None, None, Some(up_to))
      .await?
      .into_iter()
      .into_group_map_by(|msg| msg.object_id);
    let snapshot_start = std::time::Instant::now();
    let mut total_updates = 0;
    let mut failed_objects = 0usize;
    for (object_id, updates) in all_object_updates {
      if updates.is_empty() {
        continue;
      }
      if !workspace_lease.is_held().await? {
        return Err(anyhow!("Workspace snapshot lease expired"));
      }
      // Use exactly the lease key used by the group snapshot writer.
      let key = format!("af:{}:{}:snapshot_lease", workspace_id, object_id);
      let Some(object_lease) = self.connection_manager.lease(key, Duration::from_secs(60)).await? else {
        // Another writer may be persisting this object. Retain all updates.
        continue;
      };
      let count = updates.len();
      let result = self.persist_workspace_object(workspace_id, object_id, updates, &object_lease).await;
      match result {
        Ok(()) => total_updates += count,
        Err(err) => {
          failed_objects += 1;
          warn!("Workspace snapshot failed for {}/{}: {}", workspace_id, object_id, err);
        },
      }
      // Release immediately rather than relying on a spawned Drop task.
      let mut object_lease = object_lease;
      if let Err(err) = object_lease.release().await {
        warn!("Snapshot lease release failed: {}", err);
      }
    }

    self.collab_cache.metrics().observe_snapshot_duration(snapshot_start.elapsed());
    self.collab_cache.metrics().observe_snapshot_updates_count(total_updates);
    // Retention is intentionally conservative pending durable generation and
    // cursor proof. This includes legacy mode; operators must monitor growth.
    tracing::debug!("retaining workspace {} stream after snapshot", workspace_id);
    if failed_objects > 0 {
      return Err(anyhow!("{} collab snapshots failed; stream retained", failed_objects));
    }
    Ok(())
  }

  async fn persist_workspace_object(
    &self,
    workspace_id: WorkspaceId,
    object_id: ObjectId,
    updates: Vec<UpdateStreamMessage>,
    lease: &LeaseAcquisition,
  ) -> anyhow::Result<()> {
    let first = updates.first().ok_or_else(|| anyhow!("Empty snapshot updates"))?;
    let collab_type = first.collab_type;
    let uid = first.sender.client_user_id().unwrap_or(0);
    if updates.iter().any(|u| u.object_id != object_id || u.collab_type != collab_type) {
      return Err(anyhow!("Mixed object or collab type in snapshot"));
    }
    if UpdateStreamMessage::generation_tags_enabled() {
      if !lease.is_held().await? {
        return Err(anyhow!("Object snapshot lease expired"));
      }
      // The scheduler's up_to is a discovery watermark, not a durable cursor.
      // Capture the actual full bounded workspace history for this object.
      return self.collab_cache.save_generation_snapshot(
        &workspace_id, &uid, &object_id, collab_type,
      ).await.map_err(Into::into);
    }
    let condition = self.collab_cache.snapshot_write_condition(
      &workspace_id, &object_id, collab_type,
    ).await?;
    let (rid, snapshot) = self.get_snapshot(workspace_id, object_id, collab_type).await?;
    let (rid, full_state, state_vector, paragraphs) = self.snapshot_thread_pool.install(|| {
      apply_updates_to_snapshot(default_client_id(), object_id, collab_type, rid, snapshot, updates)
    }).map_err(|err| anyhow!("Snapshot worker failed: {}", err))??;
    if !lease.is_held().await? {
      return Err(anyhow!("Object snapshot lease expired"));
    }
    let encoded = EncodedCollab::new_v1(state_vector.encode_v1(), full_state.to_vec());
    let params = CollabParams {
      object_id,
      collab_type,
      encoded_collab_v1: encoded.encode_to_bytes().map_err(|err| anyhow!("Snapshot encode failed: {}", err))?.into(),
      updated_at: DateTime::<Utc>::from_timestamp_millis(rid.timestamp as i64),
    };
    self.collab_cache.upsert_snapshot(&workspace_id, &uid, params, condition).await?;
    // Only index data after its snapshot commit is confirmed.
    if !paragraphs.is_empty() {
      let mut tasks = vec![UnindexedCollabTask::new(
        workspace_id, object_id, collab_type, UnindexedData::Paragraphs(paragraphs),
      )];
      self.batch_index_collabs(workspace_id, &mut tasks);
    }
    Ok(())
  }

  /// Acquires a distributed lock for workspace snapshotting
  async fn acquire_workspace_lock(
    &self,
    workspace_id: WorkspaceId,
  ) -> anyhow::Result<Option<LeaseAcquisition>> {
    let key = format!("af:lease:{}", workspace_id);
    // Acquire distributed lock for this workspace using Redis.
    // This ensures only one server can snapshot a workspace at a time, preventing:
    // - Race conditions between multiple servers
    // - Duplicate processing work
    // - Conflicts when pruning Redis streams
    //
    // The lock expires after 120 seconds if not released (fault tolerance).
    self
      .connection_manager
      .lease(key, Duration::from_secs(120))
      .await
      .map_err(|e| anyhow!("Failed to acquire workspace lock: {}", e))
  }

  /// Batch indexes collabs for search
  fn batch_index_collabs(
    &self,
    workspace_id: WorkspaceId,
    indexed_collabs: &mut Vec<UnindexedCollabTask>,
  ) {
    if !indexed_collabs.is_empty() {
      trace!(
        "batch indexing {} collabs when snapshotting workspace {}",
        indexed_collabs.len(),
        workspace_id
      );
      if let Err(err) = self
        .indexer_scheduler
        .index_pending_collabs(std::mem::take(indexed_collabs))
      {
        warn!("failed to batch index {}, err: {}", workspace_id, err);
      }
    }
  }
}

pub struct CollabState {
  pub rid: Rid,
  pub flags: UpdateFlags,
  pub update: Bytes,
  pub state_vector: Vec<u8>,
}

fn apply_updates_to_snapshot(
  client_id: ClientID,
  object_id: ObjectId,
  collab_type: CollabType,
  rid_snapshot: Rid,
  update_snapshot: Bytes,
  updates: Vec<UpdateStreamMessage>,
) -> anyhow::Result<(Rid, Bytes, StateVector, Vec<String>)> {
  let options = CollabOptions::new(object_id.to_string(), client_id);
  let mut collab = Collab::new_with_options(CollabOrigin::Server, options)
    .map_err(|err| anyhow!("failed to create collab: {}", err))?;

  // Apply all updates to build the full state
  let mut rid = rid_snapshot;
  {
    let mut tx = collab.transact_mut();
    // First apply the snapshot
    if !update_snapshot.is_empty() {
      tx.apply_update(decode_update(&update_snapshot)?)?;
    }

    // Then apply updates from redis stream
    trace!(
      "processing {} updates for {}:{}",
      updates.len(),
      object_id,
      collab_type
    );

    for update in updates {
      if update.object_id == object_id {
        rid = rid.max(update.last_message_id);
        let update = match update.update_flags {
          UpdateFlags::Lib0v1 => Update::decode_v1(&update.update),
          UpdateFlags::Lib0v2 => Update::decode_v2(&update.update),
        }?;
        tx.apply_update(update)?;
      }
    }
    drop(tx); // commit the transaction
  }
  let tx = collab.transact();
  if tx.store().pending_update().is_some() || tx.store().pending_ds().is_some() {
    return Err(anyhow!("Snapshot contains unresolved updates or deletes"));
  }
  let full_state = tx.encode_diff_v1(&StateVector::default());
  let state_vector = tx.state_vector();
  let paragraphs = if collab_type == CollabType::Document {
    DocumentBody::from_collab(&collab)
      .map(|body| body.to_plain_text(tx))
      .unwrap_or_default()
  } else {
    vec![]
  };

  Ok((rid, full_state.into(), state_vector, paragraphs))
}

pub fn decode_update(update: &[u8]) -> AppResult<Update> {
  if update.len() < 2 {
    return Err(AppError::DecodeUpdateError("invalid update".to_string()));
  }
  let encoding_hint = update[0];
  let res = match encoding_hint {
    // lib0 v2 update always starts with 0 (but v1 can too on delete-only updates)
    0 => Update::decode_v2(update),
    _ => Update::decode_v1(update),
  };
  match res {
    Ok(res) => Ok(res),
    Err(_) if encoding_hint == 0 => {
      // we assumed that this was v2 encoded update, but it was not
      Update::decode_v1(update).map_err(|e| AppError::DecodeUpdateError(e.to_string()))
    },
    Err(e) => Err(AppError::DecodeUpdateError(e.to_string())),
  }
}

#[cfg(test)]
mod workspace_snapshot_tests {
  use super::*;

  #[test]
  fn invalid_snapshot_is_not_persistable() {
    let result = apply_updates_to_snapshot(
      default_client_id(), Uuid::new_v4(), CollabType::Document,
      Rid::default(), Bytes::from_static(&[255]), Vec::new(),
    );
    assert!(result.is_err());
  }
}
