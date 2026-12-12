use crate::DatabaseUser;
use crate::entities::*;
use crate::notification::{DatabaseNotification, database_notification_builder};
use crate::services::calculations::Calculation;
use crate::services::cell::{CellCache, apply_cell_changeset, get_cell_protobuf, stringify_cell};
use crate::services::database::database_observe::*;
use crate::services::database::related_row_scope::scoped_related_row_ids;
use crate::services::database::util::database_view_setting_pb_from_view;
use crate::services::database_view::{
  DatabaseViewChanged, DatabaseViewEditor, DatabaseViewOperation, DatabaseViews, EditorByViewId,
};
use crate::services::field::checklist_filter::ChecklistCellChangeset;
use crate::services::field::type_option_transform::transform_type_option;
use crate::services::field::{
  SelectOptionCellChangeset, StringCellData, TypeOptionCellDataHandler, TypeOptionCellExt,
  default_type_option_data_from_type, select_type_option_from_field, type_option_data_from_pb,
};
use crate::services::field_settings::{FieldSettings, default_field_settings_by_layout_map};
use crate::services::filter::{Filter, FilterChangeset};
use crate::services::group::{GroupChangeset, GroupSetting, default_group_setting};
use crate::services::share::csv::{CSVExport, CSVFormat};
use crate::services::sort::Sort;
use crate::utils::cache::AnyTypeCache;
use arc_swap::ArcSwapOption;
use async_trait::async_trait;
use collab::core::collab_plugin::CollabPluginType;
use collab::lock::RwLock;
use collab::preclude::{Any, Map, MapExt, MapRef, YrsValue};
use collab_database::database::Database;
use collab_database::entity::DatabaseView;
use collab_database::fields::media_type_option::MediaCellData;
use collab_database::fields::relation_type_option::RelationTypeOption;
use collab_database::fields::select_type_option::SelectOptionIds;
use collab_database::fields::{Field, TypeOptionData};
use collab_database::rows::{Cell, Cells, DatabaseRow, Row, RowCell, RowDetail, RowId, RowUpdate};
use collab_database::template::timestamp_parse::TimestampCellData;
use collab_database::template::number_parse::NumberCellData;
use collab_database::views::{
  DatabaseLayout, FilterMap, LayoutSetting, OrderObjectPosition, RowOrder,
};
use collab_entity::CollabType;
use collab_entity::define::DATABASE;
use collab_integrate::collab_builder::{AppFlowyCollabBuilder, CollabBuilderConfig};
use flowy_error::{ErrorCode, FlowyError, FlowyResult, internal_error};
use flowy_notification::DebounceNotificationSender;
use futures::future::join_all;
use futures::{StreamExt, pin_mut};
use lib_infra::box_any::BoxAny;
use lib_infra::priority_task::TaskDispatcher;
use lib_infra::util::timestamp;
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::hash::{Hash, Hasher};
use std::str::FromStr;
use std::sync::{Arc, Weak};
use std::time::Duration;
use tokio::select;
use tokio::sync::RwLock as TokioRwLock;
use tokio::sync::oneshot::Sender;
use tokio::sync::{Mutex, broadcast, oneshot};
use tokio::task::yield_now;
use tokio_util::sync::CancellationToken;
use tracing::{debug, error, event, info, instrument, trace, warn};
use uuid::Uuid;

type OpenDatabaseResult = oneshot::Sender<FlowyResult<DatabasePB>>;

const MAX_BULK_CELL_UPDATE_ROWS: usize = 1_000;

// Serialize initialization so that an unsuccessful plugin attachment is never
// cached as successful, and a cached weak reference belongs to this instance.
async fn ensure_row_initialized<T, F>(
  gate: &Mutex<()>,
  cache: &moka::future::Cache<String, Weak<T>>,
  row_id: &str,
  row: &Arc<T>,
  initialize: F,
) -> FlowyResult<()>
where
  T: Send + Sync + 'static,
  F: FnOnce() -> FlowyResult<bool>,
{
  let _guard = gate.lock().await;
  if cache
    .get(row_id)
    .await
    .and_then(|cached| cached.upgrade())
    .is_some_and(|cached| Arc::ptr_eq(&cached, row))
  {
    return Ok(());
  }
  if initialize()? {
    cache.insert(row_id.to_owned(), Arc::downgrade(row)).await;
  }
  Ok(())
}

#[derive(Clone, Copy, Debug, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum BulkSelectMode {
  Replace,
  Add,
  Remove,
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
struct BulkSelectInput {
  mode: BulkSelectMode,
  ids: Vec<String>,
}

fn bulk_select_changeset(
  input: &str,
  single: bool,
  known_ids: &HashSet<String>,
  existing_ids: Vec<String>,
) -> FlowyResult<SelectOptionCellChangeset> {
  let input: BulkSelectInput = serde_json::from_str(input).map_err(|_| {
    FlowyError::from(ErrorCode::InvalidParams).with_context("Invalid bulk select changeset")
  })?;
  let unique: HashSet<_> = input.ids.iter().collect();
  if unique.len() != input.ids.len()
    || input.ids.iter().any(|id| id.is_empty() || !known_ids.contains(id))
    || (single && (input.mode != BulkSelectMode::Replace || input.ids.len() > 1))
    || (input.mode != BulkSelectMode::Replace && input.ids.is_empty())
  {
    return Err(FlowyError::from(ErrorCode::InvalidParams)
      .with_context("Invalid bulk select operation or option IDs"));
  }
  Ok(match input.mode {
    BulkSelectMode::Replace => SelectOptionCellChangeset {
      insert_option_ids: input.ids,
      delete_option_ids: existing_ids,
    },
    BulkSelectMode::Add => SelectOptionCellChangeset::from_insert_options(input.ids),
    BulkSelectMode::Remove => SelectOptionCellChangeset::from_delete_options(input.ids),
  })
}

fn decode_bulk_cell_changeset(
  field: &Field,
  cell: Option<&Cell>,
  input: &str,
) -> FlowyResult<BoxAny> {
  let field_type = FieldType::from(field.field_type);
  if field_type.is_select_option() {
    let type_option = select_type_option_from_field(field)?;
    let known_ids = type_option.options().iter().map(|option| option.id.clone()).collect();
    let existing_ids = cell
      .map(SelectOptionIds::from)
      .unwrap_or_default()
      .into_inner();
    let changeset = bulk_select_changeset(
      input, field_type == FieldType::SingleSelect, &known_ids, existing_ids,
    )?;
    Ok(BoxAny::new(changeset))
  } else {
    Ok(BoxAny::new(input.to_owned()))
  }
}

/// Older native clients keep a legacy `From<i64> -> RichText` conversion for
/// best-effort reads. Never use that conversion to authorize a write: a newer
/// web or Collab field may have a different stored cell representation.
fn ensure_supported_field_type(field: &Field) -> FlowyResult<()> {
  if FieldType::is_supported_wire_value(field.field_type) {
    Ok(())
  } else {
    warn!(
      field_type = field.field_type,
      "Native client rejected write for an unsupported database field type"
    );
    Err(FlowyError::from(ErrorCode::FieldInvalidOperation))
  }
}


pub struct DatabaseEditor {
  database_id: Uuid,
  pub(crate) database: Arc<RwLock<Database>>,
  pub cell_cache: CellCache,
  pub(crate) database_views: Arc<DatabaseViews>,
  #[allow(dead_code)]
  user: Arc<dyn DatabaseUser>,
  collab_builder: Weak<AppFlowyCollabBuilder>,
  is_loading_rows: ArcSwapOption<broadcast::Sender<()>>,
  opening_ret_txs: Arc<RwLock<Vec<OpenDatabaseResult>>>,
  #[allow(dead_code)]
  database_cancellation: Arc<RwLock<Option<CancellationToken>>>,
  un_finalized_rows_cancellation: Arc<ArcSwapOption<CancellationToken>>,
  finalized_rows: Arc<moka::future::Cache<String, Weak<RwLock<DatabaseRow>>>>,
  row_initialization_gate: Mutex<()>,
}

impl DatabaseEditor {
  pub async fn new(
    user: Arc<dyn DatabaseUser>,
    database: Arc<RwLock<Database>>,
    task_scheduler: Arc<TokioRwLock<TaskDispatcher>>,
    collab_builder: Arc<AppFlowyCollabBuilder>,
  ) -> FlowyResult<Arc<Self>> {
    let finalized_rows: moka::future::Cache<String, Weak<RwLock<DatabaseRow>>> =
      moka::future::Cache::builder()
        .max_capacity(50)
        .async_eviction_listener(|key, value, _| {
          Box::pin(async move {
            database_row_evict_listener(key, value).await;
          })
        })
        .build();
    let notification_sender = Arc::new(DebounceNotificationSender::new(200));
    let cell_cache = AnyTypeCache::<u64>::new();
    let database_id = database.read().await.get_database_id();
    let database_cancellation = Arc::new(RwLock::new(None));
    // Receive database sync state and send to frontend via the notification
    observe_sync_state(&database_id, &database).await;
    // observe_field_change(&database_id, &database).await;
    observe_rows_change(&database_id, &database, &notification_sender).await;

    // Used to cache the view of the database for fast access.
    let editor_by_view_id = Arc::new(RwLock::new(EditorByViewId::default()));
    let view_operation = Arc::new(DatabaseViewOperationImpl {
      database: database.clone(),
      task_scheduler: task_scheduler.clone(),
      cell_cache: cell_cache.clone(),
      editor_by_view_id: editor_by_view_id.clone(),
      database_cancellation: database_cancellation.clone(),
    });

    let database_views = Arc::new(
      DatabaseViews::new(
        database.clone(),
        cell_cache.clone(),
        view_operation,
        editor_by_view_id,
      )
      .await?,
    );

    let database_id = Uuid::from_str(&database_id)?;
    let collab_object = collab_builder.collab_object(
      &user.workspace_id()?,
      user.user_id()?,
      &database_id,
      CollabType::Database,
    )?;

    let database = collab_builder.finalize(
      collab_object,
      CollabBuilderConfig::default(),
      database.clone(),
    )?;
    let this = Arc::new(Self {
      database_id,
      user,
      database,
      cell_cache,
      database_views,
      collab_builder: Arc::downgrade(&collab_builder),
      is_loading_rows: Default::default(),
      opening_ret_txs: Arc::new(Default::default()),
      database_cancellation,
      un_finalized_rows_cancellation: Arc::new(Default::default()),
      finalized_rows: Arc::new(finalized_rows),
      row_initialization_gate: Mutex::new(()),
    });
    observe_block_event(&database_id, &this).await;
    observe_view_change(&database_id, &this).await;
    Ok(this)
  }

  pub fn collab_builder(&self) -> FlowyResult<Arc<AppFlowyCollabBuilder>> {
    self
      .collab_builder
      .upgrade()
      .ok_or_else(FlowyError::ref_drop)
  }

  pub async fn close_view(&self, view_id: &str) {
    self.database_views.remove_view(view_id).await;
  }

  pub async fn get_row_ids(&self) -> Vec<RowId> {
    self
      .database
      .read()
      .await
      .get_all_row_orders()
      .await
      .into_iter()
      .map(|entry| entry.id)
      .collect()
  }

  pub async fn num_of_opening_views(&self) -> usize {
    self.database_views.num_editors().await
  }

  #[tracing::instrument(level = "debug", skip_all)]
  pub async fn close_all_views(&self) {
    for view in self.database_views.editors().await {
      view.close().await;
    }
  }

  pub async fn get_layout_type(&self, view_id: &str) -> DatabaseLayout {
    let view = self
      .database_views
      .get_or_init_view_editor(view_id)
      .await
      .ok();
    if let Some(editor) = view {
      editor.v_get_layout_type().await
    } else {
      DatabaseLayout::default()
    }
  }

  pub async fn update_view_layout(
    &self,
    view_id: &str,
    layout_type: DatabaseLayout,
  ) -> FlowyResult<()> {
    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    view_editor.v_update_layout_type(layout_type).await?;

    Ok(())
  }

  pub async fn subscribe_view_changed(
    &self,
    view_id: &str,
  ) -> FlowyResult<broadcast::Receiver<DatabaseViewChanged>> {
    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    Ok(view_editor.notifier.subscribe())
  }

  pub async fn get_field(&self, field_id: &str) -> Option<Field> {
    self.database.read().await.get_field(field_id)
  }

  pub async fn set_group_by_field(
    &self,
    view_id: &str,
    field_id: &str,
    data: Vec<u8>,
  ) -> FlowyResult<()> {
    let old_group_settings: Vec<GroupSetting>;
    let mut setting_content = "".to_string();
    {
      let mut database = self.database.write().await;
      let field = database.get_field(field_id);
      old_group_settings = database.get_all_group_setting(view_id);
      if let Some(field) = field {
        let field_type = FieldType::from(field.field_type);
        setting_content = group_config_pb_to_json_str(data, &field_type)?;
        let mut group_setting = default_group_setting(&field);
        group_setting.content.clone_from(&setting_content);
        database.update_database_view(view_id, |view| {
          view.set_groups(vec![group_setting.into()]);
        });
      }
    }

    let old_group_setting = old_group_settings.iter().find(|g| g.field_id == field_id);
    let has_same_content =
      old_group_setting.is_some() && old_group_setting.unwrap().content == setting_content;

    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    if !view_editor.is_grouping_field(field_id).await || !has_same_content {
      view_editor.v_initialize_new_group(field_id).await?;
    }
    Ok(())
  }

  pub async fn delete_group(&self, params: DeleteGroupParams) -> FlowyResult<()> {
    let view_editor = self
      .database_views
      .get_or_init_view_editor(&params.view_id)
      .await?;
    let changes = view_editor.v_delete_group(&params.group_id).await?;
    if !changes.is_empty() {
      for view in self.database_views.editors().await {
        database_notification_builder(&view.view_id, DatabaseNotification::DidUpdateRow)
          .payload(changes.clone())
          .send();
      }
    }

    Ok(())
  }

