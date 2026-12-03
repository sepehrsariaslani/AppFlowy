use app_error::AppError;
use async_trait::async_trait;

use database_entity::dto::{CollabParams, QueryCollab, QueryCollabResult};

use appflowy_proto::{Rid, TimestampedEncodedCollab};
use collab_entity::CollabType;
use serde::{Deserialize, Serialize};
use sqlx::Transaction;
use std::collections::HashMap;
use uuid::Uuid;

pub const COLLAB_SNAPSHOT_LIMIT: i64 = 30;
pub const SNAPSHOT_PER_HOUR: i64 = 6;
pub type AppResult<T, E = AppError> = core::result::Result<T, E>;

/// The exact observed workspace stream boundary included in a replay.
/// This does not certify anything about history predating the generation.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ReplayCoverage {
  pub generation: Uuid,
  pub cursor: Rid,
}

/// Workspace-level identity and lower bounds from an explicitly verified
/// maintenance baseline. Unlike an object certificate this prevents a
/// previously unseen object from silently accepting a new incarnation.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WorkspaceReplayAnchor {
  pub generation: Uuid,
  pub first: Rid,
  pub high_water: Rid,
}

impl WorkspaceReplayAnchor {
  pub fn accepts(&self, first: Rid, observed: &ReplayCoverage) -> bool {
    !self.generation.is_nil()
      && self.first != Rid::default()
      && self.high_water >= self.first
      && self.generation == observed.generation
      && self.first == first
      && observed.cursor >= self.high_water
  }
}

impl ReplayCoverage {
  /// Validate a previously bound boundary against the newly observed
  /// complete history. The caller must separately prove that the old entry
  /// is still present in that history.
  pub fn can_advance_to(&self, observed: &Self) -> bool {
    !self.generation.is_nil()
      && self.generation == observed.generation
      && self.cursor != Rid::default()
      && observed.cursor >= self.cursor
  }
}

#[cfg(test)]
mod replay_coverage_tests {
  use super::*;

  #[test]
  fn workspace_anchor_rejects_recreated_or_shorter_history() {
    let generation = Uuid::new_v4();
    let anchor = WorkspaceReplayAnchor {
      generation, first: Rid::new(1000, 1), high_water: Rid::new(1000, 3),
    };
    let observed = ReplayCoverage { generation, cursor: Rid::new(1000, 4) };
    assert!(anchor.accepts(anchor.first, &observed));
    assert!(!anchor.accepts(Rid::new(1000, 2), &observed));
    assert!(!anchor.accepts(anchor.first, &ReplayCoverage {
      generation, cursor: Rid::new(1000, 2),
    }));
    assert!(!anchor.accepts(anchor.first, &ReplayCoverage {
      generation: Uuid::new_v4(), cursor: Rid::new(2000, 0),
    }));
  }

  #[test]
  fn generation_and_sequence_must_not_regress() {
    let generation = Uuid::new_v4();
    let old = ReplayCoverage { generation, cursor: Rid::new(1000, 2) };
    assert!(old.can_advance_to(&old));
    assert!(old.can_advance_to(&ReplayCoverage { generation, cursor: Rid::new(1000, 3) }));
    assert!(!old.can_advance_to(&ReplayCoverage { generation, cursor: Rid::new(1000, 1) }));
    assert!(!old.can_advance_to(&ReplayCoverage { generation: Uuid::new_v4(), cursor: Rid::new(2000, 0) }));
  }
}

/// Captured before snapshot replay, not immediately before upload.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SnapshotWriteCondition {
  Legacy,
  Missing,
  Revision(i64),
  Claimed { revision: Option<i64>, token: Uuid },
  Covered { revision: Option<i64>, token: Uuid, coverage: ReplayCoverage, first: Rid },
}

impl SnapshotWriteCondition {
  pub fn from_revision(revision: Option<i64>) -> Self {
    match revision {
      Some(revision) => Self::Revision(revision),
      None => Self::Missing,
    }
  }
}

#[derive(Clone)]
pub enum GetCollabOrigin {
  User { uid: i64 },
  Server,
}

impl From<i64> for GetCollabOrigin {
  fn from(uid: i64) -> Self {
    GetCollabOrigin::User { uid }
  }
}

