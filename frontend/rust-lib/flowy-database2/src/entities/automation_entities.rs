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
}

impl From<RunRecord> for LocalAutomationRunPB {
  fn from(record: RunRecord) -> Self {
    Self {
      run_id: record.run_id,
      status: record.status.as_str().to_owned(),
      created_at: record.created_at,
      duplicate: record.duplicate,
    }
  }
}

#[derive(ProtoBuf, Default)]
pub struct RepeatedLocalAutomationRunPB {
  #[pb(index = 1)]
  pub items: Vec<LocalAutomationRunPB>,
}
