use crate::askama_entities::WorkspaceWithMembers;
use crate::error::WebAppError;
use crate::ext::api::{
  accept_workspace_invitation, get_accepted_workspace_invitations, get_admin_commerce_expenses,
  get_admin_commerce_orders, get_admin_commerce_overview, get_admin_guests, get_admin_import_tasks,
  get_admin_invitations, get_admin_workspace_members, get_admin_workspaces,
  get_pending_workspace_invitations, get_user_owned_workspaces, get_user_profile,
  get_user_workspace_limit, get_user_workspace_usages, get_user_workspaces, get_workspace_members,
  verify_token_cloud,
};
use crate::models::{LoginParams, OAuthLoginAction, WebAppOAuthLoginRequest};
use crate::session::{self, new_session_cookie, UserSession};
use askama::Template;
use axum::extract::{rejection::JsonRejection, Path, Query, State};
use axum::response::{IntoResponse, Redirect, Result};
use axum::{response::Html, routing::get, Json, Router};
use axum_extra::extract::CookieJar;
use chrono::{DateTime, Utc};
use gotrue_entity::dto::User;
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::time::Duration;

use crate::{templates, AppState};

static DEFAULT_OAUTH_REDIRECT_TO_WITHOUT_PREFIX: &str = "/web/login-callback";
const ADMIN_USER_PAGE_SIZE: u32 = 1_000;
const MAX_ADMIN_USER_PAGES: u32 = 1_000;
const ADMIN_WORKSPACE_PAGE_SIZE: u32 = 50;
const ADMIN_INVITATION_PAGE_SIZE: u32 = 50;
const ADMIN_GUEST_PAGE_SIZE: u32 = 50;
const ADMIN_IMPORT_PAGE_SIZE: u32 = 50;
const ADMIN_COMMERCE_PAGE_SIZE: u32 = 30;

pub fn router(state: AppState) -> Router<AppState> {
  Router::new()
    .nest_service("/", page_router().with_state(state.clone()))
    .nest_service("/components", component_router().with_state(state))
}

fn page_router() -> Router<AppState> {
  Router::new()
    .route("/", get(home_handler))
    .route("/login", get(login_handler))
    .route("/login-v2", get(login_v2_handler))
    .route("/login-callback", get(login_callback_handler))
    .route("/payment-success", get(payment_success_handler))
    .route("/payment-result", get(commerce_result_handler))
    .route("/login-callback-query", get(login_callback_query_handler))
    .route(
      "/open-appflowy-or-download",
      get(open_appflowy_or_download_handler),
    )
    .route("/home", get(home_handler))
    .route("/admin/home", get(admin_home_handler))
    .route("/admin/analytics", get(admin_analytics_handler))
    .route("/admin/support/tickets", get(admin_support_tickets_handler))
    .route(
      "/admin/support/tickets/:ticket_id",
      get(admin_support_ticket_handler),
    )
    .route(
      "/admin/support/tickets/:ticket_id/messages",
      axum::routing::post(admin_support_reply_handler),
    )
    .route(
      "/admin/support/tickets/:ticket_id/status",
      axum::routing::patch(admin_support_status_handler),
    )
    .route(
      "/admin/support/tickets/:ticket_id/priority",
      axum::routing::patch(admin_support_priority_handler),
    )
    .route(
      "/admin/support/tickets/:ticket_id/assign-to-me",
      axum::routing::post(admin_support_assign_handler),
    )
    .route(
      "/admin/incidents",
      get(admin_incidents_handler).post(admin_incident_create_handler),
    )
    .route(
      "/admin/incidents/:incident_id",
      get(admin_incident_handler).patch(admin_incident_update_handler),
    )
    .route(
      "/admin/incidents/:incident_id/assign-to-me",
      axum::routing::post(admin_incident_assign_handler),
    )
}

fn component_router() -> Router<AppState> {
  Router::new()
    // User actions
    .route("/user/navigate", get(user_navigate_handler))
    .route("/user/user", get(user_user_handler))
    .route("/user/change-password", get(user_change_password_handler))
    .route("/user/invite", get(user_invite_handler))
    .route("/user/shared-workspaces", get(shared_workspaces_handler))
    .route("/user/user-usage", get(user_usage_handler))
    .route("/user/workspace-usage", get(workspace_usage_handler))

    // Admin actions
    .route("/admin/navigate", get(admin_navigate_handler))
    .route("/admin/users", get(admin_users_handler))
    .route("/admin/users/:user_id", get(admin_user_details_handler))
    .route("/admin/users/create", get(admin_users_create_handler))
    .route("/admin/health", get(admin_health_handler))
    .route("/admin/commerce", get(admin_commerce_handler))
    .route("/admin/sync-guide", get(admin_sync_guide_handler))
    .route("/admin/workspaces", get(admin_workspaces_handler))
    .route(
      "/admin/workspaces/:workspace_id/members",
      get(admin_workspace_members_handler),
    )
    .route("/admin/invitations", get(admin_invitations_handler))
    .route("/admin/guests", get(admin_guests_handler))
    .route("/admin/imports", get(admin_imports_handler))
    .route("/admin/templates", get(admin_templates_handler))
    // SSO
    .route("/admin/sso", get(admin_sso_handler))
    .route("/admin/sso/create", get(admin_sso_create_handler))
    .route("/admin/sso/:sso_provider_id", get(admin_sso_detail_handler))
}

async fn open_appflowy_or_download_handler(
  State(state): State<AppState>,
) -> Result<Html<String>, WebAppError> {
  let web_console = crate::i18n::web_console_labels();
  render_template(templates::OpenAppFlowyOrDownload {
    path_prefix: &state.config.path_prefix,
    web_console: &web_console,
  })
}

async fn login_callback_handler(
  State(state): State<AppState>,
) -> Result<Html<String>, WebAppError> {
  let web_console = crate::i18n::web_console_labels();
  render_template(templates::LoginCallback {
    path_prefix: &state.config.path_prefix,
    web_console: &web_console,
  })
}

async fn payment_success_handler(
  State(state): State<AppState>,
) -> Result<Html<String>, WebAppError> {
  let web_console = crate::i18n::web_console_labels();
  render_template(templates::PaymentSuccessRedirect {
    path_prefix: &state.config.path_prefix,
    web_console: &web_console,
  })
}

#[derive(serde::Deserialize)]
struct CommerceResultQuery {
  payment_status: Option<String>,
  order_id: Option<String>,
  reference_id: Option<String>,
}

async fn commerce_result_handler(
  State(state): State<AppState>,
  Query(query): Query<CommerceResultQuery>,
) -> Result<Html<String>, WebAppError> {
  let labels = crate::i18n::admin_commerce_labels();
  let status = match query.payment_status.as_deref() {
    Some("success") => labels.paid.clone(),
    Some("cancelled") => labels.cancelled.clone(),
    Some("failed") => labels.failed.clone(),
    Some("review" | "unavailable") => labels.needs_review.clone(),
    _ => labels.needs_review.clone(),
  };
  let order_id = query
    .order_id
    .and_then(|value| uuid::Uuid::parse_str(&value).ok())
    .map(|value| value.to_string())
    .unwrap_or_else(|| "—".to_owned());
  let reference_id = query
    .reference_id
    .and_then(|value| value.parse::<i64>().ok())
    .map(|value| value.to_string())
    .unwrap_or_default();
  render_template(templates::CommerceResult {
    labels: &labels,
    path_prefix: &state.config.path_prefix,
    status: &status,
    order_id: &order_id,
    reference_id: &reference_id,
  })
}

