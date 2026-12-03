use crate::database::database_editor::DatabaseEditorTest;
use bytes::Bytes;
use event_integration_test::event_builder::EventBuilder;
use flowy_database2::entities::*;
use flowy_database2::event_map::DatabaseEvent;
use serde_json::{Value, json};
use uuid::Uuid;

async fn scope(test: &DatabaseEditorTest) -> Value {
  let profile = test.sdk.get_user_profile().await.unwrap();
  let workspace = test.sdk.folder_read_current_workspace().await;
  let database_id = test.sdk.database_manager
    .get_database_id_with_view_id(&test.view_id).await.unwrap();
  json!({
    "owner_id": profile.id.to_string(),
    "workspace_id": workspace.id,
    "database_id": database_id,
    "view_id": test.view_id,
    "row_id": test.rows[0].id.to_string(),
  })
}

fn row_id(scope: &Value) -> &str { scope["row_id"].as_str().unwrap() }

async fn edit(test: &DatabaseEditorTest, scope: &Value, id: &str, checked: bool) {
  assert!(test.sdk.update_cell(CellChangesetPB {
    view_id: test.view_id.clone(), row_id: row_id(scope).to_owned(), field_id: id.to_owned(),
    cell_changeset: if checked { "Yes".into() } else { "No".into() },
  }).await.is_none());
}

async fn checked(test: &DatabaseEditorTest, scope: &Value, id: &str) -> bool {
  let cell = test.sdk.get_cell(&test.view_id, row_id(scope), id).await;
  CheckboxCellDataPB::try_from(Bytes::from(cell.data)).unwrap_or_default().is_checked
}

async fn run(test: &DatabaseEditorTest, plan: &Value) -> flowy_error::FlowyResult<LocalAutomationRunPB> {
  EventBuilder::new(test.sdk.clone()).event(DatabaseEvent::RunLocalAutomation)
    .payload(RunLocalAutomationPB { definition_json: plan.to_string() })
    .async_send().await.parse()
}

async fn save(test: &DatabaseEditorTest, rule: &Value) -> flowy_error::FlowyResult<Value> {
  let response = EventBuilder::new(test.sdk.clone()).event(DatabaseEvent::SaveLocalAutomationRule)
    .payload(SaveLocalAutomationRulePB { rule_json: rule.to_string() })
    .async_send().await.parse::<LocalAutomationRulePB>()?;
  Ok(serde_json::from_str(&response.rule_json).unwrap())
}

async fn history(test: &DatabaseEditorTest, scope: &Value) -> Vec<LocalAutomationRunPB> {
  EventBuilder::new(test.sdk.clone()).event(DatabaseEvent::ListLocalAutomationRuns)
    .payload(ListLocalAutomationRunsPB { scope_json: scope.to_string() })
    .async_send().await.parse_or_panic::<RepeatedLocalAutomationRunPB>().items
}

fn condition(id: &str, checked: bool) -> Value {
  json!({"kind":"checkbox_equals","field_id":id,"checked":checked})
}
fn action(id: &str, checked: bool) -> Value {
  json!({"kind":"set_checkbox","field_id":id,"checked":checked})
}
fn manual(scope: &Value, condition: Value, action: Value) -> Value {
  json!({"version":2,"run_id":Uuid::new_v4().to_string(),"scope":scope,
    "enabled":true,"trigger":"manual","condition_mode":"all",
    "condition":condition,"action":action})
}

