use crate::error::WebApiError;
use crate::ext::api::{
  accept_workspace_invitation, cancel_admin_workspace_invitation, create_admin_commerce_expense,
  create_admin_commerce_order, create_admin_workspace_invitation, delete_current_user,
  demote_admin_workspace_member_to_guest, invite_user_to_workspace, leave_workspace,
  promote_admin_workspace_guest, remove_admin_workspace_guest, remove_admin_workspace_member,
  verify_token_cloud, void_admin_commerce_expense,
};
use crate::ext::entities::{CreateCommerceExpense, CreateCommerceOrder, VoidCommerceExpense};
use crate::models::{AppState, WebApiLoginRequest};
use crate::models::{
  LoginParams, OAuthRedirect, OAuthRedirectToken, WebApiAdminBanUserRequest,
  WebApiAdminCreateUserRequest, WebApiAdminWorkspaceInviteRequest, WebApiChangePasswordRequest,
  WebApiCommerceExpenseRequest, WebApiCommerceOrderRequest, WebApiCommerceVoidExpenseRequest,
  WebApiCreateSSOProviderRequest, WebApiInviteUserRequest, WebApiPutUserRequest,
  WebApiTemplateCategoryRequest, WebApiTemplateCreatorRequest, WebApiTemplateUpdateRequest,
};
use crate::response::WebApiResponse;
use crate::session::{self, new_session_cookie, CodeSession, UserSession};
use askama::Template;
use axum::extract::{Path, Query};
use axum::http::{status, HeaderMap, StatusCode};
use axum::response::{Html, IntoResponse, Redirect, Result};
use axum::routing::{delete, get};
use axum::{extract::State, routing::post, Router};
use axum::{Form, Json};
use axum_extra::extract::cookie::Cookie;
use axum_extra::extract::CookieJar;
use base64::engine::Engine;
use base64::prelude::BASE64_STANDARD_NO_PAD;
use database_entity::dto::{AFRole, TemplateCategoryType};
use gotrue::params::{
  AdminDeleteUserParams, AdminUserBanParams, AdminUserParams, CreateSSOProviderParams,
  GenerateLinkParams, MagicLinkParams,
};
use gotrue_entity::dto::{GotrueTokenResponse, SignUpResponse, UpdateGotrueUserParams, User};
use rand::distributions::Alphanumeric;
use rand::Rng;
use sha2::Digest;
use tracing::info;

pub fn router() -> Router<AppState> {
  Router::new()
    .route("/signin", post(sign_in_handler))
    .route("/oauth-redirect", get(oauth_redirect_handler))
    .route("/oauth-redirect/token", get(oauth_redirect_token_handler))
    .route("/signup", post(sign_up_handler))
    .route("/login-refresh/:refresh_token", post(login_refresh_handler))
    .route("/logout", post(logout_handler))

    // user
    .route("/change-password", post(change_password_handler))
    .route("/oauth_login/:provider", post(post_oauth_login_handler))
    .route("/invite", post(invite_handler))
    .route("/workspace/:workspace_id/invite", post(workspace_invite_handler))
    .route("/workspace/:workspace_id/leave", post(leave_workspace_handler))
    .route("/invite/:invite_id/accept", post(invite_accept_handler))
    .route("/open_app", post(open_app_handler))
    .route("/delete-account", delete(delete_account_handler))

    // admin
    .route("/admin/user", post(admin_add_user_handler))
    .route(
      "/admin/user/:user_uuid",
      delete(admin_delete_user_handler).put(admin_update_user_handler),
    )
    .route("/admin/user/:user_uuid/ban", post(admin_ban_user_handler))
    .route("/admin/user/:user_uuid/unban", post(admin_unban_user_handler))
    .route(
      "/admin/user/:email/generate-link",
      post(post_user_generate_link_handler),
    )
    .route("/admin/sso", post(admin_create_sso_handler))
    .route("/admin/sso/:provider_id", delete(admin_delete_sso_handler))
    .route(
      "/admin/workspaces/:workspace_id/invite",
      post(admin_workspace_invite_handler),
    )
    .route(
      "/admin/invitations/:invite_id/cancel",
      delete(admin_invitation_cancel_handler),
    )
    .route(
      "/admin/workspaces/:workspace_id/guests/:guest_id/promote",
      post(admin_guest_promote_handler),
    )
    .route(
      "/admin/workspaces/:workspace_id/guests/:guest_id/remove",
      delete(admin_guest_remove_handler),
    )
    .route(
      "/admin/workspaces/:workspace_id/members/:member_id",
      delete(admin_workspace_member_remove_handler),
    )
    .route(
      "/admin/workspaces/:workspace_id/members/:member_id/demote",
      post(admin_workspace_member_demote_handler),
    )
    .route("/admin/commerce/orders", post(admin_commerce_order_handler))
    .route("/admin/commerce/expenses", post(admin_commerce_expense_handler))
    .route(
      "/admin/commerce/expenses/:expense_id/void",
      post(admin_commerce_expense_void_handler),
    )
    .route(
      "/admin/integrations/email-test",
      post(admin_email_test_handler),
    )
    .route(
      "/admin/template-categories",
      get(admin_template_categories_handler).post(admin_template_category_create_handler),
    )
    .route(
      "/admin/template-categories/:category_id",
      axum::routing::put(admin_template_category_update_handler)
        .delete(admin_template_category_delete_handler),
    )
    .route(
      "/admin/template-creators",
      get(admin_template_creators_handler).post(admin_template_creator_create_handler),
    )
    .route(
      "/admin/template-creators/:creator_id",
      axum::routing::put(admin_template_creator_update_handler),
    )
    .route(
      "/admin/templates/:view_id",
      get(admin_template_details_handler)
        .put(admin_template_update_handler)
        .delete(admin_template_delete_handler),
    )
}

async fn admin_template_categories_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Json<WebApiResponse<serde_json::Value>>, WebApiError<'static>> {
  require_template_manager(&state, &session).await?;
  let payload = call_template_cloud(
    &state,
    &session,
    reqwest::Method::GET,
    "/api/template-center/category".to_owned(),
    None,
  )
  .await?;
  Ok(Json(WebApiResponse::new("success".into(), payload)))
}

async fn admin_template_creators_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Json<WebApiResponse<serde_json::Value>>, WebApiError<'static>> {
  require_template_manager(&state, &session).await?;
  let payload = call_template_cloud(
    &state,
    &session,
    reqwest::Method::GET,
    "/api/template-center/creator".to_owned(),
    None,
  )
  .await?;
  Ok(Json(WebApiResponse::new("success".into(), payload)))
}

async fn admin_template_creator_create_handler(
  State(state): State<AppState>,
  session: UserSession,
  headers: HeaderMap,
  Json(form): Json<WebApiTemplateCreatorRequest>,
) -> Result<Json<WebApiResponse<serde_json::Value>>, WebApiError<'static>> {
  require_template_manager_same_origin(&state, &session, &headers).await?;
  let creator = validate_template_creator(form)?;
  let payload = call_template_cloud(
    &state,
    &session,
    reqwest::Method::POST,
    "/api/template-center/creator".to_owned(),
    Some(creator),
  )
  .await?;
  Ok(Json(WebApiResponse::new("success".into(), payload)))
}