  /// Returns the delete view ids.
  /// If the view is inline view, all the reference views will be deleted. So the return value
  /// will be the reference view ids and the inline view id. Otherwise, the return value will
  /// be the view id.
  pub async fn delete_database_view(&self, view_id: &str) -> FlowyResult<Vec<String>> {
    Ok(self.database.write().await.delete_view(view_id))
  }

  pub async fn update_group(
    &self,
    view_id: &str,
    changesets: Vec<GroupChangeset>,
  ) -> FlowyResult<()> {
    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    view_editor.v_update_group(changesets).await?;
    Ok(())
  }

  pub async fn modify_view_filters(
    &self,
    view_id: &str,
    changeset: FilterChangeset,
  ) -> FlowyResult<()> {
    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    view_editor.v_modify_filters(changeset).await?;
    Ok(())
  }

  pub async fn move_view_filter(&self, view_id: &str, params: MoveFilterPB) -> FlowyResult<()> {
    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    view_editor.v_move_filter(params).await
  }

  pub async fn create_or_update_sort(&self, params: UpdateSortPayloadPB) -> FlowyResult<Sort> {
    let view_editor = self
      .database_views
      .get_or_init_view_editor(&params.view_id)
      .await?;
    let sort = view_editor.v_create_or_update_sort(params).await?;
    Ok(sort)
  }

  pub async fn reorder_sort(&self, params: ReorderSortPayloadPB) -> FlowyResult<()> {
    let view_editor = self
      .database_views
      .get_or_init_view_editor(&params.view_id)
      .await?;
    view_editor.v_reorder_sort(params).await?;
    Ok(())
  }

  pub async fn delete_sort(&self, params: DeleteSortPayloadPB) -> FlowyResult<()> {
    let view_editor = self
      .database_views
      .get_or_init_view_editor(&params.view_id)
      .await?;
    view_editor.v_delete_sort(params).await?;
    Ok(())
  }

  pub async fn get_all_calculations(&self, view_id: &str) -> RepeatedCalculationsPB {
    if let Ok(view_editor) = self.database_views.get_or_init_view_editor(view_id).await {
      view_editor.v_get_all_calculations().await.into()
    } else {
      RepeatedCalculationsPB { items: vec![] }
    }
  }

  pub async fn update_calculation(&self, update: UpdateCalculationChangesetPB) -> FlowyResult<()> {
    let view_editor = self
      .database_views
      .get_or_init_view_editor(&update.view_id)
      .await?;
    view_editor.v_update_calculations(update).await?;
    Ok(())
  }

  pub async fn remove_calculation(&self, remove: RemoveCalculationChangesetPB) -> FlowyResult<()> {
    let view_editor = self
      .database_views
      .get_or_init_view_editor(&remove.view_id)
      .await?;
    view_editor.v_remove_calculation(remove).await?;
    Ok(())
  }

  pub async fn get_all_filters(&self, view_id: &str) -> RepeatedFilterPB {
    if let Ok(view_editor) = self.database_views.get_or_init_view_editor(view_id).await {
      let filters = view_editor.v_get_all_filters().await;
      RepeatedFilterPB::from(&filters)
    } else {
      RepeatedFilterPB { items: vec![] }
    }
  }

  pub async fn get_filter(&self, view_id: &str, filter_id: &str) -> Option<Filter> {
    if let Ok(view_editor) = self.database_views.get_or_init_view_editor(view_id).await {
      Some(view_editor.v_get_filter(filter_id).await?)
    } else {
      None
    }
  }
  pub async fn get_all_sorts(&self, view_id: &str) -> RepeatedSortPB {
    if let Ok(view_editor) = self.database_views.get_or_init_view_editor(view_id).await {
      view_editor.v_get_all_sorts().await.into()
    } else {
      RepeatedSortPB { items: vec![] }
    }
  }

  pub async fn delete_all_sorts(&self, view_id: &str) {
    if let Ok(view_editor) = self.database_views.get_or_init_view_editor(view_id).await {
      let _ = view_editor.v_delete_all_sorts().await;
    }
  }

  /// Returns a list of fields of the view.
  /// If `field_ids` is not provided, all the fields will be returned in the order of the field that
  /// defined in the view. Otherwise, the fields will be returned in the order of the `field_ids`.
  pub async fn get_fields(&self, view_id: &str, field_ids: Option<Vec<String>>) -> Vec<Field> {
    let database = self.database.read().await;
    fields_in_descriptor_order(&database, view_id, field_ids)
  }

  pub async fn get_field_descriptors(
    &self,
    view_id: &str,
    field_ids: Option<Vec<String>>,
  ) -> Vec<FieldPB> {
    let database = self.database.read().await;
    fields_in_descriptor_order(&database, view_id, field_ids)
      .into_iter()
      .map(|field| field_descriptor(&database, field))
      .collect()
  }

  pub async fn update_field(&self, params: FieldChangesetPB) -> FlowyResult<()> {
    let mut database = self.database.write().await;
    database.update_field(&params.field_id, |update| {
      update
        .set_name_if_not_none(params.name)
        .set_icon_if_not_none(params.icon);
    });
    notify_did_update_database_field(&database, &params.field_id)?;
    Ok(())
  }

  pub async fn delete_field(&self, field_id: &str) -> FlowyResult<()> {
    let database_id = {
      let mut database = self.database.write().await;
      let field = database.get_field(field_id).ok_or_else(|| {
        FlowyError::record_not_found().with_context(format!("Field {field_id} not found"))
      })?;
      ensure_supported_field_type(&field)?;
      if field.is_primary {
        return Err(FlowyError::new(
          ErrorCode::Internal,
          "Can not delete primary field",
        ));
      }
      database.delete_field(field_id);
      database.get_database_id()
    };
    let notified_changeset =
      DatabaseFieldChangesetPB::delete(&database_id, vec![FieldIdPB::from(field_id)]);
    self.notify_did_update_database(notified_changeset).await?;

    for view in self.database_views.editors().await {
      view.v_did_delete_field(field_id).await;
    }

    Ok(())
  }

  pub async fn clear_field(&self, view_id: &str, field_id: &str) -> FlowyResult<()> {
    let field = self.get_field(field_id).await.ok_or_else(|| {
      FlowyError::record_not_found().with_context(format!("Field {field_id} not found"))
    })?;
    ensure_supported_field_type(&field)?;
    let field_type: FieldType = field.field_type.into();

    if matches!(
      field_type,
      FieldType::LastEditedTime | FieldType::CreatedTime
    ) {
      return Err(FlowyError::new(
        ErrorCode::Internal,
        "Can not clear the field type of Last Edited Time or Created Time.",
      ));
    }

    let cells: Vec<RowCell> = self.get_cells_for_field(view_id, field_id).await;
    for row_cell in cells {
      self.clear_cell(view_id, row_cell.row_id, field_id).await?;
    }

    Ok(())
  }

  /// Update the field type option data.
  /// Do nothing if the [TypeOptionData] is empty.
  pub async fn update_field_type_option(
    &self,
    _field_id: &str,
    type_option_data: TypeOptionData,
    old_field: Field,
  ) -> FlowyResult<()> {
    ensure_supported_field_type(&old_field)?;
    let view_editors = self.database_views.editors().await;
    {
      let mut database = self.database.write().await;
      update_field_type_option_fn(&mut database, type_option_data, &old_field).await?;
      drop(database);
    }

    for view_editor in view_editors {
      view_editor
        .v_did_update_field_type_option(&old_field)
        .await?;
    }
    Ok(())
  }

  pub async fn switch_to_field_type(
    &self,
    view_id: &str,
    field_id: &str,
    new_field_type: FieldType,
    field_name: Option<String>,
  ) -> FlowyResult<()> {
    let mut database = self.database.write().await;
    if let Some(field) = database.get_field(field_id) {
      ensure_supported_field_type(&field)?;
      if field.is_primary {
        return Err(FlowyError::new(
          ErrorCode::Internal,
          "Can not update primary field's field type",
        ));
      }

      let old_field_type = FieldType::from(field.field_type);
      let old_type_option_data = field.get_any_type_option(old_field_type);
      let new_type_option_data = field
        .get_any_type_option(new_field_type)
        .unwrap_or_else(|| default_type_option_data_from_type(new_field_type));

      let transformed_type_option = transform_type_option(
        view_id,
        field_id,
        old_field_type,
        new_field_type,
        old_type_option_data,
        new_type_option_data,
        &mut database,
      )
      .await;

      database.update_field(field_id, |update| {
        update
          .set_field_type(new_field_type.into())
          .set_name_if_not_none(field_name)
          .set_type_option(new_field_type.into(), Some(transformed_type_option));
      });

      drop(database);

      for view in self.database_views.editors().await {
        view.v_did_update_field_type(field_id, new_field_type).await;
      }

      let database = self.database.read().await;

      notify_did_update_database_field(&database, field_id)?;
    }

    Ok(())
  }

  pub async fn duplicate_field(&self, view_id: &str, field_id: &str) -> FlowyResult<()> {
    let mut database = self.database.write().await;
    let field = match database.get_field(field_id) {
      Some(field) => field,
      None => return Ok(()),
    };
    ensure_supported_field_type(&field)?;

    if field.is_primary {
      return Err(FlowyError::new(
        ErrorCode::Internal,
        "Can not duplicate primary field",
      ));
    }

    let value =
      database.duplicate_field(view_id, field_id, |field| format!("{} (copy)", field.name));
    drop(database);

    if let Some((index, duplicated_field)) = value {
      let _ = self
        .notify_did_insert_database_field(duplicated_field.clone(), index)
        .await;

      let new_field_id = duplicated_field.id.clone();
      let cells = self.get_cells_for_field(view_id, field_id).await;
      for cell in cells {
        if let Some(new_cell) = cell.cell.clone() {
          self
            .update_cell(view_id, &cell.row_id, &new_field_id, new_cell)
            .await?;
        }
      }
    }
    Ok(())
  }

  pub async fn duplicate_row(&self, view_id: &str, row_id: &RowId) -> FlowyResult<()> {
    let mut database = self.database.write().await;
    let params = database
      .duplicate_row(row_id)
      .await
      .ok_or_else(|| FlowyError::internal().with_context("error while copying row"))?;
    let (index, row_order) = database.create_row_in_view(view_id, params).await?;

    let row_meta = database.get_row_meta(row_id).await;
    if let Some(row_meta) = row_meta {
      database
        .update_row_meta(&row_order.id, |meta_update| {
          meta_update
            .insert_cover_if_not_none(row_meta.cover)
            .insert_icon_if_not_none(row_meta.icon_url)
            .update_is_document_empty_if_not_none(Some(row_meta.is_document_empty))
            .update_attachment_count_if_not_none(Some(row_meta.attachment_count));
        })
        .await;
    }

    drop(database);

    trace!(
      "duplicate row: {:?} at index:{}, new row:{:?}",
      row_id, index, row_order
    );

    Ok(())
  }

  #[tracing::instrument(level = "trace", skip_all, err)]
  pub async fn move_row(
    &self,
    view_id: &str,
    from_row_id: RowId,
    to_row_id: RowId,
  ) -> FlowyResult<()> {
    let mut database = self.database.write().await;
    database.update_database_view(view_id, |view| {
      view.move_row_order(&from_row_id, &to_row_id);
    });

    Ok(())
  }

  #[tracing::instrument(level = "trace", skip_all, err)]
  pub async fn move_group_row(
    &self,
    view_id: &str,
    from_group: &str,
    to_group: &str,
    from_row: RowId,
    to_row: Option<RowId>,
  ) -> FlowyResult<()> {
    let row = self.get_row(view_id, &from_row).await.ok_or_else(|| {
      let msg = format!("Can not find the row:{}", from_row);
      FlowyError::internal().with_context(msg)
    })?;
    trace!(
      "Move row:{} from group:{} to group:{}",
      from_row, from_group, to_group
    );

    // when moving row between groups, the cells of the row should be updated
    // if the updated cells is not empty, we need to update cells for given row
    let updated_cells = self
      .database_views
      .get_or_init_view_editor(view_id)
      .await?
      .v_move_group_row(&row, to_group, to_row.clone())
      .await;
    if !updated_cells.is_empty() {
      self.init_database_row(&row.id).await?;
      let mut database = self.database.write().await;
      for field_id in updated_cells.keys() {
        let field = database.get_field(field_id).ok_or_else(|| {
          FlowyError::record_not_found().with_context(format!("Field {field_id} not found"))
        })?;
        ensure_supported_field_type(&field)?;
      }
      database
        .update_row(row.id, |row| {
          row
            .set_last_modified(timestamp())
            .set_cells(Cells::from(updated_cells));
        })
        .await;
    }

    let to_row = if to_row.is_some() {
      to_row
    } else {
      self
        .database
        .read()
        .await
        .get_row_orders_for_view(view_id)
        .last()
        .map(|row| row.id.clone())
    };

    if let Some(to_row_id) = to_row.clone() {
      self.move_row(view_id, from_row.clone(), to_row_id).await?;
    }

    Ok(())
  }

  pub async fn create_row(&self, params: CreateRowPayloadPB) -> FlowyResult<Option<RowDetail>> {
    let view_editor = self
      .database_views
      .get_or_init_view_editor(&params.view_id)
      .await?;

    let params = view_editor.v_will_create_row(params).await?;

    let mut database = self.database.write().await;
    for field_id in params.cells.keys() {
      let field = database.get_field(field_id).ok_or_else(|| {
        FlowyError::record_not_found().with_context(format!("Field {field_id} not found"))
      })?;
      ensure_supported_field_type(&field)?;
    }
    let (index, row_order) = database
      .create_row_in_view(&view_editor.view_id, params)
      .await?;
    let row_detail = database.get_row_detail(&row_order.id).await;
    drop(database);

    trace!("[Database]: did create row: {} at {}", row_order.id, index);
    if let Some(row_detail) = row_detail {
      trace!("created row: {:?} at {}", row_detail, index);
      return Ok(Some(row_detail));
    }

    Ok(None)
  }

