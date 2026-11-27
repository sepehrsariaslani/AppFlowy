//! Private row discussions. Install only into a compatible self-hosted Cloud.
//! Never reuse the published-view comment routes or accept a client-supplied author.
use crate::biz::authentication::jwt::UserUuid;
use crate::biz::collab::ops::get_latest_workspace_database;
use crate::biz::collab::utils::{get_latest_collab_database_body, get_latest_collab_encoded, get_latest_collab_folder};
use crate::state::AppState;
use access_control::act::Action;
use actix_web::{web, Result};
use app_error::AppError;
use chrono::{DateTime, Utc};
use collab_entity::CollabType;
use database::collab::GetCollabOrigin;
use database_entity::dto::AFRole;
use serde::{Deserialize, Serialize};
use shared_entity::response::{AppResponse, AppResponseError, JsonAppResponse};
use sqlx::FromRow;
use std::collections::HashSet;
use uuid::Uuid;

const PAGE_SIZE: i64 = 50;

pub fn configure(cfg: &mut web::ServiceConfig) {
  cfg.service(
    web::resource("/{workspace_id}/private-row-comments/{view_id}/{row_id}")
      .app_data(web::JsonConfig::default().limit(32 * 1024))
      .route(web::get().to(list))
      .route(web::post().to(create)),
  )
  .service(
    web::resource("/{workspace_id}/private-row-comments/{view_id}/{row_id}/{comment_id}")
      .app_data(web::JsonConfig::default().limit(32 * 1024))
      .route(web::patch().to(edit))
      .route(web::delete().to(remove)),
  )
  .service(
    web::resource("/{workspace_id}/private-row-comments/{view_id}/{row_id}/{comment_id}/resolution")
      .app_data(web::JsonConfig::default().limit(1024))
      .route(web::put().to(resolve)),
  );
}

struct Access {
  uid: i64,
  workspace: Uuid,
  database: Uuid,
  row: Uuid,
  can_comment: bool,
  can_moderate: bool,
}

async fn access(
  state: &AppState,
  user: &UserUuid,
  workspace: Uuid,
  view_id: Uuid,
  row: Uuid,
) -> std::result::Result<Access, AppError> {
  let uid = state.user_cache.get_user_uid(user).await?;
  state.workspace_access_control.enforce_action(&uid, &workspace, Action::Read).await?;
  // Check live membership too; do not rely solely on cached policy or a
  // development configuration that disables the upstream access controller.
  let role: Option<(i32,)> = sqlx::query_as(
    "SELECT m.role_id FROM af_workspace_member m JOIN af_workspace w USING(workspace_id) \
     WHERE m.uid=$1 AND m.workspace_id=$2 AND w.deleted_at IS NULL"
  ).bind(uid).bind(workspace).fetch_optional(&state.pg_pool).await?;
  let role = role.map(|r| r.0).ok_or(AppError::NotEnoughPermissions)?;
  if ![1, 2, 3].contains(&role) { return Err(AppError::NotEnoughPermissions); }

  // This Cloud revision has workspace-level collab ACLs, not working private
  // guest sharing. Independently validate the view's ancestry and row membership.
  let folder = get_latest_collab_folder(
    &state.collab_access_control_storage, GetCollabOrigin::User { uid }, workspace,
  ).await?;
  let mine: HashSet<_> = folder.get_my_private_sections().into_iter().map(|s| s.id.clone()).collect();
  let private: HashSet<_> = folder.get_all_private_sections().into_iter().map(|s| s.id.clone()).collect();
  let trash: HashSet<_> = folder.get_all_trash_sections().into_iter().map(|s| s.id.clone()).collect();
  let mut seen = HashSet::new();
  let mut current = view_id.to_string();
  let root = workspace.to_string();
  let mut locked = false;
  while current != root {
    if seen.len() >= 128 || !seen.insert(current.clone()) ||
      trash.contains(&current) || (private.contains(&current) && !mine.contains(&current)) {
      return Err(AppError::NotEnoughPermissions);
    }
    let view = folder.get_view(&current).ok_or(AppError::NotEnoughPermissions)?;
    if current == view_id.to_string() &&
      !matches!(&view.layout, collab_folder::ViewLayout::Grid | collab_folder::ViewLayout::Board | collab_folder::ViewLayout::Calendar) {
      return Err(AppError::NotEnoughPermissions);
    }
    locked |= view.is_locked.unwrap_or(false);
    current = view.parent_view_id.clone();
    if current.is_empty() { return Err(AppError::NotEnoughPermissions); }
  }
  let (_, ws_database) = get_latest_workspace_database(
    &state.collab_access_control_storage, &state.pg_pool,
    GetCollabOrigin::User { uid }, workspace,
  ).await?;
  let meta = ws_database.get_database_meta_with_view_id(&view_id.to_string())
    .ok_or(AppError::NotEnoughPermissions)?;
  let database = Uuid::parse_str(&meta.database_id)
    .map_err(|_| AppError::NotEnoughPermissions)?;
  // Check authenticated access to the database before using the server-side
  // helper. A guessed row id cannot be used to list another database's comments.
  get_latest_collab_encoded(
    &state.collab_access_control_storage, GetCollabOrigin::User { uid },
    workspace, database, CollabType::Database,
  ).await?;
  let (collab, body) = get_latest_collab_database_body(
    &state.collab_access_control_storage, workspace, database,
  ).await?;
  let row_exists = {
    let txn = collab.transact();
    let inline_id = body.get_inline_view_id(&txn);
    body.views.get_row_orders(&txn, &inline_id).iter().any(|r| r.id.to_string() == row.to_string())
  };
  if !row_exists { return Err(AppError::NotEnoughPermissions); }
  get_latest_collab_encoded(
    &state.collab_access_control_storage, GetCollabOrigin::User { uid },
    workspace, row, CollabType::DatabaseRow,
  ).await?;

  // In the pinned OSS server ReadAndComment is mapped to workspace Read,
  // so using enforce_access_level(ReadAndComment) would let read-only guests
  // write. Deliberately require workspace Write until real guest ACLs exist.
  let can_comment = !locked && (role == AFRole::Owner as i32 || role == AFRole::Member as i32) && state.workspace_access_control
    .enforce_action(&uid, &workspace, Action::Write).await.is_ok();
  let can_moderate = can_comment && role == AFRole::Owner as i32 && state.workspace_access_control
    .enforce_role(&uid, &workspace, AFRole::Owner).await.is_ok();
  Ok(Access { uid, workspace, database, row, can_comment, can_moderate })
}