async fn admin_template_creator_update_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(creator_id): Path<uuid::Uuid>,
  headers: HeaderMap,
  Json(form): Json<WebApiTemplateCreatorRequest>,
) -> Result<Json<WebApiResponse<serde_json::Value>>, WebApiError<'static>> {
  require_template_manager_same_origin(&state, &session, &headers).await?;
  let creator = validate_template_creator(form)?;
  let payload = call_template_cloud(
    &state,
    &session,
    reqwest::Method::PUT,
    format!("/api/template-center/creator/{creator_id}"),
    Some(creator),
  )
  .await?;
  Ok(Json(WebApiResponse::new("success".into(), payload)))
}

async fn admin_template_details_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(view_id): Path<uuid::Uuid>,
) -> Result<Json<WebApiResponse<serde_json::Value>>, WebApiError<'static>> {
  require_template_manager(&state, &session).await?;
  let payload = call_template_cloud(
    &state,
    &session,
    reqwest::Method::GET,
    format!("/api/template-center/template/{view_id}"),
    None,
  )
  .await?;
  Ok(Json(WebApiResponse::new("success".into(), payload)))
}

async fn admin_template_update_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(view_id): Path<uuid::Uuid>,
  headers: HeaderMap,
  Json(form): Json<WebApiTemplateUpdateRequest>,
) -> Result<Json<WebApiResponse<serde_json::Value>>, WebApiError<'static>> {
  require_template_manager_same_origin(&state, &session, &headers).await?;
  let template = validate_template_update(form, view_id)?;
  let payload = call_template_cloud(
    &state,
    &session,
    reqwest::Method::PUT,
    format!("/api/template-center/template/{view_id}"),
    Some(template),
  )
  .await?;
  Ok(Json(WebApiResponse::new("success".into(), payload)))
}

async fn admin_template_delete_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(view_id): Path<uuid::Uuid>,
  headers: HeaderMap,
) -> Result<Json<WebApiResponse<()>>, WebApiError<'static>> {
  require_template_manager_same_origin(&state, &session, &headers).await?;
  call_template_cloud(
    &state,
    &session,
    reqwest::Method::DELETE,
    format!("/api/template-center/template/{view_id}"),
    None,
  )
  .await?;
  Ok(Json(WebApiResponse::from_str(
    "قالب از فهرست حذف شد.".into(),
  )))
}

async fn admin_template_category_create_handler(
  State(state): State<AppState>,
  session: UserSession,
  headers: HeaderMap,
  Json(form): Json<WebApiTemplateCategoryRequest>,
) -> Result<Json<WebApiResponse<serde_json::Value>>, WebApiError<'static>> {
  require_template_manager_same_origin(&state, &session, &headers).await?;
  let category = validate_template_category(form)?;
  let payload = call_template_cloud(
    &state,
    &session,
    reqwest::Method::POST,
    "/api/template-center/category".to_owned(),
    Some(category),
  )
  .await?;
  Ok(Json(WebApiResponse::new("success".into(), payload)))
}

async fn admin_template_category_update_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(category_id): Path<uuid::Uuid>,
  headers: HeaderMap,
  Json(form): Json<WebApiTemplateCategoryRequest>,
) -> Result<Json<WebApiResponse<serde_json::Value>>, WebApiError<'static>> {
  require_template_manager_same_origin(&state, &session, &headers).await?;
  let category = validate_template_category(form)?;
  let payload = call_template_cloud(
    &state,
    &session,
    reqwest::Method::PUT,
    format!("/api/template-center/category/{category_id}"),
    Some(category),
  )
  .await?;
  Ok(Json(WebApiResponse::new("success".into(), payload)))
}

async fn admin_template_category_delete_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(category_id): Path<uuid::Uuid>,
  headers: HeaderMap,
) -> Result<Json<WebApiResponse<()>>, WebApiError<'static>> {
  require_template_manager_same_origin(&state, &session, &headers).await?;
  call_template_cloud(
    &state,
    &session,
    reqwest::Method::DELETE,
    format!("/api/template-center/category/{category_id}"),
    None,
  )
  .await?;
  Ok(Json(WebApiResponse::from_str(
    "دسته‌بندی قالب حذف شد.".into(),
  )))
}

async fn require_template_manager(
  state: &AppState,
  session: &UserSession,
) -> Result<User, WebApiError<'static>> {
  let user = state
    .gotrue_client
    .user_info(&session.token.access_token)
    .await?;
  if !is_template_manager(&user) {
    return Err(WebApiError::new(
      StatusCode::FORBIDDEN,
      "دسترسی مدیریت قالب‌ها برای این حساب مجاز نیست.",
    ));
  }
  Ok(user)
}

async fn require_template_manager_same_origin(
  state: &AppState,
  session: &UserSession,
  headers: &HeaderMap,
) -> Result<User, WebApiError<'static>> {
  if !is_same_origin_htmx_request(headers) {
    return Err(WebApiError::new(
      StatusCode::FORBIDDEN,
      "درخواست باید از همین کنسول ارسال شود.",
    ));
  }
  require_template_manager(state, session).await
}

fn is_template_manager(user: &User) -> bool {
  is_template_manager_identity(&user.role, &user.email)
}

fn is_template_manager_identity(role: &str, email: &str) -> bool {
  role == "supabase_admin"
    && (email.eq_ignore_ascii_case("admin@hambaft.ir")
      || email.to_ascii_lowercase().ends_with("@appflowy.io"))
}

fn validate_template_category(
  form: WebApiTemplateCategoryRequest,
) -> Result<serde_json::Value, WebApiError<'static>> {
  let name = form.name.trim();
  let icon = form.icon.trim();
  let bg_color = form.bg_color.trim();
  let description = form.description.trim();
  let valid_icon = matches!(
    icon,
    "project"
      | "engineering"
      | "startups"
      | "schools"
      | "marketing"
      | "management"
      | "human-resources"
      | "sales"
      | "team-meetings"
      | "ai"
      | "docs"
      | "wiki"
      | "database"
      | "kanban"
  );
  let category_type = match form.category_type {
    0 => TemplateCategoryType::UseCase,
    1 => TemplateCategoryType::Feature,
    _ => {
      return Err(WebApiError::new(
        StatusCode::BAD_REQUEST,
        "نوع دسته‌بندی معتبر نیست.",
      ));
    },
  };
  if !(1..=120).contains(&name.chars().count())
    || !valid_icon
    || bg_color.is_empty()
    || description.is_empty()
    || icon.chars().count() > 64
    || bg_color.chars().count() > 64
    || description.chars().count() > 1000
    || !(-10_000..=10_000).contains(&form.priority)
  {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      "نام، آیکون، رنگ، توضیح یا اولویت دسته‌بندی معتبر نیست.",
    ));
  }
  Ok(serde_json::json!({
    "name": name,
    "icon": icon,
    "bg_color": bg_color,
    "description": description,
    "category_type": category_type,
    "priority": form.priority,
  }))
}

fn validate_template_creator(
  form: WebApiTemplateCreatorRequest,
) -> Result<serde_json::Value, WebApiError<'static>> {
  let name = form.name.trim();
  let avatar_url = form.avatar_url.trim();
  if !(1..=120).contains(&name.chars().count()) || avatar_url.chars().count() > 2048 {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      "نام یا نشانی تصویر سازنده معتبر نیست.",
    ));
  }
  if form.account_links.len() > 20 {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      "تعداد پیوندهای سازنده بیش از حد مجاز است.",
    ));
  }
  let mut account_links = Vec::with_capacity(form.account_links.len());
  for link in form.account_links {
    let link_type = link.link_type.trim();
    let url = link.url.trim();
    if link_type.is_empty()
      || link_type.chars().count() > 64
      || url.is_empty()
      || url.chars().count() > 2048
    {
      return Err(WebApiError::new(
        StatusCode::BAD_REQUEST,
        "نوع یا نشانی یکی از پیوندهای سازنده معتبر نیست.",
      ));
    }
    account_links.push(serde_json::json!({"link_type": link_type, "url": url}));
  }
  Ok(serde_json::json!({
    "name": name,
    "avatar_url": avatar_url,
    "account_links": account_links,
  }))
}