  pub async fn create_field_with_type_option(
    &self,
    params: CreateFieldParams,
  ) -> FlowyResult<FieldPB> {
    let name = params
      .field_name
      .clone()
      .unwrap_or_else(|| params.field_type.default_name());

    let type_option_data = params
      .type_option_data
      .and_then(|data| type_option_data_from_pb(data, &params.field_type).ok())
      .unwrap_or(default_type_option_data_from_type(params.field_type));

    let (index, field) = self.database.write().await.create_field_with_mut(
      &params.view_id,
      name,
      params.field_type.into(),
      &params.position,
      |field| {
        field
          .type_options
          .insert(params.field_type.to_string(), type_option_data);
      },
      default_field_settings_by_layout_map(),
    );

    let _ = self
      .notify_did_insert_database_field(field.clone(), index)
      .await;

    Ok(FieldPB::new(field))
  }

  pub async fn move_field(&self, params: MoveFieldParams) -> FlowyResult<()> {
    let (field, new_index) = {
      let mut database = self.database.write().await;

      let field = database.get_field(&params.from_field_id).ok_or_else(|| {
        let msg = format!("Field with id: {} not found", &params.from_field_id);
        FlowyError::internal().with_context(msg)
      })?;

      database.update_database_view(&params.view_id, |view_update| {
        view_update.move_field_order(&params.from_field_id, &params.to_field_id);
      });

      let new_index = database.index_of_field(&params.view_id, &params.from_field_id);

      (field, new_index)
    };

    if let Some(index) = new_index {
      let delete_field = FieldIdPB::from(params.from_field_id);
      let insert_field = IndexFieldPB {
        field: FieldPB::new(field),
        index: index as i32,
      };
      let notified_changeset = DatabaseFieldChangesetPB {
        view_id: params.view_id.clone(),
        inserted_fields: vec![insert_field],
        deleted_fields: vec![delete_field],
        updated_fields: vec![],
      };

      database_notification_builder(&params.view_id, DatabaseNotification::DidUpdateFields)
        .payload(notified_changeset)
        .send();
    }

    Ok(())
  }

  pub async fn get_all_rows(&self, view_id: &str) -> FlowyResult<Vec<Arc<Row>>> {
    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    // Reports must not quietly aggregate only the rows that happened to load.
    // Read this view independently of open_database_view's shared opening state.
    let mut rows = {
      let database = self.database.read().await;
      let orders = database.get_row_orders_for_view(view_id);
      let expected = orders.len();
      let stream = database.get_rows_from_row_orders(orders, 10, None).await;
      pin_mut!(stream);
      let mut rows = Vec::with_capacity(expected);
      while let Some(result) = stream.next().await {
        let row = result.map_err(|err| {
          FlowyError::internal().with_context(format!("Unable to load report row: {}", err))
        })?;
        rows.push(Arc::new(row));
      }
      if rows.len() != expected {
        return Err(FlowyError::internal().with_context("Incomplete database rows"));
      }
      rows
    };
    rows = view_editor.v_filter_rows(rows).await;
    view_editor.v_sort_rows(&mut rows).await;
    Ok(rows)
  }

  /// Loads every raw row and typed cell for client-side query engines. Unlike
  /// `get_all_rows`, this intentionally bypasses the view's filter and sort
  /// controllers so a computed query can still see rows hidden by a stale
  /// native filter on the same backing field.
  pub async fn get_all_raw_rows(&self, view_id: &str) -> FlowyResult<RawDatabaseRowsPB> {
    let database = self.database.read().await;
    let row_orders = database.get_row_orders_for_view(view_id);
    let expected_rows = row_orders.len();
    let fields = database.get_fields_in_view(view_id, None);
    let fields_by_id = fields
      .iter()
      .map(|field| (field.id.as_str(), field))
      .collect::<HashMap<_, _>>();
    let stream = database.get_rows_from_row_orders(row_orders, 10, None).await;
    pin_mut!(stream);

    let mut rows = Vec::with_capacity(expected_rows);
    let mut revision = DefaultHasher::new();
    while let Some(result) = stream.next().await {
      let row = result.map_err(|err| {
        FlowyError::internal().with_context(format!("Unable to load raw database row: {err}"))
      })?;
      let mut cells = Vec::with_capacity(row.cells.len());
      row.id.as_str().hash(&mut revision);
      let mut raw_cells = row.cells.iter().collect::<Vec<_>>();
      raw_cells.sort_by(|(left, _), (right, _)| left.cmp(right));
      for (field_id, cell) in raw_cells {
        let Some(field) = fields_by_id.get(field_id.as_str()) else {
          continue;
        };
        let field_type = FieldType::from(field.field_type);
        let field_type_value = field_type as u8;
        let data = get_cell_protobuf(cell, field, Some(self.cell_cache.clone())).to_vec();
        field_id.hash(&mut revision);
        field_type_value.hash(&mut revision);
        data.hash(&mut revision);
        cells.push(CellPB {
          field_id: field_id.clone(),
          row_id: row.id.to_string(),
          data,
          field_type: Some(field_type),
        });
      }
      rows.push(RawRowPB {
        id: row.id.to_string(),
        cells,
      });
    }
    if rows.len() != expected_rows {
      return Err(FlowyError::internal().with_context("Incomplete raw database snapshot"));
    }

    Ok(RawDatabaseRowsPB {
      revision: revision.finish().to_string(),
      rows,
    })
  }

  pub async fn get_row(&self, view_id: &str, row_id: &RowId) -> Option<Row> {
    let database = self.database.read().await;
    if database.contains_row(view_id, row_id) {
      Some(database.get_row(row_id).await)
    } else {
      None
    }
  }

  pub async fn init_database_row(&self, row_id: &RowId) -> FlowyResult<Arc<RwLock<DatabaseRow>>> {
    if let Some(is_loading) = self.is_loading_rows.load_full() {
      let mut rx = is_loading.subscribe();
      trace!("[Database]: wait for loading rows when trying to init database row");
      let _ = tokio::time::timeout(Duration::from_secs(10), rx.recv()).await;
    }

    debug!("[Database]: Init database row: {}", row_id);
    let collab_builder = self.collab_builder()?;
    let database_row = self
      .database
      .read()
      .await
      .get_or_init_database_row(row_id)
      .await
      .ok_or_else(|| {
        FlowyError::record_not_found()
          .with_context(format!("The row:{} in database not found", row_id))
      })?;

    ensure_row_initialized(
      &self.row_initialization_gate,
      &self.finalized_rows,
      row_id.as_str(),
      &database_row,
      || {
        trace!("[Database]: finalize database row: {}", row_id);
        let row_id = Uuid::from_str(row_id.as_str())?;
        let collab_object = collab_builder.collab_object(
          &self.user.workspace_id()?,
          self.user.user_id()?,
          &row_id,
          CollabType::DatabaseRow,
        )?;

        collab_builder.finalize(
          collab_object,
          CollabBuilderConfig::default(),
          database_row.clone(),
        )?;
        // A provider can return an empty plugin list without an error. Allow
        // the local edit, but retry attachment next time instead of caching it.
        Ok(
          !collab_builder.expects_cloud_plugin()
            || database_row
              .try_read()
              .map(|row| row.has_cloud_plugin())
              .unwrap_or(false),
        )
      },
    )
    .await?;

    Ok(database_row)
  }

  pub async fn get_row_meta(&self, view_id: &str, row_id: &RowId) -> Option<RowMetaPB> {
    let database = self.database.read().await;
    if database.contains_row(view_id, row_id) {
      let row_meta = database.get_row_meta(row_id).await?;
      let row_document_id = database.get_row_document_id(row_id)?;
      Some(RowMetaPB {
        id: row_id.clone().into_inner(),
        document_id: Some(row_document_id),
        icon: row_meta.icon_url,
        is_document_empty: Some(row_meta.is_document_empty),
        attachment_count: Some(row_meta.attachment_count),
        cover: row_meta.cover.map(|cover| cover.into()),
      })
    } else {
      warn!(
        "the row:{} is not exist in view:{}",
        row_id.as_str(),
        view_id
      );
      None
    }
  }

  pub async fn delete_rows(&self, row_ids: &[RowId]) {
    let _ = self.database.write().await.remove_rows(row_ids).await;
  }

  #[tracing::instrument(level = "trace", skip_all)]
  pub async fn update_row_meta(&self, row_id: &RowId, changeset: UpdateRowMetaParams) {
    let mut database = self.database.write().await;
    database
      .update_row_meta(row_id, |meta_update| {
        meta_update
          .insert_cover_if_not_none(changeset.cover)
          .insert_icon_if_not_none(changeset.icon_url)
          .update_is_document_empty_if_not_none(changeset.is_document_empty)
          .update_attachment_count_if_not_none(changeset.attachment_count);
      })
      .await;

    // Use the temporary row meta to get rid of the lock that not implement the `Send` or 'Sync' trait.
    let row_detail = database.get_row_detail(row_id).await;
    drop(database);

    if let Some(row_detail) = row_detail {
      for view in self.database_views.editors().await {
        view.v_did_update_row_meta(row_id, &row_detail).await;
      }

      // Notifies the client that the row meta has been updated.
      database_notification_builder(row_id.as_str(), DatabaseNotification::DidUpdateRowMeta)
        .payload(RowMetaPB::from(row_detail))
        .send();
    }
  }

  pub async fn get_cell(&self, field_id: &str, row_id: &RowId) -> Option<Cell> {
    let database = self.database.read().await;
    let field = database.get_field(field_id)?;
    let field_type = FieldType::from(field.field_type);
    // If the cell data is referenced, return the reference data. Otherwise, return an empty cell.
    match field_type {
      FieldType::LastEditedTime | FieldType::CreatedTime => {
        let row = database.get_row(row_id).await;
        let cell_data = if field_type.is_created_time() {
          TimestampCellData::new(row.created_at)
        } else {
          TimestampCellData::new(row.modified_at)
        };
        Some(cell_data.to_cell(field.field_type))
      },
      _ => database.get_cell(field_id, row_id).await.cell,
    }
  }

  pub async fn get_cell_pb(&self, field_id: &str, row_id: &RowId) -> Option<CellPB> {
    let (field, cell) = {
      let cell = self.get_cell(field_id, row_id).await?;
      let field = self.database.read().await.get_field(field_id)?;
      (field, cell)
    };

    let field_type = FieldType::from(field.field_type);
    let cell_bytes = get_cell_protobuf(&cell, &field, Some(self.cell_cache.clone()));
    Some(CellPB {
      field_id: field_id.to_string(),
      row_id: row_id.clone().into(),
      data: cell_bytes.to_vec(),
      field_type: Some(field_type),
    })
  }

  pub async fn get_cells_for_field(&self, view_id: &str, field_id: &str) -> Vec<RowCell> {
    let database = self.database.read().await;
    if let Some(field) = database.get_field(field_id) {
      let field_type = FieldType::from(field.field_type);
      match field_type {
        FieldType::LastEditedTime | FieldType::CreatedTime => {
          database
            .get_rows_for_view(view_id, 10, None)
            .await
            .filter_map(|result| async {
              match result {
                Ok(row) => {
                  let data = if field_type.is_created_time() {
                    TimestampCellData::new(row.created_at)
                  } else {
                    TimestampCellData::new(row.modified_at)
                  };
                  Some(RowCell {
                    row_id: row.id,
                    cell: Some(data.to_cell(field.field_type)),
                  })
                },
                Err(_) => None,
              }
            })
            .collect()
            .await
        },
        _ => database.get_cells_for_field(view_id, field_id).await,
      }
    } else {
      vec![]
    }
  }

  #[instrument(level = "trace", skip_all)]
  pub async fn update_cell_with_changeset(
    &self,
    view_id: &str,
    row_id: &RowId,
    field_id: &str,
    cell_changeset: BoxAny,
  ) -> FlowyResult<()> {
    let (field, cell) = {
      let database = self.database.read().await;
      let field = match database.get_field(field_id) {
        Some(field) => Ok(field),
        None => {
          let msg = format!("Field with id:{} not found", &field_id);
          Err(FlowyError::internal().with_context(msg))
        },
      }?;
      ensure_supported_field_type(&field)?;
      (field, database.get_cell(field_id, row_id).await.cell)
    };

    let new_cell =
      apply_cell_changeset(cell_changeset, cell, &field, Some(self.cell_cache.clone()))?;
    self.update_cell(view_id, row_id, field_id, new_cell).await
  }

  /// Applies and writes a changeset only while the row still belongs to the
  /// requested view. The membership check and row write share the database
  /// write lock, so a concurrent view removal cannot turn a stale selection
  /// into an update to a row outside that view.
  async fn update_cell_with_changeset_in_view(
    &self,
    view_id: &str,
    row_id: &RowId,
    field_id: &str,
    cell_changeset: &str,
    expected_type: FieldType,
  ) -> FlowyResult<()> {
    self.init_database_row(row_id).await?;

    let old_row = {
      let mut database = self.database.write().await;
      if !database.contains_row(view_id, row_id) {
        return Err(FlowyError::record_not_found().with_context(format!(
          "Row {row_id} is no longer in view {view_id}"
        )));
      }

      let field = database.get_field(field_id).ok_or_else(|| {
        FlowyError::record_not_found()
          .with_context(format!("Field with id:{field_id} not found for bulk update"))
      })?;
      ensure_supported_field_type(&field)?;
      let field_type = FieldType::from(field.field_type);
      if field_type != expected_type {
        return Err(FlowyError::from(ErrorCode::FieldInvalidOperation)
          .with_context("Field type changed during bulk update"));
      }
      if matches!(field_type, FieldType::CreatedTime | FieldType::LastEditedTime) {
        return Err(FlowyError::from(ErrorCode::FieldInvalidOperation)
          .with_context("Created and last-edited fields cannot be bulk edited"));
      }
      if TypeOptionCellExt::new(&field, Some(self.cell_cache.clone()))
        .get_type_option_cell_data_handler()
        .is_none()
      {
        return Err(FlowyError::from(ErrorCode::FieldInvalidOperation)
          .with_context(format!("Field with id:{field_id} has no cell update handler")));
      }

      let cell = database.get_cell(field_id, row_id).await.cell;
      let new_cell = apply_cell_changeset(
        decode_bulk_cell_changeset(&field, cell.as_ref(), cell_changeset)?,
        cell,
        &field,
        Some(self.cell_cache.clone()),
      )?;
      let old_row = database.get_row(row_id).await;
      database
        .update_row(row_id.clone(), |row_update| {
          row_update
            .set_last_modified(timestamp())
            .update_cells(|cell_update| {
              cell_update.insert(field_id, new_cell);
            });
        })
        .await;
      old_row
    };

    self
      .did_update_row(view_id, row_id, field_id, Some(old_row))
      .await;
    Ok(())
  }

