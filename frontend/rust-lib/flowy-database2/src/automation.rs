//! Local, explicitly invoked, one-shot database automations.
//! No scheduler, remote execution, or external credentials are supported here.
//! A claim is written before the mutation. An unfinished claim is never retried.
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use uuid::Uuid;

const VERSION: u8 = 1;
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

fn canonical_uuid(value: &str) -> bool {
  Uuid::parse_str(value).is_ok_and(|id| !id.is_nil() && id.to_string() == value)
}

fn field_id_valid(value: &str) -> bool {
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
#[serde(rename_all = "snake_case")]
pub enum AutomationTrigger {
  Manual,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum AutomationCondition {
  CheckboxEquals { field_id: String, checked: bool },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum AutomationAction {
  SetCheckbox { field_id: String, checked: bool },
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
}

impl LocalAutomationDefinition {
  pub(crate) fn parse(input: &str) -> Option<Self> {
    if input.len() > MAX_INPUT_BYTES { return None; }
    let definition: Self = serde_json::from_str(input).ok()?;
    definition.valid().then_some(definition)
  }

  pub fn valid(&self) -> bool {
    let AutomationCondition::CheckboxEquals { field_id: condition_id, .. } = &self.condition;
    let AutomationAction::SetCheckbox { field_id: action_id, .. } = &self.action;
    self.version == VERSION && self.enabled && canonical_uuid(&self.run_id)
      && self.scope.valid() && field_id_valid(condition_id) && field_id_valid(action_id)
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
}

impl RunRecord {
  pub(crate) fn new(run_id: String, status: RunStatus, created_at: i64) -> Self {
    Self { run_id, status, created_at, duplicate: false }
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

fn invalid() -> io::Error {
  io::Error::new(io::ErrorKind::InvalidData, "invalid automation journal")
}

fn write_new<T: Serialize>(path: &Path, value: &T) -> io::Result<()> {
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

fn read_record<T: for<'a> Deserialize<'a>>(path: &Path) -> io::Result<T> {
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
      created_at: claim.map_or(0, |record| record.created_at), duplicate: true,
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
      return Ok(ClaimResult::Existing(self.existing(&definition.run_id)));
    }
    if self.history()?.len() >= MAX_HISTORY {
      return Err(io::Error::other("automation history limit"));
    }
    let created_at = chrono::Utc::now().timestamp();
    let record = ClaimRecord { definition: definition.clone(), created_at };
    match write_new(&path, &record) {
      Ok(()) => Ok(ClaimResult::Claimed(created_at)),
      Err(error) if error.kind() == io::ErrorKind::AlreadyExists =>
        Ok(ClaimResult::Existing(self.existing(&definition.run_id))),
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
