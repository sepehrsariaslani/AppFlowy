use actix_web::web::{Data, Query};
use actix_web::{web, Scope};
use chrono::{DateTime, Utc};
use database_entity::dto::AFRole;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::biz::authentication::jwt::Authorization;
use crate::state::AppState;
use shared_entity::response::{AppResponse, JsonAppResponse};

const DEFAULT_PAGE_SIZE: u32 = 50;
const MAX_PAGE_SIZE: u32 = 100;

pub fn admin_scope() -> Scope {
  web::scope("/api/admin")
    .service(web::resource("/workspaces").route(web::get().to(list_workspaces_handler)))
    .service(
      web::resource("/workspaces/{workspace_id}/members")
        .route(web::get().to(list_workspace_members_handler)),
    )
    .service(web::resource("/invitations").route(web::get().to(list_invitations_handler)))
    .service(web::resource("/guests").route(web::get().to(list_guests_handler)))
}

#[derive(Debug, Deserialize)]
struct AdminListQuery {
  page: Option<u32>,
  page_size: Option<u32>,
}

#[derive(Debug, Serialize, FromRow)]
struct AdminWorkspace {
  workspace_id: Uuid,
  workspace_name: Option<String>,
  owner_name: Option<String>,
  owner_email: Option<String>,
  created_at: Option<DateTime<Utc>>,
  deleted_at: Option<DateTime<Utc>>,
  member_count: i64,
}

#[derive(Debug, Serialize)]
struct AdminWorkspacePage {
  workspaces: Vec<AdminWorkspace>,
  page: u32,
  page_size: u32,
  total_count: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct AdminInvitation {
  invite_id: Uuid,
  workspace_id: Uuid,
  workspace_name: Option<String>,
  invitee_email: String,
  inviter_name: Option<String>,
  inviter_email: Option<String>,
  role_id: i32,
  status: i16,
  created_at: Option<DateTime<Utc>>,
  updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
struct AdminInvitationPage {
  invitations: Vec<AdminInvitation>,
  page: u32,
  page_size: u32,
  total_count: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct AdminGuest {
  guest_id: Uuid,
  guest_name: Option<String>,
  guest_email: String,
  workspace_id: Uuid,
  workspace_name: Option<String>,
  joined_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
struct AdminGuestPage {
  guests: Vec<AdminGuest>,
  page: u32,
  page_size: u32,
  total_count: i64,
}

#[derive(Debug, Serialize, FromRow)]
struct AdminWorkspaceMember {
  user_id: Uuid,
  name: Option<String>,
  email: String,
  role_id: i32,
  joined_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
struct AdminWorkspaceMemberPage {
  workspace_id: Uuid,
  workspace_name: Option<String>,
  members: Vec<AdminWorkspaceMember>,
  page: u32,
  page_size: u32,
  total_count: i64,
}

async fn list_workspaces_handler(
  auth: Authorization,
  state: Data<AppState>,
  query: Query<AdminListQuery>,
) -> actix_web::Result<JsonAppResponse<AdminWorkspacePage>> {
  if !is_admin_role(&auth.claims.role) {
    return Err(actix_web::error::ErrorForbidden("admin role required"));
  }

  let (page, page_size, offset) = normalized_pagination(&query);

  let total_count = sqlx::query_scalar::<_, i64>(
    "SELECT COUNT(*) FROM public.af_workspace WHERE COALESCE(is_initialized, true) = true",
  )
  .fetch_one(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to count admin workspaces: {:?}", error);
    actix_web::error::ErrorInternalServerError("workspace listing failed")
  })?;

  let workspaces = sqlx::query_as::<_, AdminWorkspace>(
    r#"
      SELECT
        w.workspace_id,
        w.workspace_name,
        u.name AS owner_name,
        u.email AS owner_email,
        w.created_at,
        w.deleted_at,
        COUNT(m.uid) FILTER (WHERE m.role_id != $1) AS member_count
      FROM public.af_workspace w
      JOIN public.af_user u ON u.uid = w.owner_uid
      LEFT JOIN public.af_workspace_member m ON m.workspace_id = w.workspace_id
      WHERE COALESCE(w.is_initialized, true) = true
      GROUP BY w.workspace_id, u.uid
      ORDER BY w.created_at DESC NULLS LAST, w.workspace_id DESC
      LIMIT $2 OFFSET $3
    "#,
  )
  .bind(AFRole::Guest as i32)
  .bind(i64::from(page_size))
  .bind(offset)
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to read admin workspace page: {:?}", error);
    actix_web::error::ErrorInternalServerError("workspace listing failed")
  })?;

  Ok(
    AppResponse::Ok()
      .with_data(AdminWorkspacePage {
        workspaces,
        page,
        page_size,
        total_count,
      })
      .into(),
  )
}

async fn list_invitations_handler(
  auth: Authorization,
  state: Data<AppState>,
  query: Query<AdminListQuery>,
) -> actix_web::Result<JsonAppResponse<AdminInvitationPage>> {
  if !is_admin_role(&auth.claims.role) {
    return Err(actix_web::error::ErrorForbidden("admin role required"));
  }

  let (page, page_size, offset) = normalized_pagination(&query);
  let total_count =
    sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM public.af_workspace_invitation")
      .fetch_one(&state.pg_pool)
      .await
      .map_err(|error| {
        tracing::error!("Failed to count admin invitations: {:?}", error);
        actix_web::error::ErrorInternalServerError("invitation listing failed")
      })?;

  let invitations = sqlx::query_as::<_, AdminInvitation>(
    r#"
      SELECT
        i.id AS invite_id,
        i.workspace_id,
        w.workspace_name,
        i.invitee_email,
        inviter.name AS inviter_name,
        inviter.email AS inviter_email,
        i.role_id,
        i.status,
        i.created_at,
        i.updated_at
      FROM public.af_workspace_invitation i
      LEFT JOIN public.af_workspace w ON w.workspace_id = i.workspace_id
      LEFT JOIN public.af_user inviter ON inviter.uid = i.inviter
      ORDER BY i.updated_at DESC, i.id DESC
      LIMIT $1 OFFSET $2
    "#,
  )
  .bind(i64::from(page_size))
  .bind(offset)
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to read admin invitation page: {:?}", error);
    actix_web::error::ErrorInternalServerError("invitation listing failed")
  })?;