  /// Direct checkbox edit with before/after capture under the database lock.
  /// Used only when a local row has an enabled matching trigger. The normal
  /// timestamp and notification behavior is retained. No recursive trigger.
  pub(crate) async fn apply_direct_checkbox_edit(
    &self, scope: &crate::automation::LocalAutomationScope, field_id: &str, desired: bool,
  ) -> FlowyResult<Option<(bool, bool)>> {
    if !scope.valid() || self.database_id.to_string() != scope.database_id {
      return Err(FlowyError::record_not_found());
    }
    self.user.authorize_local_automation(scope).await?;
    let row_id = RowId::from(scope.row_id.clone());
    self.init_database_row(&row_id).await?;
    self.user.authorize_local_automation(scope).await?;
    let (old_row, before, after) = {
      let mut database = self.database.write().await;
      if !database.contains_row(&scope.view_id, &row_id) {
        return Err(FlowyError::record_not_found());
      }
      let field = database.get_field(field_id).ok_or_else(FlowyError::record_not_found)?;
      ensure_supported_field_type(&field)?;
      if FieldType::from(field.field_type) != FieldType::Checkbox {
        return Err(FlowyError::from(ErrorCode::FieldInvalidOperation));
      }
      let cell = database.get_cell(field_id, &row_id).await.cell;
      let before = cell.as_ref().is_some_and(|cell| CheckboxCellDataPB::from(cell).is_checked);
      let new_cell = apply_cell_changeset(
        BoxAny::new(if desired { "Yes".to_owned() } else { "No".to_owned() }),
        cell, &field, Some(self.cell_cache.clone()),
      )?;
      let old_row = database.get_row(&row_id).await;
      if self.user.user_id().ok().map(|id| id.to_string()).as_ref() != Some(&scope.owner_id)
        || self.user.workspace_id().ok().map(|id| id.to_string()).as_ref() != Some(&scope.workspace_id) {
        return Err(FlowyError::record_not_found());
      }
      database.update_row(row_id.clone(), |row_update| {
        row_update.set_last_modified(timestamp()).update_cells(|cells| {
          cells.insert(field_id, new_cell);
        });
      }).await;
      let after = database.get_cell(field_id, &row_id).await.cell
        .as_ref().map(|cell| CheckboxCellDataPB::from(cell).is_checked);
      (old_row, before, after)
    };
    self.did_update_row(&scope.view_id, &row_id, field_id, Some(old_row)).await;
    // Do not dispatch if the native readback does not establish a transition.
    Ok(after.filter(|after| *after == desired && *after != before).map(|after| (before, after)))
  }

  /// Capture a direct RichText edit under the same write lock as its
  /// readback. Only a boolean transition leaves this method; no cell text
  /// is included in the automation definition or its journal.
  pub(crate) async fn apply_direct_text_edit(
    &self, scope: &crate::automation::LocalAutomationScope, field_id: &str, desired: &str,
  ) -> FlowyResult<bool> {
    if !scope.valid() || self.database_id.to_string() != scope.database_id {
      return Err(FlowyError::record_not_found());
    }
    self.user.authorize_local_automation(scope).await?;
    let row_id = RowId::from(scope.row_id.clone());
    self.init_database_row(&row_id).await?;
    self.user.authorize_local_automation(scope).await?;
    let (old_row, changed) = {
      let mut database = self.database.write().await;
      if !database.contains_row(&scope.view_id, &row_id) {
        return Err(FlowyError::record_not_found());
      }
      let field = database.get_field(field_id).ok_or_else(FlowyError::record_not_found)?;
      ensure_supported_field_type(&field)?;
      if FieldType::from(field.field_type) != FieldType::RichText {
        return Err(FlowyError::from(ErrorCode::FieldInvalidOperation));
      }
      let cell = database.get_cell(field_id, &row_id).await.cell;
      // Use the ordinary type handler and its existing length validation.
      // stringify_cell also handles previously converted property types.
      let before = cell.as_ref().map(|cell| stringify_cell(cell, &field)).unwrap_or_default();
      let new_cell = apply_cell_changeset(
        BoxAny::new(desired.to_owned()), cell, &field, Some(self.cell_cache.clone()),
      )?;
      let old_row = database.get_row(&row_id).await;
      if self.user.user_id().ok().map(|id| id.to_string()).as_ref() != Some(&scope.owner_id)
        || self.user.workspace_id().ok().map(|id| id.to_string()).as_ref() != Some(&scope.workspace_id) {
        return Err(FlowyError::record_not_found());
      }
      database.update_row(row_id.clone(), |row_update| {
        row_update.set_last_modified(timestamp()).update_cells(|cells| {
          cells.insert(field_id, new_cell);
        });
      }).await;
      let readback = database.get_cell(field_id, &row_id).await.cell;
      let changed = before != desired && readback.as_ref().is_some_and(|cell|
        collab_database::rows::get_field_type_from_cell::<FieldType>(cell) == Some(FieldType::RichText)
          && StringCellData::from(cell).0 == desired
      );
      (old_row, changed)
    };
    self.did_update_row(&scope.view_id, &row_id, field_id, Some(old_row)).await;
    Ok(changed)
  }

  /// Evaluate conditions on one row snapshot and preflight every action
  /// under the same database lock. Native readback is not a durable flush.
  pub(crate) async fn apply_local_automation(
    &self, definition: &crate::automation::LocalAutomationDefinition,
  ) -> crate::automation::RunStatus {
    use crate::automation::{AutomationAction, AutomationCondition, ConditionMode, RunStatus};
    let scope = &definition.scope;
    if !definition.valid() || self.database_id.to_string() != scope.database_id {
      return RunStatus::Rejected;
    }
    if self.user.authorize_local_automation(scope).await.is_err() { return RunStatus::Denied; }
    let row_id = RowId::from(scope.row_id.clone());
    if self.init_database_row(&row_id).await.is_err() { return RunStatus::Rejected; }
    // Avoid acquiring the folder manager lock while holding the database lock.
    if self.user.authorize_local_automation(scope).await.is_err() { return RunStatus::Denied; }
    let (old_row, status, changed_fields) = {
      let mut database = self.database.write().await;
      if !database.contains_row(&scope.view_id, &row_id) { return RunStatus::Rejected; }
      let mut results = Vec::new();
      for condition in definition.conditions() {
        match condition {
          AutomationCondition::Always => results.push(true),
          AutomationCondition::CheckboxEquals { field_id, checked } => {
            let Some(field) = database.get_field(field_id) else { return RunStatus::Rejected; };
            if ensure_supported_field_type(&field).is_err() {
              return RunStatus::Rejected;
            }
            if FieldType::from(field.field_type) != FieldType::Checkbox { return RunStatus::Rejected; }
            let cell = database.get_cell(field_id, &row_id).await.cell;
            let actual = cell.as_ref().is_some_and(|cell| CheckboxCellDataPB::from(cell).is_checked);
            results.push(actual == *checked);
          },
          AutomationCondition::TextIsEmpty { field_id, empty } => {
            let Some(field) = database.get_field(field_id) else { return RunStatus::Rejected; };
            if ensure_supported_field_type(&field).is_err() {
              return RunStatus::Rejected;
            }
            if FieldType::from(field.field_type) != FieldType::RichText { return RunStatus::Rejected; }
            let cell = database.get_cell(field_id, &row_id).await.cell;
            let actual_empty = cell.as_ref().map(|cell| stringify_cell(cell, &field)).unwrap_or_default().is_empty();
            results.push(actual_empty == *empty);
          },
          AutomationCondition::NumberCompare { field_id, comparison, value } => {
            let Some(field) = database.get_field(field_id) else { return RunStatus::Rejected; };
            if ensure_supported_field_type(&field).is_err() {
              return RunStatus::Rejected;
            }
            if FieldType::from(field.field_type) != FieldType::Number { return RunStatus::Rejected; }
            let Some(expected) = crate::automation::automation_decimal(value) else { return RunStatus::Rejected; };
            let cell = database.get_cell(field_id, &row_id).await.cell;
            let actual = match cell.as_ref() {
              None => None,
              Some(cell) if collab_database::rows::get_field_type_from_cell::<FieldType>(cell) == Some(FieldType::Number) => {
                let raw = NumberCellData::from(cell).0;
                if raw.is_empty() { None } else {
                  let Some(number) = crate::automation::automation_decimal(&raw) else { return RunStatus::Rejected; };
                  Some(number)
                }
              },
              Some(_) => return RunStatus::Rejected,
            };
            results.push(actual.is_some_and(|number| comparison.matches(number, expected)));
          },
        }
      }
      let condition_met = match definition.condition_mode {
        ConditionMode::All => results.iter().all(|result| *result),
        ConditionMode::Any => results.iter().any(|result| *result),
      };
      let mut changes = Vec::new();
      for action in definition.actions() {
        let (field_id, expected_type) = match action {
          AutomationAction::SetCheckbox { field_id, .. } => (field_id, FieldType::Checkbox),
          AutomationAction::SetText { field_id, .. } => (field_id, FieldType::RichText),
          AutomationAction::SetNumber { field_id, .. } => (field_id, FieldType::Number),
        };
        let Some(field) = database.get_field(field_id) else { return RunStatus::Rejected; };
        if ensure_supported_field_type(&field).is_err() {
          return RunStatus::Rejected;
        }
        if FieldType::from(field.field_type) != expected_type { return RunStatus::Rejected; }
        if TypeOptionCellExt::new(&field, Some(self.cell_cache.clone())).get_type_option_cell_data_handler().is_none() {
          return RunStatus::Rejected;
        }
        let cell = database.get_cell(field_id, &row_id).await.cell;
        let changeset = match action {
          AutomationAction::SetCheckbox { checked, .. } => {
            let actual = cell.as_ref().is_some_and(|cell| CheckboxCellDataPB::from(cell).is_checked);
            if actual == *checked { continue; }
            if *checked { "Yes".to_owned() } else { "No".to_owned() }
          },
          AutomationAction::SetText { text, .. } => {
            let actual = cell.as_ref().map(|cell| stringify_cell(cell, &field)).unwrap_or_default();
            if actual == *text { continue; }
            text.clone()
          },
          AutomationAction::SetNumber { value, .. } => {
            let Some(expected) = crate::automation::automation_decimal(value) else { return RunStatus::Rejected; };
            if cell.as_ref().is_some_and(|cell|
              collab_database::rows::get_field_type_from_cell::<FieldType>(cell) == Some(FieldType::Number)
                && crate::automation::automation_decimal(&NumberCellData::from(cell).0) == Some(expected)
            ) { continue; }
            value.clone()
          },
        };
        let new_cell = match apply_cell_changeset(
          BoxAny::new(changeset), cell, &field, Some(self.cell_cache.clone()),
        ) {
          Ok(cell) => cell,
          Err(_) => return RunStatus::Rejected,
        };
        // Reject lossy number formatting before any row writes.
        if let AutomationAction::SetNumber { value, .. } = action {
          if collab_database::rows::get_field_type_from_cell::<FieldType>(&new_cell) != Some(FieldType::Number)
            || crate::automation::automation_decimal(&NumberCellData::from(&new_cell).0)
              != crate::automation::automation_decimal(value) {
            return RunStatus::Rejected;
          }
        }
        changes.push((field_id.clone(), (*action).clone(), new_cell));
      }
      if !condition_met { return RunStatus::ConditionNotMet; }
      if changes.is_empty() { return RunStatus::NoChange; }
      let old_row = database.get_row(&row_id).await;
      if self.user.user_id().ok().map(|id| id.to_string()).as_ref() != Some(&scope.owner_id)
        || self.user.workspace_id().ok().map(|id| id.to_string()).as_ref() != Some(&scope.workspace_id) {
        return RunStatus::Denied;
      }
      let expected: Vec<_> = changes.iter().map(|(id, action, _)| (id.clone(), action.clone())).collect();
      database.update_row(row_id.clone(), |row_update| {
        row_update.set_last_modified(timestamp()).update_cells(|cells| {
          let _ = changes
            .into_iter()
            .fold(cells, |cells, (id, _, cell)| cells.insert(&id, cell));
        });
      }).await;
      let mut status = RunStatus::Accepted;
      for (id, action) in &expected {
        let readback = database.get_cell(id, &row_id).await.cell;
        let matches = readback.as_ref().is_some_and(|cell| match action {
          AutomationAction::SetCheckbox { checked, .. } =>
            collab_database::rows::get_field_type_from_cell::<FieldType>(cell) == Some(FieldType::Checkbox)
              && CheckboxCellDataPB::from(cell).is_checked == *checked,
          AutomationAction::SetText { text, .. } =>
            collab_database::rows::get_field_type_from_cell::<FieldType>(cell) == Some(FieldType::RichText)
              && StringCellData::from(cell).0 == *text,
          AutomationAction::SetNumber { value, .. } =>
            collab_database::rows::get_field_type_from_cell::<FieldType>(cell) == Some(FieldType::Number)
              && crate::automation::automation_decimal(&NumberCellData::from(cell).0)
                == crate::automation::automation_decimal(value),
        });
        if !matches { status = RunStatus::Uncertain; }
      }
      (old_row, status, expected.into_iter().map(|(id, _)| id).collect::<Vec<_>>())
    };
    for field_id in changed_fields {
      self.did_update_row(&scope.view_id, &row_id, &field_id, Some(old_row.clone())).await;
    }
    status
  }

