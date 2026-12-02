//! Preliminary workspace checks for a prospective List settings change.
//!
//! This is not a page-level authorization decision and does not write data.
//! No endpoint uses it; a verified snapshot, page ACL and atomic revalidation
//! are required before any proposed update can be committed.

use collab_folder::Folder;
use database_entity::dto::AFRole;
use uuid::Uuid;

use crate::state::AppState;

use super::list_extra_change::ListExtraChange;
use super::list_settings_candidate::{
  prepare_unverified_list_settings_candidate, ListSettingsCandidateError,
  UnverifiedListSettingsCandidate,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListSettingsPreflightError {
  AccessControlUnavailable,
  WorkspaceDenied,
  Candidate(ListSettingsCandidateError),
}

/// Check a caller-supplied identity's workspace role with the strong policy
/// path, then prepare a structural candidate and recheck the role. The caller
/// must authenticate `uid`; this function does not authenticate it. Disabled
/// access control fails closed rather than falling back to the no-op provider.
///
/// A successful result is still unverified: the legacy collab access provider
/// only checks workspace role, and this snapshot and role can become stale.
/// Page-specific policy, concurrent changes and atomic commit remain required.
pub async fn preflight_unverified_list_settings(
  state: &AppState,
  folder: &Folder,
  workspace_id: Uuid,
  view_id: Uuid,
  uid: i64,
  expected_extra: Option<&str>,
  change: ListExtraChange,
) -> Result<UnverifiedListSettingsCandidate, ListSettingsPreflightError> {
  if !state.config.access_control.is_enabled
    || !state.config.access_control.enable_workspace_access_control
  {
    return Err(ListSettingsPreflightError::AccessControlUnavailable);
  }
  if uid <= 0 {
    return Err(ListSettingsPreflightError::WorkspaceDenied);
  }
  state
    .workspace_access_control
    .enforce_role_strong(&uid, &workspace_id, AFRole::Member)
    .await
    .map_err(|_| ListSettingsPreflightError::WorkspaceDenied)?;
  let candidate = prepare_unverified_list_settings_candidate(
    folder,
    workspace_id,
    view_id,
    uid,
    expected_extra,
    change,
  )
  .map_err(ListSettingsPreflightError::Candidate)?;
  state
    .workspace_access_control
    .enforce_role_strong(&uid, &workspace_id, AFRole::Member)
    .await
    .map_err(|_| ListSettingsPreflightError::WorkspaceDenied)?;
  Ok(candidate)
}