fn validate_template_update(
  form: WebApiTemplateUpdateRequest,
  view_id: uuid::Uuid,
) -> Result<serde_json::Value, WebApiError<'static>> {
  let name = form.name.trim();
  let description = form.description.trim();
  let about = form.about.trim();
  let view_url = form.view_url.trim();
  let unique_ids = |ids: &[uuid::Uuid]| {
    ids
      .iter()
      .copied()
      .collect::<std::collections::HashSet<_>>()
      .len()
      == ids.len()
  };
  if !(1..=120).contains(&name.chars().count())
    || description.chars().count() > 2000
    || about.chars().count() > 20_000
    || view_url.is_empty()
    || view_url.chars().count() > 2048
    || form.category_ids.len() > 50
    || form.related_view_ids.len() > 50
    || !unique_ids(&form.category_ids)
    || !unique_ids(&form.related_view_ids)
    || form.related_view_ids.contains(&view_id)
  {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      "اطلاعات قالب یا فهرست دسته‌بندی‌ها و قالب‌های مرتبط معتبر نیست.",
    ));
  }
  Ok(serde_json::json!({
    "name": name,
    "description": description,
    "about": about,
    "view_url": view_url,
    "category_ids": form.category_ids,
    "creator_id": form.creator_id,
    "is_new_template": form.is_new_template,
    "is_featured": form.is_featured,
    "related_view_ids": form.related_view_ids,
  }))
}

async fn call_template_cloud(
  state: &AppState,
  session: &UserSession,
  method: reqwest::Method,
  path: String,
  body: Option<serde_json::Value>,
) -> Result<serde_json::Value, WebApiError<'static>> {
  let url = format!("{}{}", state.appflowy_cloud_url.trim_end_matches('/'), path);
  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(10))
    .build()
    .map_err(|error| {
      tracing::error!("Failed to create template API client: {:?}", error);
      WebApiError::new(StatusCode::BAD_GATEWAY, "سرویس قالب‌ها در دسترس نیست.")
    })?;
  let mut request = client
    .request(method, url)
    .bearer_auth(&session.token.access_token);
  if let Some(body) = body {
    request = request.json(&body);
  }
  let response = request.send().await.map_err(|error| {
    tracing::error!("Template API request failed: {:?}", error);
    WebApiError::new(
      StatusCode::BAD_GATEWAY,
      "ارتباط با سرویس قالب‌ها برقرار نشد.",
    )
  })?;
  let status = response.status();
  let payload: serde_json::Value = response.json().await.map_err(|error| {
    tracing::error!("Invalid template API response: {:?}", error);
    WebApiError::new(StatusCode::BAD_GATEWAY, "پاسخ سرویس قالب‌ها معتبر نیست.")
  })?;
  if !status.is_success() {
    tracing::warn!("Template API returned status {}", status);
    return Err(WebApiError::new(
      match status.as_u16() {
        400 => StatusCode::BAD_REQUEST,
        401 => StatusCode::UNAUTHORIZED,
        403 => StatusCode::FORBIDDEN,
        404 => StatusCode::NOT_FOUND,
        409 => StatusCode::CONFLICT,
        _ => StatusCode::BAD_GATEWAY,
      },
      "سرویس قالب‌ها درخواست را نپذیرفت.",
    ));
  }
  if payload
    .get("code")
    .and_then(serde_json::Value::as_i64)
    .is_some_and(|code| code != 0)
  {
    tracing::warn!("Template API returned an application error code");
    return Err(WebApiError::new(
      StatusCode::BAD_GATEWAY,
      "سرویس قالب‌ها نتوانست این تغییر را انجام دهد.",
    ));
  }
  Ok(
    payload
      .get("data")
      .cloned()
      .unwrap_or(serde_json::Value::Null),
  )
}

#[cfg(test)]
mod template_category_admin_tests {
  use super::{
    is_template_manager_identity, validate_template_category, validate_template_creator,
    validate_template_update,
  };
  use crate::models::{
    WebApiTemplateAccountLinkRequest, WebApiTemplateCategoryRequest, WebApiTemplateCreatorRequest,
    WebApiTemplateUpdateRequest,
  };
  use axum::http::StatusCode;

  fn category_request() -> WebApiTemplateCategoryRequest {
    WebApiTemplateCategoryRequest {
      name: "  Team planning  ".to_owned(),
      icon: "project".to_owned(),
      bg_color: "blue".to_owned(),
      description: "Team templates".to_owned(),
      category_type: 0,
      priority: 10,
    }
  }

  fn creator_request() -> WebApiTemplateCreatorRequest {
    WebApiTemplateCreatorRequest {
      name: "  Hambaft  ".to_owned(),
      avatar_url: "avatar-url".to_owned(),
      account_links: vec![WebApiTemplateAccountLinkRequest {
        link_type: " twitter ".to_owned(),
        url: " https://example.com/profile ".to_owned(),
      }],
    }
  }

  fn template_request() -> WebApiTemplateUpdateRequest {
    WebApiTemplateUpdateRequest {
      name: "  Roadmap  ".to_owned(),
      description: " A plan ".to_owned(),
      about: " More detail ".to_owned(),
      view_url: "https://app.example.invalid/view".to_owned(),
      category_ids: vec![uuid::Uuid::new_v4()],
      creator_id: uuid::Uuid::new_v4(),
      is_new_template: true,
      is_featured: false,
      related_view_ids: vec![uuid::Uuid::new_v4()],
    }
  }

  #[test]
  fn template_category_mutations_keep_cloud_allowlist() {
    assert!(is_template_manager_identity(
      "supabase_admin",
      "admin@hambaft.ir"
    ));
    assert!(is_template_manager_identity(
      "supabase_admin",
      "editor@appflowy.io"
    ));
    assert!(!is_template_manager_identity(
      "authenticated",
      "admin@hambaft.ir"
    ));
    assert!(!is_template_manager_identity(
      "supabase_admin",
      "editor@hambaft.ir"
    ));
    assert!(!is_template_manager_identity(
      "supabase_admin",
      "editor@appflowy.io.attacker.invalid"
    ));
  }

  #[test]
  fn template_category_validation_trims_values_and_uses_cloud_type_numbers() {
    let payload = match validate_template_category(category_request()) {
      Ok(payload) => payload,
      Err(_) => panic!("valid template category was rejected"),
    };
    assert_eq!(payload["name"], "Team planning");
    assert_eq!(payload["category_type"], 0);
    assert_eq!(payload["priority"], 10);
  }

  #[test]
  fn template_category_validation_rejects_empty_names_and_unknown_types() {
    let mut empty_name = category_request();
    empty_name.name = "  ".to_owned();
    assert_eq!(
      validate_template_category(empty_name)
        .unwrap_err()
        .status_code,
      StatusCode::BAD_REQUEST
    );

    let mut unknown_type = category_request();
    unknown_type.category_type = 2;
    assert_eq!(
      validate_template_category(unknown_type)
        .unwrap_err()
        .status_code,
      StatusCode::BAD_REQUEST
    );
  }