async fn login_callback_query_handler(
  State(state): State<AppState>,
  session: Option<UserSession>,
  Query(query): Query<WebAppOAuthLoginRequest>,
  mut jar: CookieJar,
) -> Result<axum::response::Response, WebAppError> {
  let refresh_token = {
    match query.refresh_token {
      Some(refresh_token) => refresh_token,
      None => match session {
        Some(session) => session.token.refresh_token,
        None => match query.error {
          Some(err) => {
            tracing::error!(
              "OAuth login error: {:?}, code: {:?}, description: {:?}",
              err,
              query.error_code,
              query.error_description
            );
            let redirect_url = format!(
              "https://appflowy.io/invitation/expired?workspace_name={}&workspace_icon={}&user_name={}&user_icon={}&workspace_member_count={}",
              query.workspace_name.unwrap_or_default(),
              query.workspace_icon.unwrap_or_default(),
              query.user_name.unwrap_or_default(),
              query.user_icon.unwrap_or_default(),
              query.workspace_member_count.unwrap_or_default()
            );

            let web_console = crate::i18n::web_console_labels();
            let expired_html = render_template(templates::Redirect {
              redirect_url,
              path_prefix: &state.config.path_prefix,
              web_console: &web_console,
            })?;
            return Ok(expired_html.into_response());
          },
          None => {
            return Err(WebAppError::BadRequest(
              "refresh_token not found".to_string(),
            ));
          },
        },
      },
    }
  };

  let token = state
    .gotrue_client
    .token(&gotrue::grant::Grant::RefreshToken(
      gotrue::grant::RefreshTokenGrant { refresh_token },
    ))
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?;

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
  jar = jar.add(new_session_cookie(new_session_id));

  match query.action {
    Some(action) => match action {
      OAuthLoginAction::AcceptWorkspaceInvite => {
        let invite_id = query
          .workspace_invitation_id
          .ok_or(WebAppError::BadRequest(
            "workspace_invitation_id not found".to_string(),
          ))?;

        {
          // If user has already accepted the invitation, redirect to open or download AppFlowy
          let accepted_invitations = get_accepted_workspace_invitations(
            &new_session.token.access_token,
            &state.appflowy_cloud_url,
          )
          .await?;
          let found = accepted_invitations
            .iter()
            .find(|w| w.invite_id.to_string() == invite_id);
          if found.is_some() {
            let web_console = crate::i18n::web_console_labels();
            let open_or_dl_html = render_template(templates::OpenAppFlowyOrDownload {
              path_prefix: &state.config.path_prefix,
              web_console: &web_console,
            })?;
            return Ok((jar, open_or_dl_html).into_response());
          }
        }

        if let Err(err) = accept_workspace_invitation(
          &new_session.token.access_token,
          &invite_id,
          &state.appflowy_cloud_url,
        )
        .await
        {
          tracing::error!("accepting workspace invitation: {:?}", err);
          let redirect_url = format!(
            "https://appflowy.io/invitation/expired?workspace_name={}&workspace_icon={}&user_name={}&user_icon={}&workspace_member_count={}",
            query.workspace_name.unwrap_or_default(),
            query.workspace_icon.unwrap_or_default(),
            query.user_name.unwrap_or_default(),
            query.user_icon.unwrap_or_default(),
            query.workspace_member_count.unwrap_or_default()
          );
          let web_console = crate::i18n::web_console_labels();
          let redirect_html = render_template(templates::Redirect {
            redirect_url,
            path_prefix: &state.config.path_prefix,
            web_console: &web_console,
          })?;
          return Ok(redirect_html.into_response());
        };
        let web_console = crate::i18n::web_console_labels();
        let open_or_dl_html = render_template(templates::OpenAppFlowyOrDownload {
          path_prefix: &state.config.path_prefix,
          web_console: &web_console,
        })?;
        Ok((jar, open_or_dl_html).into_response())
      },
    },
    None => match query.redirect_to {
      Some(redirect_url) => match urlencoding::decode(&redirect_url).map(String::from) {
        Ok(redirect_url) => {
          let web_console = crate::i18n::web_console_labels();
          let redirect_html = render_template(templates::Redirect {
            redirect_url,
            path_prefix: &state.config.path_prefix,
            web_console: &web_console,
          })?;
          Ok((jar, redirect_html).into_response())
        },
        Err(err) => {
          tracing::error!("Error decoding redirect_url: {:?}", err);
          home_handler(State(state), Some(new_session), jar).await
        },
      },
      None => home_handler(State(state), Some(new_session), jar).await,
    },
  }
}

async fn admin_sso_detail_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(sso_provider_id): Path<String>,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let sso_provider = state
    .gotrue_client
    .admin_get_sso_provider(&session.token.access_token, &sso_provider_id)
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?;

  let mapping_json =
    serde_json::to_string_pretty(&sso_provider.saml.attribute_mapping).unwrap_or("".to_owned());

  render_template(templates::SsoDetail {
    sso_provider,
    mapping_json,
  })
}

async fn admin_sso_create_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  render_template(templates::SsoCreate)
}

async fn admin_sso_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let sso_providers = state
    .gotrue_client
    .admin_list_sso_providers(&session.token.access_token)
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?
    .items
    .unwrap_or_default();

  render_template(templates::SsoList { sso_providers })
}

async fn user_navigate_handler() -> Result<Html<String>, WebAppError> {
  let web_console = crate::i18n::web_console_labels();
  render_template(templates::Navigate {
    web_console: &web_console,
  })
}

async fn admin_navigate_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  render_template(templates::AdminNavigate)
}

async fn admin_health_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let labels = crate::i18n::admin_health_labels();

  let client = reqwest::Client::new();
  let cloud_health_url = format!(
    "{}/api/health",
    state.config.appflowy_cloud_url.trim_end_matches('/')
  );
  let gotrue_health_url = format!("{}/health", state.config.gotrue_url.trim_end_matches('/'));
  let (cloud, auth, search, redis, email_configuration) = tokio::join!(
    check_http_health(&client, labels.cloud.clone(), &cloud_health_url, &labels),
    check_http_health(&client, labels.auth.clone(), &gotrue_health_url, &labels),
    check_http_health(
      &client,
      labels.search.clone(),
      &state.config.search_health_url,
      &labels
    ),
    check_redis_health(&state.session_store, &labels),
    get_admin_email_configuration(
      state.config.hambaft_core_url.as_deref(),
      &session.token.access_token,
    ),
  );
  let checks = vec![cloud, auth, search, redis];
  let (email_configured, email_unavailable) = match email_configuration {
    Ok(configured) => (configured, false),
    Err(_) => {
      tracing::warn!("Error getting admin email configuration status");
      (false, true)
    },
  };

  render_template(templates::AdminHealth {
    checks: &checks,
    email_configured,
    email_unavailable,
    labels: &labels,
  })
}

