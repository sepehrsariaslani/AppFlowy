//! Local, explicitly invoked, one-shot database automations.
//! No scheduler, remote execution, or external credentials are supported here.
//! A claim is written before the mutation. An unfinished claim is never retried.
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use uuid::Uuid;

const VERSION: u8 = 1;
const PLAN_VERSION: u8 = 2;
const MAX_STEPS: usize = 8;
const MAX_INPUT_BYTES: usize = 8192;
const MAX_HISTORY: usize = 500;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LocalAutomationScope {
  pub owner_id: String,
  pub workspace_id: String,
  pub database_id: String,
  pub view_id: String,
  pub row_id: String,
}

pub(crate) fn canonical_uuid(value: &str) -> bool {
  Uuid::parse_str(value).is_ok_and(|id| !id.is_nil() && id.to_string() == value)
}

pub(crate) fn field_id_valid(value: &str) -> bool {
  !value.is_empty() && value.len() <= 128 &&
    value.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}

impl LocalAutomationScope {
  pub fn valid(&self) -> bool {
    self.owner_id.parse::<i64>().is_ok_and(|id| id != 0 && id.to_string() == self.owner_id)
      && [&self.workspace_id, &self.database_id, &self.view_id, &self.row_id]
        .into_iter().all(|id| canonical_uuid(id))
  }

  pub(crate) fn parse(input: &str) -> Option<Self> {
    if input.len() > MAX_INPUT_BYTES { return None; }
    let scope: Self = serde_json::from_str(input).ok()?;
    scope.valid().then_some(scope)
  }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum AutomationTrigger {
  Manual,
  /// Only a direct native checkbox edit; not sync, import, bulk, or replay.
  CheckboxChanged { field_id: String, checked: bool },
  CheckboxToggled { field_id: String },
  TextChanged { field_id: String },
}

impl AutomationTrigger {
  pub(crate) fn valid(&self) -> bool {
    match self {
      Self::Manual => true,
      Self::CheckboxChanged { field_id, .. } | Self::CheckboxToggled { field_id }
      | Self::TextChanged { field_id } => field_id_valid(field_id),
    }
  }

  pub(crate) fn matches_text_edit(&self, id: &str, changed: bool) -> bool {
    changed && matches!(self, Self::TextChanged { field_id } if field_id == id)
  }