#[tokio::test]
async fn automation_manual_plan_updates_multiple_fields_and_rejects_replay() {
  let test = DatabaseEditorTest::new_grid().await;
  let scope = scope(&test).await;
  let a = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  let b = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  let c = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  edit(&test, &scope, &a, true).await;
  edit(&test, &scope, &b, false).await;
  edit(&test, &scope, &c, false).await;

  let mut plan = manual(&scope, condition(&a, true), action(&b, true));
  plan["additional_conditions"] = json!([condition(&b, false)]);
  plan["additional_actions"] = json!([action(&c, true)]);
  let result = run(&test, &plan).await.unwrap();
  assert_eq!(result.status, "accepted");
  assert!(!result.duplicate);
  assert!(checked(&test, &scope, &b).await);
  assert!(checked(&test, &scope, &c).await);

  // The same run ID cannot rewrite a subsequently edited cell.
  edit(&test, &scope, &b, false).await;
  let duplicate = run(&test, &plan).await.unwrap();
  assert!(duplicate.duplicate);
  assert_eq!(duplicate.status, "accepted");
  assert!(!checked(&test, &scope, &b).await);
  let mut changed_plan = plan.clone();
  changed_plan["action"] = action(&b, false);
  let conflict = run(&test, &changed_plan).await.unwrap();
  assert_eq!(conflict.status, "rejected");
  assert!(conflict.duplicate);
  assert_eq!(history(&test, &scope).await.len(), 1);

  // Invalid target in the plan prevents all writes.
  let mut invalid = manual(&scope, condition(&a, true), action(&b, true));
  invalid["additional_actions"] = json!([action("missing-field", true)]);
  assert_eq!(run(&test, &invalid).await.unwrap().status, "rejected");
  assert!(!checked(&test, &scope, &b).await);

  // OR evaluates a single pre-write snapshot.
  let mut any = manual(&scope, condition(&a, false), action(&b, true));
  any["condition_mode"] = json!("any");
  any["additional_conditions"] = json!([condition(&b, false)]);
  assert_eq!(run(&test, &any).await.unwrap().status, "accepted");
  assert!(checked(&test, &scope, &b).await);
}

#[tokio::test]
async fn automation_direct_edit_requires_enabled_rule_and_actual_transition() {
  let test = DatabaseEditorTest::new_grid().await;
  let scope = scope(&test).await;
  let trigger = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  let target = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  edit(&test, &scope, &trigger, false).await;
  edit(&test, &scope, &target, false).await;

  let draft = json!({
    "schema_version":1,"rule_id":Uuid::new_v4().to_string(),"revision":0,
    "scope":scope,"name":"Direct edit","enabled":false,
    "trigger":{"checkbox_changed":{"field_id":trigger,"checked":true}},
    "condition_mode":"all","conditions":[condition(&trigger,true)],
    "actions":[action(&target,true)]
  });
  let saved = save(&test, &draft).await.unwrap();
  assert_eq!(saved["revision"], 1);
  edit(&test, &scope, &trigger, true).await;
  assert!(!checked(&test, &scope, &target).await);
  assert!(history(&test, &scope).await.is_empty());

  edit(&test, &scope, &trigger, false).await;
  let mut enabled = saved.clone();
  enabled["enabled"] = json!(true);
  let mut enabled = save(&test, &enabled).await.unwrap();
  assert_eq!(enabled["revision"], 2);

  // Automatic rules cannot be forged into a manual execution.
  let request = json!({"scope":scope,"rule_id":enabled["rule_id"],
    "revision":enabled["revision"],"run_id":Uuid::new_v4().to_string()});
  let manual = EventBuilder::new(test.sdk.clone()).event(DatabaseEvent::RunSavedLocalAutomation)
    .payload(RunSavedLocalAutomationPB { request_json: request.to_string() })
    .async_send().await.parse::<LocalAutomationRunPB>();
  assert!(manual.is_err());

  edit(&test, &scope, &trigger, true).await;
  assert!(checked(&test, &scope, &target).await);
  let runs = history(&test, &scope).await;
  assert_eq!(runs.len(), 1);
  assert_eq!(runs[0].status, "accepted");
  assert_eq!(runs[0].source_rule_id, enabled["rule_id"].as_str().unwrap());
  assert_eq!(runs[0].source_rule_revision, 2);

  edit(&test, &scope, &target, false).await;
  edit(&test, &scope, &trigger, true).await; // same value, no trigger
  assert!(!checked(&test, &scope, &target).await);
  assert_eq!(history(&test, &scope).await.len(), 1);

  enabled["enabled"] = json!(false);
  let disabled = save(&test, &enabled).await.unwrap();
  assert_eq!(disabled["revision"], 3);
  assert!(save(&test, &saved).await.is_err()); // stale CAS
  edit(&test, &scope, &trigger, false).await;
  edit(&test, &scope, &trigger, true).await;
  assert!(!checked(&test, &scope, &target).await);
  assert_eq!(history(&test, &scope).await.len(), 1);
}