  Ok(
    AppResponse::Ok()
      .with_data(AdminInvitationPage {
        invitations,
        page,
        page_size,
        total_count,
      })
      .into(),
  )
}

async fn list_guests_handler(
  auth: Authorization,
  state: Data<AppState>,
  query: Query<AdminListQuery>,
) -> actix_web::Result<JsonAppResponse<AdminGuestPage>> {
  if !is_admin_role(&auth.claims.role) {
    return Err(actix_web::error::ErrorForbidden("admin role required"));
  }

  let (page, page_size, offset) = normalized_pagination(&query);
  let total_count = sqlx::query_scalar::<_, i64>(
    r#"
      SELECT COUNT(*)
      FROM public.af_workspace_member m
      JOIN public.af_workspace w ON w.workspace_id = m.workspace_id
      JOIN public.af_user u ON u.uid = m.uid
      WHERE m.role_id = $1 AND w.deleted_at IS NULL AND u.deleted_at IS NULL
    "#,
  )
  .bind(AFRole::Guest as i32)
  .fetch_one(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to count admin guests: {:?}", error);
    actix_web::error::ErrorInternalServerError("guest listing failed")
  })?;

  let guests = sqlx::query_as::<_, AdminGuest>(
    r#"
      SELECT
        u.uuid AS guest_id,
        u.name AS guest_name,
        u.email AS guest_email,
        w.workspace_id,
        w.workspace_name,
        m.created_at AS joined_at
      FROM public.af_workspace_member m
      JOIN public.af_workspace w ON w.workspace_id = m.workspace_id
      JOIN public.af_user u ON u.uid = m.uid
      WHERE m.role_id = $1 AND w.deleted_at IS NULL AND u.deleted_at IS NULL
      ORDER BY m.created_at DESC NULLS LAST, w.workspace_id, u.uuid
      LIMIT $2 OFFSET $3
    "#,
  )
  .bind(AFRole::Guest as i32)
  .bind(i64::from(page_size))
  .bind(offset)
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to read admin guest page: {:?}", error);
    actix_web::error::ErrorInternalServerError("guest listing failed")
  })?;

  Ok(
    AppResponse::Ok()
      .with_data(AdminGuestPage {
        guests,
        page,
        page_size,
        total_count,
      })
      .into(),
  )
}

