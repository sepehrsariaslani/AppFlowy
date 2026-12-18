use access_control::act::Action;
use actix_web::{error, web, HttpRequest, HttpResponse, Result, Scope};
use app_error::AppError;
use aws_sdk_s3::primitives::ByteStream;
use chrono::{DateTime, Utc};
use database::file::BlobKey;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use shared_entity::response::{AppResponse, AppResponseError, JsonAppResponse};
use sqlx::{FromRow, Postgres, Transaction};
use uuid::Uuid;

use crate::api::file_storage::BlobPathV1;
use crate::biz::authentication::jwt::UserUuid;
use crate::state::AppState;

const MAX_FILE_BYTES: usize = 25 * 1024 * 1024;
const PAGE_SIZE: i64 = 500;

pub fn file_explorer_scope() -> Scope {
  web::scope("/api/hambaft-file-explorer/{workspace_id}")
    .route("/items", web::get().to(list_items))
    .route("/folders", web::post().to(create_folder))
    .route("/files", web::post().to(upload_file))
    .route("/items/{id}", web::patch().to(update_item))
    .route("/items/{id}/trash", web::post().to(trash_item))
    .route("/items/{id}/restore", web::post().to(restore_item))
    .route("/items/{id}", web::delete().to(purge_item))
    .route("/items/{id}/content", web::get().to(download_file))
}

#[derive(Clone, Debug, Serialize, FromRow)]
struct ExplorerItem {
  id: Uuid,
  parent_id: Option<Uuid>,
  name: String,
  mime_type: Option<String>,
  size: i64,
  favorite: bool,
  tags: Vec<String>,
  created_at: DateTime<Utc>,
  updated_at: DateTime<Utc>,
  trashed_at: Option<DateTime<Utc>>,
  trash_root_id: Option<Uuid>,
}

#[derive(Deserialize)]
struct ItemPath {
  workspace_id: Uuid,
  id: Uuid,
}

#[derive(Deserialize)]
struct ListQuery {
  after: Option<Uuid>,
}

#[derive(Serialize)]
struct ItemPage {
  items: Vec<ExplorerItem>,
  next: Option<Uuid>,
}

#[derive(Deserialize)]
struct FolderRequest {
  name: String,
  parent_id: Option<Uuid>,
}

#[derive(Deserialize)]
struct UploadQuery {
  name: String,
  parent_id: Option<Uuid>,
}

#[derive(Deserialize)]
struct UpdateRequest {
  name: Option<String>,
  parent_id: Option<Uuid>,
  move_to_root: Option<bool>,
  favorite: Option<bool>,
  tags: Option<Vec<String>>,
}

fn invalid(message: &str) -> actix_web::Error {
  AppResponseError::from(AppError::InvalidRequest(message.to_owned())).into()
}

fn missing() -> actix_web::Error {
  error::ErrorNotFound("File explorer item not found")
}

fn db_error(err: sqlx::Error) -> actix_web::Error {
  tracing::error!("File explorer database error: {err}");
  error::ErrorInternalServerError("File explorer unavailable")
}

fn validate_name(value: &str) -> Result<String> {
  let name = value.trim();
  if name.is_empty()
    || name.chars().count() > 255
    || name == "."
    || name == ".."
    || name
      .chars()
      .any(|c| c.is_control() || c == '/' || c == '\\')
  {
    return Err(invalid("Invalid file name"));
  }
  Ok(name.to_owned())
}

fn validate_tags(values: Vec<String>) -> Result<Vec<String>> {
  if values.len() > 20 {
    return Err(invalid("Too many tags"));
  }
  let mut tags = Vec::new();
  for value in values {
    let tag = validate_name(&value)?;
    if tag.chars().count() > 40 {
      return Err(invalid("Tag is too long"));
    }
    if !tags.contains(&tag) {
      tags.push(tag);
    }
  }
  Ok(tags)
}

async fn authorize(
  state: &AppState,
  user: &UserUuid,
  workspace: &Uuid,
  action: Action,
) -> Result<i64> {
  let uid = state.user_cache.get_user_uid(user).await?;
  state
    .workspace_access_control
    .enforce_action(&uid, workspace, action)
    .await?;
  Ok(uid)
}

