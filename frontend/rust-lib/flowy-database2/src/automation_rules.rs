//! Append-only storage for reusable, row-scoped local automation rules.
use crate::automation::{
  AutomationAction, AutomationCondition, AutomationTrigger, ConditionMode,
  LocalAutomationDefinition, LocalAutomationScope, RuleOrigin,
  canonical_uuid, invalid, read_record, valid_steps, write_new,
};
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

const MAX_RULES: usize = 50;
const MAX_REVISIONS: u32 = 200;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SavedAutomationRule {
  pub schema_version: u8,
  pub rule_id: String,
  /// Save uses the expected current revision; zero creates a disabled draft.
  pub revision: u32,
  pub scope: LocalAutomationScope,
  pub name: String,
  #[serde(default)]
  pub enabled: bool,
  pub trigger: AutomationTrigger,
  pub condition_mode: ConditionMode,
  pub conditions: Vec<AutomationCondition>,
  pub actions: Vec<AutomationAction>,
}

impl SavedAutomationRule {
  pub(crate) fn parse(input: &str) -> Option<Self> {
    if input.len() > 8192 { return None; }
    let rule: Self = serde_json::from_str(input).ok()?;
    rule.valid().then_some(rule)
  }
  fn valid(&self) -> bool {
    self.schema_version == 1 && canonical_uuid(&self.rule_id)
      && self.revision <= MAX_REVISIONS && self.scope.valid()
      && !self.name.trim().is_empty() && self.name == self.name.trim()
      && self.name.chars().count() <= 80 && !self.name.chars().any(char::is_control)
      && self.trigger.valid() && valid_steps(&self.conditions, &self.actions)
      && (!self.conditions.contains(&AutomationCondition::Always) || self.condition_mode == ConditionMode::All)
  }
  fn same_plan(&self, other: &Self) -> bool {
    self.name == other.name && self.trigger == other.trigger
      && self.condition_mode == other.condition_mode
      && self.conditions == other.conditions && self.actions == other.actions
  }
  pub(crate) fn definition(&self, run_id: String) -> Option<LocalAutomationDefinition> {
    if !self.valid() || !self.enabled || self.revision == 0 { return None; }
    let definition = LocalAutomationDefinition {
      version: 2, run_id, scope: self.scope.clone(), enabled: true,
      trigger: self.trigger.clone(), condition_mode: self.condition_mode,
      condition: self.conditions.first()?.clone(), action: self.actions.first()?.clone(),
      additional_conditions: self.conditions.iter().skip(1).cloned().collect(),
      additional_actions: self.actions.iter().skip(1).cloned().collect(),
      source_rule: Some(RuleOrigin { rule_id: self.rule_id.clone(), revision: self.revision }),
    };
    definition.valid().then_some(definition)
  }
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(crate) struct SavedRuleRun {
  pub scope: LocalAutomationScope,
  pub rule_id: String,
  pub revision: u32,
  pub run_id: String,
}
impl SavedRuleRun {
  pub(crate) fn parse(input: &str) -> Option<Self> {
    if input.len() > 8192 { return None; }
    let request: Self = serde_json::from_str(input).ok()?;
    (request.scope.valid() && canonical_uuid(&request.rule_id)
      && canonical_uuid(&request.run_id) && request.revision > 0
      && request.revision <= MAX_REVISIONS).then_some(request)
  }
}

#[derive(Clone)]
pub(crate) struct RuleStore {
  directory: PathBuf,
  scope: LocalAutomationScope,
}
impl RuleStore {
  pub(crate) fn new(root: &Path, scope: LocalAutomationScope) -> io::Result<Self> {
    if !scope.valid() { return Err(invalid()); }
    let directory = root.join("local-automation-rules-v1")
      .join(&scope.owner_id).join(&scope.workspace_id).join(&scope.database_id)
      .join(&scope.view_id).join(&scope.row_id);
    Ok(Self { directory, scope })
  }
  pub(crate) fn get(&self, id: &str) -> io::Result<Option<SavedAutomationRule>> {
    if !canonical_uuid(id) { return Err(invalid()); }
    let directory = self.directory.join(id);
    let entries = match fs::read_dir(&directory) {
      Ok(entries) => entries,
      Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
      Err(e) => return Err(e),
    };
    let mut revisions = std::collections::BTreeSet::new();
    for entry in entries {
      let entry = entry?;
      let name = entry.file_name();
      let Some(revision) = name.to_str().and_then(|n| n.strip_suffix(".json"))
        .and_then(|n| n.parse::<u32>().ok()) else { return Err(invalid()); };
      if revision == 0 || revision > MAX_REVISIONS || !entry.file_type()?.is_file()
        || name.to_str() != Some(format!("{revision}.json").as_str())
        || !revisions.insert(revision) { return Err(invalid()); }
    }
    let Some(&latest) = revisions.last() else { return Ok(None); };
    // Never fall back to an old enabled revision if the newest is corrupted.
    if revisions.len() != latest as usize { return Err(invalid()); }
    let rule: SavedAutomationRule = read_record(&directory.join(format!("{latest}.json")))?;
    if !rule.valid() || rule.revision != latest || rule.rule_id != id || rule.scope != self.scope {
      return Err(invalid());
    }
    Ok(Some(rule))
  }
  pub(crate) fn list(&self) -> io::Result<Vec<SavedAutomationRule>> {
    let entries = match fs::read_dir(&self.directory) {
      Ok(entries) => entries,
      Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
      Err(e) => return Err(e),
    };
    let mut rules = Vec::new();
    for (index, entry) in entries.enumerate() {
      if index >= MAX_RULES { return Err(invalid()); }
      let entry = entry?;
      let name = entry.file_name();
      let id = name.to_str().ok_or_else(invalid)?;
      if !entry.file_type()?.is_dir() || !canonical_uuid(id) { return Err(invalid()); }
      if let Some(rule) = self.get(id)? { rules.push(rule); }
    }
    rules.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.rule_id.cmp(&b.rule_id)));
    Ok(rules)
  }
  pub(crate) fn save(&self, mut rule: SavedAutomationRule) -> io::Result<SavedAutomationRule> {
    if !rule.valid() || rule.scope != self.scope { return Err(invalid()); }
    match self.get(&rule.rule_id)? {
      None => {
        if rule.revision != 0 || rule.enabled { return Err(invalid()); }
        // Count even a directory created by an interrupted first revision.
        // Never allow a 51st directory to make the entire list unreadable.
        let count = match fs::read_dir(&self.directory) {
          Ok(entries) => entries.collect::<io::Result<Vec<_>>>()?.len(),
          Err(e) if e.kind() == io::ErrorKind::NotFound => 0,
          Err(e) => return Err(e),
        };
        if !self.directory.join(&rule.rule_id).try_exists()? && count >= MAX_RULES {
          return Err(invalid());
        }
        self.list()?;
      },
      Some(previous) => {
        if previous.revision != rule.revision { return Err(invalid()); }
        if rule.enabled && !rule.same_plan(&previous) { return Err(invalid()); }
        if previous == rule { return Ok(previous); }
      },
    }
    // Reserve the final revision for disabling an enabled rule.
    if rule.revision >= MAX_REVISIONS || (rule.enabled && rule.revision >= MAX_REVISIONS - 1) {
      return Err(invalid());
    }
    rule.revision += 1;
    let directory = self.directory.join(&rule.rule_id);
    fs::create_dir_all(&directory)?;
    #[cfg(unix)]
    for ancestor in directory.ancestors().take(8) { File::open(ancestor)?.sync_all()?; }
    write_new(&directory.join(format!("{}.json", rule.revision)), &rule)?;
    Ok(rule)
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use uuid::Uuid;
  fn id(n: u128) -> String { Uuid::from_u128(n).to_string() }
  fn draft() -> SavedAutomationRule {
    SavedAutomationRule {
      schema_version: 1, rule_id: id(1), revision: 0,
      scope: LocalAutomationScope {
        owner_id: "42".into(), workspace_id: id(2), database_id: id(3),
        view_id: id(4), row_id: id(5),
      },
      name: "Review".into(), enabled: false, trigger: AutomationTrigger::Manual,
      condition_mode: ConditionMode::All,
      conditions: vec![AutomationCondition::CheckboxEquals { field_id: "check1".into(), checked: true }],
      actions: vec![AutomationAction::SetCheckbox { field_id: "check2".into(), checked: true }],
    }
  }
  fn temp() -> PathBuf { std::env::temp_dir().join(format!("appflowy-rule-{}", nanoid::nanoid!())) }
  #[test]
  fn draft_enable_disable_and_reopen_use_exact_revision() {
    let root = temp();
    let rule = draft();
    let store = RuleStore::new(&root, rule.scope.clone()).unwrap();
    let mut invalid_enabled = rule.clone();
    invalid_enabled.enabled = true;
    assert!(store.save(invalid_enabled).is_err());
    let saved = store.save(rule).unwrap();
    assert_eq!(saved.revision, 1);
    assert!(saved.definition(id(10)).is_none());
    let mut enabled = saved.clone();
    enabled.enabled = true;
    let enabled = store.save(enabled).unwrap();
    let reopened = RuleStore::new(&root, enabled.scope.clone()).unwrap();
    assert_eq!(reopened.list().unwrap(), vec![enabled.clone()]);
    assert_eq!(enabled.definition(id(10)).unwrap().source_rule.unwrap().revision, 2);
    assert!(reopened.save(saved).is_err());
    let mut disabled = enabled;
    disabled.enabled = false;
    assert!(reopened.save(disabled).unwrap().definition(id(11)).is_none());
    fs::remove_dir_all(root).unwrap();
  }
  #[test]
  fn enabled_edit_requires_new_disabled_revision() {
    let root = temp();
    let rule = draft();
    let store = RuleStore::new(&root, rule.scope.clone()).unwrap();
    let mut rule = store.save(rule).unwrap();
    rule.enabled = true;
    let mut rule = store.save(rule).unwrap();
    rule.name = "Changed".into();
    assert!(store.save(rule.clone()).is_err());
    rule.enabled = false;
    assert!(store.save(rule).is_ok());
    fs::remove_dir_all(root).unwrap();
  }
  #[test]
  fn corrupt_latest_revision_never_falls_back_to_enabled() {
    let root = temp();
    let rule = draft();
    let store = RuleStore::new(&root, rule.scope.clone()).unwrap();
    let mut rule = store.save(rule).unwrap();
    rule.enabled = true;
    let rule = store.save(rule).unwrap();
    fs::write(store.directory.join(&rule.rule_id).join("3.json"), b"{").unwrap();
    assert!(store.get(&rule.rule_id).is_err());
    assert!(store.list().is_err());
    fs::remove_dir_all(root).unwrap();
  }
  #[test]
  fn unconditional_rule_is_explicit_and_survives_reopen() {
    let root = temp();
    let mut rule = draft();
    let store = RuleStore::new(&root, rule.scope.clone()).unwrap();
    rule.conditions.clear();
    assert!(store.save(rule.clone()).is_err());
    rule.conditions.push(AutomationCondition::Always);
    rule.condition_mode = ConditionMode::Any;
    assert!(store.save(rule.clone()).is_err());
    rule.condition_mode = ConditionMode::All;
    let mut saved = store.save(rule).unwrap();
    saved.enabled = true;
    let saved = store.save(saved).unwrap();
    let reopened = RuleStore::new(&root, saved.scope.clone()).unwrap();
    let definition = reopened.get(&saved.rule_id).unwrap().unwrap().definition(id(10)).unwrap();
    assert_eq!(definition.condition, AutomationCondition::Always);
    fs::remove_dir_all(root).unwrap();
  }

  #[test]
  fn cross_scope_and_unsupported_trigger_are_rejected() {
    let root = temp();
    let rule = draft();
    let mut scope = rule.scope.clone();
    scope.row_id = id(6);
    let store = RuleStore::new(&root, scope).unwrap();
    assert!(store.save(rule.clone()).is_err());
    let mut json = serde_json::to_value(rule).unwrap();
    json["trigger"] = serde_json::json!("scheduled");
    assert!(SavedAutomationRule::parse(&json.to_string()).is_none());
  }
}
