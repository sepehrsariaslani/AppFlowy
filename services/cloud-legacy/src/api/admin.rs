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
}

#[derive(Debug, Deserialize)]
struct WorkspaceListQuery {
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

async fn list_workspaces_handler(
  auth: Authorization,
  state: Data<AppState>,
  query: Query<WorkspaceListQuery>,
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

fn is_admin_role(role: &str) -> bool {
  role == "supabase_admin"
}

fn normalized_pagination(query: &WorkspaceListQuery) -> (u32, u32, i64) {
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
  use super::{is_admin_role, normalized_pagination, WorkspaceListQuery};

  #[test]
  fn global_workspace_listing_requires_admin_role() {
    assert!(is_admin_role("supabase_admin"));
    assert!(!is_admin_role("authenticated"));
    assert!(!is_admin_role("service_role"));
  }

  #[test]
  fn global_workspace_pagination_has_safe_defaults_and_caps() {
    assert_eq!(
      normalized_pagination(&WorkspaceListQuery {
        page: None,
        page_size: None,
      }),
      (1, 50, 0)
    );
    assert_eq!(
      normalized_pagination(&WorkspaceListQuery {
        page: Some(0),
        page_size: Some(500),
      }),
      (1, 100, 0)
    );
    assert_eq!(
      normalized_pagination(&WorkspaceListQuery {
        page: Some(3),
        page_size: Some(20),
      }),
      (3, 20, 40)
    );
  }
}