async fn lock_owner(tx: &mut Transaction<'_, Postgres>, workspace: Uuid, uid: i64) -> Result<()> {
  sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
    .bind(format!("hambaft-file-explorer:{workspace}:{uid}"))
    .execute(&mut **tx)
    .await
    .map_err(db_error)?;
  Ok(())
}

async fn item(
  tx: &mut Transaction<'_, Postgres>,
  workspace: Uuid,
  uid: i64,
  id: Uuid,
) -> Result<ExplorerItem> {
  sqlx::query_as::<_, ExplorerItem>(
    "SELECT id, parent_id, name, mime_type, size, favorite, tags, created_at, updated_at, trashed_at, trash_root_id
     FROM public.hambaft_file_explorer_item WHERE workspace_id=$1 AND owner_uid=$2 AND id=$3",
  ).bind(workspace).bind(uid).bind(id).fetch_optional(&mut **tx).await.map_err(db_error)?
    .ok_or_else(missing)
}

async fn check_parent(
  tx: &mut Transaction<'_, Postgres>,
  workspace: Uuid,
  uid: i64,
  parent: Option<Uuid>,
) -> Result<()> {
  if let Some(id) = parent {
    let parent = item(tx, workspace, uid, id).await?;
    if parent.mime_type.is_some() || parent.trashed_at.is_some() {
      return Err(invalid("Destination must be an active folder"));
    }
  }
  Ok(())
}

fn blob_key(workspace: Uuid, uid: i64, id: Uuid) -> BlobPathV1 {
  BlobPathV1 {
    workspace_id: workspace,
    parent_dir: format!("hambaft-explorer-{uid}"),
    file_id: id.to_string(),
  }
}

async fn list_items(
  user: UserUuid,
  workspace: web::Path<Uuid>,
  state: web::Data<AppState>,
  query: web::Query<ListQuery>,
) -> Result<JsonAppResponse<ItemPage>> {
  let workspace = workspace.into_inner();
  let uid = authorize(&state, &user, &workspace, Action::Read).await?;
  let mut items = sqlx::query_as::<_, ExplorerItem>(
    "SELECT id, parent_id, name, mime_type, size, favorite, tags, created_at, updated_at, trashed_at, trash_root_id
     FROM public.hambaft_file_explorer_item
     WHERE workspace_id=$1 AND owner_uid=$2 AND ($3::uuid IS NULL OR id>$3)
     ORDER BY id LIMIT $4",
  ).bind(workspace).bind(uid).bind(query.after).bind(PAGE_SIZE + 1)
    .fetch_all(&state.pg_pool).await.map_err(db_error)?;
  let next = if items.len() > PAGE_SIZE as usize {
    items.pop();
    items.last().map(|item| item.id)
  } else {
    None
  };
  Ok(AppResponse::Ok().with_data(ItemPage { items, next }).into())
}

async fn create_folder(
  user: UserUuid,
  workspace: web::Path<Uuid>,
  state: web::Data<AppState>,
  body: web::Json<FolderRequest>,
) -> Result<JsonAppResponse<ExplorerItem>> {
  let workspace = workspace.into_inner();
  let uid = authorize(&state, &user, &workspace, Action::Write).await?;
  let name = validate_name(&body.name)?;
  let mut tx = state.pg_pool.begin().await.map_err(db_error)?;
  lock_owner(&mut tx, workspace, uid).await?;
  check_parent(&mut tx, workspace, uid, body.parent_id).await?;
  let id = Uuid::new_v4();
  sqlx::query(
    "INSERT INTO public.hambaft_file_explorer_item (id,workspace_id,owner_uid,parent_id,name)
               VALUES ($1,$2,$3,$4,$5)",
  )
  .bind(id)
  .bind(workspace)
  .bind(uid)
  .bind(body.parent_id)
  .bind(name)
  .execute(&mut *tx)
  .await
  .map_err(db_error)?;
  let result = item(&mut tx, workspace, uid, id).await?;
  tx.commit().await.map_err(db_error)?;
  Ok(AppResponse::Ok().with_data(result).into())
}