  #[test]
  fn template_category_validation_requires_known_icons_and_complete_details() {
    let mut unknown_icon = category_request();
    unknown_icon.icon = "calendar".to_owned();
    assert_eq!(
      validate_template_category(unknown_icon)
        .unwrap_err()
        .status_code,
      StatusCode::BAD_REQUEST
    );

    let mut missing_description = category_request();
    missing_description.description = "  ".to_owned();
    assert_eq!(
      validate_template_category(missing_description)
        .unwrap_err()
        .status_code,
      StatusCode::BAD_REQUEST
    );
  }

  #[test]
  fn template_creator_validation_trims_and_checks_account_links() {
    let payload = match validate_template_creator(creator_request()) {
      Ok(payload) => payload,
      Err(_) => panic!("valid template creator was rejected"),
    };
    assert_eq!(payload["name"], "Hambaft");
    assert_eq!(payload["account_links"][0]["link_type"], "twitter");

    let mut invalid = creator_request();
    invalid.account_links[0].url = " ".to_owned();
    assert_eq!(
      validate_template_creator(invalid).unwrap_err().status_code,
      StatusCode::BAD_REQUEST
    );
  }

  #[test]
  fn template_update_validation_preserves_supported_fields_and_rejects_bad_relations() {
    let view_id = uuid::Uuid::new_v4();
    let payload = match validate_template_update(template_request(), view_id) {
      Ok(payload) => payload,
      Err(_) => panic!("valid template update was rejected"),
    };
    assert_eq!(payload["name"], "Roadmap");
    assert_eq!(payload["is_new_template"], true);
    assert_eq!(payload["related_view_ids"].as_array().unwrap().len(), 1);

    let mut self_related = template_request();
    self_related.related_view_ids = vec![view_id];
    assert_eq!(
      validate_template_update(self_related, view_id)
        .unwrap_err()
        .status_code,
      StatusCode::BAD_REQUEST
    );

    let mut duplicate_category = template_request();
    let duplicate = uuid::Uuid::new_v4();
    duplicate_category.category_ids = vec![duplicate, duplicate];
    assert_eq!(
      validate_template_update(duplicate_category, view_id)
        .unwrap_err()
        .status_code,
      StatusCode::BAD_REQUEST
    );
  }
}

async fn admin_delete_sso_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(provider_id): Path<String>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  let _ = state
    .gotrue_client
    .admin_delete_sso_provider(&session.token.access_token, &provider_id)
    .await?;

  Ok(WebApiResponse::<()>::from_str("SSO Deleted".into()))
}

async fn admin_create_sso_handler(
  State(state): State<AppState>,
  session: UserSession,
  Form(param): Form<WebApiCreateSSOProviderRequest>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  let provider_params = CreateSSOProviderParams {
    type_: param.type_,
    metadata_url: param.metadata_url,
    ..Default::default()
  };

  let _ = state
    .gotrue_client
    .admin_create_sso_providers(&session.token.access_token, &provider_params)
    .await?;

  Ok(WebApiResponse::<()>::from_str("SSO Added".into()))
}

/// Generates a URL to facilitate login redirection to the AppFlowy app from a web browser.
///
/// This function creates a custom URL scheme that can be used in a web browser to open the
/// AppFlowy app and automatically handle user login based on the provided `UserSession`.
///
/// # Returns
/// A `Result` containing `HeaderMap` for HTTP redirection if successful, or `WebApiError` in case of failure.
///
/// # Example URL Format
/// `appflowy-flutter://login-callback#access_token=...&expires_at=...&expires_in=...&refresh_token=...&token_type=...`
///
/// The URL includes access token information and other relevant session details.
///
/// # Usage
/// The client application should implement handling for this URL format, typically through the
/// `sign_in_with_url` method in the `client-api` crate. See [client_api::Client::sign_in_with_url] for more details.
///
async fn open_app_handler(
  session: UserSession,
) -> Result<axum::response::Response, WebApiError<'static>> {
  let app_sign_in_url = format!(
    "appflowy-flutter://login-callback#access_token={}&expires_at={}&expires_in={}&refresh_token={}&token_type={}",
    session.token.access_token,
    session.token.expires_at,
    session.token.expires_in,
    session.token.refresh_token,
    session.token.token_type,
  );
  Ok(htmx_redirect(&app_sign_in_url).into_response())
}

/// Delete the user account and all associated data.
async fn delete_account_handler(
  state: State<AppState>,
  session: UserSession,
) -> Result<axum::response::Response, WebApiError<'static>> {
  delete_current_user(&session.token.access_token, &state.appflowy_cloud_url).await?;
  let redirect_url = state.prepend_with_path_prefix("/web/login");
  Ok(Redirect::to(&redirect_url).into_response())
}

// Invite another user, this will trigger email sending
// to the target user
async fn invite_handler(
  State(state): State<AppState>,
  Form(param): Form<WebApiInviteUserRequest>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  let magic_link_redirect = if state.config.path_prefix.is_empty() {
    "/".to_owned()
  } else {
    state.config.path_prefix.clone()
  };
  state
    .gotrue_client
    .magic_link(
      &MagicLinkParams {
        email: param.email,
        ..Default::default()
      },
      Some(magic_link_redirect),
    )
    .await?;
  Ok(WebApiResponse::<()>::from_str("Invitation sent".into()))
}

async fn workspace_invite_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(workspace_id): Path<String>,
  Form(param): Form<WebApiInviteUserRequest>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  invite_user_to_workspace(
    &session.token.access_token,
    &workspace_id,
    &param.email,
    &state.appflowy_cloud_url,
  )
  .await?;

  Ok(WebApiResponse::<()>::from_str("Invitation sent".into()))
}

async fn admin_workspace_invite_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(workspace_id): Path<String>,
  headers: HeaderMap,
  Form(param): Form<WebApiAdminWorkspaceInviteRequest>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;

  let role = match param.role.as_str() {
    "member" => AFRole::Member,
    "guest" => AFRole::Guest,
    _ => {
      return Err(WebApiError::new(
        StatusCode::BAD_REQUEST,
        "valid role required",
      ));
    },
  };
  let email = param.email.trim();
  if email.is_empty() || email.len() > 320 || !email.contains('@') {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      "valid email required",
    ));
  }

  create_admin_workspace_invitation(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &workspace_id,
    email,
    role,
  )
  .await?;

  Ok(WebApiResponse::<()>::from_str("Invitation sent".into()))
}

async fn admin_commerce_order_handler(
  State(state): State<AppState>,
  session: UserSession,
  headers: HeaderMap,
  Form(form): Form<WebApiCommerceOrderRequest>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;
  let workspace_id = uuid::Uuid::parse_str(form.workspace_id.trim())
    .map_err(|_| WebApiError::new(StatusCode::BAD_REQUEST, "شناسهٔ فضای کاری معتبر نیست."))?;
  if !matches!(form.plan.as_str(), "plus" | "business")
    || !matches!(form.billing_period.as_str(), "monthly" | "yearly")
  {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      "طرح یا دورهٔ پرداخت معتبر نیست.",
    ));
  }

  let created = create_admin_commerce_order(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &CreateCommerceOrder {
      workspace_id,
      plan: form.plan,
      billing_period: form.billing_period,
    },
  )
  .await
  .map_err(|error| commerce_api_error(error, "ساخت پیوند پرداخت انجام نشد."))?;
  if !is_zarinpal_payment_url(&created.payment_url) {
    tracing::error!("Zarinpal returned a payment URL outside the expected host");
    return Err(WebApiError::new(
      StatusCode::BAD_GATEWAY,
      "نشانی پرداخت از درگاه تأیید نشد.",
    ));
  }

  let labels = crate::i18n::admin_commerce_labels();
  let order_id = created.order_id.to_string();
  let payment_link = crate::templates::CommercePaymentLink {
    labels: &labels,
    payment_url: &created.payment_url,
    order_id: &order_id,
    amount_rial: created.amount_rial,
    seat_count: created.seat_count,
  }
  .render()
  .map_err(|error| {
    tracing::error!("Failed to render Hambaft payment link: {:?}", error);
    WebApiError::new(
      StatusCode::INTERNAL_SERVER_ERROR,
      "پیوند پرداخت نمایش داده نشد.",
    )
  })?;
  Ok(Html(payment_link).into_response())
}

