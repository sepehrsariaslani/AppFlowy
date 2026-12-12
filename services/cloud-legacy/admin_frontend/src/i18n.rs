use serde_json::Value;
use std::sync::OnceLock;

const FA_TRANSLATIONS: &str = include_str!("../../../../frontend/resources/translations/fa.json");
const EN_TRANSLATIONS: &str =
  include_str!("../../../../frontend/resources/translations/en-US.json");

pub struct AdminWorkspaceLabels {
  pub nav: String,
  pub load_failed: String,
  pub title: String,
  pub description: String,
  pub total: String,
  pub table_caption: String,
  pub workspace_name: String,
  pub workspace_id: String,
  pub owner: String,
  pub members: String,
  pub created_at: String,
  pub status: String,
  pub active: String,
  pub deleted: String,
  pub unnamed: String,
  pub unknown_owner: String,
  pub not_recorded: String,
  pub empty: String,
  pub page: String,
  pub of: String,
  pub pagination: String,
  pub previous: String,
  pub next: String,
}

pub fn admin_workspace_labels() -> AdminWorkspaceLabels {
  let translations = translations("fa");
  let section = translations
    .get("adminWorkspaces")
    .and_then(Value::as_object)
    .expect("adminWorkspaces translations must be an object");
  let text = |key: &str| {
    section
      .get(key)
      .and_then(Value::as_str)
      .unwrap_or_else(|| panic!("missing Persian adminWorkspaces translation: {key}"))
      .to_owned()
  };

  AdminWorkspaceLabels {
    nav: text("nav"),
    load_failed: text("loadFailed"),
    title: text("title"),
    description: text("description"),
    total: text("total"),
    table_caption: text("tableCaption"),
    workspace_name: text("workspaceName"),
    workspace_id: text("workspaceId"),
    owner: text("owner"),
    members: text("members"),
    created_at: text("createdAt"),
    status: text("status"),
    active: text("active"),
    deleted: text("deleted"),
    unnamed: text("unnamed"),
    unknown_owner: text("unknownOwner"),
    not_recorded: text("notRecorded"),
    empty: text("empty"),
    page: text("page"),
    of: text("of"),
    pagination: text("pagination"),
    previous: text("previous"),
    next: text("next"),
  }
}

fn translations(locale: &str) -> &'static Value {
  static FA: OnceLock<Value> = OnceLock::new();
  static EN: OnceLock<Value> = OnceLock::new();
  let (cache, source) = if locale == "en-US" {
    (&EN, EN_TRANSLATIONS)
  } else {
    (&FA, FA_TRANSLATIONS)
  };
  cache
    .get_or_init(|| serde_json::from_str(source).expect("console translations must be valid JSON"))
}

#[cfg(test)]
mod tests {
  use super::translations;

  #[test]
  fn admin_workspace_labels_exist_in_persian_and_english() {
    for locale in ["fa", "en-US"] {
      let section = translations(locale)
        .get("adminWorkspaces")
        .and_then(serde_json::Value::as_object)
        .expect("admin workspace locale section");
      for key in [
        "nav",
        "loadFailed",
        "title",
        "description",
        "total",
        "tableCaption",
        "workspaceName",
        "workspaceId",
        "owner",
        "members",
        "createdAt",
        "status",
        "active",
        "deleted",
        "unnamed",
        "unknownOwner",
        "notRecorded",
        "empty",
        "page",
        "of",
        "pagination",
        "previous",
        "next",
      ] {
        assert!(section
          .get(key)
          .and_then(serde_json::Value::as_str)
          .is_some());
      }
    }
  }
}