/// Represents a storage mechanism for collaborations.
///
/// This trait provides asynchronous methods for CRUD operations related to collaborations.
/// Implementors of this trait should provide the actual storage logic, be it in-memory, file-based, database-backed, etc.
#[async_trait]
pub trait CollabStore: Send + Sync + 'static {
  /// Legacy implementations keep their existing behavior. A reference-aware
  /// store returns a database condition that must survive the entire replay.
  async fn snapshot_write_condition(
    &self,
    _workspace_id: &Uuid,
    _object_id: &Uuid,
    _collab_type: CollabType,
  ) -> AppResult<SnapshotWriteCondition> {
    Ok(SnapshotWriteCondition::Legacy)
  }

  /// Obtain a fresh enrolled boundary before each experimental append.
  async fn workspace_replay_anchor(&self, _workspace_id: &Uuid) -> AppResult<WorkspaceReplayAnchor> {
    Err(AppError::Internal(anyhow::anyhow!("Workspace replay enrollment unsupported")))
  }

  /// The experimental saver must use the same bounded replay and coverage
  /// contract as the workspace saver. Other implementations fail closed.
  async fn save_generation_snapshot(
    &self,
    _workspace_id: &Uuid,
    _uid: &i64,
    _object_id: &Uuid,
    _collab_type: CollabType,
  ) -> AppResult<()> {
    Err(AppError::Internal(anyhow::anyhow!("Generation snapshot saving unsupported")))
  }

  async fn upsert_snapshot(
    &self,
    workspace_id: Uuid,
    uid: &i64,
    params: CollabParams,
    condition: SnapshotWriteCondition,
  ) -> AppResult<()> {
    if condition != SnapshotWriteCondition::Legacy {
      return Err(AppError::Internal(anyhow::anyhow!("Snapshot revision is not supported by this store")));
    }
    self.upsert_collab(workspace_id, uid, params).await
  }

  async fn upsert_collab(
    &self,
    workspace_id: Uuid,
    uid: &i64,
    params: CollabParams,
  ) -> AppResult<()>;

  async fn upsert_collab_background(
    &self,
    workspace_id: Uuid,
    uid: &i64,
    params: CollabParams,
  ) -> AppResult<()>;

  /// Insert a new collaboration in the storage.
  ///
  /// # Arguments
  ///
  /// * `params` - The parameters required to create a new collaboration.
  ///
  /// # Returns
  ///
  /// * `Result<()>` - Returns `Ok(())` if the collaboration was created successfully, `Err` otherwise.
  async fn upsert_new_collab_with_transaction(
    &self,
    workspace_id: Uuid,
    uid: &i64,
    params: CollabParams,
    transaction: &mut Transaction<'_, sqlx::Postgres>,
    action_description: &str,
  ) -> AppResult<()>;

  async fn batch_insert_new_collab(
    &self,
    workspace_id: Uuid,
    uid: &i64,
    params: Vec<CollabParams>,
  ) -> AppResult<()>;

  /// Retrieves a collaboration from the storage.
  ///
  /// # Arguments
  ///
  /// * `params` - The parameters required to query a collab object.
  ///
  /// # Returns
  ///
  /// * `Result<RawData>` - Returns the data of the collaboration if found, `Err` otherwise.
  async fn get_full_encode_collab(
    &self,
    origin: GetCollabOrigin,
    workspace_id: &Uuid,
    object_id: &Uuid,
    collab_type: CollabType,
  ) -> AppResult<TimestampedEncodedCollab>;

  async fn batch_get_collab(
    &self,
    uid: &i64,
    workspace_id: Uuid,
    queries: Vec<QueryCollab>,
  ) -> HashMap<Uuid, QueryCollabResult>;

  /// Deletes a collaboration from the storage.
  ///
  /// # Arguments
  ///
  /// * `object_id` - A string slice that holds the ID of the collaboration to delete.
  ///
  /// # Returns
  ///
  /// * `Result<()>` - Returns `Ok(())` if the collaboration was deleted successfully, `Err` otherwise.
  async fn delete_collab(&self, workspace_id: &Uuid, uid: &i64, object_id: &Uuid) -> AppResult<()>;

  fn mark_as_editing(&self, oid: Uuid);
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CollabMetadata {
  #[serde(with = "uuid_str")]
  pub object_id: Uuid,
  #[serde(with = "uuid_str")]
  pub workspace_id: Uuid,
}

mod uuid_str {
  use serde::Deserialize;
  use uuid::Uuid;

  pub fn serialize<S>(uuid: &Uuid, serializer: S) -> Result<S::Ok, S::Error>
  where
    S: serde::Serializer,
  {
    serializer.serialize_str(&uuid.to_string())
  }

  pub fn deserialize<'de, D>(deserializer: D) -> Result<Uuid, D::Error>
  where
    D: serde::Deserializer<'de>,
  {
    let s = String::deserialize(deserializer)?;
    Uuid::parse_str(&s).map_err(serde::de::Error::custom)
  }
}
