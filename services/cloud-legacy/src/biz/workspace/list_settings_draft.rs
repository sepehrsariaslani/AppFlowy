//! Assemble an unverified List settings draft from explicitly supplied inputs.
//!
//! No endpoint calls this module and it never publishes an update. The caller
//! must authenticate the user, establish snapshot and stream provenance, enforce
//! page-level ACL, and revalidate access and the atomic commit boundary.

use appflowy_proto::Rid;
use collab::entity::EncodedCollab;
use collab_entity::CollabType;
use collab_stream::model::{BoundedStreamRead, StreamWitness, UpdateStreamMessage};
use database_entity::dto::{AFRole, QueryCollab};
use uuid::Uuid;

use crate::state::AppState;
use appflowy_collaborate::collab::cache::CollabCache;

use super::list_settings_candidate::{
  build_unverified_list_settings_update, UnverifiedListSettingsUpdate,
};
use super::list_settings_request::parse_list_settings_request;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListSettingsDraftError {
  AccessControlUnavailable,
  WorkspaceDenied,
  InvalidRequest,
  IncompleteSnapshot,
  InvalidCandidate,
}

/// This type is not an authorization grant and must not be sent to a client
/// or published as a committed update without the missing safety checks.
pub struct UnverifiedListSettingsDraft {
  pub stream_witness: StreamWitness,
  pub update: UnverifiedListSettingsUpdate,
}

async fn check_workspace_role(
  state: &AppState,
  workspace_id: Uuid,
  uid: i64,
) -> Result<(), ListSettingsDraftError> {
  if !state.config.access_control.is_enabled
    || !state.config.access_control.enable_workspace_access_control
  {
    return Err(ListSettingsDraftError::AccessControlUnavailable);
  }
  if uid <= 0 {
    return Err(ListSettingsDraftError::WorkspaceDenied);
  }
  state
    .workspace_access_control
    .enforce_role_strong(&uid, &workspace_id, AFRole::Member)
    .await
    .map_err(|_| ListSettingsDraftError::WorkspaceDenied)
}

/// Read a folder snapshot and bounded stream from the server's own storage and
/// prepare a draft. The caller must authenticate uid; neither the cache's
/// timestamp nor the stream witness establishes a common stream incarnation.
/// This function is not a route and must not be used to authorize or publish a
/// write: page ACL, snapshot provenance and atomic revalidation remain open.
pub async fn prepare_cached_unverified_list_settings_draft(
  state: &AppState,
  workspace_id: Uuid,
  view_id: Uuid,
  uid: i64,
  request_body: &str,
) -> Result<UnverifiedListSettingsDraft, ListSettingsDraftError> {
  const MAX_SNAPSHOT_BYTES: usize = 8 * 1024 * 1024;
  const MAX_STREAM_BYTES: usize = 8 * 1024 * 1024;
  const MAX_STREAM_UPDATES: usize = 512;

  check_workspace_role(state, workspace_id, uid).await?;
  parse_list_settings_request(request_body).map_err(|_| ListSettingsDraftError::InvalidRequest)?;

  // The cache timestamp can come from PostgreSQL or lose the stream sequence
  // number, so it must not be treated as an authoritative stream cursor.
  let (_, snapshot) = state
    .collab_cache
    .get_snapshot_collab(
      &workspace_id,
      QueryCollab::new(workspace_id, CollabType::Folder),
    )
    .await
    .map_err(|_| ListSettingsDraftError::IncompleteSnapshot)?;
  if snapshot
    .doc_state
    .len()
    .checked_add(snapshot.state_vector.len())
    .is_none_or(|size| size > MAX_SNAPSHOT_BYTES)
  {
    return Err(ListSettingsDraftError::IncompleteSnapshot);
  }

  // A full stream is required; the bounded parser and replay fail closed on
  // missing entries, malformed updates or limits. Never retry unbounded.
  let start = Rid::default();
  let command = UpdateStreamMessage::prepare_bounded_stream_read(
    &UpdateStreamMessage::stream_key(&workspace_id),
    start,
    MAX_STREAM_UPDATES,
    MAX_STREAM_BYTES,
  )
  .ok_or(ListSettingsDraftError::IncompleteSnapshot)?;
  let mut connection = state.redis_connection_manager.clone();
  let reply: redis::Value = command
    .query_async(&mut connection)
    .await
    .map_err(|_| ListSettingsDraftError::IncompleteSnapshot)?;
  let stream = BoundedStreamRead::from_redis_reply(&reply, start)
    .map_err(|_| ListSettingsDraftError::IncompleteSnapshot)?
    .ok_or(ListSettingsDraftError::IncompleteSnapshot)?;

  prepare_unverified_list_settings_draft(
    state,
    workspace_id,
    view_id,
    uid,
    snapshot,
    stream,
    request_body,
  )
  .await
}

/// Parse a single request, replay the supplied bounded stream and construct a
/// proposed update on a separate folder. Workspace role is rechecked after the
/// potentially expensive replay. Structural checks are part of building the
/// proposal, but they are not page-level ACL. The caller supplies `uid`, the
/// snapshot and stream; this function does not establish their authenticity.
pub async fn prepare_unverified_list_settings_draft(
  state: &AppState,
  workspace_id: Uuid,
  view_id: Uuid,
  uid: i64,
  snapshot: EncodedCollab,
  stream: BoundedStreamRead,
  request_body: &str,
) -> Result<UnverifiedListSettingsDraft, ListSettingsDraftError> {
  check_workspace_role(state, workspace_id, uid).await?;
  let request = parse_list_settings_request(request_body)
    .map_err(|_| ListSettingsDraftError::InvalidRequest)?;

  // Keep decoding and Yjs replay off the async executor. A failed or partial
  // replay must never fall back to a live, unconditioned update.
  let (snapshot, stream_witness) = tokio::task::spawn_blocking(move || {
    CollabCache::replay_unverified_folder_candidate(workspace_id, snapshot, stream)
      .map_err(|_| ListSettingsDraftError::IncompleteSnapshot)?
      .ok_or(ListSettingsDraftError::IncompleteSnapshot)
  })
  .await
  .map_err(|_| ListSettingsDraftError::IncompleteSnapshot)??;

  let update = tokio::task::spawn_blocking(move || {
    build_unverified_list_settings_update(
      snapshot,
      workspace_id,
      view_id,
      uid,
      request.expected_extra.as_deref(),
      request.change,
    )
    .map_err(|_| ListSettingsDraftError::InvalidCandidate)
  })
  .await
  .map_err(|_| ListSettingsDraftError::InvalidCandidate)??;

  check_workspace_role(state, workspace_id, uid).await?;
  Ok(UnverifiedListSettingsDraft {
    stream_witness,
    update,
  })
}