  /// Applies one changeset to a field across distinct rows.
  ///
  /// The full request is checked before writes start so invalid changesets do
  /// not cause a predictable mid-batch failure. Rows are then updated one at a
  /// time through the standard cell update path. The operation is deliberately
  /// not atomic: storage errors after earlier successful writes are returned in
  /// `failed_row_ids`, alongside those already written in `updated_row_ids`.
  pub async fn bulk_update_cells(
    &self,
    view_id: &str,
    field_id: &str,
    row_ids: &[String],
    cell_changeset: &str,
  ) -> FlowyResult<BulkCellUpdateResultPB> {
    if field_id.is_empty() {
      return Err(ErrorCode::FieldIdIsEmpty.into());
    }
    if row_ids.len() > MAX_BULK_CELL_UPDATE_ROWS {
      return Err(
        FlowyError::from(ErrorCode::InvalidParams).with_context(format!(
          "Bulk cell updates are limited to {MAX_BULK_CELL_UPDATE_ROWS} rows per request"
        )),
      );
    }

    // Keep the first occurrence order so callers can reconcile the response
    // with the selection, while ensuring every ID appears in one result list.
    let mut seen_row_ids = HashSet::with_capacity(row_ids.len());
    let row_ids = row_ids
      .iter()
      .filter(|row_id| seen_row_ids.insert(row_id.as_str()))
      .cloned()
      .collect::<Vec<_>>();

    let (preflighted_row_ids, mut failed_row_ids, expected_type) = {
      let database = self.database.read().await;
      let field = database.get_field(field_id).ok_or_else(|| {
        FlowyError::record_not_found()
          .with_context(format!("Field with id:{field_id} not found for bulk update"))
      })?;
      ensure_supported_field_type(&field)?;
      let field_type = FieldType::from(field.field_type);
      if matches!(field_type, FieldType::CreatedTime | FieldType::LastEditedTime) {
        return Err(FlowyError::from(ErrorCode::FieldInvalidOperation)
          .with_context("Created and last-edited fields cannot be bulk edited"));
      }
      if TypeOptionCellExt::new(&field, Some(self.cell_cache.clone()))
        .get_type_option_cell_data_handler()
        .is_none()
      {
        return Err(FlowyError::from(ErrorCode::FieldInvalidOperation)
          .with_context(format!("Field with id:{field_id} has no cell update handler")));
      }

      let mut preflighted_row_ids = Vec::with_capacity(row_ids.len());
      let mut failed_row_ids = Vec::new();
      for row_id in row_ids {
        let collab_row_id = RowId::from(row_id.clone());
        if !database.contains_row(view_id, &collab_row_id) {
          failed_row_ids.push(row_id.clone());
          continue;
        }

        let cell = database.get_cell(field_id, &collab_row_id).await.cell;
        let checked = decode_bulk_cell_changeset(&field, cell.as_ref(), cell_changeset)
          .and_then(|changeset| apply_cell_changeset(changeset, cell, &field, Some(self.cell_cache.clone())));
        match checked {
          Ok(_) => preflighted_row_ids.push(row_id.clone()),
          Err(error) => {
            warn!(row_id = %row_id, error = %error, "Bulk cell update preflight failed");
            failed_row_ids.push(row_id.clone());
          },
        }
      }
      (preflighted_row_ids, failed_row_ids, field_type)
    };

    let mut updated_row_ids = Vec::with_capacity(preflighted_row_ids.len());
    for row_id in preflighted_row_ids {
      let collab_row_id = RowId::from(row_id.clone());
      match self
        .update_cell_with_changeset_in_view(
          view_id,
          &collab_row_id,
          field_id,
          cell_changeset,
          expected_type,
        )
        .await
      {
        Ok(()) => updated_row_ids.push(row_id),
        Err(error) => {
          warn!(row_id = %row_id, error = %error, "Bulk cell update write failed");
          failed_row_ids.push(row_id);
        },
      }
    }

    Ok(BulkCellUpdateResultPB {
      updated_row_ids,
      failed_row_ids,
    })
  }

  /// Update a cell in the database.
  /// This will notify all views that the cell has been updated.
  #[instrument(level = "trace", skip_all)]
  pub async fn update_cell(
    &self,
    view_id: &str,
    row_id: &RowId,
    field_id: &str,
    new_cell: Cell,
  ) -> FlowyResult<()> {
    self.init_database_row(row_id).await?;
    trace!("[Database Row]: update cell: {:?}", new_cell);
    let old_row = {
      let mut database = self.database.write().await;
      let field = database.get_field(field_id).ok_or_else(|| {
        FlowyError::record_not_found().with_context(format!("Field {field_id} not found"))
      })?;
      ensure_supported_field_type(&field)?;
      let old_row = if database.contains_row(view_id, row_id) {
        Some(database.get_row(row_id).await)
      } else {
        None
      };
      database.update_row(row_id.clone(), |row_update| {
        row_update
          .set_last_modified(timestamp())
          .update_cells(|cell_update| {
            cell_update.insert(field_id, new_cell);
          });
      })
      .await;
      old_row
    };

    self
      .did_update_row(view_id, row_id, field_id, old_row)
      .await;

    Ok(())
  }

  pub async fn update_row<F>(&self, row_id: RowId, modify: F) -> FlowyResult<()>
  where
    F: FnOnce(RowUpdate),
  {
    self.init_database_row(&row_id).await?;
    self.database.write().await.update_row(row_id, modify).await;
    Ok(())
  }

  pub async fn clear_cell(&self, view_id: &str, row_id: RowId, field_id: &str) -> FlowyResult<()> {
    self.init_database_row(&row_id).await?;
    let old_row = {
      let mut database = self.database.write().await;
      let field = database.get_field(field_id).ok_or_else(|| {
        FlowyError::record_not_found().with_context(format!("Field {field_id} not found"))
      })?;
      ensure_supported_field_type(&field)?;
      let old_row = if database.contains_row(view_id, &row_id) {
        Some(database.get_row(&row_id).await)
      } else {
        None
      };
      database.update_row(row_id.clone(), |row_update| {
        row_update
          .set_last_modified(timestamp())
          .update_cells(|cell_update| {
            cell_update.clear(field_id);
          });
      })
      .await;
      old_row
    };

    self
      .did_update_row(view_id, &row_id, field_id, old_row)
      .await;

    Ok(())
  }

  async fn did_update_row(
    &self,
    view_id: &str,
    row_id: &RowId,
    field_id: &str,
    old_row: Option<Row>,
  ) {
    let option_row = self.get_row(view_id, row_id).await;
    let field_type = self
      .database
      .read()
      .await
      .get_field(field_id)
      .map(|field| field.field_type);

    if let Some(row) = option_row {
      for view in self.database_views.editors().await {
        view
          .v_did_update_row(&old_row, &row, Some(field_id.to_owned()))
          .await;

        let field_id = field_id.to_string();
        tokio::spawn(async move {
          view.v_update_calculate(&field_id).await;
        });
      }

      if let Some(field_type) = field_type {
        if FieldType::from(field_type) == FieldType::Media {
          self
            .did_update_attachments(view_id, row_id, field_id, old_row.clone())
            .await;
        }
      }
    }
  }

  async fn did_update_attachments(
    &self,
    view_id: &str,
    row_id: &RowId,
    field_id: &str,
    old_row: Option<Row>,
  ) {
    let field = self.get_field(field_id).await;
    if let Some(field) = field {
      let handler = TypeOptionCellExt::new(&field, None)
        .get_type_option_cell_data_handler_with_field_type(FieldType::Media);
      if handler.is_none() {
        return;
      }
      let handler = handler.unwrap();

      let cell = self.get_cell(field_id, row_id).await;
      let new_count = match cell {
        Some(cell) => {
          let data = handler
            .handle_get_boxed_cell_data(&cell, &field)
            .and_then(|cell_data| cell_data.unbox_or_none())
            .unwrap_or_else(MediaCellData::default);

          data.files.len() as i64
        },
        None => 0,
      };

      let old_cell = old_row.and_then(|row| row.cells.get(field_id).cloned());
      let old_count = match old_cell {
        Some(old_cell) => {
          let data = handler
            .handle_get_boxed_cell_data(&old_cell, &field)
            .and_then(|cell_data| cell_data.unbox_or_none())
            .unwrap_or_else(MediaCellData::default);

          data.files.len() as i64
        },
        None => 0,
      };

      if new_count != old_count {
        let attachment_count = self
          .get_row_meta(view_id, row_id)
          .await
          .and_then(|meta| meta.attachment_count);

        let new_attachment_count = match attachment_count {
          Some(attachment_count) => attachment_count + new_count - old_count,
          None => new_count,
        };

        self
          .update_row_meta(
            row_id,
            UpdateRowMetaParams {
              id: row_id.clone().into_inner(),
              view_id: view_id.to_string(),
              cover: None,
              icon_url: None,
              is_document_empty: None,
              attachment_count: Some(new_attachment_count),
            },
          )
          .await;
      }
    }
  }

  pub async fn get_auto_updated_fields_changesets(
    &self,
    view_id: &str,
    row_id: RowId,
  ) -> Vec<CellChangesetNotifyPB> {
    // Get all auto updated fields. It will be used to notify the frontend
    // that the fields have been updated.
    let auto_updated_fields = self.get_auto_updated_fields(view_id).await;

    // Collect all the updated field's id. Notify the frontend that all of them have been updated.
    let auto_updated_field_ids = auto_updated_fields
      .into_iter()
      .map(|field| field.id)
      .collect::<Vec<String>>();
    auto_updated_field_ids
      .into_iter()
      .map(|field_id| CellChangesetNotifyPB {
        view_id: view_id.to_string(),
        row_id: row_id.clone().into_inner(),
        field_id,
      })
      .collect()
  }

  /// Just create an option for the field's type option. The option is save to the database.
  pub async fn create_select_option(
    &self,
    field_id: &str,
    option_name: String,
  ) -> Option<SelectOptionPB> {
    let field = self.database.read().await.get_field(field_id)?;
    let type_option = select_type_option_from_field(&field).ok()?;
    let select_option = type_option.create_option(&option_name);
    Some(SelectOptionPB::from(select_option))
  }

  /// Insert the options into the field's type option and update the cell content with the new options.
  /// Only used for single select and multiple select.
  pub async fn insert_select_options(
    &self,
    view_id: &str,
    field_id: &str,
    row_id: RowId,
    options: Vec<SelectOptionPB>,
  ) -> FlowyResult<()> {
    let mut database = self.database.write().await;
    let field = database.get_field(field_id).ok_or_else(|| {
      FlowyError::record_not_found().with_context(format!("Field with id:{} not found", &field_id))
    })?;
    debug_assert!(FieldType::from(field.field_type).is_select_option());

    let mut type_option = select_type_option_from_field(&field)?;
    let cell_changeset = SelectOptionCellChangeset {
      insert_option_ids: options.iter().map(|option| option.id.clone()).collect(),
      ..Default::default()
    };
    options
      .into_iter()
      .for_each(|option| type_option.insert_option(option.into()));

    // Update the field's type option
    let view_editors = self.database_views.editors().await;
    update_field_type_option_fn(&mut database, type_option.to_type_option_data(), &field).await?;
    drop(database);

    for view_editor in view_editors {
      view_editor.v_did_update_field_type_option(&field).await?;
    }

    // Insert the options into the cell
    self
      .update_cell_with_changeset(view_id, &row_id, field_id, BoxAny::new(cell_changeset))
      .await?;
    Ok(())
  }

  pub async fn delete_select_options(
    &self,
    view_id: &str,
    field_id: &str,
    row_id: RowId,
    options: Vec<SelectOptionPB>,
  ) -> FlowyResult<()> {
    let mut database = self.database.write().await;
    let field = match database.get_field(field_id) {
      Some(field) => Ok(field),
      None => {
        let msg = format!("Field with id:{} not found", &field_id);
        Err(FlowyError::internal().with_context(msg))
      },
    }?;
    let mut type_option = select_type_option_from_field(&field)?;
    let cell_changeset = SelectOptionCellChangeset {
      delete_option_ids: options.iter().map(|option| option.id.clone()).collect(),
      ..Default::default()
    };

    for option in options {
      type_option.delete_option(&option.id);
    }

    let view_editors = self.database_views.editors().await;
    update_field_type_option_fn(&mut database, type_option.to_type_option_data(), &field).await?;

    // Drop the database write lock ASAP
    drop(database);

    for view_editor in view_editors {
      view_editor.v_did_update_field_type_option(&field).await?;
    }

    self
      .update_cell_with_changeset(view_id, &row_id, field_id, BoxAny::new(cell_changeset))
      .await?;
    Ok(())
  }

  pub async fn set_checklist_options(
    &self,
    view_id: &str,
    row_id: RowId,
    field_id: &str,
    changeset: ChecklistCellChangeset,
  ) -> FlowyResult<()> {
    let field = self
      .database
      .read()
      .await
      .get_field(field_id)
      .ok_or_else(|| {
        FlowyError::record_not_found()
          .with_context(format!("Field with id:{} not found", &field_id))
      })?;
    debug_assert!(FieldType::from(field.field_type).is_checklist());

    self
      .update_cell_with_changeset(view_id, &row_id, field_id, BoxAny::new(changeset))
      .await?;
    Ok(())
  }

  #[tracing::instrument(level = "trace", skip_all, err)]
  pub async fn load_groups(&self, view_id: &str) -> FlowyResult<RepeatedGroupPB> {
    let view = self.database_views.get_or_init_view_editor(view_id).await?;
    let groups = view.v_load_groups().await.unwrap_or_default();
    Ok(RepeatedGroupPB { items: groups })
  }

  #[tracing::instrument(level = "trace", skip_all, err)]
  pub async fn load_group_summaries(
    &self,
    view_id: &str,
  ) -> FlowyResult<RepeatedGroupSummaryPB> {
    let view = self.database_views.get_or_init_view_editor(view_id).await?;
    let items = view.v_load_group_summaries().await.unwrap_or_default();
    Ok(RepeatedGroupSummaryPB { items })
  }

