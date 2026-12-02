//! Strict, transport-independent request parsing for prospective List writes.
//! No route exposes this parser; parsing does not imply authorization or CAS.

use std::collections::HashSet;

use serde_json::{Map, Value};

use super::list_extra_change::{
  valid_id, validate_unique_json, ListDensity, ListExtraChange, ListOpenMode, ListPreview,
  MAX_EXTRA_BYTES, MAX_PROPERTY_IDS,
};

const MAX_REQUEST_BYTES: usize = 6 * MAX_EXTRA_BYTES + 4096;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ListSettingsRequestError {
  InvalidRequest,
  TooLarge,
}

/// The `expected_extra` member is required on the wire, even when null.
pub struct ListSettingsRequest {
  pub expected_extra: Option<String>,
  pub change: ListExtraChange,
}

fn string_id(value: &Value) -> Result<String, ListSettingsRequestError> {
  let id = value
    .as_str()
    .ok_or(ListSettingsRequestError::InvalidRequest)?;
  if !valid_id(id) {
    return Err(ListSettingsRequestError::InvalidRequest);
  }
  Ok(id.to_owned())
}

fn take_object(value: Value) -> Result<Map<String, Value>, ListSettingsRequestError> {
  match value {
    Value::Object(object) => Ok(object),
    _ => Err(ListSettingsRequestError::InvalidRequest),
  }
}

/// Parse exactly one change with an explicit old value. An omitted expected
/// value is rejected rather than being treated as an empty or null value.
/// The result must not be used until snapshot, ACL and atomicity are proven.
pub fn parse_list_settings_request(
  raw: &str,
) -> Result<ListSettingsRequest, ListSettingsRequestError> {
  if raw.len() > MAX_REQUEST_BYTES {
    return Err(ListSettingsRequestError::TooLarge);
  }
  validate_unique_json(raw, 0).map_err(|_| ListSettingsRequestError::InvalidRequest)?;
  let value: Value =
    serde_json::from_str(raw).map_err(|_| ListSettingsRequestError::InvalidRequest)?;
  let mut root = take_object(value)?;
  let expected = root
    .remove("expected_extra")
    .ok_or(ListSettingsRequestError::InvalidRequest)?;
  let expected_extra = match expected {
    Value::Null => None,
    Value::String(value) if value.len() <= MAX_EXTRA_BYTES => Some(value),
    Value::String(_) => return Err(ListSettingsRequestError::TooLarge),
    _ => return Err(ListSettingsRequestError::InvalidRequest),
  };
  let mut change = take_object(
    root
      .remove("change")
      .ok_or(ListSettingsRequestError::InvalidRequest)?,
  )?;
  if !root.is_empty() {
    return Err(ListSettingsRequestError::InvalidRequest);
  }
  let kind = change
    .remove("kind")
    .and_then(|value| value.as_str().map(str::to_owned))
    .ok_or(ListSettingsRequestError::InvalidRequest)?;
  let value = change
    .remove("value")
    .ok_or(ListSettingsRequestError::InvalidRequest)?;
  if !change.is_empty() {
    return Err(ListSettingsRequestError::InvalidRequest);
  }
  let change = match kind.as_str() {
    "row_density" => ListExtraChange::Density(match value.as_str() {
      Some("compact") => ListDensity::Compact,
      Some("comfortable") => ListDensity::Comfortable,
      _ => return Err(ListSettingsRequestError::InvalidRequest),
    }),
    "card_preview" => ListExtraChange::Preview(match value.as_str() {
      Some("none") => ListPreview::None,
      Some("cover") => ListPreview::Cover,
      Some("content") => ListPreview::Content,
      Some("image") => ListPreview::Image,
      _ => return Err(ListSettingsRequestError::InvalidRequest),
    }),
    "color_field_id" => ListExtraChange::ColorField(if value.is_null() {
      None
    } else {
      Some(string_id(&value)?)
    }),
    "visible_property_ids" => {
      let ids = if value.is_null() {
        None
      } else {
        let values = value
          .as_array()
          .ok_or(ListSettingsRequestError::InvalidRequest)?;
        if values.len() > MAX_PROPERTY_IDS {
          return Err(ListSettingsRequestError::InvalidRequest);
        }
        let mut unique = HashSet::with_capacity(values.len());
        let mut ids = Vec::with_capacity(values.len());
        for value in values {
          let id = string_id(value)?;
          if !unique.insert(id.clone()) {
            return Err(ListSettingsRequestError::InvalidRequest);
          }
          ids.push(id);
        }
        Some(ids)
      };
      ListExtraChange::VisibleProperties(ids)
    },
    "open_mode" => ListExtraChange::OpenMode(match value.as_str() {
      Some("center") => ListOpenMode::Center,
      Some("side") => ListOpenMode::Side,
      Some("fullPage") => ListOpenMode::FullPage,
      _ => return Err(ListSettingsRequestError::InvalidRequest),
    }),
    _ => return Err(ListSettingsRequestError::InvalidRequest),
  };
  Ok(ListSettingsRequest {
    expected_extra,
    change,
  })
}