#[derive(Deserialize)]
struct ListQuery { before: Option<Uuid>, include_resolved: Option<bool> }

#[derive(FromRow, Serialize)]
struct Comment {
  id: Uuid,
  reply_to: Option<Uuid>,
  thread_id: Uuid,
  resolved: bool,
  author_id: Option<String>,
  author_name: String,
  body: String,
  created_at: DateTime<Utc>,
  updated_at: DateTime<Utc>,
  deleted: bool,
  reply_preview: Option<String>,
}

#[derive(Serialize)]
struct Page {
  comments: Vec<Comment>,
  next_cursor: Option<Uuid>,
  can_comment: bool,
  can_moderate: bool,
  current_user_id: String,
}

// All SQL is parameterized and scoped to the canonical workspace/database/row.
async fn list(
  user: UserUuid, path: web::Path<(Uuid, Uuid, Uuid)>,
  query: web::Query<ListQuery>, state: web::Data<AppState>,
) -> Result<JsonAppResponse<Page>> {
  let (workspace, view, row) = path.into_inner();
  let a = access(&state, &user, workspace, view, row).await?;
  let anchor: Option<(DateTime<Utc>, Uuid)> = if let Some(before) = query.before {
    Some(sqlx::query_as(
      "SELECT created_at, id FROM af_private_row_comment WHERE workspace_id=$1 AND database_id=$2 AND row_id=$3 AND id=$4"
    ).bind(a.workspace).bind(a.database).bind(a.row).bind(before)
      .fetch_optional(&state.pg_pool).await.map_err(AppResponseError::from)?
      .ok_or(AppError::NotEnoughPermissions)?)
  } else { None };
  let before_time = anchor.as_ref().map(|x| x.0.clone());
  let before_id = anchor.as_ref().map(|x| x.1);
  let mut comments: Vec<Comment> = sqlx::query_as(
    "SELECT c.id,c.reply_to,c.thread_id,t.resolved,c.author_uid::text AS author_id,c.author_name,c.body,c.created_at,c.updated_at,c.deleted, \
       CASE WHEN p.deleted THEN NULL ELSE left(p.body,160) END AS reply_preview \
     FROM af_private_row_comment c LEFT JOIN af_private_row_comment p ON \
       p.workspace_id=c.workspace_id AND p.database_id=c.database_id AND p.row_id=c.row_id AND p.id=c.reply_to \
     JOIN af_private_row_comment t ON t.workspace_id=c.workspace_id AND t.database_id=c.database_id AND t.row_id=c.row_id AND t.id=c.thread_id \
     WHERE c.workspace_id=$1 AND c.database_id=$2 AND c.row_id=$3 \
       AND ($4::timestamptz IS NULL OR (c.created_at,c.id)<($4,$5::uuid)) AND ($7 OR NOT t.resolved) \
     ORDER BY c.created_at DESC,c.id DESC LIMIT $6"
  ).bind(a.workspace).bind(a.database).bind(a.row).bind(before_time).bind(before_id).bind(PAGE_SIZE + 1).bind(query.include_resolved.unwrap_or(false))
    .fetch_all(&state.pg_pool).await.map_err(AppResponseError::from)?;
  let more = comments.len() > PAGE_SIZE as usize;
  comments.truncate(PAGE_SIZE as usize);
  let next_cursor = if more { comments.last().map(|c| c.id) } else { None };
  Ok(web::Json(AppResponse::Ok().with_data(Page {
    comments, next_cursor, can_comment: a.can_comment,
    can_moderate: a.can_moderate, current_user_id: a.uid.to_string(),
  })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Create { id: Uuid, reply_to: Option<Uuid>, body: String }
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Edit { body: String }

fn validate_body(body: &str) -> std::result::Result<&str, AppError> {
  let body = body.trim();
  if body.is_empty() || body.chars().count() > 4000 || body.contains('\0') {
    return Err(AppError::InvalidRequest("Comment must contain 1–4000 characters".into()));
  }
  Ok(body)
}

async fn create(
  user: UserUuid, path: web::Path<(Uuid, Uuid, Uuid)>,
  data: web::Json<Create>, state: web::Data<AppState>,
) -> Result<JsonAppResponse<()>> {
  let (workspace, view, row) = path.into_inner();
  let a = access(&state, &user, workspace, view, row).await?;
  if !a.can_comment { return Err(AppError::NotEnoughPermissions.into()); }
  let body = validate_body(&data.body)?;
  let mut tx = state.pg_pool.begin().await.map_err(AppResponseError::from)?;
  // A row-level transaction lock serializes quotas and retry idempotency.
  let key = format!("{}:{}:{}", a.workspace, a.database, a.row);
  sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
    .bind(key).execute(&mut *tx).await.map_err(AppResponseError::from)?;
  let existing: Option<(Option<i64>, Option<Uuid>, String, bool)> = sqlx::query_as(
    "SELECT author_uid,reply_to,body,deleted FROM af_private_row_comment WHERE workspace_id=$1 AND database_id=$2 AND row_id=$3 AND id=$4"
  ).bind(a.workspace).bind(a.database).bind(a.row).bind(data.id)
    .fetch_optional(&mut *tx).await.map_err(AppResponseError::from)?;
  if let Some((author, reply, old_body, deleted)) = existing {
    if author == Some(a.uid) && reply == data.reply_to && old_body == body && !deleted {
      tx.commit().await.map_err(AppResponseError::from)?;
      return Ok(web::Json(AppResponse::Ok()));
    }
    return Err(AppError::InvalidRequest("Comment id already exists".into()).into());
  }
  let thread_id = if let Some(reply) = data.reply_to {
    let parent: Option<(Uuid, bool)> = sqlx::query_as(
      "SELECT thread_id,deleted FROM af_private_row_comment WHERE workspace_id=$1 AND database_id=$2 AND row_id=$3 AND id=$4 FOR SHARE"
    ).bind(a.workspace).bind(a.database).bind(a.row).bind(reply)
      .fetch_optional(&mut *tx).await.map_err(AppResponseError::from)?;
    let (thread, deleted) = parent.ok_or(AppError::NotEnoughPermissions)?;
    let root: Option<(bool,)> = sqlx::query_as(
      "SELECT resolved FROM af_private_row_comment WHERE workspace_id=$1 AND database_id=$2 AND row_id=$3 AND id=$4 AND thread_id=id FOR SHARE"
    ).bind(a.workspace).bind(a.database).bind(a.row).bind(thread)
      .fetch_optional(&mut *tx).await.map_err(AppResponseError::from)?;
    if deleted || root != Some((false,)) {
      return Err(AppError::InvalidRequest("Reply target is unavailable or resolved".into()).into());
    }
    thread
  } else { data.id };
  let (count,): (i64,) = sqlx::query_as(
    "SELECT count(*) FROM af_private_row_comment WHERE workspace_id=$1 AND database_id=$2 AND row_id=$3"
  ).bind(a.workspace).bind(a.database).bind(a.row)
    .fetch_one(&mut *tx).await.map_err(AppResponseError::from)?;
  if count >= 10000 {
    return Err(AppError::InvalidRequest("Discussion capacity reached".into()).into());
  }
  let result = sqlx::query(
    "INSERT INTO af_private_row_comment(workspace_id,database_id,row_id,id,reply_to,author_uid,author_name,body,thread_id) \
     SELECT $1,$2,$3,$4,$5,uid,left(coalesce(name,''),200),$7,$8 FROM af_user WHERE uid=$6"
  ).bind(a.workspace).bind(a.database).bind(a.row).bind(data.id).bind(data.reply_to).bind(a.uid).bind(body).bind(thread_id)
    .execute(&mut *tx).await.map_err(AppResponseError::from)?;
  if result.rows_affected() != 1 { return Err(AppError::NotEnoughPermissions.into()); }
  tx.commit().await.map_err(AppResponseError::from)?;
  Ok(web::Json(AppResponse::Ok()))
}

async fn edit(
  user: UserUuid, path: web::Path<(Uuid, Uuid, Uuid, Uuid)>,
  data: web::Json<Edit>, state: web::Data<AppState>,
) -> Result<JsonAppResponse<()>> {
  let (workspace, view, row, id) = path.into_inner();
  let a = access(&state, &user, workspace, view, row).await?;
  if !a.can_comment { return Err(AppError::NotEnoughPermissions.into()); }
  let body = validate_body(&data.body)?;
  let result = sqlx::query(
    "UPDATE af_private_row_comment SET body=$5,updated_at=now() \
     WHERE workspace_id=$1 AND database_id=$2 AND row_id=$3 AND id=$4 AND author_uid=$6 AND NOT deleted"
  ).bind(a.workspace).bind(a.database).bind(a.row).bind(id).bind(body).bind(a.uid)
    .execute(&state.pg_pool).await.map_err(AppResponseError::from)?;
  if result.rows_affected() != 1 { return Err(AppError::NotEnoughPermissions.into()); }
  Ok(web::Json(AppResponse::Ok()))
}

async fn remove(
  user: UserUuid, path: web::Path<(Uuid, Uuid, Uuid, Uuid)>,
  state: web::Data<AppState>,
) -> Result<JsonAppResponse<()>> {
  let (workspace, view, row, id) = path.into_inner();
  let a = access(&state, &user, workspace, view, row).await?;
  if !a.can_comment { return Err(AppError::NotEnoughPermissions.into()); }
  // Preserve thread structure, but erase the deleted body.
  let result = sqlx::query(
    "UPDATE af_private_row_comment SET deleted=true,body='',updated_at=CASE WHEN deleted THEN updated_at ELSE now() END \
     WHERE workspace_id=$1 AND database_id=$2 AND row_id=$3 AND id=$4 AND (author_uid=$5 OR $6)"
  ).bind(a.workspace).bind(a.database).bind(a.row).bind(id).bind(a.uid).bind(a.can_moderate)
    .execute(&state.pg_pool).await.map_err(AppResponseError::from)?;
  if result.rows_affected() != 1 { return Err(AppError::NotEnoughPermissions.into()); }
  Ok(web::Json(AppResponse::Ok()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Resolution { resolved: bool }

async fn resolve(
  user: UserUuid, path: web::Path<(Uuid, Uuid, Uuid, Uuid)>,
  data: web::Json<Resolution>, state: web::Data<AppState>,
) -> Result<JsonAppResponse<()>> {
  let (workspace, view, row, id) = path.into_inner();
  let a = access(&state, &user, workspace, view, row).await?;
  if !a.can_comment { return Err(AppError::NotEnoughPermissions.into()); }
  let result = sqlx::query(
    "UPDATE af_private_row_comment SET resolved=$5 \
     WHERE workspace_id=$1 AND database_id=$2 AND row_id=$3 AND id=$4 AND thread_id=id AND (author_uid=$6 OR $7)"
  ).bind(a.workspace).bind(a.database).bind(a.row).bind(id).bind(data.resolved).bind(a.uid).bind(a.can_moderate)
    .execute(&state.pg_pool).await.map_err(AppResponseError::from)?;
  if result.rows_affected() != 1 { return Err(AppError::NotEnoughPermissions.into()); }
  Ok(web::Json(AppResponse::Ok()))
}
