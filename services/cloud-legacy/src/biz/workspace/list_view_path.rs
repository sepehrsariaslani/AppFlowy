//! Conservative structural inspection for a prospective List settings write.
//!
//! This is NOT authorization. The caller must additionally prove workspace
//! membership and page-level write permission against current policy, use a
//! verified folder snapshot, and protect the commit against concurrent access,
//! lock and metadata changes. No endpoint currently uses this inspection.

use std::collections::HashSet;

use collab_folder::{Folder, SpacePermission};
use uuid::Uuid;

use crate::biz::collab::folder_view::check_if_view_is_space;
use crate::biz::workspace::list_extra_change::validate_unique_json;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListViewPathError {
  InvalidPath,
  MissingView,
  InTrash,
  Locked,
  PrivateSpace,
}

/// The verified IDs are structural observations of the supplied folder only.
/// They are not an authorization grant and may become stale immediately.
pub struct ListViewPathInspection {
  pub view_id: Uuid,
  pub space_id: Uuid,
}

/// Walk a consistent parent/child chain from the target to this workspace,
/// rejecting cycles, missing entries, trash, locked ancestors and private
/// sections that cannot be positively associated with the caller. A private
/// space additionally needs its recorded creator to match the caller.
///
/// This deliberately rejects ambiguous and legacy structures rather than
/// inferring public access. It does not check workspace or page permissions,
/// snapshot provenance, concurrent policy changes or server configuration.
pub fn inspect_list_view_path(
  folder: &Folder,
  workspace_id: Uuid,
  view_id: Uuid,
  uid: i64,
) -> Result<ListViewPathInspection, ListViewPathError> {
  const MAX_DEPTH: usize = 128;
  if uid <= 0 || view_id == workspace_id {
    return Err(ListViewPathError::InvalidPath);
  }
  let my_private: HashSet<String> = folder
    .get_my_private_sections(uid)
    .into_iter()
    .map(|section| section.id)
    .collect();
  let all_private: HashSet<String> = folder
    .get_all_private_sections(uid)
    .into_iter()
    .map(|section| section.id)
    .collect();
  let trash: HashSet<String> = folder
    .get_all_trash_sections(uid)
    .into_iter()
    .map(|section| section.id)
    .collect();
  let workspace = workspace_id.to_string();
  let mut current = view_id.to_string();
  let mut visited = HashSet::new();

  for _ in 0..MAX_DEPTH {
    if !visited.insert(current.clone()) || Uuid::parse_str(&current).is_err() {
      return Err(ListViewPathError::InvalidPath);
    }
    if trash.contains(&current) {
      return Err(ListViewPathError::InTrash);
    }
    if all_private.contains(&current) != my_private.contains(&current) {
      return Err(ListViewPathError::PrivateSpace);
    }
    let view = folder
      .get_view(&current, uid)
      .ok_or(ListViewPathError::MissingView)?;
    if view.id != current {
      return Err(ListViewPathError::InvalidPath);
    }
    if view.is_locked == Some(true) {
      return Err(ListViewPathError::Locked);
    }
    if let Some(extra) = view.extra.as_deref().filter(|extra| !extra.is_empty()) {
      if extra.len() > 256 * 1024 || validate_unique_json(extra, 0).is_err() {
        return Err(ListViewPathError::InvalidPath);
      }
      let value: serde_json::Value =
        serde_json::from_str(extra).map_err(|_| ListViewPathError::InvalidPath)?;
      let object = value.as_object().ok_or(ListViewPathError::InvalidPath)?;
      if object
        .get("is_space")
        .is_some_and(|value| !value.is_boolean())
      {
        return Err(ListViewPathError::InvalidPath);
      }
      if object.get("is_space") == Some(&serde_json::Value::Bool(true))
        && !matches!(
          object
            .get("space_permission")
            .and_then(serde_json::Value::as_u64),
          Some(0 | 1)
        )
      {
        return Err(ListViewPathError::InvalidPath);
      }
    }
    if check_if_view_is_space(&view) {
      let info = view.space_info().ok_or(ListViewPathError::InvalidPath)?;
      if info.space_permission == SpacePermission::Private {
        if !my_private.contains(&current) || view.created_by != Some(uid) {
          return Err(ListViewPathError::PrivateSpace);
        }
      } else if all_private.contains(&current) {
        return Err(ListViewPathError::PrivateSpace);
      }
    } else if all_private.contains(&current) {
      // A private marker that does not resolve to a valid space is ambiguous.
      return Err(ListViewPathError::PrivateSpace);
    }
    let parent_id = &view.parent_view_id;
    if parent_id.is_empty() || parent_id == &current {
      return Err(ListViewPathError::InvalidPath);
    }
    let parent = folder
      .get_view(parent_id, uid)
      .ok_or(ListViewPathError::MissingView)?;
    if parent.id.as_str() != parent_id.as_str()
      || !parent.children.iter().any(|child| child.id == current)
    {
      return Err(ListViewPathError::InvalidPath);
    }
    if parent_id == &workspace {
      if !check_if_view_is_space(&view)
        || parent.is_locked == Some(true)
        || trash.contains(parent_id)
      {
        return Err(ListViewPathError::InvalidPath);
      }
      let space_id = Uuid::parse_str(&current).map_err(|_| ListViewPathError::InvalidPath)?;
      return Ok(ListViewPathInspection { view_id, space_id });
    }
    current = parent_id.clone();
  }
  Err(ListViewPathError::InvalidPath)
}
