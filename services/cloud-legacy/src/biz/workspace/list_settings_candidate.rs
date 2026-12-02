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