async fn admin_commerce_expense_handler(
  State(state): State<AppState>,
  session: UserSession,
  headers: HeaderMap,
  Form(form): Form<WebApiCommerceExpenseRequest>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;
  let category = form.category.trim();
  let description = form.description.trim();
  let amount_rial = form.amount_rial.trim().parse::<i64>().ok();
  if !(1..=80).contains(&category.chars().count())
    || !(1..=1000).contains(&description.chars().count())
    || amount_rial.is_none_or(|amount| amount <= 0)
  {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      "دسته، شرح یا مبلغ هزینه معتبر نیست.",
    ));
  }
  let occurred_at = parse_commerce_expense_date(form.occurred_at.as_deref())?;

  create_admin_commerce_expense(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &CreateCommerceExpense {
      category: category.to_owned(),
      description: description.to_owned(),
      amount_rial: amount_rial.unwrap_or_default(),
      occurred_at,
    },
  )
  .await
  .map_err(|error| commerce_api_error(error, "ثبت هزینه انجام نشد."))?;

  Ok(
    (
      htmx_trigger("adminCommerceUpdated"),
      WebApiResponse::<()>::from_str("هزینه ثبت شد.".into()),
    )
      .into_response(),
  )
}

fn parse_commerce_expense_date(
  value: Option<&str>,
) -> Result<Option<chrono::DateTime<chrono::Utc>>, WebApiError<'static>> {
  let Some(value) = value.map(str::trim).filter(|value| !value.is_empty()) else {
    return Ok(None);
  };
  let labels = crate::i18n::admin_commerce_labels();
  let date = chrono::NaiveDate::parse_from_str(value, "%Y-%m-%d")
    .map_err(|_| WebApiError::new(StatusCode::BAD_REQUEST, labels.invalid_expense_date.clone()))?;
  if date > chrono::Utc::now().date_naive() {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      labels.invalid_expense_date,
    ));
  }
  let occurred_at = date
    .and_hms_opt(0, 0, 0)
    .map(|date| date.and_utc())
    .ok_or_else(|| WebApiError::new(StatusCode::BAD_REQUEST, labels.invalid_expense_date))?;
  Ok(Some(occurred_at))
}

async fn admin_commerce_expense_void_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(expense_id): Path<String>,
  headers: HeaderMap,
  Form(form): Form<WebApiCommerceVoidExpenseRequest>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;
  let expense_id = uuid::Uuid::parse_str(&expense_id)
    .map_err(|_| WebApiError::new(StatusCode::BAD_REQUEST, "شناسهٔ هزینه معتبر نیست."))?;
  let reason = form.reason.trim();
  if !(1..=500).contains(&reason.chars().count()) {
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      "دلیل اصلاح هزینه را وارد کنید.",
    ));
  }

  void_admin_commerce_expense(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &expense_id.to_string(),
    &VoidCommerceExpense {
      reason: reason.to_owned(),
    },
  )
  .await
  .map_err(|error| commerce_api_error(error, "اصلاح هزینه انجام نشد."))?;

  Ok(
    (
      htmx_trigger("adminCommerceUpdated"),
      WebApiResponse::<()>::from_str("هزینه اصلاح شد.".into()),
    )
      .into_response(),
  )
}

fn commerce_api_error(
  error: crate::ext::error::Error,
  message: &'static str,
) -> WebApiError<'static> {
  let (status_code, localized_message) = match &error {
    crate::ext::error::Error::NotOk(code, _)
      if *code == StatusCode::SERVICE_UNAVAILABLE.as_u16() =>
    {
      (
        StatusCode::SERVICE_UNAVAILABLE,
        "پرداخت زرین‌پال هنوز در تنظیمات سرور فعال نشده است.",
      )
    },
    crate::ext::error::Error::NotOk(code, _) if *code == StatusCode::NOT_FOUND.as_u16() => (
      StatusCode::NOT_FOUND,
      "فضای کاری فعال پیدا نشد؛ شناسه را بررسی کنید.",
    ),
    crate::ext::error::Error::NotOk(code, _) if *code == StatusCode::CONFLICT.as_u16() => (
      StatusCode::CONFLICT,
      "این هزینه قبلاً اصلاح شده یا تغییر طرح اشتراک نیازمند بررسی است.",
    ),
    crate::ext::error::Error::NotOk(code, _) if (400..=499).contains(code) => (
      StatusCode::from_u16(*code).unwrap_or(StatusCode::BAD_GATEWAY),
      "اطلاعات ثبت‌شده معتبر نیست.",
    ),
    _ => (StatusCode::BAD_GATEWAY, message),
  };
  tracing::error!("Hambaft commerce request failed: {:?}", error);
  WebApiError::new(status_code, localized_message)
}

async fn admin_email_test_handler(
  State(state): State<AppState>,
  session: UserSession,
  headers: HeaderMap,
) -> Result<axum::response::Response, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;
  let core_url = state.config.hambaft_core_url.as_deref().ok_or_else(|| {
    WebApiError::new(
      StatusCode::SERVICE_UNAVAILABLE,
      "سرویس ایمیل هم‌بافت در دسترس نیست.",
    )
  })?;
  let response = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(25))
    .build()
    .map_err(|_| WebApiError::new(StatusCode::BAD_GATEWAY, "درخواست آزمایشی ایمیل ارسال نشد."))?
    .post(format!(
      "{}/api/admin/integrations/email-test",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .send()
    .await
    .map_err(|_| {
      WebApiError::new(
        StatusCode::BAD_GATEWAY,
        "سرویس ایمیل پاسخ نداد؛ ارسال آزمایشی انجام نشد.",
      )
    })?;
  match response.status() {
    StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
      return Err(WebApiError::new(
        StatusCode::FORBIDDEN,
        "نشست مدیر معتبر نیست.",
      ));
    },
    StatusCode::TOO_MANY_REQUESTS => {
      return Err(WebApiError::new(
        StatusCode::TOO_MANY_REQUESTS,
        "برای ارسال آزمایشی کمی بعد دوباره تلاش کنید.",
      ));
    },
    StatusCode::SERVICE_UNAVAILABLE => {
      return Err(WebApiError::new(
        StatusCode::SERVICE_UNAVAILABLE,
        "تنظیم SMTP کامل نیست یا سرویس ایمیل ارسال را نپذیرفت.",
      ));
    },
    status if !status.is_success() => {
      return Err(WebApiError::new(
        StatusCode::BAD_GATEWAY,
        "ارسال آزمایشی ایمیل انجام نشد.",
      ));
    },
    _ => {},
  }

  let accepted_message = crate::i18n::admin_health_labels().email_test_accepted;
  Ok(Html(format!("<p role=\"status\">{accepted_message}</p>")).into_response())
}

fn is_zarinpal_payment_url(url: &str) -> bool {
  url.starts_with("https://payment.zarinpal.com/pg/StartPay/")
}