async fn upload_file(
  user: UserUuid,
  workspace: web::Path<Uuid>,
  state: web::Data<AppState>,
  query: web::Query<UploadQuery>,
  req: HttpRequest,
  mut payload: web::Payload,
) -> Result<JsonAppResponse<ExplorerItem>> {
  let workspace = workspace.into_inner();
  let uid = authorize(&state, &user, &workspace, Action::Write).await?;
  let name = validate_name(&query.name)?;
  let mime_type = req
    .headers()
    .get("content-type")
    .and_then(|v| v.to_str().ok())
    .and_then(|v| v.parse::<mime::Mime>().ok())
    .map(|v| v.essence_str().to_owned())
    .unwrap_or_else(|| "application/octet-stream".to_owned());
  if mime_type.len() > 255 {
    return Err(invalid("Invalid content type"));
  }
  let mut bytes = Vec::new();
  while let Some(chunk) = payload.next().await {
    let chunk = chunk?;
    if chunk.len() > MAX_FILE_BYTES.saturating_sub(bytes.len()) {
      return Err(error::ErrorPayloadTooLarge("File exceeds 25 MiB"));
    }
    bytes.extend_from_slice(&chunk);
  }
  let mut tx = state.pg_pool.begin().await.map_err(db_error)?;
  lock_owner(&mut tx, workspace, uid).await?;
  check_parent(&mut tx, workspace, uid, query.parent_id).await?;
  let id = Uuid::new_v4();
  let key = blob_key(workspace, uid, id);
  let size = bytes.len();
  state
    .bucket_storage
    .put_new_blob_in_transaction(key, ByteStream::from(bytes), &mime_type, size, &mut tx)
    .await
    .map_err(AppResponseError::from)?;
  let inserted = sqlx::query(
    "INSERT INTO public.hambaft_file_explorer_item (id,workspace_id,owner_uid,parent_id,name,mime_type,size)
     VALUES ($1,$2,$3,$4,$5,$6,$7)",
  ).bind(id).bind(workspace).bind(uid).bind(query.parent_id).bind(name).bind(mime_type).bind(size as i64)
    .execute(&mut *tx).await;
  if let Err(err) = inserted {
    if let Err(cleanup) = state
      .bucket_storage
      .delete_blob_in_transaction(blob_key(workspace, uid, id), &mut tx)
      .await
    {
      tracing::error!("File explorer upload cleanup failed: {cleanup}");
    }
    return Err(db_error(err));
  }
  let result = item(&mut tx, workspace, uid, id).await?;
  tx.commit().await.map_err(db_error)?;
  Ok(AppResponse::Ok().with_data(result).into())
}

async fn update_item(
  user: UserUuid,
  path: web::Path<ItemPath>,
  state: web::Data<AppState>,
  body: web::Json<UpdateRequest>,
) -> Result<JsonAppResponse<ExplorerItem>> {
  let ItemPath {
    workspace_id: workspace,
    id,
  } = path.into_inner();
  let uid = authorize(&state, &user, &workspace, Action::Write).await?;
  let name = body.name.as_deref().map(validate_name).transpose()?;
  let tags = body.tags.clone().map(validate_tags).transpose()?;
  let root = body.move_to_root.unwrap_or(false);
  if root && body.parent_id.is_some() {
    return Err(invalid("Conflicting destinations"));
  }
  let mut tx = state.pg_pool.begin().await.map_err(db_error)?;
  lock_owner(&mut tx, workspace, uid).await?;
  let current = item(&mut tx, workspace, uid, id).await?;
  if current.trashed_at.is_some() {
    return Err(invalid("Restore the item before editing"));
  }
  if let Some(parent) = body.parent_id {
    check_parent(&mut tx, workspace, uid, Some(parent)).await?;
    let cycle: bool = sqlx::query_scalar(
      "WITH RECURSIVE ancestors AS (
        SELECT id,parent_id FROM public.hambaft_file_explorer_item
          WHERE id=$1 AND workspace_id=$2 AND owner_uid=$3
        UNION ALL
        SELECT i.id,i.parent_id FROM public.hambaft_file_explorer_item i
          JOIN ancestors a ON i.id=a.parent_id WHERE i.workspace_id=$2 AND i.owner_uid=$3
       ) SELECT EXISTS(SELECT 1 FROM ancestors WHERE id=$4)",
    )
    .bind(parent)
    .bind(workspace)
    .bind(uid)
    .bind(id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_error)?;
    if cycle {
      return Err(invalid("A folder cannot be moved into itself"));
    }
  }
  sqlx::query(
    "UPDATE public.hambaft_file_explorer_item SET name=COALESCE($4,name),
      parent_id=CASE WHEN $5 THEN NULL ELSE COALESCE($6,parent_id) END,
      favorite=COALESCE($7,favorite), tags=COALESCE($8,tags), updated_at=NOW()
     WHERE workspace_id=$1 AND owner_uid=$2 AND id=$3",
  )
  .bind(workspace)
  .bind(uid)
  .bind(id)
  .bind(name)
  .bind(root)
  .bind(body.parent_id)
  .bind(body.favorite)
  .bind(tags)
  .execute(&mut *tx)
  .await
  .map_err(db_error)?;
  let result = item(&mut tx, workspace, uid, id).await?;
  tx.commit().await.map_err(db_error)?;
  Ok(AppResponse::Ok().with_data(result).into())
}