  #[tracing::instrument(level = "trace", skip_all, err)]
  pub async fn load_group_rows_page(
    &self,
    view_id: &str,
    group_id: &str,
    offset: usize,
    limit: usize,
    revision: &str,
  ) -> FlowyResult<GroupRowsPagePB> {
    if limit == 0 {
      return Err(FlowyError::from(ErrorCode::InvalidParams));
    }
    let view = self.database_views.get_or_init_view_editor(view_id).await?;
    view
      .v_get_group_rows_page(
        group_id,
        offset,
        limit.min(MAX_GROUP_ROWS_PAGE_SIZE as usize),
        revision,
      )
      .await
  }

  #[tracing::instrument(level = "trace", skip_all, err)]
  pub async fn get_group(&self, view_id: &str, group_id: &str) -> FlowyResult<GroupPB> {
    let view = self.database_views.get_or_init_view_editor(view_id).await?;
    let group = view.v_get_group(group_id).await?;
    Ok(group)
  }

  #[tracing::instrument(level = "trace", skip_all, err)]
  pub async fn move_group(
    &self,
    view_id: &str,
    from_group: &str,
    to_group: &str,
  ) -> FlowyResult<()> {
    // Do nothing if the group is the same
    if from_group == to_group {
      return Ok(());
    }

    let view = self.database_views.get_or_init_view_editor(view_id).await?;
    view.v_move_group(from_group, to_group).await?;
    Ok(())
  }

  pub async fn group_by_field(&self, view_id: &str, field_id: &str) -> FlowyResult<()> {
    let view = self.database_views.get_or_init_view_editor(view_id).await?;
    view.v_group_by_field(field_id).await?;
    Ok(())
  }

  pub async fn create_group(&self, view_id: &str, name: &str) -> FlowyResult<()> {
    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    view_editor.v_create_group(name).await?;
    Ok(())
  }

  #[tracing::instrument(level = "trace", skip_all)]
  pub async fn set_layout_setting(
    &self,
    view_id: &str,
    layout_setting: LayoutSettingChangeset,
  ) -> FlowyResult<()> {
    let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
    view_editor.v_set_layout_settings(layout_setting).await?;
    Ok(())
  }

  pub async fn get_layout_setting(
    &self,
    view_id: &str,
    layout_ty: DatabaseLayout,
  ) -> Option<LayoutSettingParams> {
    let view = self
      .database_views
      .get_or_init_view_editor(view_id)
      .await
      .ok()?;
    let layout_setting = view.v_get_layout_settings(&layout_ty).await;
    Some(layout_setting)
  }

  #[tracing::instrument(level = "trace", skip_all)]
  pub async fn get_all_calendar_events(&self, view_id: &str) -> Vec<CalendarEventPB> {
    match self.database_views.get_or_init_view_editor(view_id).await {
      Ok(view) => view.v_get_all_calendar_events().await.unwrap_or_default(),
      Err(_) => {
        warn!("Can not find the view: {}", view_id);
        vec![]
      },
    }
  }

  #[tracing::instrument(level = "trace", skip_all)]
  pub async fn get_all_no_date_calendar_events(
    &self,
    view_id: &str,
  ) -> FlowyResult<Vec<NoDateCalendarEventPB>> {
    let _database_view = self.database_views.get_or_init_view_editor(view_id).await?;
    Ok(vec![])
  }

  #[tracing::instrument(level = "trace", skip_all)]
  pub async fn get_calendar_event(&self, view_id: &str, row_id: RowId) -> Option<CalendarEventPB> {
    let view = self
      .database_views
      .get_or_init_view_editor(view_id)
      .await
      .ok()?;
    view.v_get_calendar_event(row_id).await
  }

  #[tracing::instrument(level = "trace", skip_all, err)]
  async fn notify_did_insert_database_field(&self, field: Field, index: usize) -> FlowyResult<()> {
    let database_id = self.database.read().await.get_database_id();
    let index_field = IndexFieldPB {
      field: FieldPB::new(field),
      index: index as i32,
    };
    let notified_changeset = DatabaseFieldChangesetPB::insert(&database_id, vec![index_field]);
    let _ = self.notify_did_update_database(notified_changeset).await;
    Ok(())
  }

  async fn notify_did_update_database(
    &self,
    changeset: DatabaseFieldChangesetPB,
  ) -> FlowyResult<()> {
    let views = self.database.read().await.get_all_database_views_meta();
    for view in views {
      database_notification_builder(&view.id, DatabaseNotification::DidUpdateFields)
        .payload(changeset.clone())
        .send();
    }

    Ok(())
  }

  pub async fn get_database_view_setting(
    &self,
    view_id: &str,
  ) -> FlowyResult<DatabaseViewSettingPB> {
    let view = self
      .database
      .read()
      .await
      .get_view(view_id)
      .ok_or_else(|| {
        FlowyError::record_not_found()
          .with_context(format!("Can't find the database view:{}", view_id))
      })?;
    Ok(database_view_setting_pb_from_view(view))
  }

  pub async fn close_database(&self) {
    info!("[Database]: {} close", self.database_id);
    let token = CancellationToken::new();
    let cloned_finalized_rows = self.finalized_rows.clone();
    self
      .un_finalized_rows_cancellation
      .store(Some(Arc::new(token.clone())));
    tokio::spawn(async move {
      // Using select! to concurrently run two asynchronous futures:
      // 1. Wait for 30 seconds, then invalidate all the finalized rows.
      // 2. If the cancellation token (`token`) is triggered before the 30 seconds expire,
      //    cancel the invalidation action and do nothing.
      select! {
        _ = tokio::time::sleep(Duration::from_secs(30)) => {
          for (row_id, row) in cloned_finalized_rows.iter() {
            remove_row_sync_plugin(row_id.as_str(), row).await;
          }
          cloned_finalized_rows.invalidate_all();
        },
        _ = token.cancelled() => {
          trace!("Invalidate action cancelled");
        }
      }
    });

    let cancellation = self.database_cancellation.read().await;
    if let Some(cancellation) = &*cancellation {
      info!("Cancel database operation");
      cancellation.cancel();
    }
  }

  /// Open database view
  /// When opening database view, it will load database rows from remote if they are not exist in local disk.
  /// After load all rows, it will apply filters and sorts to the rows.
  ///
  /// If notify_finish is not None, it will send a notification to the sender when the opening process is complete.
  pub async fn open_database_view(
    &self,
    view_id: &str,
    notify_finish: Option<tokio::sync::oneshot::Sender<()>>,
  ) -> FlowyResult<DatabasePB> {
    if let Some(un_finalized_rows_token) = self.un_finalized_rows_cancellation.load_full() {
      un_finalized_rows_token.cancel();
    }

    let (tx, rx) = oneshot::channel();
    self.opening_ret_txs.write().await.push(tx);
    // Check if the database is currently being opened
    if self.is_loading_rows.load_full().is_none() {
      self
        .is_loading_rows
        .store(Some(Arc::new(broadcast::channel(500).0)));
      let view_layout = self.database.read().await.get_database_view_layout(view_id);
      let new_token = CancellationToken::new();
      if let Some(old_token) = self
        .database_cancellation
        .write()
        .await
        .replace(new_token.clone())
      {
        old_token.cancel();
      }

      let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
      let row_orders = view_editor.get_all_row_orders().await?;
      view_editor.set_row_orders(row_orders.clone()).await;

      // Collect database details in a single block holding the `read` lock
      let (database_id, fields) = {
        let database = self.database.read().await;
        (
          database.get_database_id(),
          database
            .get_all_field_orders()
            .into_iter()
            .map(FieldIdPB::from)
            .collect::<Vec<_>>(),
        )
      };

      // the order_rows are not filtered and sorted yet
      let mut order_rows = row_orders
        .iter()
        .map(|row_order| RowMetaPB::from(row_order.clone()))
        .collect::<Vec<RowMetaPB>>();

      trace!(
        "[Database]: database: {}, num fields: {}, num rows: {}",
        database_id,
        fields.len(),
        order_rows.len()
      );

      let view_editor = self.database_views.get_or_init_view_editor(view_id).await?;
      let blocking_read = notify_finish.is_some() || order_rows.len() < 50;

      let (tx, rx) = oneshot::channel();
      self
        .async_load_rows(view_editor, Some(tx), new_token, blocking_read, row_orders)
        .await;
      if blocking_read {
        // the rows returned here are applied with filters and sorts
        if let Ok(rows) = rx.await {
          order_rows = rows
            .into_iter()
            .map(|row| RowMetaPB::from(row.as_ref()))
            .collect();
        }
      }

      if let Some(tx) = notify_finish {
        let _ = tx.send(());
      }

      let result = Ok(DatabasePB {
        id: database_id,
        fields,
        rows: order_rows,
        layout_type: view_layout.into(),
      });
      // Mark that the opening process is complete
      if let Some(tx) = self.is_loading_rows.load_full() {
        let _ = tx.send(());
      }
      self.is_loading_rows.store(None);
      // Collect all waiting tasks and send the result
      let txs = std::mem::take(&mut *self.opening_ret_txs.write().await);
      for tx in txs {
        let _ = tx.send(result.clone());
      }
    }

    // Wait for the result or timeout after 60 seconds
    match tokio::time::timeout(Duration::from_secs(60), rx).await {
      Ok(result) => result.map_err(internal_error)?,
      Err(_) => Err(FlowyError::internal().with_context("Timeout while opening database view")),
    }
  }

  async fn async_load_rows(
    &self,
    view_editor: Arc<DatabaseViewEditor>,
    notify_finish: Option<Sender<Vec<Arc<Row>>>>,
    new_token: CancellationToken,
    blocking_read: bool,
    original_row_orders: Vec<RowOrder>,
  ) {
    trace!(
      "[Database]: start loading rows, blocking: {}",
      blocking_read
    );
    let cloned_database = Arc::downgrade(&self.database);
    let fields = self.get_fields(&view_editor.view_id, None).await;
    tokio::spawn(async move {
      let apply_filter_and_sort =
        |mut loaded_rows: Vec<Arc<Row>>, view_editor: Arc<DatabaseViewEditor>| async move {
          for loaded_row in loaded_rows.iter() {
            view_editor
              .row_by_row_id
              .insert(loaded_row.id.to_string(), loaded_row.clone());
          }

          if view_editor.has_filters().await {
            trace!("[Database]: filtering rows:{}", loaded_rows.len());
            if blocking_read {
              loaded_rows = view_editor.v_filter_rows(loaded_rows).await;
            } else {
              view_editor.v_filter_rows_and_notify(&mut loaded_rows).await;
            }
          } else {
            trace!("[Database]: no filter to apply");
          }

          if view_editor.has_sorts().await {
            trace!("[Database]: sorting rows:{}", loaded_rows.len());
            if blocking_read {
              view_editor.v_sort_rows(&mut loaded_rows).await;
            } else {
              view_editor.v_sort_rows_and_notify(&mut loaded_rows).await;
            }
            loaded_rows
          } else {
            trace!("[Database]: no sort to apply");
            // if there are no sorts, use the original row orders to sort the loaded rows
            let mut map = loaded_rows
              .into_iter()
              .map(|row| (row.id.clone(), row))
              .collect::<HashMap<RowId, Arc<Row>>>();

            let mut order_rows = vec![];
            for row_order in original_row_orders {
              if let Some(row) = map.remove(&row_order.id) {
                order_rows.push(row);
              }
            }
            order_rows
          }
        };

      let mut loaded_rows = vec![];
      const CHUNK_SIZE: usize = 10;
      let row_orders = view_editor.row_orders.read().await;
      let row_orders_chunks = row_orders.chunks(CHUNK_SIZE).collect::<Vec<_>>();

      // Iterate over chunks and load rows concurrently
      for chunk_row_orders in row_orders_chunks {
        // Check if the database is still available
        let database = match cloned_database.upgrade() {
          None => break, // If the database is dropped, stop the operation
          Some(database) => database,
        };

        let row_ids = chunk_row_orders
          .iter()
          .map(|row_order| row_order.id.clone())
          .collect();

        let new_loaded_rows: Vec<Arc<Row>> = database
          .read()
          .await
          .init_database_rows(row_ids, chunk_row_orders.len(), None)
          .filter_map(|result| async {
            let database_row = result.ok()?;
            let read_guard = database_row.read().await;
            read_guard.get_row().map(Arc::new)
          })
          .collect()
          .await;
        loaded_rows.extend(new_loaded_rows);

        // Check for cancellation after each chunk
        if new_token.is_cancelled() {
          info!("[Database]: stop loading database rows");
          return;
        }
        yield_now().await;
      }
      drop(row_orders);

      info!(
        "[Database]: Finish loading all rows: {}, blocking: {}",
        loaded_rows.len(),
        blocking_read
      );
      let loaded_rows = apply_filter_and_sort(loaded_rows, view_editor.clone()).await;
      // Update calculation values
      let calculate_rows = loaded_rows.clone();
      if let Some(notify_finish) = notify_finish {
        let _ = notify_finish.send(loaded_rows);
      }
      tokio::spawn(async move {
        let _ = view_editor.v_calculate_rows(fields, calculate_rows).await;
      });
    });
  }

  pub async fn export_csv(&self, style: CSVFormat) -> FlowyResult<String> {
    let database = self.database.clone();
    let database_guard = database.read().await;
    let csv = CSVExport
      .export_database(&database_guard, style)
      .await
      .map_err(internal_error)?;
    Ok(csv)
  }

  pub async fn get_field_settings(
    &self,
    view_id: &str,
    field_ids: Vec<String>,
  ) -> FlowyResult<Vec<FieldSettings>> {
    let view = self.database_views.get_or_init_view_editor(view_id).await?;

    let field_settings = view
      .v_get_field_settings(&field_ids)
      .await
      .into_values()
      .collect();

    Ok(field_settings)
  }

  pub async fn get_all_field_settings(&self, view_id: &str) -> FlowyResult<Vec<FieldSettings>> {
    let field_ids = self
      .get_fields(view_id, None)
      .await
      .iter()
      .map(|field| field.id.clone())
      .collect();

    self.get_field_settings(view_id, field_ids).await
  }

  pub async fn update_field_settings_with_changeset(
    &self,
    params: FieldSettingsChangesetPB,
  ) -> FlowyResult<()> {
    let view = self
      .database_views
      .get_or_init_view_editor(&params.view_id)
      .await?;
    view.v_update_field_settings(params).await?;

    Ok(())
  }

