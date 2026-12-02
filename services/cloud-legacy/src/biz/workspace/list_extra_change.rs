//! Validation and patching for List presentation settings.
//!
//! This module does not authorize users or perform an atomic write. A future
//! endpoint must enforce page-level access and lock state against an
//! authoritative folder and apply the result through a verified atomic path.

use std::collections::HashSet;

use serde_json::{Map, Value};

const MAX_EXTRA_BYTES: usize = 256 * 1024;
const MAX_PROPERTY_IDS: usize = 512;
const MAX_ID_BYTES: usize = 128;
const LIST_KEY: &str = "appflowy_list_view_settings";
const GALLERY_KEY: &str = "appflowy_gallery_view_settings";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListDensity {
  Compact,
  Comfortable,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListPreview {
  None,
  Cover,
  Content,
  Image,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListOpenMode {
  Center,
  Side,
  FullPage,
}

/// One explicitly selected operation; unrelated fields are never replaced.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ListExtraChange {
  Density(ListDensity),
  Preview(ListPreview),
  ColorField(Option<String>),
  VisibleProperties(Option<Vec<String>>),
  OpenMode(ListOpenMode),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListExtraChangeError {
  Conflict,
  InvalidMetadata,
  InvalidValue,
  TooLarge,
}

fn valid_id(id: &str) -> bool {
  !id.trim().is_empty() && id.len() <= MAX_ID_BYTES
}

fn nested_object<'a>(
  root: &'a mut Map<String, Value>,
  key: &str,
) -> Result<&'a mut Map<String, Value>, ListExtraChangeError> {
  let value = root
    .entry(key.to_owned())
    .or_insert_with(|| Value::Object(Map::new()));
  value
    .as_object_mut()
    .ok_or(ListExtraChangeError::InvalidMetadata)
}

/// Compare the exact previously read extra and produce a patched JSON object.
/// The result is only a candidate: this comparison is not an atomic CAS and
/// must not be used as evidence of authorization or committed on its own.
/// JSON is reserialized; duplicate object keys are not detected by Value. A
/// future endpoint must reject them before treating this result as authoritative.
pub fn patch_list_extra(
  current: Option<&str>,
  expected: Option<&str>,
  change: ListExtraChange,
) -> Result<String, ListExtraChangeError> {
  if current != expected {
    return Err(ListExtraChangeError::Conflict);
  }
  let raw = current.unwrap_or("");
  if raw.len() > MAX_EXTRA_BYTES {
    return Err(ListExtraChangeError::TooLarge);
  }
  let mut root = if raw.is_empty() {
    Map::new()
  } else {
    serde_json::from_str::<Value>(raw)
      .map_err(|_| ListExtraChangeError::InvalidMetadata)?
      .as_object()
      .cloned()
      .ok_or(ListExtraChangeError::InvalidMetadata)?
  };

  match change {
    ListExtraChange::Density(density) => {
      let value = match density {
        ListDensity::Compact => "compact",
        ListDensity::Comfortable => "comfortable",
      };
      nested_object(&mut root, LIST_KEY)?.insert("row_density".into(), value.into());
    },
    ListExtraChange::Preview(preview) => {
      let value = match preview {
        ListPreview::None => "none",
        ListPreview::Cover => "cover",
        ListPreview::Content => "content",
        ListPreview::Image => "image",
      };
      nested_object(&mut root, LIST_KEY)?.insert("card_preview".into(), value.into());
    },
    ListExtraChange::ColorField(field_id) => {
      if field_id.as_ref().is_some_and(|id| !valid_id(id)) {
        return Err(ListExtraChangeError::InvalidValue);
      }
      let settings = nested_object(&mut root, LIST_KEY)?;
      match field_id {
        Some(id) => {
          settings.insert("color_field_id".into(), id.into());
        },
        None => {
          settings.remove("color_field_id");
        },
      }
    },
    ListExtraChange::VisibleProperties(ids) => {
      if let Some(ids) = &ids {
        if ids.len() > MAX_PROPERTY_IDS {
          return Err(ListExtraChangeError::InvalidValue);
        }
        let mut unique = HashSet::with_capacity(ids.len());
        if ids.iter().any(|id| !valid_id(id) || !unique.insert(id)) {
          return Err(ListExtraChangeError::InvalidValue);
        }
      }
      let settings = nested_object(&mut root, GALLERY_KEY)?;
      // Do not discard malformed existing values during a reset or edit.
      if let Some(value) = settings.get("visible_property_ids") {
        if !value
          .as_array()
          .is_some_and(|items| items.iter().all(Value::is_string))
        {
          return Err(ListExtraChangeError::InvalidMetadata);
        }
      }
      match ids {
        Some(ids) => {
          settings.insert(
            "visible_property_ids".into(),
            Value::Array(ids.into_iter().map(Value::String).collect()),
          );
        },
        None => {
          settings.remove("visible_property_ids");
        },
      }
    },
    ListExtraChange::OpenMode(mode) => {
      let value = match mode {
        ListOpenMode::Center => "center",
        ListOpenMode::Side => "side",
        ListOpenMode::FullPage => "fullPage",
      };
      nested_object(&mut root, GALLERY_KEY)?.insert("open_mode".into(), value.into());
    },
  }
  let result = serde_json::to_string(&root).map_err(|_| ListExtraChangeError::InvalidMetadata)?;
  if result.len() > MAX_EXTRA_BYTES {
    return Err(ListExtraChangeError::TooLarge);
  }
  Ok(result)
}