#[tokio::test]
async fn automation_rejects_wrong_owner_and_locked_view() {
  let test = DatabaseEditorTest::new_grid().await;
  let scope = scope(&test).await;
  let field = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  edit(&test, &scope, &field, false).await;
  let mut plan = manual(&scope, condition(&field, false), action(&field, true));
  let original = plan.clone();
  plan["scope"]["owner_id"] = json!(if scope["owner_id"] == "1" { "2" } else { "1" });
  assert!(run(&test, &plan).await.is_err());
  assert!(!checked(&test, &scope, &field).await);
  test.sdk.folder_manager.lock_view(&test.view_id).await.unwrap();
  assert!(run(&test, &original).await.is_err());
  test.sdk.folder_manager.unlock_view(&test.view_id).await.unwrap();
  assert!(!checked(&test, &scope, &field).await);
  assert!(history(&test, &scope).await.is_empty());
}

#[tokio::test]
async fn automation_unconditional_manual_and_direct_edit_use_real_cells() {
  let test = DatabaseEditorTest::new_grid().await;
  let scope = scope(&test).await;
  let trigger = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  let target = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  edit(&test, &scope, &trigger, false).await;
  edit(&test, &scope, &target, false).await;
  let mut plan = manual(&scope, json!({"kind":"always"}), action(&target, true));
  plan["condition_mode"] = json!("any");
  assert!(run(&test, &plan).await.is_err());
  assert!(!checked(&test, &scope, &target).await);
  plan["condition_mode"] = json!("all");
  assert_eq!(run(&test, &plan).await.unwrap().status, "accepted");
  assert!(checked(&test, &scope, &target).await);
  edit(&test, &scope, &target, false).await;
  let draft = json!({
    "schema_version":1,"rule_id":Uuid::new_v4().to_string(),"revision":0,
    "scope":scope,"name":"Unconditional edit","enabled":false,
    "trigger":{"checkbox_changed":{"field_id":trigger,"checked":true}},
    "condition_mode":"all","conditions":[{"kind":"always"}],
    "actions":[action(&target,true)]
  });
  let mut enabled = save(&test, &draft).await.unwrap();
  enabled["enabled"] = json!(true);
  let mut enabled = save(&test, &enabled).await.unwrap();
  edit(&test, &scope, &trigger, true).await;
  assert!(checked(&test, &scope, &target).await);
  assert_eq!(history(&test, &scope).await.len(), 2);
  enabled["enabled"] = json!(false);
  save(&test, &enabled).await.unwrap();
  edit(&test, &scope, &target, false).await;
  edit(&test, &scope, &trigger, false).await;
  edit(&test, &scope, &trigger, true).await;
  assert!(!checked(&test, &scope, &target).await);
  assert_eq!(history(&test, &scope).await.len(), 2);
}

async fn edit_text(test: &DatabaseEditorTest, scope: &Value, id: &str, text: &str) {
  assert!(test.sdk.update_cell(CellChangesetPB {
    view_id: test.view_id.clone(), row_id: row_id(scope).to_owned(), field_id: id.to_owned(),
    cell_changeset: text.to_owned(),
  }).await.is_none());
}

