use flowy_derive::ProtoBuf;
use crate::automation::RunRecord;

/// JSON is parsed by the native, versioned, deny-unknown-fields schema.
/// No URL, secret, executable expression or external action is accepted.
#[derive(ProtoBuf, Default)]
pub struct RunLocalAutomationPB {
  #[pb(index = 1)]
  pub definition_json: String,
}

#[derive(ProtoBuf, Default)]
pub struct ListLocalAutomationRunsPB {
  #[pb(index = 1)]
  pub scope_json: String,
}

#[derive(ProtoBuf, Default)]
pub struct LocalAutomationRunPB {
  #[pb(index = 1)]
  pub run_id: String,
  #[pb(index = 2)]
  pub status: String,
  #[pb(index = 3)]
  pub created_at: i64,
  #[pb(index = 4)]
  pub duplicate: bool,
  #[pb(index = 5)]
  pub source_rule_id: String,
  #[pb(index = 6)]
  pub source_rule_revision: u32,
}

impl From<RunRecord> for LocalAutomationRunPB {
  fn from(record: RunRecord) -> Self {
    Self {
      run_id: record.run_id,
      status: record.status.as_str().to_owned(),
      created_at: record.created_at,
      duplicate: record.duplicate,
      source_rule_id: record.source_rule.as_ref().map(|origin| origin.rule_id.clone()).unwrap_or_default(),
      source_rule_revision: record.source_rule.map(|origin| origin.revision).unwrap_or_default(),
    }
  }
}

#[derive(ProtoBuf, Default)]
pub struct RepeatedLocalAutomationRunPB {
  #[pb(index = 1)]
  pub items: Vec<LocalAutomationRunPB>,
}

#[derive(ProtoBuf, Default)]
pub struct SaveLocalAutomationRulePB {
  #[pb(index = 1)]
  pub rule_json: String,
}

#[derive(ProtoBuf, Default)]
pub struct LocalAutomationRulePB {
  #[pb(index = 1)]
  pub rule_json: String,
}

#[derive(ProtoBuf, Default)]
pub struct LocalAutomationRulesPB {
  #[pb(index = 1)]
  pub rules_json: String,
}

#[derive(ProtoBuf, Default)]
pub struct RunSavedLocalAutomationPB {
  #[pb(index = 1)]
  pub request_json: String,
}