  pub(crate) fn matches_direct_edit(&self, id: &str, before: bool, after: bool) -> bool {
    match self {
      Self::Manual | Self::TextChanged { .. } => false,
      Self::CheckboxChanged { field_id, checked } =>
        field_id == id && before != after && *checked == after,
      Self::CheckboxToggled { field_id } => field_id == id && before != after,
    }
  }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum AutomationCondition {
  /// Explicit unconditional execution; never infer it from missing conditions.
  Always,
  CheckboxEquals { field_id: String, checked: bool },
  TextIsEmpty { field_id: String, empty: bool },
  NumberCompare { field_id: String, comparison: NumberComparison, value: String },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum AutomationAction {
  SetCheckbox { field_id: String, checked: bool },
  /// Explicit configured literal, not a snapshot of cell contents.
  SetText { field_id: String, text: String },
  SetNumber { field_id: String, value: String },
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConditionMode {
  #[default]
  All,
  Any,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RuleOrigin {
  pub rule_id: String,
  pub revision: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NumberComparison {
  Equal, NotEqual, Greater, GreaterOrEqual, Less, LessOrEqual,
}
impl NumberComparison {
  pub(crate) fn matches(self, actual: rust_decimal::Decimal, expected: rust_decimal::Decimal) -> bool {
    match self {
      Self::Equal => actual == expected,
      Self::NotEqual => actual != expected,
      Self::Greater => actual > expected,
      Self::GreaterOrEqual => actual >= expected,
      Self::Less => actual < expected,
      Self::LessOrEqual => actual <= expected,
    }
  }
}

/// Strict decimal literals, no exponent, grouping or floating point.
pub(crate) fn automation_decimal(input: &str) -> Option<rust_decimal::Decimal> {
  let unsigned = input.strip_prefix('-').unwrap_or(input);
  let mut parts = unsigned.split('.');
  let whole = parts.next()?;
  let fraction = parts.next();
  if whole.is_empty() || !whole.bytes().all(|b| b.is_ascii_digit())
    || fraction.is_some_and(|s| s.is_empty() || !s.bytes().all(|b| b.is_ascii_digit()))
    || parts.next().is_some() || whole.len() + fraction.map_or(0, str::len) > 18 {
    return None;
  }
  input.parse().ok()
}

pub(crate) fn valid_steps<'a>(
  conditions: impl IntoIterator<Item = &'a AutomationCondition>,
  actions: impl IntoIterator<Item = &'a AutomationAction>,
) -> bool {
  let mut condition_ids = std::collections::HashSet::new();
  let mut action_ids = std::collections::HashSet::new();
  let mut unconditional = false;
  for condition in conditions {
    match condition {
      AutomationCondition::Always => {
        if unconditional || !condition_ids.is_empty() { return false; }
        unconditional = true;
      },
      AutomationCondition::CheckboxEquals { field_id, .. }
      | AutomationCondition::TextIsEmpty { field_id, .. }
      | AutomationCondition::NumberCompare { field_id, .. } => {
        if let AutomationCondition::NumberCompare { value, .. } = condition {
          if automation_decimal(value).is_none() { return false; }
        }
        if unconditional || !field_id_valid(field_id) || !condition_ids.insert(field_id.as_str())
          || condition_ids.len() > MAX_STEPS { return false; }
      },
    }
  }
  for action in actions {
    let field_id = match action {
      AutomationAction::SetCheckbox { field_id, .. } => field_id,
      AutomationAction::SetNumber { field_id, value } => {
        if automation_decimal(value).is_none() { return false; }
        field_id
      },
      AutomationAction::SetText { field_id, text } => {
        if text.len() > 256 || text.chars().any(|c| c.is_control() && c != '\n' && c != '\t') {
          return false;
        }
        field_id
      },
    };
    if !field_id_valid(field_id) || !action_ids.insert(field_id.as_str())
      || action_ids.len() > MAX_STEPS { return false; }
  }
  (unconditional || !condition_ids.is_empty()) && !action_ids.is_empty()
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LocalAutomationDefinition {
  pub version: u8,
  pub run_id: String,
  pub scope: LocalAutomationScope,
  #[serde(default)]
  pub enabled: bool,
  pub trigger: AutomationTrigger,
  pub condition: AutomationCondition,
  pub action: AutomationAction,
  #[serde(default, skip_serializing_if = "Vec::is_empty")]
  pub additional_conditions: Vec<AutomationCondition>,
  #[serde(default, skip_serializing_if = "Vec::is_empty")]
  pub additional_actions: Vec<AutomationAction>,
  #[serde(default)]
  pub condition_mode: ConditionMode,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub source_rule: Option<RuleOrigin>,
}

impl LocalAutomationDefinition {
  pub(crate) fn parse(input: &str) -> Option<Self> {
    if input.len() > MAX_INPUT_BYTES { return None; }
    let definition: Self = serde_json::from_str(input).ok()?;
    (definition.valid() && definition.source_rule.is_none()
      && definition.trigger == AutomationTrigger::Manual).then_some(definition)
  }

  pub(crate) fn conditions(&self) -> impl Iterator<Item = &AutomationCondition> {
    std::iter::once(&self.condition).chain(self.additional_conditions.iter())
  }

  pub(crate) fn actions(&self) -> impl Iterator<Item = &AutomationAction> {
    std::iter::once(&self.action).chain(self.additional_actions.iter())
  }

  pub fn valid(&self) -> bool {
    let version_ok = match self.version {
      VERSION => self.additional_conditions.is_empty()
        && self.additional_actions.is_empty() && self.condition_mode == ConditionMode::All
        && self.source_rule.is_none() && self.trigger == AutomationTrigger::Manual
        && matches!(&self.condition, AutomationCondition::CheckboxEquals { .. })
        && matches!(&self.action, AutomationAction::SetCheckbox { .. }),
      PLAN_VERSION => self.source_rule.as_ref().map_or(
        self.trigger == AutomationTrigger::Manual,
        |origin| canonical_uuid(&origin.rule_id) && origin.revision > 0),
      _ => false,
    };
    version_ok && self.enabled && canonical_uuid(&self.run_id)
      && self.scope.valid() && self.trigger.valid() && valid_steps(self.conditions(), self.actions())
      && (self.condition != AutomationCondition::Always || self.condition_mode == ConditionMode::All)
  }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RunStatus {
  Accepted,
  ConditionNotMet,
  NoChange,
  Denied,
  Rejected,
  Uncertain,
  StorageError,
}

impl RunStatus {
  pub(crate) fn as_str(self) -> &'static str {
    match self {
      Self::Accepted => "accepted",
      Self::ConditionNotMet => "condition_not_met",
      Self::NoChange => "no_change",
      Self::Denied => "denied",
      Self::Rejected => "rejected",
      Self::Uncertain => "uncertain",
      Self::StorageError => "storage_error",
    }
  }
}

pub(crate) fn checkbox_decision(
  condition: bool, expected: bool, target: bool, desired: bool,
) -> Option<RunStatus> {
  if condition != expected { Some(RunStatus::ConditionNotMet) }
  else if target == desired { Some(RunStatus::NoChange) }
  else { None }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct ClaimRecord {
  definition: LocalAutomationDefinition,
  created_at: i64,
}

#[derive(Clone, Debug)]
pub(crate) struct RunRecord {
  pub run_id: String,
  pub status: RunStatus,
  pub created_at: i64,
  pub duplicate: bool,
  pub source_rule: Option<RuleOrigin>,
}

impl RunRecord {
  pub(crate) fn new(run_id: String, status: RunStatus, created_at: i64) -> Self {
    Self { run_id, status, created_at, duplicate: false, source_rule: None }
  }
}

pub(crate) enum ClaimResult {
  Claimed(i64),
  Existing(RunRecord),
}

#[derive(Clone)]
pub(crate) struct Journal {
  directory: PathBuf,
  scope: LocalAutomationScope,
}

pub(crate) fn invalid() -> io::Error {
  io::Error::new(io::ErrorKind::InvalidData, "invalid automation journal")
}

pub(crate) fn write_new<T: Serialize>(path: &Path, value: &T) -> io::Result<()> {
  let bytes = serde_json::to_vec(value).map_err(|_| invalid())?;
  // Exclusive creation is the claim. Never remove a partial file: a crash or
  // write failure may have happened after creation, so the safe answer is unknown.
  let mut file = OpenOptions::new().write(true).create_new(true).open(path)?;
  file.write_all(&bytes)?;
  file.sync_all()?;
  #[cfg(unix)]
  File::open(path.parent().ok_or_else(invalid)?)?.sync_all()?;
  Ok(())
}

pub(crate) fn read_record<T: for<'a> Deserialize<'a>>(path: &Path) -> io::Result<T> {
  let file = File::open(path)?;
  if file.metadata()?.len() > MAX_INPUT_BYTES as u64 * 2 {
    return Err(invalid());
  }
  serde_json::from_reader(file).map_err(|_| invalid())
}

impl Journal {
  pub(crate) fn new(root: &Path, scope: LocalAutomationScope) -> io::Result<Self> {
    if !scope.valid() { return Err(invalid()); }
    let directory = root.join("local-automations-v1")
      .join(&scope.owner_id).join(&scope.workspace_id).join(&scope.database_id)
      .join(&scope.view_id).join(&scope.row_id);
    Ok(Self { directory, scope })
  }

  fn claim_path(&self, id: &str) -> PathBuf { self.directory.join(format!("{id}.claim")) }
  fn terminal_path(&self, id: &str) -> PathBuf { self.directory.join(format!("{id}.result")) }

  fn existing(&self, id: &str) -> RunRecord {
    let claim: Option<ClaimRecord> = read_record(&self.claim_path(id)).ok()
      .filter(|record: &ClaimRecord| record.definition.valid()
        && record.definition.scope == self.scope && record.definition.run_id == id);
    let status = if claim.is_some() {
      read_record(&self.terminal_path(id)).unwrap_or(RunStatus::Uncertain)
    } else { RunStatus::Uncertain };
    RunRecord {
      run_id: id.to_owned(), status,
      created_at: claim.as_ref().map_or(0, |record| record.created_at), duplicate: true,
      source_rule: claim.and_then(|record| record.definition.source_rule),
    }
  }

  fn existing_for(&self, definition: &LocalAutomationDefinition) -> RunRecord {
    let existing = self.existing(&definition.run_id);
    match read_record::<ClaimRecord>(&self.claim_path(&definition.run_id)) {
      Ok(record) if record.definition == *definition => existing,
      Ok(_) => RunRecord { status: RunStatus::Rejected, source_rule: None, ..existing },
      Err(_) => RunRecord { status: RunStatus::Uncertain, source_rule: None, ..existing },
    }
  }

  pub(crate) fn claim(&self, definition: &LocalAutomationDefinition) -> io::Result<ClaimResult> {
    if !definition.valid() || definition.scope != self.scope { return Err(invalid()); }
    fs::create_dir_all(&self.directory)?;
    // Sync newly created directory entries as well as file contents on Unix.
    #[cfg(unix)]
    for directory in self.directory.ancestors().take(7) {
      File::open(directory)?.sync_all()?;
    }
    let path = self.claim_path(&definition.run_id);
    if path.try_exists()? {
      return Ok(ClaimResult::Existing(self.existing_for(definition)));
    }
    if self.history()?.len() >= MAX_HISTORY {
      return Err(io::Error::other("automation history limit"));
    }
    let created_at = chrono::Utc::now().timestamp();
    let record = ClaimRecord { definition: definition.clone(), created_at };
    match write_new(&path, &record) {
      Ok(()) => Ok(ClaimResult::Claimed(created_at)),
      Err(error) if error.kind() == io::ErrorKind::AlreadyExists =>
        Ok(ClaimResult::Existing(self.existing_for(definition))),
      Err(error) => Err(error),
    }
  }

  pub(crate) fn finish(&self, run_id: &str, status: RunStatus) -> io::Result<()> {
    if !canonical_uuid(run_id) || !self.claim_path(run_id).try_exists()? { return Err(invalid()); }
    write_new(&self.terminal_path(run_id), &status)
  }

  pub(crate) fn history(&self) -> io::Result<Vec<RunRecord>> {
    let entries = match fs::read_dir(&self.directory) {
      Ok(entries) => entries,
      Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
      Err(error) => return Err(error),
    };
    let mut records = Vec::new();
    for entry in entries {
      let entry = entry?;
      let name = entry.file_name();
      let Some(id) = name.to_str().and_then(|name| name.strip_suffix(".claim")) else { continue; };
      if !canonical_uuid(id) { continue; }
      records.push(self.existing(id));
      // Fail closed rather than hide older deduplication claims.
      if records.len() > MAX_HISTORY { return Err(io::Error::other("automation history limit")); }
    }
    records.sort_by(|a, b| b.created_at.cmp(&a.created_at).then_with(|| a.run_id.cmp(&b.run_id)));
    Ok(records)
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::sync::{Arc, Barrier};

  fn id(n: u128) -> String { Uuid::from_u128(n).to_string() }
  fn rule() -> LocalAutomationDefinition {
    LocalAutomationDefinition {
      version: 1, run_id: id(1), enabled: true, trigger: AutomationTrigger::Manual,
      scope: LocalAutomationScope {
        owner_id: "42".to_owned(), workspace_id: id(2), database_id: id(3),
        view_id: id(4), row_id: id(5),
      },
      condition: AutomationCondition::CheckboxEquals { field_id: "check1".into(), checked: true },
      action: AutomationAction::SetCheckbox { field_id: "check2".into(), checked: false },
      additional_conditions: vec![], additional_actions: vec![],
      condition_mode: ConditionMode::All, source_rule: None,
    }
  }
  fn temp() -> PathBuf {
    std::env::temp_dir().join(format!("appflowy-automation-{}", nanoid::nanoid!()))
  }

  #[test]
  fn rejects_disabled_unknown_and_unsafe_scope() {
    let mut value = serde_json::to_value(rule()).unwrap();
    assert!(LocalAutomationDefinition::parse(&value.to_string()).is_some());
    value["trigger"] = serde_json::json!("scheduled");
    assert!(LocalAutomationDefinition::parse(&value.to_string()).is_none());
    value = serde_json::to_value(rule()).unwrap();
    value["action"]["secret"] = serde_json::json!("not allowed");
    assert!(LocalAutomationDefinition::parse(&value.to_string()).is_none());
    value = serde_json::to_value(rule()).unwrap();
    value["enabled"] = serde_json::json!(false);
    assert!(LocalAutomationDefinition::parse(&value.to_string()).is_none());
    value = serde_json::to_value(rule()).unwrap();
    value["scope"]["row_id"] = serde_json::json!("../other");
    assert!(LocalAutomationDefinition::parse(&value.to_string()).is_none());
  }

  #[test]
  fn direct_edit_trigger_matches_only_actual_transition_and_target() {
    let trigger = AutomationTrigger::CheckboxChanged { field_id: "check1".into(), checked: true };
    assert!(trigger.matches_direct_edit("check1", false, true));
    assert!(!trigger.matches_direct_edit("check1", true, true));
    assert!(!trigger.matches_direct_edit("check1", true, false));
    assert!(!trigger.matches_direct_edit("other", false, true));
    assert!(!AutomationTrigger::Manual.matches_direct_edit("check1", false, true));
    let mut definition = rule();
    definition.version = 2;
    definition.trigger = trigger;
    assert!(!definition.valid());
    definition.source_rule = Some(RuleOrigin { rule_id: id(20), revision: 1 });
    assert!(definition.valid());
    assert!(LocalAutomationDefinition::parse(&serde_json::to_string(&definition).unwrap()).is_none());
  }

  #[test]
  fn additional_direct_triggers_match_only_their_own_transitions() {
    let toggled = AutomationTrigger::CheckboxToggled { field_id: "check1".into() };
    assert!(toggled.matches_direct_edit("check1", false, true));
    assert!(toggled.matches_direct_edit("check1", true, false));
    assert!(!toggled.matches_direct_edit("check1", false, false));
    assert!(!toggled.matches_direct_edit("other", false, true));
    assert!(!toggled.matches_text_edit("check1", true));
    let text = AutomationTrigger::TextChanged { field_id: "text1".into() };
    assert!(text.matches_text_edit("text1", true));
    assert!(!text.matches_text_edit("text1", false));
    assert!(!text.matches_text_edit("other", true));
    assert!(!text.matches_direct_edit("text1", false, true));
    let mut definition = rule();
    definition.version = 2;
    definition.trigger = text;
    definition.source_rule = Some(RuleOrigin { rule_id: id(20), revision: 1 });
    assert!(definition.valid());
    assert!(LocalAutomationDefinition::parse(&serde_json::to_string(&definition).unwrap()).is_none());
  }

  #[test]
  fn text_operations_are_explicit_bounded_and_v2_only() {
    let mut definition = rule();
    definition.condition = AutomationCondition::TextIsEmpty { field_id: "text1".into(), empty: true };
    definition.action = AutomationAction::SetText { field_id: "text2".into(), text: "سلام".into() };
    assert!(!definition.valid());
    definition.version = 2;
    assert!(LocalAutomationDefinition::parse(&serde_json::to_string(&definition).unwrap()).is_some());
    definition.additional_actions = vec![AutomationAction::SetCheckbox { field_id: "text2".into(), checked: true }];
    assert!(!definition.valid());
    definition.additional_actions.clear();
    definition.action = AutomationAction::SetText { field_id: "text2".into(), text: "x".repeat(257) };
    assert!(!definition.valid());
    definition.action = AutomationAction::SetText { field_id: "text2".into(), text: String::new() };
    assert!(definition.valid());
  }

  #[test]
  fn decimal_comparison_is_exact_and_literals_are_bounded() {
    let a = automation_decimal("0.100").unwrap();
    let b = automation_decimal("0.1").unwrap();
    assert!(NumberComparison::Equal.matches(a, b));
    assert!(NumberComparison::Greater.matches(automation_decimal("0.100000000000001").unwrap(), b));
    assert!(NumberComparison::Less.matches(automation_decimal("-2").unwrap(), b));
    for bad in ["", "NaN", "1e2", "1,000", ".5", "1.", "1234567890123456789", " 1", "--1"] {
      assert!(automation_decimal(bad).is_none(), "{bad}");
    }
    let mut definition = rule();
    definition.version = 2;
    definition.condition = AutomationCondition::NumberCompare {
      field_id: "number".into(), comparison: NumberComparison::Greater, value: "1.5".into(),
    };
    definition.action = AutomationAction::SetNumber { field_id: "target".into(), value: "2.5".into() };
    assert!(definition.valid());
    definition.version = 1;
    assert!(!definition.valid());
  }

  #[test]
  fn condition_and_noop_are_distinct() {
    assert_eq!(checkbox_decision(false, true, false, true), Some(RunStatus::ConditionNotMet));
    assert_eq!(checkbox_decision(true, true, true, true), Some(RunStatus::NoChange));
    assert_eq!(checkbox_decision(true, true, false, true), None);
  }

  #[test]
  fn duplicate_claim_survives_reopen_and_never_retries_uncertain() {
    let root = temp();
    let definition = rule();
    let journal = Journal::new(&root, definition.scope.clone()).unwrap();
    assert!(matches!(journal.claim(&definition).unwrap(), ClaimResult::Claimed(_)));
    let reopened = Journal::new(&root, definition.scope.clone()).unwrap();
    assert!(matches!(reopened.claim(&definition).unwrap(),
      ClaimResult::Existing(RunRecord { status: RunStatus::Uncertain, .. })));
    journal.finish(&definition.run_id, RunStatus::Accepted).unwrap();
    assert!(matches!(reopened.claim(&definition).unwrap(),
      ClaimResult::Existing(RunRecord { status: RunStatus::Accepted, .. })));
    assert_eq!(reopened.history().unwrap().len(), 1);
    fs::remove_dir_all(root).unwrap();
  }

  #[test]
  fn same_run_id_with_different_plan_is_rejected() {
    let root = temp();
    let definition = rule();
    let journal = Journal::new(&root, definition.scope.clone()).unwrap();
    assert!(matches!(journal.claim(&definition).unwrap(), ClaimResult::Claimed(_)));
    journal.finish(&definition.run_id, RunStatus::Accepted).unwrap();
    let mut changed = definition.clone();
    changed.action = AutomationAction::SetCheckbox { field_id: "different".into(), checked: true };
    assert!(matches!(journal.claim(&changed).unwrap(),
      ClaimResult::Existing(RunRecord { status: RunStatus::Rejected, .. })));
    fs::remove_dir_all(root).unwrap();
  }

  #[test]
  fn v2_supports_multiple_steps_and_rejects_duplicate_targets() {
    let mut definition = rule();
    definition.additional_actions.push(AutomationAction::SetCheckbox { field_id: "check3".into(), checked: true });
    assert!(!definition.valid());
    definition.version = 2;
    assert!(definition.valid());
    definition.additional_actions.push(definition.action.clone());
    assert!(!definition.valid());
    definition.additional_actions.pop();
    definition.source_rule = Some(RuleOrigin { rule_id: id(20), revision: 1 });
    assert!(definition.valid());
    assert!(LocalAutomationDefinition::parse(&serde_json::to_string(&definition).unwrap()).is_none());
  }

  #[test]
  fn unconditional_requires_explicit_v2_and_cannot_mix_conditions() {
    let mut definition = rule();
    definition.condition = AutomationCondition::Always;
    assert!(!definition.valid());
    definition.version = 2;
    assert!(LocalAutomationDefinition::parse(&serde_json::to_string(&definition).unwrap()).is_some());
    definition.condition_mode = ConditionMode::Any;
    assert!(!definition.valid());
    definition.condition_mode = ConditionMode::All;
    definition.additional_conditions.push(AutomationCondition::Always);
    assert!(!definition.valid());
    definition.additional_conditions = vec![AutomationCondition::CheckboxEquals {
      field_id: "check1".into(), checked: true,
    }];
    assert!(!definition.valid());
    definition.condition = definition.additional_conditions[0].clone();
    definition.additional_conditions = vec![AutomationCondition::Always];
    assert!(!definition.valid());
  }

  #[test]
  fn concurrent_claim_has_exactly_one_winner() {
    let root = temp();
    let definition = rule();
    let journal = Journal::new(&root, definition.scope.clone()).unwrap();
    let barrier = Arc::new(Barrier::new(2));
    let handles: Vec<_> = (0..2).map(|_| {
      let journal = journal.clone();
      let definition = definition.clone();
      let barrier = barrier.clone();
      std::thread::spawn(move || {
        barrier.wait();
        matches!(journal.claim(&definition).unwrap(), ClaimResult::Claimed(_))
      })
    }).collect();
    assert_eq!(handles.into_iter().map(|handle| handle.join().unwrap() as usize).sum::<usize>(), 1);
    fs::remove_dir_all(root).unwrap();
  }

  #[test]
  fn malformed_claim_is_not_replayed_and_other_scope_is_isolated() {
    let root = temp();
    let definition = rule();
    let journal = Journal::new(&root, definition.scope.clone()).unwrap();
    fs::create_dir_all(&journal.directory).unwrap();
    fs::write(journal.claim_path(&definition.run_id), b"{").unwrap();
    assert!(matches!(journal.claim(&definition).unwrap(),
      ClaimResult::Existing(RunRecord { status: RunStatus::Uncertain, .. })));
    let mut scope = definition.scope.clone();
    scope.row_id = id(6);
    let other = Journal::new(&root, scope).unwrap();
    assert!(other.history().unwrap().is_empty());
    assert!(other.claim(&definition).is_err());
    fs::remove_dir_all(root).unwrap();
  }
}