async fn trash_item(
  user: UserUuid,
  path: web::Path<ItemPath>,
  state: web::Data<AppState>,
) -> Result<JsonAppResponse<()>> {
  let ItemPath {
    workspace_id: workspace,
    id,
  } = path.into_inner();
  let uid = authorize(&state, &user, &workspace, Action::Write).await?;
  let mut tx = state.pg_pool.begin().await.map_err(db_error)?;
  lock_owner(&mut tx, workspace, uid).await?;
  if item(&mut tx, workspace, uid, id)
    .await?
    .trashed_at
    .is_some()
  {
    return Err(invalid("Item is already in trash"));
  }
  sqlx::query(
    "WITH RECURSIVE subtree AS (
       SELECT id FROM public.hambaft_file_explorer_item WHERE id=$3 AND workspace_id=$1 AND owner_uid=$2
       UNION ALL
       SELECT i.id FROM public.hambaft_file_explorer_item i JOIN subtree s ON i.parent_id=s.id
         WHERE i.workspace_id=$1 AND i.owner_uid=$2 AND i.trashed_at IS NULL
     ) UPDATE public.hambaft_file_explorer_item SET trashed_at=NOW(),trash_root_id=$3,updated_at=NOW()
       WHERE id IN (SELECT id FROM subtree)",
  ).bind(workspace).bind(uid).bind(id).execute(&mut *tx).await.map_err(db_error)?;
  tx.commit().await.map_err(db_error)?;
  Ok(AppResponse::Ok().into())
}

async fn restore_item(
  user: UserUuid,
  path: web::Path<ItemPath>,
  state: web::Data<AppState>,
) -> Result<JsonAppResponse<()>> {
  let ItemPath {
    workspace_id: workspace,
    id,
  } = path.into_inner();
  let uid = authorize(&state, &user, &workspace, Action::Write).await?;
  let mut tx = state.pg_pool.begin().await.map_err(db_error)?;
  lock_owner(&mut tx, workspace, uid).await?;
  let current = item(&mut tx, workspace, uid, id).await?;
  if current.trash_root_id != Some(id) {
    return Err(invalid("Restore the original trashed folder"));
  }
  if let Some(parent) = current.parent_id {
    if item(&mut tx, workspace, uid, parent)
      .await?
      .trashed_at
      .is_some()
    {
      sqlx::query("UPDATE public.hambaft_file_explorer_item SET parent_id=NULL WHERE id=$1 AND workspace_id=$2 AND owner_uid=$3")
        .bind(id).bind(workspace).bind(uid).execute(&mut *tx).await.map_err(db_error)?;
    }
  }
  sqlx::query(
    "UPDATE public.hambaft_file_explorer_item SET trashed_at=NULL,trash_root_id=NULL,updated_at=NOW()
     WHERE workspace_id=$1 AND owner_uid=$2 AND trash_root_id=$3",
  ).bind(workspace).bind(uid).bind(id).execute(&mut *tx).await.map_err(db_error)?;
  tx.commit().await.map_err(db_error)?;
  Ok(AppResponse::Ok().into())
}

#[derive(FromRow)]
struct StoredDescendant {
  id: Uuid,
  mime_type: Option<String>,
  trashed_at: Option<DateTime<Utc>>,
}