async fn get_admin_email_configuration(
  core_url: Option<&str>,
  access_token: &str,
) -> Result<bool, WebAppError> {
  let core_url = core_url
    .ok_or_else(|| WebAppError::BadGateway("وضعیت ایمیل سامانه در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("وضعیت ایمیل سامانه در دسترس نیست.".to_owned()))?
    .get(format!(
      "{}/api/admin/integrations",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(access_token)
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("وضعیت ایمیل سامانه در دسترس نیست.".to_owned()))?;
  if response.status() == reqwest::StatusCode::UNAUTHORIZED
    || response.status() == reqwest::StatusCode::FORBIDDEN
  {
    return Err(WebAppError::Forbidden);
  }
  if !response.status().is_success() {
    return Err(WebAppError::BadGateway(
      "وضعیت ایمیل سامانه در دسترس نیست.".to_owned(),
    ));
  }
  let body = response
    .json::<serde_json::Value>()
    .await
    .map_err(|_| WebAppError::BadGateway("پاسخ وضعیت ایمیل خوانده نشد.".to_owned()))?;
  body
    .pointer("/data/email_configured")
    .and_then(serde_json::Value::as_bool)
    .ok_or_else(|| WebAppError::BadGateway("پاسخ وضعیت ایمیل خوانده نشد.".to_owned()))
}

async fn admin_commerce_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(query): Query<AdminCommercePageQuery>,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let labels = crate::i18n::admin_commerce_labels();
  let overview =
    match get_admin_commerce_overview(&session.token.access_token, &state.appflowy_cloud_url).await
    {
      Ok(overview) => Some(overview),
      Err(error) => {
        tracing::error!("Error getting Hambaft commerce overview: {:?}", error);
        None
      },
    };
  let overview_unavailable = overview.is_none();

  let summary = overview
    .as_ref()
    .map(|overview| {
      let summary_data = &overview.summary;
      let profit_all = estimated_profit(
        summary_data.revenue_all_rial,
        summary_data.fees_all_rial,
        summary_data.expenses_all_rial,
      );
      let profit_month = estimated_profit(
        summary_data.revenue_month_rial,
        summary_data.fees_month_rial,
        summary_data.expenses_month_rial,
      );
      vec![
        templates::AdminDashboardMetric {
          label: labels.total_revenue.clone(),
          value: format_rial(summary_data.revenue_all_rial),
        },
        templates::AdminDashboardMetric {
          label: labels.monthly_revenue.clone(),
          value: format_rial(summary_data.revenue_month_rial),
        },
        templates::AdminDashboardMetric {
          label: labels.total_fees.clone(),
          value: format_rial(summary_data.fees_all_rial),
        },
        templates::AdminDashboardMetric {
          label: labels.monthly_fees.clone(),
          value: format_rial(summary_data.fees_month_rial),
        },
        templates::AdminDashboardMetric {
          label: labels.total_expenses.clone(),
          value: format_rial(summary_data.expenses_all_rial),
        },
        templates::AdminDashboardMetric {
          label: labels.monthly_expenses.clone(),
          value: format_rial(summary_data.expenses_month_rial),
        },
        templates::AdminDashboardMetric {
          label: labels.estimated_profit.clone(),
          value: format_rial_amount(profit_all),
        },
        templates::AdminDashboardMetric {
          label: labels.monthly_estimated_profit.clone(),
          value: format_rial_amount(profit_month),
        },
        templates::AdminDashboardMetric {
          label: labels.active_subscriptions.clone(),
          value: summary_data.active_subscriptions.to_string(),
        },
        templates::AdminDashboardMetric {
          label: labels.pending_orders.clone(),
          value: summary_data.pending_orders.to_string(),
        },
        templates::AdminDashboardMetric {
          label: labels.paid_orders_missing_fee.clone(),
          value: summary_data.paid_orders_missing_fee.to_string(),
        },
      ]
    })
    .unwrap_or_default();

  let orders_page = query.orders_page.unwrap_or(1).clamp(1, 1_000_000);
  let expenses_page = query.expenses_page.unwrap_or(1).clamp(1, 1_000_000);
  let (orders_result, expenses_result) = tokio::join!(
    get_admin_commerce_orders(
      &session.token.access_token,
      &state.appflowy_cloud_url,
      orders_page,
      ADMIN_COMMERCE_PAGE_SIZE,
    ),
    get_admin_commerce_expenses(
      &session.token.access_token,
      &state.appflowy_cloud_url,
      expenses_page,
      ADMIN_COMMERCE_PAGE_SIZE,
    ),
  );
  let (orders, orders_unavailable, orders_has_next) = match orders_result {
    Ok(rows) => {
      let has_next = rows.len() == ADMIN_COMMERCE_PAGE_SIZE as usize;
      (rows, false, has_next)
    },
    Err(error) => {
      tracing::warn!("Error getting Hambaft commerce order page: {:?}", error);
      (Vec::new(), true, false)
    },
  };
  let (expenses, expenses_unavailable, expenses_has_next) = match expenses_result {
    Ok(rows) => {
      let has_next = rows.len() == ADMIN_COMMERCE_PAGE_SIZE as usize;
      (rows, false, has_next)
    },
    Err(error) => {
      tracing::warn!("Error getting Hambaft commerce expense page: {:?}", error);
      (Vec::new(), true, false)
    },
  };

  let orders = orders
    .into_iter()
    .map(|order| templates::AdminCommerceOrderRow {
      order_id: order.order_id.to_string(),
      workspace_id: order.workspace_id.to_string(),
      workspace_name: order
        .workspace_name
        .unwrap_or_else(|| labels.workspace.clone()),
      owner_email: order.owner_email,
      plan: commerce_plan_label(&labels, &order.plan),
      billing_period: commerce_period_label(&labels, &order.billing_period),
      seat_count: order.seat_count,
      amount: format_rial(order.amount_rial),
      status: commerce_status_label(&labels, &order.status),
      reference_id: order
        .reference_id
        .map(|reference| reference.to_string())
        .unwrap_or_else(|| "—".to_owned()),
      created_at: order.created_at.to_rfc3339(),
      paid_at: order
        .paid_at
        .map(|time| time.to_rfc3339())
        .unwrap_or_default(),
    })
    .collect::<Vec<_>>();
  let (checkout_enabled, subscriptions) = overview.map_or((false, Vec::new()), |overview| {
    let subscriptions = overview
      .subscriptions
      .into_iter()
      .map(|subscription| templates::AdminCommerceSubscriptionRow {
        workspace_id: subscription.workspace_id.to_string(),
        workspace_name: subscription
          .workspace_name
          .unwrap_or_else(|| labels.workspace.clone()),
        owner_email: subscription.owner_email,
        plan: commerce_plan_label(&labels, &subscription.plan),
        billing_period: commerce_period_label(&labels, &subscription.billing_period),
        seat_count: subscription.seat_count,
        status: commerce_status_label(&labels, &subscription.status),
        starts_at: subscription.starts_at.to_rfc3339(),
        ends_at: subscription.ends_at.to_rfc3339(),
      })
      .collect::<Vec<_>>();
    (overview.checkout_enabled, subscriptions)
  });
  let expenses = expenses
    .into_iter()
    .map(|expense| templates::AdminCommerceExpenseRow {
      expense_id: expense.expense_id.to_string(),
      category: expense.category,
      description: expense.description,
      amount: format_rial(expense.amount_rial),
      occurred_at: expense.occurred_at.to_rfc3339(),
      is_voided: expense.voided_at.is_some(),
      void_reason: expense.void_reason.unwrap_or_default(),
    })
    .collect::<Vec<_>>();

  render_template(templates::AdminCommerce {
    labels: &labels,
    overview_unavailable,
    checkout_enabled,
    summary: &summary,
    orders: &orders,
    orders_page,
    orders_unavailable,
    show_previous_orders: orders_page > 1 && !orders_unavailable,
    show_next_orders: orders_has_next && !orders_unavailable,
    previous_orders_page: orders_page.saturating_sub(1),
    next_orders_page: orders_page.saturating_add(1),
    subscriptions: &subscriptions,
    expenses: &expenses,
    expenses_page,
    expenses_unavailable,
    show_previous_expenses: expenses_page > 1 && !expenses_unavailable,
    show_next_expenses: expenses_has_next && !expenses_unavailable,
    previous_expenses_page: expenses_page.saturating_sub(1),
    next_expenses_page: expenses_page.saturating_add(1),
  })
}

#[derive(Deserialize, Default)]
struct AdminCommercePageQuery {
  orders_page: Option<u32>,
  expenses_page: Option<u32>,
}

async fn admin_sync_guide_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let labels = crate::i18n::admin_sync_guide_labels();
  render_template(templates::AdminSyncGuide { labels: &labels })
}

#[derive(serde::Deserialize)]
struct AdminWorkspacePageQuery {
  page: Option<u32>,
}

async fn admin_workspaces_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(query): Query<AdminWorkspacePageQuery>,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let labels = crate::i18n::admin_workspace_labels();
  let page_number = query.page.unwrap_or(1).max(1);
  let page_result = get_admin_workspaces(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    page_number,
    ADMIN_WORKSPACE_PAGE_SIZE,
  )
  .await;
  let (workspaces, total_count, current_page, page_size, data_unavailable) = match page_result {
    Ok(page) => (
      page.workspaces,
      page.total_count,
      page.page,
      page.page_size,
      false,
    ),
    Err(error) => {
      tracing::warn!("Error getting global workspace list: {:?}", error);
      (Vec::new(), 0, page_number, ADMIN_WORKSPACE_PAGE_SIZE, true)
    },
  };

  let rows = workspaces
    .into_iter()
    .map(|workspace| templates::AdminWorkspaceRow {
      workspace_id: workspace.workspace_id.to_string(),
      workspace_name: workspace
        .workspace_name
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| labels.unnamed.clone()),
      owner_name: workspace
        .owner_name
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| labels.unknown_owner.clone()),
      owner_email: workspace
        .owner_email
        .filter(|email| !email.trim().is_empty())
        .unwrap_or_else(|| labels.not_recorded.clone()),
      member_count: workspace.member_count,
      created_at: workspace.created_at.unwrap_or_default(),
      is_deleted: workspace.deleted_at.is_some(),
    })
    .collect::<Vec<_>>();
  let page_count = admin_page_count(total_count, page_size);

  render_template(templates::AdminWorkspaces {
    rows: &rows,
    total_count,
    current_page,
    page_count,
    previous_page: current_page.saturating_sub(1),
    next_page: current_page.saturating_add(1),
    show_previous: current_page > 1 && !data_unavailable,
    show_next: current_page < page_count && !data_unavailable,
    data_unavailable,
    labels: &labels,
  })
}

async fn admin_workspace_members_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(workspace_id): Path<String>,
  Query(query): Query<AdminWorkspacePageQuery>,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let labels = crate::i18n::admin_workspace_member_labels();
  let requested_page = query.page.unwrap_or(1).max(1);
  let page_result = get_admin_workspace_members(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    &workspace_id,
    requested_page,
    ADMIN_WORKSPACE_PAGE_SIZE,
  )
  .await;
  let (
    render_workspace_id,
    members,
    total_count,
    current_page,
    page_size,
    workspace_name,
    data_unavailable,
  ) = match page_result {
    Ok(page) => (
      page.workspace_id.to_string(),
      page.members,
      page.total_count,
      page.page,
      page.page_size,
      page
        .workspace_name
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| labels.not_recorded.clone()),
      false,
    ),
    Err(error) => {
      tracing::warn!("Error getting admin workspace members: {:?}", error);
      (
        workspace_id.clone(),
        Vec::new(),
        0,
        requested_page,
        ADMIN_WORKSPACE_PAGE_SIZE,
        labels.not_recorded.clone(),
        true,
      )
    },
  };

  let rows = members
    .into_iter()
    .map(|member| templates::AdminWorkspaceMemberRow {
      user_id: member.user_id.to_string(),
      name: member
        .name
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| labels.not_recorded.clone()),
      email: member.email,
      role: match member.role_id {
        1 => labels.owner_role.clone(),
        2 => labels.regular_role.clone(),
        3 => labels.guest_role.clone(),
        _ => labels.unknown_role.clone(),
      },
      joined_at: member.joined_at.unwrap_or_default(),
      can_remove: matches!(member.role_id, 2 | 3),
      can_demote_to_guest: member.role_id == 2,
    })
    .collect::<Vec<_>>();
  let page_count = admin_page_count(total_count, page_size);
  let refresh_page = if rows.len() == 1 && current_page > 1 {
    current_page - 1
  } else {
    current_page
  };
  let refresh_url = format!(
    "../../web/components/admin/workspaces/{}/members?page={}&page_size={}",
    render_workspace_id, refresh_page, ADMIN_WORKSPACE_PAGE_SIZE
  );
  render_template(templates::AdminWorkspaceMembers {
    rows: &rows,
    workspace_id: &render_workspace_id,
    workspace_name: &workspace_name,
    refresh_url: &refresh_url,
    total_count,
    current_page,
    page_count,
    previous_page: current_page.saturating_sub(1),
    next_page: current_page.saturating_add(1),
    show_previous: current_page > 1 && !data_unavailable,
    show_next: current_page < page_count && !data_unavailable,
    data_unavailable,
    labels: &labels,
  })
}

async fn admin_invitations_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(query): Query<AdminWorkspacePageQuery>,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let labels = crate::i18n::admin_invitation_labels();
  let page_result = get_admin_invitations(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    query.page.unwrap_or(1).max(1),
    ADMIN_INVITATION_PAGE_SIZE,
  )
  .await;

  let (rows, total_count, current_page, page_count, data_unavailable) = match page_result {
    Ok(page) => {
      let rows = page
        .invitations
        .into_iter()
        .map(|invitation| templates::AdminInvitationRow {
          invite_id: invitation.invite_id.to_string(),
          workspace_id: invitation.workspace_id.to_string(),
          workspace_name: invitation
            .workspace_name
            .filter(|name| !name.trim().is_empty())
            .unwrap_or_else(|| labels.unnamed_workspace.clone()),
          invitee_email: invitation.invitee_email,
          inviter_name: invitation
            .inviter_name
            .filter(|name| !name.trim().is_empty())
            .unwrap_or_else(|| labels.not_recorded.clone()),
          inviter_email: invitation
            .inviter_email
            .filter(|email| !email.trim().is_empty())
            .unwrap_or_else(|| labels.not_recorded.clone()),
          role: match invitation.role_id {
            1 => labels.owner_role.clone(),
            2 => labels.member_role.clone(),
            3 => labels.guest_role.clone(),
            _ => labels.unknown_role.clone(),
          },
          status: match invitation.status {
            0 => labels.pending.clone(),
            1 => labels.accepted.clone(),
            2 => labels.rejected.clone(),
            _ => labels.unknown_status.clone(),
          },
          is_pending: invitation.status == 0,
          created_at: invitation.created_at.unwrap_or_default(),
          updated_at: invitation.updated_at,
        })
        .collect::<Vec<_>>();
      let page_count = admin_page_count(page.total_count, page.page_size);
      (rows, page.total_count, page.page, page_count, false)
    },
    Err(error) => {
      tracing::error!("Error getting global invitation list: {:?}", error);
      (Vec::new(), 0, 1, 1, true)
    },
  };

  render_template(templates::AdminInvitations {
    rows: &rows,
    data_unavailable,
    total_count,
    current_page,
    page_count,
    previous_page: current_page.saturating_sub(1),
    next_page: current_page.saturating_add(1),
    show_previous: current_page > 1 && !data_unavailable,
    show_next: current_page < page_count && !data_unavailable,
    labels: &labels,
  })
}