  pub async fn get_related_database_id(&self, field_id: &str) -> FlowyResult<String> {
    let mut field = self
      .database
      .read()
      .await
      .get_fields(Some(vec![field_id.to_string()]));
    let field = field.pop().ok_or(FlowyError::internal())?;

    let type_option = field
      .get_type_option::<RelationTypeOption>(FieldType::Relation)
      .ok_or(FlowyError::record_not_found())?;

    Ok(type_option.database_id)
  }

  pub async fn get_row_index(&self, view_id: &str, row_id: &RowId) -> Option<usize> {
    self.database.read().await.get_row_index(view_id, row_id)
  }

  pub async fn get_row_order_at_index(&self, view_id: &str, index: u32) -> Option<RowOrder> {
    self
      .database
      .read()
      .await
      .get_row_order_at_index(view_id, index)
      .await
  }

  pub async fn get_related_rows(
    &self,
    row_ids: Option<Vec<String>>,
  ) -> FlowyResult<Vec<RelatedRowDataPB>> {
    let database = self.database.read().await;
    let primary_field = Arc::new(
      database
        .get_primary_field()
        .ok_or_else(|| FlowyError::internal().with_context("Primary field is not exist"))?,
    );

    let handler = Arc::new(
      TypeOptionCellExt::new(&primary_field, Some(self.cell_cache.clone()))
        .get_type_option_cell_data_handler_with_field_type(FieldType::RichText)
        .ok_or(FlowyError::internal())?,
    );

    match row_ids {
      None => {
        let mut row_data = vec![];
        let rows_stream = database.get_all_rows(10, None).await;
        pin_mut!(rows_stream);
        while let Some(result) = rows_stream.next().await {
          if let Ok(row) = result {
            let title = database
              .get_cell(&primary_field.id, &row.id)
              .await
              .cell
              .and_then(|cell| handler.handle_get_boxed_cell_data(&cell, &primary_field))
              .and_then(|cell_data| cell_data.unbox_or_none())
              .unwrap_or_else(|| StringCellData("".to_string())); // Default to empty string

            row_data.push(RelatedRowDataPB {
              row_id: row.id.to_string(),
              name: title.0,
            });
          }
        }

        Ok(row_data)
      },
      Some(row_ids) => {
        if row_ids.is_empty() {
          return Ok(vec![]);
        }
        // Like the full-list path, use the owning database's inline ordering
        // as the source of current membership before trying to load a row.
        let live = database
          .get_all_row_orders()
          .await
          .into_iter()
          .map(|order| order.id.to_string())
          .collect::<HashSet<_>>();
        let mut database_rows = vec![];
        for row_id in scoped_related_row_ids(row_ids, &live) {
          let row_id = RowId::from(row_id);
          if let Some(database_row) = database.get_or_init_database_row(&row_id).await {
            database_rows.push(database_row);
          }
        }

        let row_data_futures = database_rows.into_iter().map(|database_row| {
          let handler = handler.clone();
          let cloned_primary_field = primary_field.clone();
          async move {
            let row_id = database_row.read().await.row_id.to_string();
            let title = database_row
              .read()
              .await
              .get_cell(&cloned_primary_field.id)
              .and_then(|cell| handler.handle_get_boxed_cell_data(&cell, &cloned_primary_field))
              .and_then(|cell_data| cell_data.unbox_or_none())
              .unwrap_or_else(|| StringCellData("".to_string()));

            RelatedRowDataPB {
              row_id,
              name: title.0,
            }
          }
        });
        let row_data = join_all(row_data_futures).await;
        Ok(row_data)
      },
    }
  }

  pub async fn get_prompts_from_database(
    &self,
    config: &CustomPromptDatabaseConfigPB,
  ) -> Result<Vec<CustomPromptPB>, FlowyError> {
    let fields = self.get_fields(&config.view_id, None).await;

    let primary_field = fields
      .iter()
      .find(|field| field.id == config.title_field_id)
      .ok_or_else(|| FlowyError::internal().with_context("Cannot find primary field"))?;
    let content_field = fields
      .iter()
      .find(|field| {
        field.id == config.content_field_id && field.field_type == FieldType::RichText.value()
      })
      .ok_or_else(|| FlowyError::internal().with_context("Cannot find content field"))?;
    let example_field = config.example_field_id.as_ref().and_then(|id| {
      fields
        .iter()
        .find(|field| field.id == *id && field.field_type == FieldType::RichText.value())
    });
    let category_field = config.category_field_id.as_ref().and_then(|id| {
      fields.iter().find(|field| {
        field.id == *id
          && matches!(
            FieldType::from(field.field_type),
            FieldType::RichText | FieldType::SingleSelect | FieldType::MultiSelect
          )
      })
    });

    fn extract_cell_value(row: &Row, field: &Field) -> Option<String> {
      row
        .cells
        .get(&field.id)
        .map(|cell| stringify_cell(cell, field))
    }

    let custom_prompts = self
      .get_all_rows(&config.view_id)
      .await?
      .into_iter()
      .filter_map(|row| {
        let id = row.id.to_string();

        let primary_cell = row.cells.get(&primary_field.id);
        let name = primary_cell
          .map(|cell| stringify_cell(cell, primary_field))
          .unwrap_or_default();

        let content_cell = row.cells.get(&content_field.id);
        let content = content_cell.map(|cell| stringify_cell(cell, content_field))?;

        if content.is_empty() {
          return None;
        }

        let example = example_field
          .and_then(|field| extract_cell_value(&row, field))
          .unwrap_or_default();

        let category = category_field
          .and_then(|field| extract_cell_value(&row, field))
          .unwrap_or_default();

        Some(CustomPromptPB {
          id,
          name,
          content,
          example,
          category,
        })
      })
      .collect::<Vec<_>>();

    Ok(custom_prompts)
  }

  pub async fn test_custom_prompt_database_configuration(
    &self,
    view_id: &str,
  ) -> FlowyResult<CustomPromptDatabaseConfigPB> {
    let mut fields = self.get_fields(view_id, None).await;
    let view_id = view_id.to_string();

    let title_field_position = fields
      .iter()
      .position(|f| f.is_primary)
      .ok_or(FlowyError::internal().with_context("Cannot find primary field"))?;
    let title_field_id = fields.remove(title_field_position).id;

    let content_field_position = fields
      .iter()
      .position(|f| {
        f.name.to_lowercase() == "content" && f.field_type == FieldType::RichText.value()
      })
      .or_else(|| {
        fields
          .iter()
          .position(|f| f.field_type == FieldType::RichText.value())
      })
      .ok_or(FlowyError::internal().with_context("Cannot find content field"))?;
    let content_field_id = fields.remove(content_field_position).id;

    let example_field_id = fields
      .iter()
      .find(|f| f.name.to_lowercase() == "example" && f.field_type == FieldType::RichText.value())
      .map(|f| f.id.clone());

    let category_field_id = fields
      .iter()
      .find(|f| {
        f.name.to_lowercase() == "category"
          && matches!(
            FieldType::from(f.field_type),
            FieldType::RichText | FieldType::SingleSelect | FieldType::MultiSelect
          )
      })
      .map(|f| f.id.clone());

    let configuration = CustomPromptDatabaseConfigPB {
      view_id,
      title_field_id,
      content_field_id,
      example_field_id,
      category_field_id,
    };

    Ok(configuration)
  }

  async fn get_auto_updated_fields(&self, view_id: &str) -> Vec<Field> {
    self
      .database
      .read()
      .await
      .get_fields_in_view(view_id, None)
      .into_iter()
      .filter(|f| FieldType::from(f.field_type).is_auto_update())
      .collect::<Vec<Field>>()
  }

  /// Only expose this method for testing
  #[cfg(debug_assertions)]
  pub fn get_mutex_database(&self) -> &RwLock<Database> {
    &self.database
  }
}

struct DatabaseViewOperationImpl {
  database: Arc<RwLock<Database>>,
  task_scheduler: Arc<TokioRwLock<TaskDispatcher>>,
  cell_cache: CellCache,
  editor_by_view_id: Arc<RwLock<EditorByViewId>>,
  #[allow(dead_code)]
  database_cancellation: Arc<RwLock<Option<CancellationToken>>>,
}

#[async_trait]
impl DatabaseViewOperation for DatabaseViewOperationImpl {
  fn get_database(&self) -> Arc<RwLock<Database>> {
    self.database.clone()
  }

  async fn get_view(&self, view_id: &str) -> Option<DatabaseView> {
    self.database.read().await.get_view(view_id)
  }

  async fn get_fields(&self, view_id: &str, field_ids: Option<Vec<String>>) -> Vec<Field> {
    self
      .database
      .read()
      .await
      .get_fields_in_view(view_id, field_ids)
  }

  async fn get_field(&self, field_id: &str) -> Option<Field> {
    self.database.read().await.get_field(field_id)
  }

  async fn create_field(
    &self,
    view_id: &str,
    name: &str,
    field_type: FieldType,
    type_option_data: TypeOptionData,
  ) -> Field {
    let (_, field) = self.database.write().await.create_field_with_mut(
      view_id,
      name.to_string(),
      field_type.into(),
      &OrderObjectPosition::default(),
      |field| {
        field
          .type_options
          .insert(field_type.to_string(), type_option_data);
      },
      default_field_settings_by_layout_map(),
    );
    field
  }

  async fn update_field(
    &self,
    type_option_data: TypeOptionData,
    old_field: Field,
  ) -> Result<(), FlowyError> {
    let view_editors = self
      .editor_by_view_id
      .read()
      .await
      .values()
      .cloned()
      .collect::<Vec<_>>();

    //
    {
      let mut database = self.database.write().await;
      let _ = update_field_type_option_fn(&mut database, type_option_data, &old_field).await;
      drop(database);
    }

    for view_editor in view_editors {
      view_editor
        .v_did_update_field_type_option(&old_field)
        .await?;
    }
    Ok(())
  }

  async fn get_primary_field(&self) -> Option<Arc<Field>> {
    self.database.read().await.get_primary_field().map(Arc::new)
  }

  async fn index_of_row(&self, view_id: &str, row_id: &RowId) -> Option<usize> {
    self.database.read().await.index_of_row(view_id, row_id)
  }

  async fn get_row_detail(&self, view_id: &str, row_id: &RowId) -> Option<(usize, Arc<RowDetail>)> {
    let database = self.database.read().await;
    let index = database.index_of_row(view_id, row_id);
    let row_detail = database.get_row_detail(row_id).await;
    match (index, row_detail) {
      (Some(index), Some(row_detail)) => Some((index, Arc::new(row_detail))),
      _ => None,
    }
  }

  async fn get_all_rows(&self, view_id: &str, row_orders: Vec<RowOrder>) -> Vec<Arc<Row>> {
    let view_id = view_id.to_string();
    trace!("{} has total row orders: {}", view_id, row_orders.len());
    let mut all_rows = vec![];
    let read_guard = self.database.read().await;
    let rows_stream = read_guard
      .get_rows_from_row_orders(row_orders, 10, None)
      .await;
    pin_mut!(rows_stream);

    while let Some(result) = rows_stream.next().await {
      match result {
        Ok(row) => {
          all_rows.push(row);
        },
        Err(err) => error!("Error while loading rows: {}", err),
      }
    }

    trace!("total row details: {}", all_rows.len());
    all_rows.into_iter().map(Arc::new).collect()
  }

  async fn get_all_row_orders(&self, view_id: &str) -> Vec<RowOrder> {
    self.database.read().await.get_row_orders_for_view(view_id)
  }

  async fn remove_row(&self, row_id: &RowId) -> Option<Row> {
    self.database.write().await.remove_row(row_id).await
  }

  async fn get_cells_for_field(&self, view_id: &str, field_id: &str) -> Vec<RowCell> {
    let editor = self.editor_by_view_id.read().await.get(view_id).cloned();
    match editor {
      None => vec![],
      Some(editor) => editor.v_get_cells_for_field(field_id).await,
    }
  }

  async fn get_cell_in_row(&self, field_id: &str, row_id: &RowId) -> Arc<RowCell> {
    let cell = self.database.read().await.get_cell(field_id, row_id).await;
    cell.into()
  }

  async fn get_layout_for_view(&self, view_id: &str) -> DatabaseLayout {
    self.database.read().await.get_database_view_layout(view_id)
  }

  async fn get_group_setting(&self, view_id: &str) -> Vec<GroupSetting> {
    self.database.read().await.get_all_group_setting(view_id)
  }

  async fn insert_group_setting(&self, view_id: &str, setting: GroupSetting) {
    self
      .database
      .write()
      .await
      .insert_group_setting(view_id, setting);
  }

  async fn get_sort(&self, view_id: &str, sort_id: &str) -> Option<Sort> {
    self
      .database
      .read()
      .await
      .get_sort::<Sort>(view_id, sort_id)
  }

  async fn insert_sort(&self, view_id: &str, sort: Sort) {
    self.database.write().await.insert_sort(view_id, sort);
  }

  async fn move_sort(&self, view_id: &str, from_sort_id: &str, to_sort_id: &str) {
    self
      .database
      .write()
      .await
      .move_sort(view_id, from_sort_id, to_sort_id);
  }

  async fn remove_sort(&self, view_id: &str, sort_id: &str) {
    self.database.write().await.remove_sort(view_id, sort_id);
  }

  async fn get_all_sorts(&self, view_id: &str) -> Vec<Sort> {
    self.database.read().await.get_all_sorts::<Sort>(view_id)
  }

  async fn remove_all_sorts(&self, view_id: &str) {
    self.database.write().await.remove_all_sorts(view_id);
  }

  async fn get_all_calculations(&self, view_id: &str) -> Vec<Arc<Calculation>> {
    self
      .database
      .read()
      .await
      .get_all_calculations(view_id)
      .into_iter()
      .map(Arc::new)
      .collect()
  }

  async fn get_calculation(&self, view_id: &str, field_id: &str) -> Option<Calculation> {
    self
      .database
      .read()
      .await
      .get_calculation::<Calculation>(view_id, field_id)
  }