async fn purge_item(
  user: UserUuid,
  path: web::Path<ItemPath>,
  state: web::Data<AppState>,
) -> Result<JsonAppResponse<()>> {
  let ItemPath {
    workspace_id: workspace,
    id,
  } = path.into_inner();
  let uid = authorize(&state, &user, &workspace, Action::Write).await?;
  let mut tx = state.pg_pool.begin().await.map_err(db_error)?;
  lock_owner(&mut tx, workspace, uid).await?;
  if item(&mut tx, workspace, uid, id).await?.trash_root_id != Some(id) {
    return Err(invalid("Move the item to trash before deleting"));
  }
  let descendants = sqlx::query_as::<_, StoredDescendant>(
    "WITH RECURSIVE subtree AS (
       SELECT id,mime_type,trashed_at FROM public.hambaft_file_explorer_item
        WHERE id=$3 AND workspace_id=$1 AND owner_uid=$2 AND trash_root_id=$3
       UNION ALL
       SELECT i.id,i.mime_type,i.trashed_at FROM public.hambaft_file_explorer_item i
        JOIN subtree s ON i.parent_id=s.id WHERE i.workspace_id=$1 AND i.owner_uid=$2 AND i.trash_root_id=$3
     ) SELECT * FROM subtree",
  ).bind(workspace).bind(uid).bind(id).fetch_all(&mut *tx).await.map_err(db_error)?;
  if descendants.iter().any(|entry| entry.trashed_at.is_none()) {
    return Err(invalid("Folder contains active items"));
  }
  for entry in &descendants {
    if entry.mime_type.is_some() {
      state
        .bucket_storage
        .delete_blob_in_transaction(blob_key(workspace, uid, entry.id), &mut tx)
        .await
        .map_err(AppResponseError::from)?;
    }
  }
  let ids: Vec<Uuid> = descendants.iter().map(|entry| entry.id).collect();
  sqlx::query("DELETE FROM public.hambaft_file_explorer_item WHERE workspace_id=$1 AND owner_uid=$2 AND id=ANY($3)")
    .bind(workspace).bind(uid).bind(ids).execute(&mut *tx).await.map_err(db_error)?;
  tx.commit().await.map_err(db_error)?;
  Ok(AppResponse::Ok().into())
}

async fn download_file(
  user: UserUuid,
  path: web::Path<ItemPath>,
  state: web::Data<AppState>,
) -> Result<HttpResponse> {
  let ItemPath {
    workspace_id: workspace,
    id,
  } = path.into_inner();
  let uid = authorize(&state, &user, &workspace, Action::Read).await?;
  let mut tx = state.pg_pool.begin().await.map_err(db_error)?;
  let current = item(&mut tx, workspace, uid, id).await?;
  if current.mime_type.is_none() || current.trashed_at.is_some() {
    return Err(missing());
  }
  tx.commit().await.map_err(db_error)?;
  let bytes = state
    .bucket_storage
    .get_blob(&blob_key(workspace, uid, id))
    .await
    .map_err(AppResponseError::from)?;
  Ok(
    HttpResponse::Ok()
      .insert_header(("Content-Type", "application/octet-stream"))
      .insert_header(("Content-Disposition", "attachment"))
      .insert_header(("X-Content-Type-Options", "nosniff"))
      .insert_header(("Cache-Control", "private, no-store"))
      .body(bytes),
  )
}

#[cfg(test)]
mod tests {
  use super::{blob_key, validate_name, validate_tags};
  use database::file::BlobKey;
  use uuid::Uuid;

  #[test]
  fn rejects_paths_and_control_characters() {
    for name in ["", "  ", ".", "..", "a/b", "a\\b", "a\0b"] {
      assert!(validate_name(name).is_err());
    }
    assert_eq!(validate_name("  گزارش.pdf ").unwrap(), "گزارش.pdf");
    assert!(validate_name(&"a".repeat(256)).is_err());
  }

  #[test]
  fn tags_are_bounded_and_deduplicated() {
    assert_eq!(
      validate_tags(vec!["کار".into(), "کار".into()]).unwrap(),
      vec!["کار"]
    );
    assert!(validate_tags(vec!["x".into(); 21]).is_err());
  }

  #[test]
  fn storage_keys_are_scoped_to_workspace_and_owner() {
    let workspace = Uuid::nil();
    let id = Uuid::new_v4();
    assert_ne!(
      blob_key(workspace, 1, id).object_key(),
      blob_key(workspace, 2, id).object_key()
    );
  }
}