async fn admin_guests_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(query): Query<AdminWorkspacePageQuery>,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let labels = crate::i18n::admin_guest_labels();
  let page_result = get_admin_guests(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    query.page.unwrap_or(1).max(1),
    ADMIN_GUEST_PAGE_SIZE,
  )
  .await;

  let (rows, total_count, current_page, page_count, data_unavailable) = match page_result {
    Ok(page) => {
      let rows = page
        .guests
        .into_iter()
        .map(|guest| templates::AdminGuestRow {
          guest_id: guest.guest_id.to_string(),
          guest_name: guest
            .guest_name
            .filter(|name| !name.trim().is_empty())
            .unwrap_or_else(|| labels.unknown_guest.clone()),
          guest_email: guest.guest_email,
          workspace_id: guest.workspace_id.to_string(),
          workspace_name: guest
            .workspace_name
            .filter(|name| !name.trim().is_empty())
            .unwrap_or_else(|| labels.unnamed_workspace.clone()),
          joined_at: guest.joined_at.unwrap_or_default(),
        })
        .collect::<Vec<_>>();
      let page_count = admin_page_count(page.total_count, page.page_size);
      (rows, page.total_count, page.page, page_count, false)
    },
    Err(error) => {
      tracing::error!("Error getting global guest list: {:?}", error);
      (Vec::new(), 0, 1, 1, true)
    },
  };

  render_template(templates::AdminGuests {
    rows: &rows,
    data_unavailable,
    total_count,
    current_page,
    page_count,
    previous_page: current_page.saturating_sub(1),
    next_page: current_page.saturating_add(1),
    show_previous: current_page > 1 && !data_unavailable,
    show_next: current_page < page_count && !data_unavailable,
    labels: &labels,
  })
}

async fn admin_imports_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(query): Query<AdminWorkspacePageQuery>,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let labels = crate::i18n::admin_import_labels();
  let page = get_admin_import_tasks(
    &session.token.access_token,
    &state.appflowy_cloud_url,
    query.page.unwrap_or(1).max(1),
    ADMIN_IMPORT_PAGE_SIZE,
  )
  .await;

  let data_unavailable = page.is_err();
  if let Err(error) = &page {
    tracing::error!("Error getting global import task list: {:?}", error);
  }
  let rows = page
    .as_ref()
    .map(|page| page.imports.iter())
    .into_iter()
    .flatten()
    .map(|task| templates::AdminImportRow {
      task_id: task.task_id.to_string(),
      user_name: task
        .user_name
        .clone()
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| labels.unknown_user.clone()),
      user_email: task
        .user_email
        .clone()
        .filter(|email| !email.trim().is_empty())
        .unwrap_or_else(|| labels.not_recorded.clone()),
      workspace_name: task
        .workspace_name
        .clone()
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| labels.unnamed_workspace.clone()),
      workspace_id: task.workspace_id.clone(),
      file_size: human_bytes::human_bytes(task.file_size.max(0) as f64),
      status: match task.status {
        0 => labels.pending.clone(),
        1 => labels.completed.clone(),
        2 => labels.failed.clone(),
        3 => labels.expired.clone(),
        4 => labels.cancelled.clone(),
        _ => labels.unknown_status.clone(),
      },
      created_at: task.created_at.clone(),
    })
    .collect::<Vec<_>>();
  let (total_count, current_page, page_count) = page
    .as_ref()
    .map(|page| {
      (
        page.total_count,
        page.page,
        admin_page_count(page.total_count, page.page_size),
      )
    })
    .unwrap_or((0, 1, 1));

  render_template(templates::AdminImports {
    rows: &rows,
    data_unavailable,
    total_count,
    current_page,
    page_count,
    previous_page: current_page.saturating_sub(1),
    next_page: current_page.saturating_add(1),
    show_previous: !data_unavailable && current_page > 1,
    show_next: !data_unavailable && current_page < page_count,
    labels: &labels,
  })
}

fn admin_page_count(total_count: i64, page_size: u32) -> u32 {
  total_count
    .max(0)
    .saturating_add(i64::from(page_size).saturating_sub(1))
    .checked_div(i64::from(page_size.max(1)))
    .unwrap_or(1)
    .max(1)
    .min(i64::from(u32::MAX)) as u32
}

fn format_rial(value: i64) -> String {
  format_rial_amount(i128::from(value))
}

fn estimated_profit(revenue: i64, fees: i64, expenses: i64) -> i128 {
  i128::from(revenue) - i128::from(fees) - i128::from(expenses)
}

fn format_rial_amount(value: i128) -> String {
  let digits = value.unsigned_abs().to_string();
  let mut grouped = String::with_capacity(digits.len() + digits.len() / 3);
  for (index, digit) in digits.chars().enumerate() {
    if index > 0 && (digits.len() - index) % 3 == 0 {
      grouped.push(',');
    }
    grouped.push(digit);
  }
  if value < 0 {
    format!("-{grouped}")
  } else {
    grouped
  }
}

fn commerce_plan_label(labels: &crate::i18n::AdminCommerceLabels, plan: &str) -> String {
  match plan {
    "plus" => labels.plus.clone(),
    "business" => labels.business.clone(),
    _ => labels.needs_review.clone(),
  }
}

fn commerce_period_label(labels: &crate::i18n::AdminCommerceLabels, period: &str) -> String {
  match period {
    "monthly" => labels.monthly.clone(),
    "yearly" => labels.yearly.clone(),
    _ => labels.needs_review.clone(),
  }
}

fn commerce_status_label(labels: &crate::i18n::AdminCommerceLabels, status: &str) -> String {
  match status {
    "pending" => labels.pending.clone(),
    "paid" => labels.paid.clone(),
    "cancelled" => labels.cancelled.clone(),
    "failed" => labels.failed.clone(),
    "needs_review" => labels.needs_review.clone(),
    "active" => labels.active.clone(),
    "renewed" => labels.renewed.clone(),
    "expired" => labels.expired.clone(),
    _ => labels.needs_review.clone(),
  }
}

async fn check_http_health(
  client: &reqwest::Client,
  name: String,
  url: &str,
  labels: &crate::i18n::AdminHealthLabels,
) -> templates::AdminHealthCheck {
  let start = std::time::Instant::now();
  let response = client.get(url).timeout(Duration::from_secs(3)).send().await;
  let response_time_ms = start.elapsed().as_millis();
  let is_healthy = response.is_ok_and(|response| response.status().is_success());

  templates::AdminHealthCheck {
    name,
    status: if is_healthy {
      labels.available.clone()
    } else {
      labels.not_responding.clone()
    },
    detail: if is_healthy {
      labels.health_check_success.clone()
    } else {
      labels.health_check_failure.clone()
    },
    is_healthy,
    response_time_ms,
  }
}

async fn check_redis_health(
  session_store: &session::SessionStorage,
  labels: &crate::i18n::AdminHealthLabels,
) -> templates::AdminHealthCheck {
  let start = std::time::Instant::now();
  let is_healthy = session_store.health_check().await.is_ok();
  let response_time_ms = start.elapsed().as_millis();
  templates::AdminHealthCheck {
    name: labels.sessions.clone(),
    status: if is_healthy {
      labels.available.clone()
    } else {
      labels.not_responding.clone()
    },
    detail: if is_healthy {
      labels.session_check_success.clone()
    } else {
      labels.session_check_failure.clone()
    },
    is_healthy,
    response_time_ms,
  }
}

async fn shared_workspaces_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  let (user_workspaces, profile) = tokio::join!(
    get_user_workspaces(&session.token.access_token, &state.appflowy_cloud_url),
    get_user_profile(&session.token.access_token, &state.appflowy_cloud_url),
  );
  let (shared_workspaces, workspace_data_unavailable) = match (user_workspaces, profile) {
    (Ok(user_workspaces), Ok(profile)) => (
      user_workspaces
        .into_iter()
        .filter(|workspace| workspace.owner_uid != profile.uid)
        .collect::<Vec<_>>(),
      false,
    ),
    (workspaces_result, profile_result) => {
      if let Err(error) = workspaces_result {
        tracing::warn!("Error getting workspaces for invitation panel: {:?}", error);
      }
      if let Err(error) = profile_result {
        tracing::warn!(
          "Error getting user profile for invitation panel: {:?}",
          error
        );
      }
      (Vec::new(), true)
    },
  };

  let web_console = crate::i18n::web_console_labels();
  render_template(templates::SharedWorkspaces {
    shared_workspaces,
    workspace_data_unavailable,
    web_console: &web_console,
  })
}

