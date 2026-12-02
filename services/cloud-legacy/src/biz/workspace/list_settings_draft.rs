//! Assemble an unverified List settings draft from explicitly supplied inputs.
//!
//! No endpoint calls this module and it never publishes an update. The caller
//! must authenticate the user, establish snapshot and stream provenance, enforce
//! page-level ACL, and revalidate access and the atomic commit boundary.

use collab::entity::EncodedCollab;
use collab_stream::model::{BoundedStreamRead, StreamWitness};
use database_entity::dto::AFRole;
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
    .map_err(|_| ListSettingsDraftError::WorkspaceDenied)?;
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

  state
    .workspace_access_control
    .enforce_role_strong(&uid, &workspace_id, AFRole::Member)
    .await
    .map_err(|_| ListSettingsDraftError::WorkspaceDenied)?;
  Ok(UnverifiedListSettingsDraft {
    stream_witness,
    update,
  })
}