async fn admin_invitation_cancel_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(invite_id): Path<uuid::Uuid>,
  headers: HeaderMap,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;

  cancel_admin_workspace_invitation(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &invite_id.to_string(),
  )
  .await?;

  Ok(WebApiResponse::<()>::from_str("Invitation canceled".into()))
}

async fn admin_guest_promote_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path((workspace_id, guest_id)): Path<(uuid::Uuid, uuid::Uuid)>,
  headers: HeaderMap,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;

  promote_admin_workspace_guest(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &workspace_id.to_string(),
    &guest_id.to_string(),
  )
  .await?;

  Ok(WebApiResponse::<()>::from_str("Guest promoted".into()))
}

async fn admin_guest_remove_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path((workspace_id, guest_id)): Path<(uuid::Uuid, uuid::Uuid)>,
  headers: HeaderMap,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;

  remove_admin_workspace_guest(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &workspace_id.to_string(),
    &guest_id.to_string(),
  )
  .await?;

  Ok(WebApiResponse::<()>::from_str("Guest removed".into()))
}

async fn admin_workspace_member_remove_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path((workspace_id, member_id)): Path<(uuid::Uuid, uuid::Uuid)>,
  headers: HeaderMap,
) -> Result<axum::response::Response, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;

  remove_admin_workspace_member(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &workspace_id.to_string(),
    &member_id.to_string(),
  )
  .await?;

  Ok(
    (
      htmx_trigger("adminWorkspaceMembersUpdated"),
      WebApiResponse::<()>::from_str("Workspace member removed".into()),
    )
      .into_response(),
  )
}

async fn admin_workspace_member_demote_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path((workspace_id, member_id)): Path<(uuid::Uuid, uuid::Uuid)>,
  headers: HeaderMap,
) -> Result<axum::response::Response, WebApiError<'static>> {
  require_admin_htmx_request(&state, &session, &headers).await?;

  demote_admin_workspace_member_to_guest(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &workspace_id.to_string(),
    &member_id.to_string(),
  )
  .await?;

  Ok(
    (
      htmx_trigger("adminWorkspaceMembersUpdated"),
      WebApiResponse::<()>::from_str("Workspace member role updated".into()),
    )
      .into_response(),
  )
}

async fn require_admin_htmx_request(
  state: &AppState,
  session: &UserSession,
  headers: &HeaderMap,
) -> Result<User, WebApiError<'static>> {
  if !is_same_origin_htmx_request(headers) {
    return Err(WebApiError::new(
      StatusCode::FORBIDDEN,
      "same-origin request required",
    ));
  }

  let user = state
    .gotrue_client
    .user_info(&session.token.access_token)
    .await?;
  if !crate::web_app::is_admin_role(&user.role) {
    return Err(WebApiError::new(
      StatusCode::FORBIDDEN,
      "admin role required",
    ));
  }

  Ok(user)
}

fn admin_user_ban_duration(duration: &str) -> Option<&'static str> {
  match duration {
    "1h" => Some("1h"),
    "24h" => Some("24h"),
    "168h" => Some("168h"),
    "720h" => Some("720h"),
    _ => None,
  }
}

fn is_same_origin_htmx_request(headers: &HeaderMap) -> bool {
  let is_htmx = headers
    .get("hx-request")
    .and_then(|value| value.to_str().ok())
    .is_some_and(|value| value.eq_ignore_ascii_case("true"));
  if !is_htmx {
    return false;
  }

  if let Some(fetch_site) = headers.get("sec-fetch-site") {
    return fetch_site.to_str().ok() == Some("same-origin");
  }

  let origin = headers.get("origin").and_then(|value| value.to_str().ok());
  let host = headers.get("host").and_then(|value| value.to_str().ok());
  let origin_host = origin.and_then(|origin| {
    origin
      .strip_prefix("https://")
      .or_else(|| origin.strip_prefix("http://"))
  });
  origin_host.is_some() && origin_host == host
}

#[cfg(test)]
mod admin_workspace_invitation_tests {
  use super::{admin_user_ban_duration, is_same_origin_htmx_request};
  use axum::http::{HeaderMap, HeaderValue};

  #[test]
  fn admin_invitation_requires_same_origin_htmx_request() {
    let mut same_origin = HeaderMap::new();
    same_origin.insert("hx-request", HeaderValue::from_static("true"));
    same_origin.insert("sec-fetch-site", HeaderValue::from_static("same-origin"));
    assert!(is_same_origin_htmx_request(&same_origin));

    let mut cross_site = same_origin.clone();
    cross_site.insert("sec-fetch-site", HeaderValue::from_static("cross-site"));
    assert!(!is_same_origin_htmx_request(&cross_site));

    let mut missing_htmx = same_origin;
    missing_htmx.remove("hx-request");
    assert!(!is_same_origin_htmx_request(&missing_htmx));

    let mut same_origin_without_fetch_metadata = HeaderMap::new();
    same_origin_without_fetch_metadata.insert("hx-request", HeaderValue::from_static("true"));
    same_origin_without_fetch_metadata.insert(
      "origin",
      HeaderValue::from_static("https://console.example.com"),
    );
    same_origin_without_fetch_metadata
      .insert("host", HeaderValue::from_static("console.example.com"));
    assert!(is_same_origin_htmx_request(
      &same_origin_without_fetch_metadata
    ));

    same_origin_without_fetch_metadata.insert(
      "origin",
      HeaderValue::from_static("https://attacker.example"),
    );
    assert!(!is_same_origin_htmx_request(
      &same_origin_without_fetch_metadata
    ));
  }

  #[test]
  fn admin_account_suspension_accepts_only_supported_durations() {
    assert_eq!(admin_user_ban_duration("1h"), Some("1h"));
    assert_eq!(admin_user_ban_duration("24h"), Some("24h"));
    assert_eq!(admin_user_ban_duration("168h"), Some("168h"));
    assert_eq!(admin_user_ban_duration("720h"), Some("720h"));
    assert_eq!(admin_user_ban_duration("none"), None);
    assert_eq!(admin_user_ban_duration("876000h"), None);
    assert_eq!(admin_user_ban_duration("1d"), None);
  }
}

async fn leave_workspace_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(workspace_id): Path<String>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  leave_workspace(
    &session.token.access_token,
    &workspace_id,
    &state.appflowy_cloud_url,
  )
  .await?;

  Ok(WebApiResponse::<()>::from_str("Left workspace".into()))
}

async fn invite_accept_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(invite_id): Path<String>,
) -> Result<HeaderMap, WebApiError<'static>> {
  accept_workspace_invitation(
    &session.token.access_token,
    &invite_id,
    &state.appflowy_cloud_url,
  )
  .await?;

  Ok(htmx_trigger("workspaceInvitationAccepted"))
}

async fn change_password_handler(
  State(state): State<AppState>,
  session: UserSession,
  Form(param): Form<WebApiChangePasswordRequest>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  if param.new_password != param.confirm_password {
    return Err(WebApiError::new(
      status::StatusCode::BAD_REQUEST,
      "passwords do not match",
    ));
  }
  let _user = state
    .gotrue_client
    .update_user(
      &session.token.access_token,
      &UpdateGotrueUserParams {
        password: Some(param.new_password),
        ..Default::default()
      },
    )
    .await?;
  Ok(WebApiResponse::<()>::from_str("Password changed".into()))
}