async fn user_invite_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  let (user_workspaces, profile) = tokio::join!(
    get_user_workspaces(&session.token.access_token, &state.appflowy_cloud_url),
    get_user_profile(&session.token.access_token, &state.appflowy_cloud_url),
  );
  let mut workspace_data_unavailable = false;
  let user_workspaces = match user_workspaces {
    Ok(workspaces) => workspaces,
    Err(error) => {
      tracing::warn!("Error getting workspaces for invitation panel: {:?}", error);
      workspace_data_unavailable = true;
      Vec::new()
    },
  };
  let profile = match profile {
    Ok(profile) => Some(profile),
    Err(error) => {
      tracing::warn!(
        "Error getting user profile for invitation panel: {:?}",
        error
      );
      workspace_data_unavailable = true;
      None
    },
  };

  let mut shared_workspaces = Vec::new();
  let mut owned_workspaces = Vec::with_capacity(user_workspaces.len());

  if let Some(profile) = profile {
    for workspace in user_workspaces {
      if workspace.owner_uid == profile.uid {
        let members = match get_workspace_members(
          workspace.workspace_id.to_string().as_str(),
          session.token.access_token.as_str(),
          state.appflowy_cloud_url.as_str(),
        )
        .await
        {
          Ok(members) => members,
          Err(error) => {
            tracing::warn!("Error getting invitation workspace members: {:?}", error);
            workspace_data_unavailable = true;
            Vec::new()
          },
        };
        owned_workspaces.push(WorkspaceWithMembers { workspace, members });
      } else {
        shared_workspaces.push(workspace);
      }
    }
  }

  let pending_workspace_invitations = match get_pending_workspace_invitations(
    session.token.access_token.as_str(),
    state.appflowy_cloud_url.as_str(),
  )
  .await
  {
    Ok(invitations) => invitations,
    Err(error) => {
      tracing::warn!("Error getting pending workspace invitations: {:?}", error);
      workspace_data_unavailable = true;
      Vec::new()
    },
  };

  let web_console = crate::i18n::web_console_labels();
  render_template(templates::Invite {
    shared_workspaces,
    owned_workspaces,
    pending_workspace_invitations,
    workspace_data_unavailable,
    web_console: &web_console,
  })
}

async fn user_usage_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  let web_console = crate::i18n::web_console_labels();
  let workspace_count =
    get_user_owned_workspaces(&session.token.access_token, &state.appflowy_cloud_url)
      .await
      .map(|workspaces| workspaces.len())
      .unwrap_or_else(|err| {
        tracing::error!("Error getting user workspace count: {:?}", err);
        0
      });

  let workspace_limit =
    get_user_workspace_limit(&session.token.access_token, &state.appflowy_cloud_url)
      .await
      .map(|limit| limit.workspace_count.to_string())
      .unwrap_or_else(|err| {
        tracing::warn!("unable to get user workspace limit: {:?}", err);
        web_console.usage_unavailable.clone()
      });

  render_template(templates::UserUsage {
    workspace_count,
    workspace_limit,
    web_console: &web_console,
  })
}

async fn workspace_usage_handler(
  State(app_state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  let (workspace_usages, data_unavailable) = resolve_workspace_usage_result(
    get_user_workspace_usages(&session.token.access_token, &app_state.appflowy_cloud_url),
    Duration::from_secs(15),
  )
  .await?;
  let web_console = crate::i18n::web_console_labels();
  render_template(templates::WorkspaceUsageList {
    workspace_usages,
    data_unavailable,
    web_console: &web_console,
  })
}

async fn resolve_workspace_usage_result<F>(
  request: F,
  timeout: Duration,
) -> Result<(Vec<crate::ext::entities::WorkspaceUsageLimits>, bool), WebAppError>
where
  F: Future<
    Output = Result<Vec<crate::ext::entities::WorkspaceUsageLimits>, crate::ext::error::Error>,
  >,
{
  match tokio::time::timeout(timeout, request).await {
    Ok(Ok(usages)) => Ok((usages, false)),
    Ok(Err(error @ crate::ext::error::Error::NotOk(401 | 403, _))) => {
      Err(WebAppError::ExtApi(error))
    },
    Ok(Err(error)) => {
      tracing::error!("Error getting user workspace usage: {:?}", error);
      Ok((Vec::new(), true))
    },
    Err(_) => {
      tracing::error!("Timed out getting user workspace usage after {:?}", timeout);
      Ok((Vec::new(), true))
    },
  }
}

async fn admin_users_create_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  render_template(templates::CreateUser)
}

async fn user_user_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  let user = state
    .gotrue_client
    .user_info(&session.token.access_token)
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?;
  render_template(templates::UserDetails { user: &user })
}

async fn login_handler(
  State(state): State<AppState>,
  Query(login): Query<LoginParams>,
) -> Result<Html<String>, WebAppError> {
  let redirect_to = login
    .redirect_to
    .as_ref()
    .map(|r| urlencoding::encode(r).to_string());
  let oauth_redirect_to = login.redirect_to.as_ref().map(|r| {
    urlencoding::encode(&format!(
      "{}/web/login-callback?redirect_to={}",
      state.config.path_prefix,
      urlencoding::encode(r)
    ))
    .to_string()
  });

  let external = state
    .gotrue_client
    .settings()
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?
    .external;
  let oauth_providers = external.oauth_providers();
  let default_oauth_redirect_to = format!(
    "{}{}",
    state.config.path_prefix, DEFAULT_OAUTH_REDIRECT_TO_WITHOUT_PREFIX
  );
  render_template(templates::Login {
    path_prefix: &state.config.path_prefix,
    oauth_providers: &oauth_providers,
    redirect_to: redirect_to.as_deref(),
    oauth_redirect_to: oauth_redirect_to
      .as_deref()
      .unwrap_or(&default_oauth_redirect_to),
  })
}

async fn login_v2_handler(
  State(state): State<AppState>,
  Query(login): Query<LoginParams>,
) -> Result<Html<String>, WebAppError> {
  let redirect_to = login
    .redirect_to
    .as_ref()
    .map(|r| urlencoding::encode(r).to_string());
  let oauth_redirect_to = login.redirect_to.as_ref().map(|r| {
    urlencoding::encode(&format!(
      "{}/web/login-callback?redirect_to={}",
      state.config.path_prefix,
      urlencoding::encode(r)
    ))
    .to_string()
  });

  let default_oauth_redirect_to = format!(
    "{}{}",
    state.config.path_prefix, DEFAULT_OAUTH_REDIRECT_TO_WITHOUT_PREFIX
  );
  let external = state
    .gotrue_client
    .settings()
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?
    .external;
  let oauth_providers = external.oauth_providers();
  render_template(templates::LoginV2 {
    oauth_providers: &oauth_providers,
    redirect_to: redirect_to.as_deref(),
    oauth_redirect_to: oauth_redirect_to
      .as_deref()
      .unwrap_or(&default_oauth_redirect_to),
    path_prefix: &state.config.path_prefix,
  })
}

async fn user_change_password_handler() -> Result<Html<String>, WebAppError> {
  let web_console = crate::i18n::web_console_labels();
  render_template(templates::ChangePassword {
    web_console: &web_console,
  })
}

pub async fn home_handler(
  State(state): State<AppState>,
  session: Option<UserSession>,
  jar: CookieJar,
) -> Result<axum::response::Response, WebAppError> {
  let redirect_url = state.prepend_with_path_prefix("/web/login");
  let session = match session {
    Some(session) => session,
    None => return Ok(Redirect::to(&redirect_url).into_response()),
  };

  let user = state
    .gotrue_client
    .user_info(&session.token.access_token)
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?;
  if let Some(admin_home) = admin_home_redirect_for(&user, &state.config.path_prefix) {
    return Ok((jar, Redirect::to(&admin_home)).into_response());
  }
  let web_console = crate::i18n::web_console_labels();
  let home_html_str = render_template(templates::Home {
    user: &user,
    is_admin: is_admin(&user),
    path_prefix: &state.config.path_prefix,
    web_console: &web_console,
  })?;
  Ok((jar, home_html_str).into_response())
}