#[tokio::test]
async fn automation_text_and_checkbox_toggle_triggers_use_direct_edit_only() {
  let test = DatabaseEditorTest::new_grid().await;
  let scope = scope(&test).await;
  let text = test.sdk.create_field(&test.view_id, FieldType::RichText).await.id;
  let checkbox = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  let target = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  edit_text(&test, &scope, &text, "").await;
  edit(&test, &scope, &checkbox, false).await;
  edit(&test, &scope, &target, false).await;
  let mut draft = json!({
    "schema_version":1,"rule_id":Uuid::new_v4().to_string(),"revision":0,
    "scope":scope,"name":"Text edit","enabled":false,
    "trigger":{"text_changed":{"field_id":text}},
    "condition_mode":"all","conditions":[{"kind":"always"}],
    "actions":[action(&target,true)]
  });
  // A text trigger cannot be enabled on a checkbox.
  draft["trigger"]["text_changed"]["field_id"] = json!(checkbox);
  let mut wrong = save(&test, &draft).await.unwrap();
  wrong["enabled"] = json!(true);
  assert!(save(&test, &wrong).await.is_err());
  draft["rule_id"] = json!(Uuid::new_v4().to_string());
  draft["trigger"]["text_changed"]["field_id"] = json!(text);
  let mut enabled = save(&test, &draft).await.unwrap();
  enabled["enabled"] = json!(true);
  let mut enabled = save(&test, &enabled).await.unwrap();
  edit_text(&test, &scope, &text, "متن آزمایشی").await;
  assert!(checked(&test, &scope, &target).await);
  edit(&test, &scope, &target, false).await;
  edit_text(&test, &scope, &text, "متن آزمایشی").await;
  assert!(!checked(&test, &scope, &target).await);
  assert_eq!(history(&test, &scope).await.len(), 1);
  edit_text(&test, &scope, &text, "").await;
  assert!(checked(&test, &scope, &target).await);
  assert_eq!(history(&test, &scope).await.len(), 2);
  enabled["enabled"] = json!(false);
  save(&test, &enabled).await.unwrap();
  edit(&test, &scope, &target, false).await;
  edit_text(&test, &scope, &text, "بعد از توقف").await;
  assert!(!checked(&test, &scope, &target).await);
  assert_eq!(history(&test, &scope).await.len(), 2);

  draft["rule_id"] = json!(Uuid::new_v4().to_string());
  draft["name"] = json!("Either direction");
  draft["trigger"] = json!({"checkbox_toggled":{"field_id":checkbox}});
  let mut toggle = save(&test, &draft).await.unwrap();
  toggle["enabled"] = json!(true);
  save(&test, &toggle).await.unwrap();
  edit(&test, &scope, &checkbox, true).await;
  assert!(checked(&test, &scope, &target).await);
  edit(&test, &scope, &target, false).await;
  edit(&test, &scope, &checkbox, true).await;
  assert!(!checked(&test, &scope, &target).await);
  edit(&test, &scope, &checkbox, false).await;
  assert!(checked(&test, &scope, &target).await);
  assert_eq!(history(&test, &scope).await.len(), 4);
}

async fn text_value(test: &DatabaseEditorTest, scope: &Value, id: &str) -> String {
  let cell = test.sdk.get_cell(&test.view_id, row_id(scope), id).await;
  String::from_utf8(cell.data.to_vec()).unwrap()
}