async fn post_oauth_login_handler(
  header_map: HeaderMap,
  Path(provider): Path<String>,
) -> Result<WebApiResponse<String>, WebApiError<'static>> {
  let base_url = get_base_url(&header_map);
  let redirect_uri = format!("{}/web/oauth_login_redirect", base_url);

  let oauth_url = format!(
    "{}/authorize?provider={}&redirect_uri={}",
    base_url, &provider, redirect_uri
  );
  Ok(oauth_url.into())
}

async fn admin_update_user_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(user_uuid): Path<String>,
  Form(param): Form<WebApiPutUserRequest>,
) -> Result<WebApiResponse<User>, WebApiError<'static>> {
  let res = state
    .gotrue_client
    .admin_update_user(
      &session.token.access_token,
      &user_uuid,
      &AdminUserParams {
        password: Some(param.password.to_owned()),
        email_confirm: true,
        ..Default::default()
      },
    )
    .await?;
  Ok(res.into())
}

async fn admin_ban_user_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(user_uuid): Path<String>,
  headers: HeaderMap,
  Form(param): Form<WebApiAdminBanUserRequest>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  let admin = require_admin_htmx_request(&state, &session, &headers).await?;
  let Some(duration) = admin_user_ban_duration(&param.duration) else {
    let labels = crate::i18n::admin_user_access_labels();
    return Err(WebApiError::new(
      StatusCode::BAD_REQUEST,
      labels.invalid_duration,
    ));
  };

  update_admin_user_access(&state, &session, &admin, &user_uuid, duration, true).await
}

async fn admin_unban_user_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(user_uuid): Path<String>,
  headers: HeaderMap,
) -> Result<axum::response::Response, WebApiError<'static>> {
  let admin = require_admin_htmx_request(&state, &session, &headers).await?;
  update_admin_user_access(&state, &session, &admin, &user_uuid, "none", false).await
}

async fn update_admin_user_access(
  state: &AppState,
  session: &UserSession,
  admin: &User,
  user_uuid: &str,
  duration: &str,
  suspended: bool,
) -> Result<axum::response::Response, WebApiError<'static>> {
  let target = state
    .gotrue_client
    .admin_user_details(&session.token.access_token, user_uuid)
    .await?;
  if !crate::web_app::can_manage_user_access(admin, &target) {
    let labels = crate::i18n::admin_user_access_labels();
    return Err(WebApiError::new(
      StatusCode::FORBIDDEN,
      labels.protected_target,
    ));
  }

  state
    .gotrue_client
    .admin_update_user(
      &session.token.access_token,
      user_uuid,
      &AdminUserBanParams {
        ban_duration: duration.to_owned(),
      },
    )
    .await?;

  let labels = crate::i18n::admin_user_access_labels();
  let message = if suspended {
    labels.suspend_success
  } else {
    labels.restore_success
  };
  Ok((htmx_trigger("adminUserAccessUpdated"), message).into_response())
}

async fn post_user_generate_link_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(email): Path<String>,
) -> Result<String, WebApiError<'static>> {
  let res = state
    .gotrue_client
    .admin_generate_link(
      &session.token.access_token,
      &GenerateLinkParams {
        email,
        ..Default::default()
      },
    )
    .await?;
  Ok(res.action_link)
}

async fn admin_delete_user_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(user_uuid): Path<String>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  state
    .gotrue_client
    .admin_delete_user(
      &session.token.access_token,
      &user_uuid,
      &AdminDeleteUserParams {
        should_soft_delete: false,
      },
    )
    .await?;
  Ok(().into())
}

async fn admin_add_user_handler(
  State(state): State<AppState>,
  session: UserSession,
  Form(param): Form<WebApiAdminCreateUserRequest>,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  let add_user_params = AdminUserParams {
    email: param.email,
    password: Some(param.password),
    email_confirm: !param.require_email_verification,
    ..Default::default()
  };
  let _user = state
    .gotrue_client
    .admin_add_user(&session.token.access_token, &add_user_params)
    .await?;
  Ok(WebApiResponse::<()>::from_str("User created".into()))
}

async fn login_refresh_handler(
  State(state): State<AppState>,
  jar: CookieJar,
  Path(refresh_token): Path<String>,
  Query(login): Query<LoginParams>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  let token = state
    .gotrue_client
    .token(&gotrue::grant::Grant::RefreshToken(
      gotrue::grant::RefreshTokenGrant { refresh_token },
    ))
    .await?;

  // Do another round of refresh_token to consume and invalidate the old one
  let token = state
    .gotrue_client
    .token(&gotrue::grant::Grant::RefreshToken(
      gotrue::grant::RefreshTokenGrant {
        refresh_token: token.refresh_token,
      },
    ))
    .await?;

  session_login(State(state), token, jar, login.redirect_to.as_deref()).await
}

// login and set the cookie
// sign up if not exist
async fn sign_in_handler(
  State(state): State<AppState>,
  jar: CookieJar,
  Form(param): Form<WebApiLoginRequest>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  let WebApiLoginRequest {
    email,
    password,
    redirect_to,
  } = param;

  if password.is_empty() {
    let res = send_magic_link(State(state), &email).await?;
    return Ok(res.into_response());
  }

  // Attempt to sign in with email and password
  let token = state
    .gotrue_client
    .token(&gotrue::grant::Grant::Password(
      gotrue::grant::PasswordGrant {
        email: email.to_owned(),
        password: password.to_owned(),
      },
    ))
    .await?;

  session_login(State(state), token, jar, redirect_to.as_deref()).await
}

async fn oauth_redirect_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(oauth_redirect): Query<OAuthRedirect>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  {
    // OAuthRedirect verification
    if oauth_redirect.client_id != state.config.oauth.client_id {
      return Err(WebApiError::new(
        StatusCode::BAD_REQUEST,
        "invalid client_id",
      ));
    }
    if oauth_redirect.response_type != "code" {
      return Err(WebApiError::new(
        StatusCode::BAD_REQUEST,
        "invalid response_type, only 'code' is support",
      ));
    }
    {
      // Check if the redirect_uri is in the allowable list
      let mut found = false;
      for allowable_uri in &state.config.oauth.allowable_redirect_uris {
        if oauth_redirect.redirect_uri == *allowable_uri {
          found = true;
          break;
        }
      }
      if !found {
        return Err(WebApiError::new(
          StatusCode::BAD_REQUEST,
          format!(
            "invalid redirect_uri: {}, allowable_uris: {}",
            oauth_redirect.redirect_uri,
            state.config.oauth.allowable_redirect_uris.join(", ")
          ),
        ));
      }
    }
  }

  let code = gen_rand_alpha_num(32);
  state
    .session_store
    .put_code_session(
      &code,
      &CodeSession {
        session_id: session.session_id.clone(),
        code_challenge: oauth_redirect.code_challenge,
        code_challenge_method: oauth_redirect.code_challenge_method,
      },
    )
    .await?;

  let url = format!(
    "{}?code={}&state={}",
    oauth_redirect.redirect_uri, code, oauth_redirect.state,
  );
  let resp = Redirect::to(&url).into_response();
  Ok(resp)
}