async fn list_workspace_members_handler(
  auth: Authorization,
  state: Data<AppState>,
  workspace_id: web::Path<Uuid>,
  query: Query<AdminListQuery>,
) -> actix_web::Result<JsonAppResponse<AdminWorkspaceMemberPage>> {
  if !is_admin_role(&auth.claims.role) {
    return Err(actix_web::error::ErrorForbidden("admin role required"));
  }

  let workspace_id = workspace_id.into_inner();
  let workspace_name = sqlx::query_scalar::<_, Option<String>>(
    "SELECT workspace_name FROM public.af_workspace WHERE workspace_id = $1",
  )
  .bind(workspace_id)
  .fetch_optional(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to read admin workspace details: {:?}", error);
    actix_web::error::ErrorInternalServerError("workspace member listing failed")
  })?
  .ok_or_else(|| actix_web::error::ErrorNotFound("workspace not found"))?;

  let (page, page_size, offset) = normalized_pagination(&query);
  let total_count = sqlx::query_scalar::<_, i64>(
    r#"
      SELECT COUNT(*)
      FROM public.af_workspace_member m
      JOIN public.af_user u ON u.uid = m.uid
      WHERE m.workspace_id = $1 AND u.deleted_at IS NULL
    "#,
  )
  .bind(workspace_id)
  .fetch_one(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to count admin workspace members: {:?}", error);
    actix_web::error::ErrorInternalServerError("workspace member listing failed")
  })?;

  let members = sqlx::query_as::<_, AdminWorkspaceMember>(
    r#"
      SELECT
        u.uuid AS user_id,
        u.name,
        u.email,
        m.role_id,
        m.created_at AS joined_at
      FROM public.af_workspace_member m
      JOIN public.af_user u ON u.uid = m.uid
      WHERE m.workspace_id = $1 AND u.deleted_at IS NULL
      ORDER BY m.role_id, u.name, u.uuid
      LIMIT $2 OFFSET $3
    "#,
  )
  .bind(workspace_id)
  .bind(i64::from(page_size))
  .bind(offset)
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to read admin workspace members: {:?}", error);
    actix_web::error::ErrorInternalServerError("workspace member listing failed")
  })?;

  Ok(
    AppResponse::Ok()
      .with_data(AdminWorkspaceMemberPage {
        workspace_id,
        workspace_name,
        members,
        page,
        page_size,
        total_count,
      })
      .into(),
  )
}

fn is_admin_role(role: &str) -> bool {
  role == "supabase_admin"
}

fn normalized_pagination(query: &AdminListQuery) -> (u32, u32, i64) {
  let page = query.page.unwrap_or(1).max(1);
  let page_size = query
    .page_size
    .unwrap_or(DEFAULT_PAGE_SIZE)
    .clamp(1, MAX_PAGE_SIZE);
  let offset = i64::from(page - 1).saturating_mul(i64::from(page_size));
  (page, page_size, offset)
}

#[cfg(test)]
mod tests {
  use super::{is_admin_role, normalized_pagination, AdminListQuery};

  #[test]
  fn global_workspace_listing_requires_admin_role() {
    assert!(is_admin_role("supabase_admin"));
    assert!(!is_admin_role("authenticated"));
    assert!(!is_admin_role("service_role"));
  }

  #[test]
  fn global_workspace_pagination_has_safe_defaults_and_caps() {
    assert_eq!(
      normalized_pagination(&AdminListQuery {
        page: None,
        page_size: None,
      }),
      (1, 50, 0)
    );
    assert_eq!(
      normalized_pagination(&AdminListQuery {
        page: Some(0),
        page_size: Some(500),
      }),
      (1, 100, 0)
    );
    assert_eq!(
      normalized_pagination(&AdminListQuery {
        page: Some(3),
        page_size: Some(20),
      }),
      (3, 20, 40)
    );
  }
}