#[tokio::test]
async fn automation_text_conditions_and_actions_are_preflighted_and_not_replayed() {
  let test = DatabaseEditorTest::new_grid().await;
  let scope = scope(&test).await;
  let text = test.sdk.create_field(&test.view_id, FieldType::RichText).await.id;
  let target = test.sdk.create_field(&test.view_id, FieldType::RichText).await.id;
  let checkbox = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  edit_text(&test, &scope, &text, "").await;
  edit_text(&test, &scope, &target, "old").await;
  edit(&test, &scope, &checkbox, false).await;
  let cond = json!({"kind":"text_is_empty","field_id":text,"empty":true});
  let act = json!({"kind":"set_text","field_id":target,"text":"آماده"});
  let mut plan = manual(&scope, cond.clone(), act.clone());
  plan["additional_actions"] = json!([action(&checkbox,true)]);
  assert_eq!(run(&test, &plan).await.unwrap().status, "accepted");
  assert_eq!(text_value(&test, &scope, &target).await, "آماده");
  assert!(checked(&test, &scope, &checkbox).await);
  edit_text(&test, &scope, &target, "changed later").await;
  assert!(run(&test, &plan).await.unwrap().duplicate);
  assert_eq!(text_value(&test, &scope, &target).await, "changed later");
  let mut invalid = manual(&scope, cond.clone(), act.clone());
  invalid["additional_actions"] = json!([{"kind":"set_text","field_id":checkbox,"text":"wrong type"}]);
  assert_eq!(run(&test, &invalid).await.unwrap().status, "rejected");
  assert_eq!(text_value(&test, &scope, &target).await, "changed later");
  edit_text(&test, &scope, &text, "not empty").await;
  let skipped = manual(&scope, cond.clone(), act);
  assert_eq!(run(&test, &skipped).await.unwrap().status, "condition_not_met");
  let clear = manual(&scope, json!({"kind":"text_is_empty","field_id":text,"empty":false}),
    json!({"kind":"set_text","field_id":target,"text":""}));
  assert_eq!(run(&test, &clear).await.unwrap().status, "accepted");
  assert_eq!(text_value(&test, &scope, &target).await, "");
  let mut noop = clear;
  noop["run_id"] = json!(Uuid::new_v4().to_string());
  assert_eq!(run(&test, &noop).await.unwrap().status, "no_change");
}

#[tokio::test]
async fn automation_number_comparison_and_exact_set() {
  let test = DatabaseEditorTest::new_grid().await;
  let scope = scope(&test).await;
  let number = test.sdk.create_field(&test.view_id, FieldType::Number).await.id;
  let target = test.sdk.create_field(&test.view_id, FieldType::Number).await.id;
  let checkbox = test.sdk.create_field(&test.view_id, FieldType::Checkbox).await.id;
  edit_text(&test, &scope, &number, "12.5").await;
  edit_text(&test, &scope, &target, "1").await;
  edit(&test, &scope, &checkbox, false).await;
  let cond = json!({"kind":"number_compare","field_id":number,"comparison":"greater","value":"10"});
  let act = json!({"kind":"set_number","field_id":target,"value":"25"});
  let mut plan = manual(&scope, cond.clone(), act.clone());
  plan["additional_actions"] = json!([action(&checkbox,true)]);
  assert_eq!(run(&test, &plan).await.unwrap().status, "accepted");
  assert!(checked(&test, &scope, &checkbox).await);
  assert_eq!(text_value(&test, &scope, &target).await.parse::<rust_decimal::Decimal>().unwrap(), rust_decimal::Decimal::from(25));
  edit_text(&test, &scope, &target, "3").await;
  assert!(run(&test, &plan).await.unwrap().duplicate);
  assert_eq!(text_value(&test, &scope, &target).await.parse::<rust_decimal::Decimal>().unwrap(), rust_decimal::Decimal::from(3));
  let mut invalid = manual(&scope, cond.clone(), act);
  invalid["additional_actions"] = json!([{"kind":"set_number","field_id":checkbox,"value":"2"}]);
  assert_eq!(run(&test, &invalid).await.unwrap().status, "rejected");
  assert_eq!(text_value(&test, &scope, &target).await.parse::<rust_decimal::Decimal>().unwrap(), rust_decimal::Decimal::from(3));
  edit_text(&test, &scope, &number, "2").await;
  let skip = manual(&scope, cond, action(&checkbox,false));
  assert_eq!(run(&test, &skip).await.unwrap().status, "condition_not_met");
  assert!(checked(&test, &scope, &checkbox).await);
}
