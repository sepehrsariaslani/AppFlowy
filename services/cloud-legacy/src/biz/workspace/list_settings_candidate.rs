//! Assemble an untrusted List settings candidate from a supplied folder.
//!
//! This does not authorize or commit a change. The caller must independently
//! establish workspace and page access, a coherent snapshot and stream
//! incarnation, and atomic revalidation at commit. No endpoint uses it yet.

use collab_folder::{Folder, ViewLayout};
use uuid::Uuid;

use super::list_extra_change::{
  patch_list_extra, validate_unique_json, ListExtraChange, ListExtraChangeError,
};
use super::list_view_path::{inspect_list_view_path, ListViewPathError};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListSettingsCandidateError {
  Path(ListViewPathError),
  NotGridBackedList,
  InvalidFolder,
  Metadata(ListExtraChangeError),
}

/// The fields are data for future revalidation, not an authorization grant.
pub struct UnverifiedListSettingsCandidate {
  pub workspace_id: Uuid,
  pub view_id: Uuid,
  pub space_id: Uuid,
  pub expected_extra: Option<String>,
  pub proposed_extra: String,
}

/// Check the supplied folder's path and construct a patch for an explicitly
/// marked Flutter Grid-backed List. Native Web List layouts need their own
/// verified layout contract and are deliberately not inferred from a Grid.
/// The snapshot can change after this function returns; it must never commit.
pub fn prepare_unverified_list_settings_candidate(
  folder: &Folder,
  workspace_id: Uuid,
  view_id: Uuid,
  uid: i64,
  expected_extra: Option<&str>,
  change: ListExtraChange,
) -> Result<UnverifiedListSettingsCandidate, ListSettingsCandidateError> {
  let path = inspect_list_view_path(folder, workspace_id, view_id, uid)
    .map_err(ListSettingsCandidateError::Path)?;
  let view = folder
    .get_view(&view_id.to_string(), uid)
    .ok_or(ListSettingsCandidateError::Path(
      ListViewPathError::MissingView,
    ))?;
  if view.layout != ViewLayout::Grid {
    return Err(ListSettingsCandidateError::NotGridBackedList);
  }
  let raw = view
    .extra
    .as_deref()
    .filter(|value| !value.is_empty() && value.len() <= 256 * 1024)
    .ok_or(ListSettingsCandidateError::NotGridBackedList)?;
  validate_unique_json(raw, 0).map_err(ListSettingsCandidateError::Metadata)?;
  let metadata: serde_json::Value = serde_json::from_str(raw)
    .map_err(|_| ListSettingsCandidateError::Metadata(ListExtraChangeError::InvalidMetadata))?;
  if metadata
    .get("appflowy_database_view_kind")
    .and_then(|value| value.as_str())
    != Some("list")
  {
    return Err(ListSettingsCandidateError::NotGridBackedList);
  }
  let proposed_extra = patch_list_extra(view.extra.as_deref(), expected_extra, change)
    .map_err(ListSettingsCandidateError::Metadata)?;
  Ok(UnverifiedListSettingsCandidate {
    workspace_id,
    view_id,
    space_id: path.space_id,
    expected_extra: view.extra.clone(),
    proposed_extra,
  })
}

/// A locally encoded proposal, never a permission grant or an accepted write.
pub struct UnverifiedListSettingsUpdate {
  pub candidate: UnverifiedListSettingsCandidate,
  pub update_v1: Vec<u8>,
}

/// Build a proposal on an isolated folder reconstructed from supplied bytes.
/// The result must not be published until snapshot provenance, stream
/// incarnation, concurrent ACL/lock changes and page authorization have all
/// been established and the append is guarded atomically. No endpoint calls
/// this function. Run potentially expensive decoding on a blocking worker.
pub fn build_unverified_list_settings_update(
  snapshot: collab::entity::EncodedCollab,
  workspace_id: Uuid,
  view_id: Uuid,
  uid: i64,
  expected_extra: Option<&str>,
  change: ListExtraChange,
) -> Result<UnverifiedListSettingsUpdate, ListSettingsCandidateError> {
  use collab::core::collab::default_client_id;
  use collab::core::origin::CollabOrigin;
  use yrs::ReadTxn;

  let mut folder = Folder::from_collab_doc_state(
    CollabOrigin::Server,
    snapshot.into(),
    &workspace_id.to_string(),
    default_client_id(),
  )
  .map_err(|_| ListSettingsCandidateError::InvalidFolder)?;
  {
    let tx = folder.collab.transact();
    if tx.store().pending_update().is_some() || tx.store().pending_ds().is_some() {
      return Err(ListSettingsCandidateError::InvalidFolder);
    }
  }
  let candidate = prepare_unverified_list_settings_candidate(
    &folder,
    workspace_id,
    view_id,
    uid,
    expected_extra,
    change,
  )?;
  let update_v1 = {
    let mut tx = folder.collab.transact_mut();
    let updated = folder.body.views.update_view(
      &mut tx,
      &view_id.to_string(),
      |update| update.set_extra(&candidate.proposed_extra).done(),
      uid,
    );
    if updated.is_none() {
      return Err(ListSettingsCandidateError::InvalidFolder);
    }
    tx.encode_update_v1()
  };
  let saved = folder
    .get_view(&view_id.to_string(), uid)
    .ok_or(ListSettingsCandidateError::InvalidFolder)?;
  if saved.extra.as_deref() != Some(candidate.proposed_extra.as_str()) {
    return Err(ListSettingsCandidateError::InvalidFolder);
  }
  Ok(UnverifiedListSettingsUpdate {
    candidate,
    update_v1,
  })
}
