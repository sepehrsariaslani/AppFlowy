//! Validation and patching for List presentation settings.
//!
//! This module does not authorize users or perform an atomic write. A future
//! endpoint must enforce page-level access and lock state against an
//! authoritative folder and apply the result through a verified atomic path.

use std::collections::{BTreeMap, HashSet};
use std::fmt;

use serde::de::{Error as _, MapAccess, Visitor};
use serde::{Deserialize, Deserializer};
use serde_json::value::RawValue;
use serde_json::Value;

pub(crate) const MAX_EXTRA_BYTES: usize = 256 * 1024;
pub(crate) const MAX_PROPERTY_IDS: usize = 512;
pub(crate) const MAX_ID_BYTES: usize = 128;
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

pub(crate) fn valid_id(id: &str) -> bool {
  !id.trim().is_empty() && id.len() <= MAX_ID_BYTES
}

// Keep each member's original JSON bytes, including numbers too large for f64.
// A normal Value map silently overwrites duplicate keys and can round numbers.
struct RawObject(BTreeMap<String, Box<RawValue>>);

impl<'de> Deserialize<'de> for RawObject {
  fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
    struct ObjectVisitor;
    impl<'de> Visitor<'de> for ObjectVisitor {
      type Value = RawObject;

      fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str("a JSON object without duplicate keys")
      }

      fn visit_map<A: MapAccess<'de>>(self, mut access: A) -> Result<Self::Value, A::Error> {
        let mut entries = BTreeMap::new();
        while let Some((key, value)) = access.next_entry::<String, Box<RawValue>>()? {
          if entries.insert(key, value).is_some() {
            return Err(A::Error::custom("duplicate JSON object key"));
          }
        }
        Ok(RawObject(entries))
      }
    }
    deserializer.deserialize_map(ObjectVisitor)
  }
}

/// Check duplicate keys in every nested object. A separate depth limit avoids
/// resetting serde_json's own recursion counter while visiting raw members.
pub(crate) fn validate_unique_json(raw: &str, depth: usize) -> Result<(), ListExtraChangeError> {
  const MAX_DEPTH: usize = 64;
  if depth > MAX_DEPTH {
    return Err(ListExtraChangeError::InvalidMetadata);
  }
  match raw.trim_start().as_bytes().first() {
    Some(b'{') => {
      let object: RawObject =
        serde_json::from_str(raw).map_err(|_| ListExtraChangeError::InvalidMetadata)?;
      for value in object.0.values() {
        validate_unique_json(value.get(), depth + 1)?;
      }
    },
    Some(b'[') => {
      let values: Vec<Box<RawValue>> =
        serde_json::from_str(raw).map_err(|_| ListExtraChangeError::InvalidMetadata)?;
      for value in values {
        validate_unique_json(value.get(), depth + 1)?;
      }
    },
    Some(_) => {
      serde_json::from_str::<Box<RawValue>>(raw)
        .map_err(|_| ListExtraChangeError::InvalidMetadata)?;
    },
    None => return Err(ListExtraChangeError::InvalidMetadata),
  }
  Ok(())
}

fn raw_json<T: serde::Serialize>(value: &T) -> Result<Box<RawValue>, ListExtraChangeError> {
  let encoded = serde_json::to_string(value).map_err(|_| ListExtraChangeError::InvalidMetadata)?;
  RawValue::from_string(encoded).map_err(|_| ListExtraChangeError::InvalidMetadata)
}

fn read_nested(root: &RawObject, key: &str) -> Result<RawObject, ListExtraChangeError> {
  match root.0.get(key) {
    Some(value) => {
      serde_json::from_str(value.get()).map_err(|_| ListExtraChangeError::InvalidMetadata)
    },
    None => Ok(RawObject(BTreeMap::new())),
  }
}

/// Compare the exact previously read extra and produce a patched JSON object.
/// The result is only a candidate: this comparison is not an atomic CAS and
/// must not be used as evidence of authorization or committed on its own.
/// Object keys may be reordered; unrelated member values retain their JSON
/// representation and duplicate keys at any depth are rejected.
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
    RawObject(BTreeMap::new())
  } else {
    validate_unique_json(raw, 0)?;
    serde_json::from_str::<RawObject>(raw).map_err(|_| ListExtraChangeError::InvalidMetadata)?
  };

  let (key, mut settings) = match &change {
    ListExtraChange::Density(_) | ListExtraChange::Preview(_) | ListExtraChange::ColorField(_) => {
      (LIST_KEY, read_nested(&root, LIST_KEY)?)
    },
    ListExtraChange::VisibleProperties(_) | ListExtraChange::OpenMode(_) => {
      (GALLERY_KEY, read_nested(&root, GALLERY_KEY)?)
    },
  };
  match change {
    ListExtraChange::Density(density) => {
      let value = match density {
        ListDensity::Compact => "compact",
        ListDensity::Comfortable => "comfortable",
      };
      settings.0.insert("row_density".into(), raw_json(&value)?);
    },
    ListExtraChange::Preview(preview) => {
      let value = match preview {
        ListPreview::None => "none",
        ListPreview::Cover => "cover",
        ListPreview::Content => "content",
        ListPreview::Image => "image",
      };
      settings.0.insert("card_preview".into(), raw_json(&value)?);
    },
    ListExtraChange::ColorField(field_id) => {
      if field_id.as_ref().is_some_and(|id| !valid_id(id)) {
        return Err(ListExtraChangeError::InvalidValue);
      }
      match field_id {
        Some(id) => {
          settings.0.insert("color_field_id".into(), raw_json(&id)?);
        },
        None => {
          settings.0.remove("color_field_id");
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
      if let Some(value) = settings.0.get("visible_property_ids") {
        let parsed: Value =
          serde_json::from_str(value.get()).map_err(|_| ListExtraChangeError::InvalidMetadata)?;
        if !parsed
          .as_array()
          .is_some_and(|items| items.iter().all(Value::is_string))
        {
          return Err(ListExtraChangeError::InvalidMetadata);
        }
      }
      match ids {
        Some(ids) => {
          settings
            .0
            .insert("visible_property_ids".into(), raw_json(&ids)?);
        },
        None => {
          settings.0.remove("visible_property_ids");
        },
      }
    },
    ListExtraChange::OpenMode(mode) => {
      let value = match mode {
        ListOpenMode::Center => "center",
        ListOpenMode::Side => "side",
        ListOpenMode::FullPage => "fullPage",
      };
      settings.0.insert("open_mode".into(), raw_json(&value)?);
    },
  }
  root.0.insert(key.to_owned(), raw_json(&settings.0)?);
  let result = serde_json::to_string(&root.0).map_err(|_| ListExtraChangeError::InvalidMetadata)?;
  if result.len() > MAX_EXTRA_BYTES {
    return Err(ListExtraChangeError::TooLarge);
  }
  Ok(result)
}