  async fn get_all_filters(&self, view_id: &str) -> Vec<Filter> {
    self
      .database
      .read()
      .await
      .get_all_filters(view_id)
      .into_iter()
      .collect()
  }

  async fn delete_filter(&self, view_id: &str, filter_id: &str) {
    self
      .database
      .write()
      .await
      .remove_filter(view_id, filter_id);
  }

  async fn insert_filter(&self, view_id: &str, filter: Filter) {
    self.database.write().await.insert_filter(view_id, &filter);
  }

  async fn save_filters(&self, view_id: &str, filters: &[Filter]) {
    self
      .database
      .write()
      .await
      .save_filters::<Filter, FilterMap>(view_id, filters);
  }

  async fn get_filter(&self, view_id: &str, filter_id: &str) -> Option<Filter> {
    self
      .database
      .read()
      .await
      .get_filter::<Filter>(view_id, filter_id)
  }

  async fn get_layout_setting(
    &self,
    view_id: &str,
    layout_ty: &DatabaseLayout,
  ) -> Option<LayoutSetting> {
    self
      .database
      .read()
      .await
      .get_layout_setting(view_id, layout_ty)
  }

  async fn insert_layout_setting(
    &self,
    view_id: &str,
    layout_ty: &DatabaseLayout,
    layout_setting: LayoutSetting,
  ) {
    self
      .database
      .write()
      .await
      .insert_layout_setting(view_id, layout_ty, layout_setting);
  }

  async fn update_layout_type(&self, view_id: &str, layout_type: &DatabaseLayout) {
    self
      .database
      .write()
      .await
      .update_layout_type(view_id, layout_type);
  }

  fn get_task_scheduler(&self) -> Arc<TokioRwLock<TaskDispatcher>> {
    self.task_scheduler.clone()
  }

  fn get_type_option_cell_handler(
    &self,
    field: &Field,
  ) -> Option<Box<dyn TypeOptionCellDataHandler>> {
    TypeOptionCellExt::new(field, Some(self.cell_cache.clone())).get_type_option_cell_data_handler()
  }

  async fn get_field_settings(
    &self,
    view_id: &str,
    field_ids: &[String],
  ) -> HashMap<String, FieldSettings> {
    let (layout_type, field_settings_map) = {
      let database = self.database.read().await;
      let layout_type = database.get_database_view_layout(view_id);
      let field_settings_map = database.get_field_settings(view_id, Some(field_ids));
      (layout_type, field_settings_map)
    };

    let default_field_settings = default_field_settings_by_layout_map()
      .get(&layout_type)
      .unwrap()
      .to_owned();

    let field_settings = field_ids
      .iter()
      .map(|field_id| {
        if !field_settings_map.contains_key(field_id) {
          let field_settings =
            FieldSettings::from_any_map(field_id, layout_type, &default_field_settings);
          (field_id.clone(), field_settings)
        } else {
          let field_settings = FieldSettings::from_any_map(
            field_id,
            layout_type,
            field_settings_map.get(field_id).unwrap(),
          );
          (field_id.clone(), field_settings)
        }
      })
      .collect();

    field_settings
  }

  async fn update_field_settings(&self, params: FieldSettingsChangesetPB) {
    let field_settings_map = self
      .get_field_settings(&params.view_id, &[params.field_id.clone()])
      .await;

    let field_settings = match field_settings_map.get(&params.field_id).cloned() {
      Some(field_settings) => field_settings,
      None => {
        let layout_type = self.get_layout_for_view(&params.view_id).await;
        let default_field_settings = default_field_settings_by_layout_map();
        let default_field_settings = default_field_settings.get(&layout_type).unwrap();
        FieldSettings::from_any_map(&params.field_id, layout_type, default_field_settings)
      },
    };

    let new_field_settings = FieldSettings {
      visibility: params
        .visibility
        .unwrap_or_else(|| field_settings.visibility.clone()),
      width: params.width.unwrap_or(field_settings.width),
      wrap_cell_content: params
        .wrap_cell_content
        .unwrap_or(field_settings.wrap_cell_content),
      ..field_settings
    };

    self.database.write().await.update_field_settings(
      &params.view_id,
      Some(vec![params.field_id]),
      new_field_settings.clone(),
    );

    database_notification_builder(
      &params.view_id,
      DatabaseNotification::DidUpdateFieldSettings,
    )
    .payload(FieldSettingsPB::from(new_field_settings))
    .send()
  }

  async fn update_calculation(&self, view_id: &str, calculation: Calculation) {
    self
      .database
      .write()
      .await
      .update_calculation(view_id, calculation)
  }

  async fn remove_calculation(&self, view_id: &str, field_id: &str) {
    self
      .database
      .write()
      .await
      .remove_calculation(view_id, field_id)
  }
}

#[tracing::instrument(level = "trace", skip_all, err)]
pub async fn update_field_type_option_fn(
  database: &mut Database,
  type_option_data: TypeOptionData,
  old_field: &Field,
) -> FlowyResult<()> {
  if type_option_data.is_empty() {
    warn!("Update type option with empty data");
    return Ok(());
  }
  let current_field = database.get_field(&old_field.id).ok_or_else(|| {
    FlowyError::record_not_found().with_context(format!("Field {} not found", old_field.id))
  })?;
  ensure_supported_field_type(&current_field)?;
  if current_field.field_type != old_field.field_type {
    return Err(FlowyError::from(ErrorCode::FieldInvalidOperation));
  }
  ensure_supported_field_type(old_field)?;
  let field_type = FieldType::from(old_field.field_type);
  database.update_field(&old_field.id, |update| {
    if old_field.is_primary {
      warn!("Cannot update primary field type");
    } else {
      update.update_type_options(|type_options_update| {
        event!(
          tracing::Level::TRACE,
          "insert type option to field type: {:?}, {:?}",
          field_type,
          type_option_data
        );
        type_options_update.insert(&field_type.to_string(), type_option_data);
      });
    }
  });

  let _ = notify_did_update_database_field(database, &old_field.id);
  Ok(())
}

fn fields_in_descriptor_order(
  database: &Database,
  view_id: &str,
  field_ids: Option<Vec<String>>,
) -> Vec<Field> {
  let field_ids = field_ids.unwrap_or_else(|| {
    database
      .get_all_field_orders()
      .into_iter()
      .map(|field| field.id)
      .collect()
  });
  database.get_fields_in_view(view_id, Some(field_ids))
}

fn field_descriptor(database: &Database, field: Field) -> FieldPB {
  // The Collab Field struct deliberately drops unknown shared-map keys.
  // This read-only projection does not write, follow, or grant access to the target.
  if FieldType::from(field.field_type) != FieldType::Relation {
    return FieldPB::new(field);
  }
  let txn = database.collab.context.transact();
  let fields: Option<MapRef> = database.collab.data.get_with_path(&txn, [DATABASE, "fields"]);
  let marker = fields
    .and_then(|fields| match fields.get(&txn, field.id.as_str()) {
      Some(YrsValue::YMap(field_map)) => field_map.get(&txn, "hambaftRelatedSubtableV1"),
      _ => None,
    })
    .and_then(|value| match value {
      YrsValue::Any(Any::String(text)) => Some(text),
      _ => None,
    });
  FieldPB::from_field_and_subtable_marker(field, marker.as_deref())
}

#[tracing::instrument(level = "trace", skip_all, err)]
fn notify_did_update_database_field(database: &Database, field_id: &str) -> FlowyResult<()> {
  let (database_id, field, views) = {
    let database_id = database.get_database_id();
    let field = database.get_field(field_id);
    let views = database.get_all_database_views_meta();
    (database_id, field, views)
  };

  if let Some(field) = field {
    let updated_field = field_descriptor(database, field);
    let notified_changeset =
      DatabaseFieldChangesetPB::update(&database_id, vec![updated_field.clone()]);

    for view in views {
      database_notification_builder(&view.id, DatabaseNotification::DidUpdateFields)
        .payload(notified_changeset.clone())
        .send();
    }

    database_notification_builder(field_id, DatabaseNotification::DidUpdateField)
      .payload(updated_field)
      .send();
  }
  Ok(())
}

async fn database_row_evict_listener(key: Arc<String>, row: Weak<RwLock<DatabaseRow>>) {
  remove_row_sync_plugin(key.as_str(), row).await
}

async fn remove_row_sync_plugin(row_id: &str, row: Weak<RwLock<DatabaseRow>>) {
  if let Some(row) = row.upgrade() {
    let should_remove = row.read().await.has_cloud_plugin();
    if should_remove {
      trace!("[Database]: un-finalize row: {}", row_id);
      row
        .write()
        .await
        .remove_plugins_for_types(vec![CollabPluginType::CloudStorage]);
    }
  }
}

#[cfg(test)]
mod unsupported_field_type_write_guard_tests {
  use super::*;

  #[test]
  fn rejects_field_types_this_native_client_would_misread_as_text() {
    for wire_type in [15, 16, 17, 18, 19, 255] {
      let field = Field::new(
        format!("field-{wire_type}"),
        "Future field".into(),
        wire_type,
        false,
      );
      assert!(
        ensure_supported_field_type(&field).is_err(),
        "wire type {wire_type}"
      );
    }
  }

  #[test]
  fn permits_field_types_implemented_by_this_native_client() {
    for wire_type in 0..=i64::from(FieldType::Media) {
      let field = Field::new(
        format!("field-{wire_type}"),
        "Supported field".into(),
        wire_type,
        false,
      );
      assert!(
        ensure_supported_field_type(&field).is_ok(),
        "wire type {wire_type}"
      );
    }
  }
}

#[cfg(test)]
mod row_initialization_tests {
  use super::ensure_row_initialized;
  use flowy_error::FlowyError;
  use std::sync::Arc;
  use std::sync::atomic::{AtomicUsize, Ordering};
  use tokio::sync::Mutex;

  #[tokio::test]
  async fn failed_initialization_is_not_cached_and_can_retry() {
    let gate = Mutex::new(());
    let cache = moka::future::Cache::new(8);
    let row = Arc::new(());
    assert!(
      ensure_row_initialized(&gate, &cache, "row", &row, || Err(FlowyError::internal()))
        .await
        .is_err()
    );
    assert!(cache.get("row").await.is_none());
    let calls = AtomicUsize::new(0);
    ensure_row_initialized(&gate, &cache, "row", &row, || {
      calls.fetch_add(1, Ordering::SeqCst);
      Ok(true)
    })
    .await
    .unwrap();
    ensure_row_initialized(&gate, &cache, "row", &row, || {
      calls.fetch_add(1, Ordering::SeqCst);
      Ok(true)
    })
    .await
    .unwrap();
    assert_eq!(calls.load(Ordering::SeqCst), 1);
  }

  #[tokio::test]
  async fn missing_cloud_plugin_allows_local_operation_and_retries() {
    let gate = Mutex::new(());
    let cache = moka::future::Cache::new(8);
    let row = Arc::new(());
    ensure_row_initialized(&gate, &cache, "row", &row, || Ok(false))
      .await
      .unwrap();
    assert!(cache.get("row").await.is_none());
    let calls = AtomicUsize::new(0);
    ensure_row_initialized(&gate, &cache, "row", &row, || {
      calls.fetch_add(1, Ordering::SeqCst);
      Ok(true)
    })
    .await
    .unwrap();
    assert_eq!(calls.load(Ordering::SeqCst), 1);
    assert!(cache.get("row").await.is_some());
  }

  #[tokio::test]
  async fn concurrent_calls_initialize_once_and_replaced_row_initializes_again() {
    let gate = Mutex::new(());
    let cache = moka::future::Cache::new(8);
    let row = Arc::new(());
    let calls = AtomicUsize::new(0);
    let initialize = || {
      calls.fetch_add(1, Ordering::SeqCst);
      Ok(true)
    };
    let (a, b) = tokio::join!(
      ensure_row_initialized(&gate, &cache, "row", &row, initialize),
      ensure_row_initialized(&gate, &cache, "row", &row, initialize),
    );
    a.unwrap();
    b.unwrap();
    assert_eq!(calls.load(Ordering::SeqCst), 1);
    let replacement = Arc::new(());
    ensure_row_initialized(&gate, &cache, "row", &replacement, initialize)
      .await
      .unwrap();
    assert_eq!(calls.load(Ordering::SeqCst), 2);
  }
}

#[cfg(test)]
mod bulk_select_tests {
  use super::*;

  fn known() -> HashSet<String> {
    ["a", "b"].into_iter().map(str::to_owned).collect()
  }

  #[test]
  fn replace_clears_old_ids_and_inserts_new_values() {
    let result = bulk_select_changeset(
      r#"{"mode":"replace","ids":["b"]}"#, false, &known(),
      vec!["a".into(), "stale".into()],
    ).unwrap();
    assert_eq!(result.insert_option_ids, vec!["b".to_string()]);
    assert_eq!(result.delete_option_ids, vec!["a".to_string(), "stale".to_string()]);
  }

  #[test]
  fn add_remove_and_clear_have_distinct_semantics() {
    let add = bulk_select_changeset(r#"{"mode":"add","ids":["a"]}"#, false, &known(), vec!["b".into()]).unwrap();
    assert!(add.delete_option_ids.is_empty());
    let remove = bulk_select_changeset(r#"{"mode":"remove","ids":["a"]}"#, false, &known(), vec![]).unwrap();
    assert!(remove.insert_option_ids.is_empty());
    assert_eq!(remove.delete_option_ids, vec!["a".to_string()]);
    let clear = bulk_select_changeset(r#"{"mode":"replace","ids":[]}"#, true, &known(), vec!["a".into()]).unwrap();
    assert_eq!(clear.delete_option_ids, vec!["a".to_string()]);
  }

  #[test]
  fn rejects_removed_options_duplicates_and_invalid_single_select_modes() {
    for input in [
      r#"{"mode":"replace","ids":["missing"]}"#,
      r#"{"mode":"replace","ids":["a","a"]}"#,
      r#"{"mode":"replace","ids":["a","b"]}"#,
      r#"{"mode":"add","ids":["a"]}"#,
    ] {
      assert!(bulk_select_changeset(input, true, &known(), vec![]).is_err());
    }
  }
}