async fn admin_home_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  let user = require_admin(&state, &session).await?;
  let dashboard_labels = crate::i18n::admin_dashboard_labels();
  let health_labels = crate::i18n::admin_health_labels();
  let workspace_labels = crate::i18n::admin_workspace_labels();
  let invitation_labels = crate::i18n::admin_invitation_labels();
  let guest_labels = crate::i18n::admin_guest_labels();
  let sync_guide_labels = crate::i18n::admin_sync_guide_labels();
  let import_labels = crate::i18n::admin_import_labels();
  let commerce_labels = crate::i18n::admin_commerce_labels();
  let web_console = crate::i18n::web_console_labels();

  let (users, workspaces, invitations, guests) = tokio::join!(
    load_all_admin_users(&state, &session),
    get_admin_workspaces(&session.token.access_token, &state.appflowy_cloud_url, 1, 1,),
    get_admin_invitations(&session.token.access_token, &state.appflowy_cloud_url, 1, 1,),
    get_admin_guests(&session.token.access_token, &state.appflowy_cloud_url, 1, 1,),
  );

  let registered_users = users
    .map(|users| users.len().to_string())
    .unwrap_or_else(|_| {
      tracing::error!("Error loading dashboard user count");
      dashboard_labels.unavailable.clone()
    });
  let workspace_count = workspaces
    .map(|page| page.total_count.to_string())
    .unwrap_or_else(|error| {
      tracing::error!("Error loading dashboard workspace count: {:?}", error);
      dashboard_labels.unavailable.clone()
    });
  let invitation_count = invitations
    .map(|page| page.total_count.to_string())
    .unwrap_or_else(|error| {
      tracing::error!("Error loading dashboard invitation count: {:?}", error);
      dashboard_labels.unavailable.clone()
    });
  let guest_count = guests
    .map(|page| page.total_count.to_string())
    .unwrap_or_else(|error| {
      tracing::error!("Error loading dashboard guest count: {:?}", error);
      dashboard_labels.unavailable.clone()
    });
  let dashboard_metrics = vec![
    templates::AdminDashboardMetric {
      label: dashboard_labels.registered_users.clone(),
      value: registered_users,
    },
    templates::AdminDashboardMetric {
      label: dashboard_labels.workspaces.clone(),
      value: workspace_count,
    },
    templates::AdminDashboardMetric {
      label: dashboard_labels.invitations.clone(),
      value: invitation_count,
    },
    templates::AdminDashboardMetric {
      label: dashboard_labels.guests.clone(),
      value: guest_count,
    },
  ];

  render_template(templates::AdminHome {
    user: &user,
    path_prefix: &state.config.path_prefix,
    web_console: &web_console,
    dashboard_title: &dashboard_labels.title,
    dashboard_description: &dashboard_labels.description,
    dashboard_metrics: &dashboard_metrics,
    health_nav_label: &health_labels.nav,
    workspaces_nav_label: &workspace_labels.nav,
    invitations_nav_label: &invitation_labels.nav,
    guests_nav_label: &guest_labels.nav,
    sync_guide_nav_label: &sync_guide_labels.nav,
    imports_nav_label: &import_labels.nav,
    commerce_nav_label: &commerce_labels.nav,
  })
}

#[derive(Deserialize)]
struct AdminAnalyticsQuery {
  days: u16,
  group: String,
}

async fn admin_analytics_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(query): Query<AdminAnalyticsQuery>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  if ![7, 30, 90].contains(&query.days)
    || !["route", "placement", "control", "event"].contains(&query.group.as_str())
  {
    return Err(WebAppError::BadRequest(
      "بازه یا گروه‌بندی آمار معتبر نیست.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس آمار محصول در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس آمار محصول در دسترس نیست.".to_owned()))?
    .get(format!(
      "{}/api/admin/analytics?days={}&group={}",
      core_url.trim_end_matches('/'),
      query.days,
      query.group
    ))
    .bearer_auth(&session.token.access_token)
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس آمار محصول در دسترس نیست.".to_owned()))?;
  if response.status() == reqwest::StatusCode::UNAUTHORIZED
    || response.status() == reqwest::StatusCode::FORBIDDEN
  {
    return Err(WebAppError::Forbidden);
  }
  if !response.status().is_success() {
    return Err(WebAppError::BadGateway(
      "سرویس آمار محصول در دسترس نیست.".to_owned(),
    ));
  }
  response
    .json::<serde_json::Value>()
    .await
    .map(Json)
    .map_err(|_| WebAppError::BadGateway("پاسخ آمار محصول خوانده نشد.".to_owned()))
}

#[derive(Deserialize)]
struct AdminSupportReplyRequest {
  message: String,
}

#[derive(Deserialize)]
struct AdminSupportStatusRequest {
  status: String,
}

#[derive(Deserialize)]
struct AdminSupportPriorityRequest {
  priority: String,
}

#[derive(Deserialize)]
struct AdminIncidentCreateRequest {
  title: String,
  description: String,
  severity: String,
  affected_services: Vec<String>,
}

#[derive(Deserialize)]
struct AdminIncidentUpdateRequest {
  status: Option<String>,
  severity: Option<String>,
  message: Option<String>,
}