async fn oauth_redirect_token_handler(
  State(state): State<AppState>,
  Query(token_req): Query<OAuthRedirectToken>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  // Check client secret (if exists)
  if let Some(server_client_secret) = state.config.oauth.client_secret {
    match token_req.client_secret {
      Some(given_client_secret) => {
        if server_client_secret != given_client_secret {
          return Err(WebApiError::new(
            StatusCode::BAD_REQUEST,
            "invalid client_secret",
          ));
        }
      },
      _ => {
        return Err(WebApiError::new(
          StatusCode::BAD_REQUEST,
          "expecting client_secret",
        ));
      },
    }
  };

  let code_session = state
    .session_store
    .get_code_session(&token_req.code)
    .await?
    .ok_or_else(|| WebApiError::new(StatusCode::BAD_REQUEST, "invalid code"))?;

  if let Some(code_challenge) = code_session.code_challenge {
    match code_session.code_challenge_method.as_deref() {
      Some("S256") => {
        let verifier = token_req.code_verifier.ok_or_else(|| {
          WebApiError::new(status::StatusCode::BAD_REQUEST, "missing code_verifier")
        })?;

        // get code challenge based64 decoded
        let code_challenge = BASE64_STANDARD_NO_PAD
          .decode(code_challenge)
          .map_err(|err| {
            WebApiError::new(
              status::StatusCode::BAD_REQUEST,
              format!("failed to base64 decode code challege: {}", err),
            )
          })?;

        // hash the verifier and check against the original code challenge
        let mut hasher = sha2::Sha256::new();
        hasher.update(verifier.as_bytes());
        let verifier_hashed = hasher.finalize().to_vec();
        if verifier_hashed != code_challenge {
          return Err(WebApiError::new(
            status::StatusCode::BAD_REQUEST,
            "invalid code_verifier",
          ));
        }
      },
      _ => {
        return Err(WebApiError::new(
          status::StatusCode::BAD_REQUEST,
          "invalid code_challenge_method, only support S256",
        ));
      },
    }
  }

  let user_session = state
    .session_store
    .get_user_session(&code_session.session_id)
    .await?
    .ok_or_else(|| WebApiError::new(StatusCode::BAD_REQUEST, "invalid session"))?;

  let resp = axum::Json::from(user_session.token);
  Ok(resp.into_response())
}

async fn sign_up_handler(
  State(state): State<AppState>,
  jar: CookieJar,
  Form(param): Form<WebApiLoginRequest>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  let WebApiLoginRequest {
    email,
    password,
    redirect_to,
  } = param;

  if password.is_empty() {
    let res = send_magic_link(State(state), &email).await?;
    return Ok(res.into_response());
  }

  let sign_up_res = state
    .gotrue_client
    .sign_up(&email, &password, Some("/"))
    .await?;

  match sign_up_res {
    // when GOTRUE_MAILER_AUTOCONFIRM=true, auto sign in
    SignUpResponse::Authenticated(token) => {
      session_login(State(state), token, jar, redirect_to.as_deref()).await
    },
    SignUpResponse::NotAuthenticated(user) => {
      info!("user signed up and not authenticated: {:?}", user);
      Ok(WebApiResponse::<()>::from_str("Email Verification Sent".into()).into_response())
    },
  }
}

async fn logout_handler(
  State(state): State<AppState>,
  jar: CookieJar,
) -> Result<axum::response::Response, WebApiError<'static>> {
  let session_id = jar
    .get("session_id")
    .ok_or(WebApiError::new(
      status::StatusCode::BAD_REQUEST,
      "no session_id cookie",
    ))?
    .value();

  state.session_store.del_user_session(session_id).await?;
  let htmx_redirect_url = format!("{}/web/login", state.config.path_prefix);
  Ok(
    (
      jar.remove(Cookie::from("session_id")),
      htmx_redirect(&htmx_redirect_url),
    )
      .into_response(),
  )
}

fn htmx_trigger(trigger: &str) -> HeaderMap {
  let mut h = HeaderMap::new();
  h.insert("HX-Trigger", trigger.parse().unwrap());
  h
}

async fn session_login(
  State(state): State<AppState>,
  token: GotrueTokenResponse,
  jar: CookieJar,
  redirect_to: Option<&str>,
) -> Result<axum::response::Response, WebApiError<'static>> {
  verify_token_cloud(
    token.access_token.as_str(),
    state.appflowy_cloud_url.as_str(),
  )
  .await?;

  let new_session_id = uuid::Uuid::new_v4();
  let new_session = session::UserSession {
    session_id: new_session_id.to_string(),
    token,
  };
  state.session_store.put_user_session(&new_session).await?;

  let decoded_redirect_to = redirect_to.and_then(|s| match urlencoding::decode(s) {
    Ok(r) => Some(r),
    Err(err) => {
      tracing::error!("failed to decode redirect_to: {}", err);
      None
    },
  });
  let default_htmx_redirect_url = format!("{}/web/home", state.config.path_prefix);
  Ok(
    (
      jar.add(new_session_cookie(new_session_id)),
      htmx_redirect(
        decoded_redirect_to
          .as_deref()
          .unwrap_or(&default_htmx_redirect_url),
      ),
    )
      .into_response(),
  )
}

async fn send_magic_link(
  State(state): State<AppState>,
  email: &str,
) -> Result<WebApiResponse<()>, WebApiError<'static>> {
  state
    .gotrue_client
    .magic_link(
      &MagicLinkParams {
        email: email.to_owned(),
        ..Default::default()
      },
      Some(format!("{}/web/login-callback", state.config.path_prefix)),
    )
    .await?;
  Ok(WebApiResponse::<()>::from_str("Magic Link Sent".into()))
}

fn htmx_redirect(url: &str) -> HeaderMap {
  let mut h = HeaderMap::new();
  h.insert("Location", url.parse().unwrap());
  h.insert("HX-Redirect", url.parse().unwrap());
  h
}

fn get_base_url(header_map: &HeaderMap) -> String {
  let scheme = get_header_value_or_default(header_map, "x-scheme", "http");
  let host = get_header_value_or_default(header_map, "host", "localhost");

  format!("{}://{}", scheme, host)
}

fn get_header_value_or_default<'a>(
  header_map: &'a HeaderMap,
  header_name: &str,
  default: &'a str,
) -> &'a str {
  match header_map.get(header_name) {
    Some(v) => match v.to_str() {
      Ok(v) => v,
      Err(e) => {
        tracing::error!("failed to get header value {}: {}, {:?}", header_name, e, v);
        default
      },
    },
    None => default,
  }
}

fn gen_rand_alpha_num(n: usize) -> String {
  let random_string: String = rand::thread_rng()
    .sample_iter(&Alphanumeric)
    .take(n)
    .map(char::from)
    .collect();
  random_string
}

#[cfg(test)]
mod commerce_tests {
  use super::{is_zarinpal_payment_url, parse_commerce_expense_date};

  #[test]
  fn payment_link_accepts_only_the_zarinpal_checkout_origin() {
    assert!(is_zarinpal_payment_url(
      "https://payment.zarinpal.com/pg/StartPay/A00000000000000000000000000000000000"
    ));
    assert!(!is_zarinpal_payment_url(
      "https://payment.zarinpal.com.evil.example/pg/StartPay/authority"
    ));
    assert!(!is_zarinpal_payment_url(
      "http://payment.zarinpal.com/pg/StartPay/authority"
    ));
  }

  #[test]
  fn expense_date_is_optional_and_parsed_as_utc_calendar_date() {
    assert!(matches!(parse_commerce_expense_date(None), Ok(None)));
    assert!(matches!(parse_commerce_expense_date(Some("  ")), Ok(None)));

    let parsed = match parse_commerce_expense_date(Some("2026-12-31")) {
      Ok(Some(parsed)) => parsed,
      _ => panic!("valid expense date must parse"),
    };
    assert_eq!(parsed.to_rfc3339(), "2026-12-31T00:00:00+00:00");
    assert!(parse_commerce_expense_date(Some("2026-02-30")).is_err());
    assert!(parse_commerce_expense_date(Some("9999-01-01")).is_err());
  }
}