async fn admin_incidents_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(query): Query<HashMap<String, String>>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  let status = query.get("status").map(String::as_str).unwrap_or("all");
  let severity = query.get("severity").map(String::as_str).unwrap_or("all");
  if !(status == "all"
    || ["investigating", "identified", "monitoring", "resolved"].contains(&status))
    || !(severity == "all" || ["minor", "major", "critical"].contains(&severity))
  {
    return Err(WebAppError::BadRequest(
      "فیلتر رخداد معتبر نیست.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?
    .get(format!(
      "{}/api/admin/incidents?status={status}&severity={severity}",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  admin_incidents_core_json(response, "پاسخ صف رخدادها خوانده نشد.").await
}

async fn admin_incident_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(incident_id): Path<String>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  if !is_uuid_v4(&incident_id) {
    return Err(WebAppError::BadRequest(
      "شناسهٔ رخداد معتبر نیست.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?
    .get(format!(
      "{}/api/admin/incidents/{incident_id}",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  admin_incidents_core_json(response, "پاسخ جزئیات رخداد خوانده نشد.").await
}

async fn admin_incident_create_handler(
  State(state): State<AppState>,
  session: UserSession,
  request: Result<Json<AdminIncidentCreateRequest>, JsonRejection>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  let Json(request) =
    request.map_err(|_| WebAppError::BadRequest("اطلاعات رخداد معتبر نیست.".to_owned()))?;
  if !valid_admin_incident_create(&request) {
    return Err(WebAppError::BadRequest(
      "عنوان، شرح، شدت یا سرویس‌های رخداد معتبر نیستند.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?
    .post(format!(
      "{}/api/admin/incidents",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .json(&serde_json::json!({
      "title": request.title.trim(),
      "description": request.description.trim(),
      "severity": request.severity,
      "affected_services": request.affected_services,
    }))
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  admin_incidents_core_json(response, "رخداد ثبت نشد.").await
}

async fn admin_incident_update_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(incident_id): Path<String>,
  request: Result<Json<AdminIncidentUpdateRequest>, JsonRejection>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  let Json(request) =
    request.map_err(|_| WebAppError::BadRequest("تغییر رخداد معتبر نیست.".to_owned()))?;
  if !is_uuid_v4(&incident_id) || !valid_admin_incident_update(&request) {
    return Err(WebAppError::BadRequest(
      "شناسه یا تغییر رخداد معتبر نیست.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?
    .patch(format!(
      "{}/api/admin/incidents/{incident_id}",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .json(&serde_json::json!({
      "status": request.status,
      "severity": request.severity,
      "message": request.message.as_deref().map(str::trim),
    }))
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  admin_incidents_core_json(response, "تغییر رخداد ذخیره نشد.").await
}

async fn admin_incident_assign_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(incident_id): Path<String>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  if !is_uuid_v4(&incident_id) {
    return Err(WebAppError::BadRequest(
      "شناسهٔ رخداد معتبر نیست.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?
    .post(format!(
      "{}/api/admin/incidents/{incident_id}/assign-to-me",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس رخدادها در دسترس نیست.".to_owned()))?;
  admin_incidents_core_json(response, "مسئول رخداد تغییر نکرد.").await
}

async fn admin_incidents_core_json(
  response: reqwest::Response,
  failure_message: &str,
) -> Result<Json<serde_json::Value>, WebAppError> {
  if response.status() == reqwest::StatusCode::UNAUTHORIZED
    || response.status() == reqwest::StatusCode::FORBIDDEN
  {
    return Err(WebAppError::Forbidden);
  }
  if response.status() == reqwest::StatusCode::NOT_FOUND {
    return Err(WebAppError::NotFound);
  }
  if !response.status().is_success() {
    return Err(WebAppError::BadGateway(
      "سرویس رخدادها درخواست را نپذیرفت.".to_owned(),
    ));
  }
  response
    .json::<serde_json::Value>()
    .await
    .map(Json)
    .map_err(|_| WebAppError::BadGateway(failure_message.to_owned()))
}

fn valid_admin_incident_create(request: &AdminIncidentCreateRequest) -> bool {
  let services = [
    "appflowy_web",
    "appflowy_cloud",
    "gotrue",
    "appflowy_agent",
    "hambaft_core",
    "minio",
    "console",
    "other",
  ];
  let title_len = request.title.trim().chars().count();
  let description_len = request.description.trim().chars().count();
  (3..=160).contains(&title_len)
    && (10..=8_000).contains(&description_len)
    && ["minor", "major", "critical"].contains(&request.severity.as_str())
    && (1..=8).contains(&request.affected_services.len())
    && request
      .affected_services
      .iter()
      .all(|service| services.contains(&service.as_str()))
    && request
      .affected_services
      .iter()
      .collect::<HashSet<_>>()
      .len()
      == request.affected_services.len()
}

fn valid_admin_incident_update(request: &AdminIncidentUpdateRequest) -> bool {
  let valid_status = request
    .status
    .as_deref()
    .map(|status| ["investigating", "identified", "monitoring", "resolved"].contains(&status))
    .unwrap_or(true);
  let valid_severity = request
    .severity
    .as_deref()
    .map(|severity| ["minor", "major", "critical"].contains(&severity))
    .unwrap_or(true);
  let valid_message = request
    .message
    .as_deref()
    .map(|message| (2..=8_000).contains(&message.trim().chars().count()))
    .unwrap_or(true);
  valid_status
    && valid_severity
    && valid_message
    && (request.status.is_some() || request.severity.is_some() || request.message.is_some())
}

async fn admin_support_tickets_handler(
  State(state): State<AppState>,
  session: UserSession,
  Query(query): Query<HashMap<String, String>>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  let status = query.get("status").map(String::as_str).unwrap_or("all");
  if !["all", "open", "in_progress", "resolved", "closed"].contains(&status) {
    return Err(WebAppError::BadRequest("وضعیت تیکت معتبر نیست.".to_owned()));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?
    .get(format!(
      "{}/api/admin/support/tickets?status={}",
      core_url.trim_end_matches('/'),
      status
    ))
    .bearer_auth(&session.token.access_token)
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  admin_support_core_json(response, "پاسخ صف پشتیبانی خوانده نشد.").await
}

async fn admin_support_ticket_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(ticket_id): Path<String>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  if !is_uuid_v4(&ticket_id) {
    return Err(WebAppError::BadRequest("شناسهٔ تیکت معتبر نیست.".to_owned()));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?
    .get(format!(
      "{}/api/admin/support/tickets/{ticket_id}",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  admin_support_core_json(response, "پاسخ جزئیات تیکت خوانده نشد.").await
}

async fn admin_support_reply_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(ticket_id): Path<String>,
  request: Result<Json<AdminSupportReplyRequest>, JsonRejection>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  let Json(request) =
    request.map_err(|_| WebAppError::BadRequest("متن پاسخ تیکت معتبر نیست.".to_owned()))?;
  if !is_uuid_v4(&ticket_id)
    || request.message.trim().len() < 2
    || request.message.trim().len() > 8_000
  {
    return Err(WebAppError::BadRequest(
      "متن پاسخ یا شناسهٔ تیکت معتبر نیست.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?
    .post(format!(
      "{}/api/admin/support/tickets/{ticket_id}/messages",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .json(&serde_json::json!({ "message": request.message.trim() }))
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  admin_support_core_json(response, "پاسخ پشتیبانی ثبت نشد.").await
}

async fn admin_support_status_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(ticket_id): Path<String>,
  request: Result<Json<AdminSupportStatusRequest>, JsonRejection>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  let Json(request) =
    request.map_err(|_| WebAppError::BadRequest("وضعیت تیکت معتبر نیست.".to_owned()))?;
  if !is_uuid_v4(&ticket_id)
    || !["open", "in_progress", "resolved", "closed"].contains(&request.status.as_str())
  {
    return Err(WebAppError::BadRequest(
      "شناسه یا وضعیت تیکت معتبر نیست.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?
    .patch(format!(
      "{}/api/admin/support/tickets/{ticket_id}/status",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .json(&serde_json::json!({ "status": request.status }))
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  admin_support_core_json(response, "وضعیت تیکت ذخیره نشد.").await
}

async fn admin_support_priority_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(ticket_id): Path<String>,
  request: Result<Json<AdminSupportPriorityRequest>, JsonRejection>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  let Json(request) =
    request.map_err(|_| WebAppError::BadRequest("اولویت تیکت معتبر نیست.".to_owned()))?;
  if !is_uuid_v4(&ticket_id)
    || !["low", "normal", "high", "urgent"].contains(&request.priority.as_str())
  {
    return Err(WebAppError::BadRequest(
      "شناسه یا اولویت تیکت معتبر نیست.".to_owned(),
    ));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?
    .patch(format!(
      "{}/api/admin/support/tickets/{ticket_id}/priority",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .json(&serde_json::json!({ "priority": request.priority }))
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  admin_support_core_json(response, "اولویت تیکت ذخیره نشد.").await
}

async fn admin_support_assign_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(ticket_id): Path<String>,
) -> Result<Json<serde_json::Value>, WebAppError> {
  require_admin(&state, &session).await?;
  if !is_uuid_v4(&ticket_id) {
    return Err(WebAppError::BadRequest("شناسهٔ تیکت معتبر نیست.".to_owned()));
  }
  let core_url = state
    .config
    .hambaft_core_url
    .as_deref()
    .ok_or_else(|| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  let response = reqwest::Client::builder()
    .timeout(Duration::from_secs(12))
    .build()
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?
    .post(format!(
      "{}/api/admin/support/tickets/{ticket_id}/assign-to-me",
      core_url.trim_end_matches('/')
    ))
    .bearer_auth(&session.token.access_token)
    .send()
    .await
    .map_err(|_| WebAppError::BadGateway("سرویس پشتیبانی در دسترس نیست.".to_owned()))?;
  admin_support_core_json(response, "واگذاری تیکت انجام نشد.").await
}

async fn admin_support_core_json(
  response: reqwest::Response,
  failure_message: &str,
) -> Result<Json<serde_json::Value>, WebAppError> {
  if response.status() == reqwest::StatusCode::UNAUTHORIZED
    || response.status() == reqwest::StatusCode::FORBIDDEN
  {
    return Err(WebAppError::Forbidden);
  }
  if response.status() == reqwest::StatusCode::NOT_FOUND {
    return Err(WebAppError::NotFound);
  }
  if !response.status().is_success() {
    return Err(WebAppError::BadGateway(
      "سرویس پشتیبانی درخواست را نپذیرفت.".to_owned(),
    ));
  }
  response
    .json::<serde_json::Value>()
    .await
    .map(Json)
    .map_err(|_| WebAppError::BadGateway(failure_message.to_owned()))
}

fn is_uuid_v4(value: &str) -> bool {
  value.len() == 36
    && value.bytes().enumerate().all(|(index, byte)| match index {
      8 | 13 | 18 | 23 => byte == b'-',
      14 => byte == b'4',
      19 => b"89ab".contains(&byte.to_ascii_lowercase()),
      _ => byte.is_ascii_hexdigit(),
    })
}

async fn admin_users_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  require_admin(&state, &session).await?;
  let users = load_all_admin_users(&state, &session).await?;

  render_template(templates::AdminUsers {
    users: &users,
    user_count: users.len(),
  })
}

async fn load_all_admin_users(
  state: &AppState,
  session: &UserSession,
) -> Result<Vec<User>, WebAppError> {
  let mut users = Vec::new();
  let mut seen_ids = HashSet::new();

  for page in 1..=MAX_ADMIN_USER_PAGES {
    let response = state
      .gotrue_client
      .admin_list_user_page(&session.token.access_token, page, ADMIN_USER_PAGE_SIZE)
      .await
      .map_err(|error| {
        tracing::error!("Error getting user list page {}: {:?}", page, error);
        WebAppError::BadGateway("فهرست کاربران فعلاً در دسترس نیست.".to_owned())
      })?;
    let page_len = response.users.len();
    let old_count = seen_ids.len();

    for user in response.users {
      if seen_ids.insert(user.id.clone()) && user.deleted_at.is_none() {
        users.push(user);
      }
    }

    if page_len < ADMIN_USER_PAGE_SIZE as usize {
      return Ok(users);
    }

    if seen_ids.len() == old_count {
      tracing::error!("User list pagination returned a repeated page at {}", page);
      return Err(WebAppError::BadGateway(
        "شمارش کامل کاربران از سرویس احراز هویت دریافت نشد.".to_owned(),
      ));
    }
  }

  tracing::error!("User list exceeded the configured pagination safety limit");
  Err(WebAppError::BadGateway(
    "فهرست کاربران از حد مجاز صفحه‌بندی فراتر رفت.".to_owned(),
  ))
}

async fn admin_templates_handler(
  State(state): State<AppState>,
  session: UserSession,
) -> Result<Html<String>, WebAppError> {
  let user = require_admin(&state, &session).await?;
  let can_manage_templates = is_template_manager(&user);

  let client = reqwest::Client::builder()
    .timeout(Duration::from_secs(10))
    .build()
    .map_err(|error| WebAppError::BadGateway(format!("Template service unavailable: {error}")))?;
  let response = client
    .get(format!(
      "{}/api/template-center/template",
      state.appflowy_cloud_url.trim_end_matches('/')
    ))
    .send()
    .await
    .map_err(|error| WebAppError::BadGateway(format!("Template service unavailable: {error}")))?;
  if !response.status().is_success() {
    return Err(WebAppError::BadGateway(format!(
      "Template service returned {}",
      response.status()
    )));
  }
  let payload: serde_json::Value = response
    .json()
    .await
    .map_err(|error| WebAppError::BadGateway(format!("Invalid template response: {error}")))?;
  let templates = payload
    .get("data")
    .and_then(|data| data.get("templates"))
    .and_then(serde_json::Value::as_array)
    .ok_or_else(|| WebAppError::BadGateway("Template list is missing".to_owned()))?;
  let app_base = std::env::var("ADMIN_FRONTEND_HAMBAFT_APP_URL")
    .unwrap_or_else(|_| "https://app.hambaft.ir".to_owned());
  let rows = templates
    .iter()
    .filter_map(|template| {
      let view_id = template.get("view_id")?.as_str()?;
      let name = template.get("name")?.as_str()?.to_owned();
      let description = template
        .get("description")
        .and_then(serde_json::Value::as_str)
        .unwrap_or("")
        .to_owned();
      let view_url = template.get("view_url")?.as_str()?.to_owned();
      let edit_url = format!(
        "{}/as-template?viewUrl={}&viewName={}&viewId={}",
        app_base.trim_end_matches('/'),
        urlencoding::encode(&view_url),
        urlencoding::encode(&name),
        urlencoding::encode(view_id),
      );
      Some(templates::AdminTemplateRow {
        id: view_id.to_owned(),
        name,
        description,
        view_url,
        edit_url: if can_manage_templates {
          edit_url
        } else {
          String::new()
        },
      })
    })
    .collect::<Vec<_>>();
  let category_api_url = state.prepend_with_path_prefix("/web-api/admin/template-categories");
  let template_api_url = state.prepend_with_path_prefix("/web-api/admin/templates");
  let creator_api_url = state.prepend_with_path_prefix("/web-api/admin/template-creators");

  render_template(templates::AdminTemplates {
    rows: &rows,
    app_url: &app_base,
    category_api_url: &category_api_url,
    template_api_url: &template_api_url,
    creator_api_url: &creator_api_url,
    can_manage: can_manage_templates,
  })
}

async fn admin_user_details_handler(
  State(state): State<AppState>,
  session: UserSession,
  Path(user_id): Path<String>,
) -> Result<Html<String>, WebAppError> {
  let admin = require_admin(&state, &session).await?;
  let user = state
    .gotrue_client
    .admin_user_details(&session.token.access_token, &user_id)
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?;

  let access_status = user_access_ban_status(user.banned_until.as_deref(), Utc::now());
  let labels = crate::i18n::admin_user_access_labels();
  render_template(templates::AdminUserDetails {
    can_manage_access: can_manage_user_access(&admin, &user),
    is_access_banned: access_status == Some(true),
    access_status_unknown: access_status.is_none(),
    user: &user,
    labels: &labels,
  })
}

fn render_template<T>(x: T) -> Result<Html<String>, WebAppError>
where
  T: Template,
{
  let s = x.render()?;
  Ok(Html(s))
}

fn is_admin(user: &User) -> bool {
  is_admin_role(&user.role)
}

fn admin_home_redirect_for(user: &User, path_prefix: &str) -> Option<String> {
  is_admin(user).then(|| format!("{path_prefix}/web/admin/home"))
}

pub(crate) fn is_admin_role(role: &str) -> bool {
  role == "supabase_admin"
}

pub(crate) fn can_manage_user_access(admin: &User, target: &User) -> bool {
  is_admin(&admin) && admin.id != target.id && target.role == "authenticated"
}

fn user_access_ban_status(until: Option<&str>, now: DateTime<Utc>) -> Option<bool> {
  let Some(until) = until else {
    return Some(false);
  };
  let timestamp = DateTime::parse_from_rfc3339(until).ok()?;
  Some(timestamp.with_timezone(&Utc) > now)
}

async fn require_admin(state: &AppState, session: &UserSession) -> Result<User, WebAppError> {
  let user = state
    .gotrue_client
    .user_info(&session.token.access_token)
    .await
    .map_err(|_| WebAppError::LoginRedirectRequired(state.config.path_prefix.clone()))?;
  if !is_admin(&user) {
    return Err(WebAppError::Forbidden);
  }
  Ok(user)
}

fn is_template_manager(user: &User) -> bool {
  is_admin(user)
    && (user.email.eq_ignore_ascii_case("admin@hambaft.ir")
      || user.email.to_ascii_lowercase().ends_with("@appflowy.io"))
}

#[cfg(test)]
mod tests {
  use super::{
    admin_home_redirect_for, can_manage_user_access, estimated_profit, format_rial_amount,
    is_admin_role, is_template_manager, is_uuid_v4, resolve_workspace_usage_result,
    user_access_ban_status, valid_admin_incident_create, valid_admin_incident_update,
    AdminIncidentCreateRequest, AdminIncidentUpdateRequest, WebAppError,
  };
  use chrono::{DateTime, Utc};
  use gotrue_entity::dto::User;
  use std::time::Duration;

  #[tokio::test]
  async fn workspace_usage_timeout_returns_unavailable_data_instead_of_an_http_error() {
    let pending = std::future::pending::<
      Result<Vec<crate::ext::entities::WorkspaceUsageLimits>, crate::ext::error::Error>,
    >();
    let result = resolve_workspace_usage_result(pending, Duration::from_millis(1)).await;

    assert!(matches!(result, Ok((usages, true)) if usages.is_empty()));
  }

  #[tokio::test]
  async fn workspace_usage_upstream_errors_return_unavailable_data() {
    let request = async {
      Err(crate::ext::error::Error::NotOk(
        500,
        "upstream failure".to_owned(),
      ))
    };
    let result = resolve_workspace_usage_result(request, Duration::from_secs(1)).await;

    assert!(matches!(result, Ok((usages, true)) if usages.is_empty()));
  }

  #[tokio::test]
  async fn workspace_usage_authorization_errors_are_preserved() {
    let request = async {
      Err(crate::ext::error::Error::NotOk(
        401,
        "unauthorized".to_owned(),
      ))
    };
    let result = resolve_workspace_usage_result(request, Duration::from_secs(1)).await;

    assert!(matches!(
      result,
      Err(WebAppError::ExtApi(crate::ext::error::Error::NotOk(401, _)))
    ));
  }

  fn user(id: &str, role: &str) -> User {
    User {
      id: id.to_owned(),
      aud: String::new(),
      role: role.to_owned(),
      email: String::new(),
      email_confirmed_at: None,
      invited_at: None,
      phone: String::new(),
      phone_confirmed_at: None,
      confirmation_sent_at: None,
      confirmed_at: None,
      recovery_sent_at: None,
      new_email: None,
      new_phone: None,
      phone_change_sent_at: None,
      email_change_sent_at: None,
      reauthentication_sent_at: None,
      last_sign_in_at: None,
      app_metadata: serde_json::Value::Null,
      user_metadata: serde_json::Value::Null,
      factors: None,
      identities: None,
      created_at: String::new(),
      updated_at: String::new(),
      banned_until: None,
      deleted_at: None,
    }
  }

  #[test]
  fn admin_authorization_uses_the_local_role_only() {
    assert!(is_admin_role("supabase_admin"));
    assert!(!is_admin_role("authenticated"));
  }

  #[test]
  fn admin_account_home_redirects_to_the_console_dashboard() {
    let admin = user("admin-id", "supabase_admin");
    let member = user("member-id", "authenticated");
    assert_eq!(
      admin_home_redirect_for(&admin, "/console").as_deref(),
      Some("/console/web/admin/home")
    );
    assert_eq!(admin_home_redirect_for(&member, "/console"), None);
  }

  #[test]
  fn support_and_incident_ids_are_uuid_shaped() {
    assert!(is_uuid_v4("00000000-0000-4000-8000-000000000001"));
    assert!(!is_uuid_v4("../../admin/users"));
    assert!(!is_uuid_v4("00000000-0000-0000-0000-000000000000"));
  }

  #[test]
  fn incident_create_validation_enforces_bounded_fields_and_known_services() {
    let request = AdminIncidentCreateRequest {
      title: "Search is unavailable".to_owned(),
      description: "Users cannot open search results from the web app.".to_owned(),
      severity: "major".to_owned(),
      affected_services: vec!["appflowy_web".to_owned(), "appflowy_cloud".to_owned()],
    };
    assert!(valid_admin_incident_create(&request));

    let mut invalid = request;
    invalid.affected_services.push("other".to_owned());
    invalid.affected_services.push("other".to_owned());
    assert!(!valid_admin_incident_create(&invalid));
    invalid.affected_services = vec!["unknown".to_owned()];
    assert!(!valid_admin_incident_create(&invalid));
  }

  #[test]
  fn incident_update_validation_rejects_empty_or_unknown_changes() {
    assert!(valid_admin_incident_update(&AdminIncidentUpdateRequest {
      status: Some("monitoring".to_owned()),
      severity: None,
      message: Some("Impact is stable.".to_owned()),
    }));
    assert!(!valid_admin_incident_update(&AdminIncidentUpdateRequest {
      status: None,
      severity: None,
      message: None,
    }));
    assert!(!valid_admin_incident_update(&AdminIncidentUpdateRequest {
      status: Some("closed".to_owned()),
      severity: None,
      message: None,
    }));
  }

  #[test]
  fn template_management_matches_cloud_role_and_email_allowlist() {
    let mut hambaft_admin = user("hambaft-admin", "supabase_admin");
    hambaft_admin.email = "admin@hambaft.ir".to_owned();
    assert!(is_template_manager(&hambaft_admin));

    let mut appflowy_admin = user("appflowy-admin", "supabase_admin");
    appflowy_admin.email = "Template-Admin@AppFlowy.io".to_owned();
    assert!(is_template_manager(&appflowy_admin));

    let mut console_admin = user("console-admin", "supabase_admin");
    console_admin.email = "other@hambaft.ir".to_owned();
    assert!(!is_template_manager(&console_admin));

    let mut non_admin = user("non-admin", "authenticated");
    non_admin.email = "admin@hambaft.ir".to_owned();
    assert!(!is_template_manager(&non_admin));
  }

  #[test]
  fn estimated_profit_keeps_losses_and_formats_signed_rial_values() {
    assert_eq!(
      format_rial_amount(estimated_profit(1_000_000, 250_000, 1_050_000)),
      "-300,000"
    );
    assert_eq!(
      format_rial_amount(estimated_profit(i64::MAX, i64::MIN, 0)),
      "18,446,744,073,709,551,615"
    );
  }

  #[test]
  fn account_access_changes_only_apply_to_other_authenticated_users() {
    let admin = user("admin-id", "supabase_admin");
    assert!(can_manage_user_access(
      &admin,
      &user("member-id", "authenticated")
    ));
    assert!(!can_manage_user_access(
      &admin,
      &user("admin-id", "authenticated")
    ));
    assert!(!can_manage_user_access(
      &admin,
      &user("other-admin", "supabase_admin")
    ));
    assert!(!can_manage_user_access(
      &admin,
      &user("service", "service_role")
    ));
    assert!(!can_manage_user_access(
      &user("member", "authenticated"),
      &user("target", "authenticated")
    ));
  }

  #[test]
  fn account_access_status_distinguishes_active_expired_and_unreadable_bans() {
    let now = DateTime::parse_from_rfc3339("2026-12-13T12:00:00Z")
      .unwrap()
      .with_timezone(&Utc);
    assert_eq!(user_access_ban_status(None, now), Some(false));
    assert_eq!(
      user_access_ban_status(Some("2026-12-13T13:00:00Z"), now),
      Some(true)
    );
    assert_eq!(
      user_access_ban_status(Some("2026-12-13T11:00:00Z"), now),
      Some(false)
    );
    assert_eq!(user_access_ban_status(Some("invalid"), now), None);
  }
}
