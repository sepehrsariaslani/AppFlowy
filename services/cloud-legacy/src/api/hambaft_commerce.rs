use actix_web::web::{Data, Json, Query};
use actix_web::{web, HttpResponse, Scope};
use chrono::{DateTime, Months, Utc};
use database_entity::dto::AFRole;
use secrecy::ExposeSecret;
use serde::{Deserialize, Serialize};
use shared_entity::response::{AppResponse, JsonAppResponse};
use sqlx::FromRow;
use uuid::Uuid;

use crate::biz::authentication::jwt::Authorization;
use crate::state::AppState;

const ZARINPAL_API: &str = "https://payment.zarinpal.com/pg/v4/payment";
const DEFAULT_PAGE_SIZE: u32 = 50;
const MAX_PAGE_SIZE: u32 = 100;

pub fn admin_commerce_scope() -> Scope {
  web::scope("/api/admin/hambaft-commerce")
    .route("/overview", web::get().to(overview_handler))
    .service(
      web::resource("/orders")
        .route(web::get().to(list_orders_handler))
        .route(web::post().to(create_order_handler)),
    )
    .service(
      web::resource("/expenses")
        .route(web::get().to(list_expenses_handler))
        .route(web::post().to(create_expense_handler)),
    )
    .route(
      "/expenses/{expense_id}/void",
      web::post().to(void_expense_handler),
    )
}

pub fn hambaft_commerce_public_scope() -> Scope {
  web::scope("/api/hambaft-commerce").route(
    "/zarinpal/callback",
    web::get().to(zarinpal_callback_handler),
  )
}

#[derive(Debug, Deserialize)]
struct ListQuery {
  page: Option<u32>,
  page_size: Option<u32>,
}

#[derive(Debug, Serialize)]
pub struct CommerceOverview {
  pub summary: CommerceSummary,
  pub orders: Vec<CommerceOrder>,
  pub subscriptions: Vec<CommerceSubscription>,
  pub expenses: Vec<CommerceExpense>,
  pub checkout_enabled: bool,
}

#[derive(Debug, Serialize, FromRow)]
pub struct CommerceSummary {
  pub revenue_all_rial: i64,
  pub fees_all_rial: i64,
  pub expenses_all_rial: i64,
  pub revenue_month_rial: i64,
  pub fees_month_rial: i64,
  pub expenses_month_rial: i64,
  pub active_subscriptions: i64,
  pub pending_orders: i64,
  pub paid_orders_missing_fee: i64,
}

#[derive(Debug, Serialize, FromRow)]
pub struct CommerceOrder {
  pub order_id: Uuid,
  pub workspace_id: Uuid,
  pub workspace_name: Option<String>,
  pub owner_email: String,
  pub plan: String,
  pub billing_period: String,
  pub seat_count: i32,
  pub amount_rial: i64,
  pub status: String,
  pub authority: Option<String>,
  pub reference_id: Option<i64>,
  pub gateway_fee_rial: Option<i64>,
  pub created_at: DateTime<Utc>,
  pub paid_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct CommerceSubscription {
  pub subscription_id: Uuid,
  pub workspace_id: Uuid,
  pub workspace_name: Option<String>,
  pub owner_email: String,
  pub plan: String,
  pub billing_period: String,
  pub seat_count: i32,
  pub status: String,
  pub starts_at: DateTime<Utc>,
  pub ends_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct CommerceExpense {
  pub expense_id: Uuid,
  pub category: String,
  pub description: String,
  pub amount_rial: i64,
  pub occurred_at: DateTime<Utc>,
  pub created_at: DateTime<Utc>,
  pub voided_at: Option<DateTime<Utc>>,
  pub void_reason: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateExpenseRequest {
  pub category: String,
  pub description: String,
  pub amount_rial: i64,
  pub occurred_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Deserialize)]
struct VoidExpenseRequest {
  reason: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateOrderRequest {
  pub workspace_id: Uuid,
  pub plan: String,
  pub billing_period: String,
}

#[derive(Debug, Serialize)]
pub struct CreatedCommerceOrder {
  pub order_id: Uuid,
  pub amount_rial: i64,
  pub seat_count: i32,
  pub payment_url: String,
}

#[derive(Debug, FromRow)]
struct WorkspacePurchaseContext {
  owner_uid: i64,
  owner_email: String,
  workspace_name: Option<String>,
  seat_count: i64,
}

#[derive(Debug, FromRow)]
struct PendingOrder {
  order_id: Uuid,
  workspace_id: Uuid,
  owner_uid: i64,
  plan: String,
  billing_period: String,
  seat_count: i32,
  amount_rial: i64,
  status: String,
  authority: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ZarinpalCallback {
  #[serde(rename = "Authority")]
  authority: String,
  #[serde(rename = "Status")]
  status: String,
  order_id: Uuid,
}

#[derive(Debug, Deserialize)]
struct ZarinpalResponse<T> {
  data: Option<T>,
}

#[derive(Debug, Deserialize)]
struct ZarinpalRequestData {
  code: i32,
  authority: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ZarinpalVerifyData {
  code: i32,
  #[serde(default)]
  ref_id: Option<i64>,
  #[serde(default)]
  fee: Option<i64>,
}

async fn overview_handler(
  auth: Authorization,
  state: Data<AppState>,
) -> actix_web::Result<JsonAppResponse<CommerceOverview>> {
  require_admin(&auth)?;

  let summary = sqlx::query_as::<_, CommerceSummary>(
    r#"
      SELECT
        COALESCE(SUM(amount_rial) FILTER (WHERE status = 'paid'), 0)::BIGINT AS revenue_all_rial,
        COALESCE(SUM(gateway_fee_rial) FILTER (WHERE status = 'paid'), 0)::BIGINT AS fees_all_rial,
        COALESCE((SELECT SUM(amount_rial) FROM public.hambaft_commerce_expense WHERE voided_at IS NULL), 0)::BIGINT AS expenses_all_rial,
        COALESCE(SUM(amount_rial) FILTER (WHERE status = 'paid' AND paid_at >= date_trunc('month', NOW())), 0)::BIGINT AS revenue_month_rial,
        COALESCE(SUM(gateway_fee_rial) FILTER (WHERE status = 'paid' AND paid_at >= date_trunc('month', NOW())), 0)::BIGINT AS fees_month_rial,
        COALESCE((SELECT SUM(amount_rial) FROM public.hambaft_commerce_expense WHERE voided_at IS NULL AND occurred_at >= date_trunc('month', NOW())), 0)::BIGINT AS expenses_month_rial,
        (SELECT COUNT(*) FROM public.hambaft_commerce_subscription WHERE status = 'active' AND starts_at <= NOW() AND ends_at > NOW())::BIGINT AS active_subscriptions,
        COUNT(*) FILTER (WHERE status = 'pending')::BIGINT AS pending_orders,
        COUNT(*) FILTER (WHERE status = 'paid' AND gateway_fee_rial IS NULL)::BIGINT AS paid_orders_missing_fee
      FROM public.hambaft_commerce_order
    "#,
  )
  .fetch_one(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to load Hambaft commerce summary: {:?}", error);
    actix_web::error::ErrorInternalServerError("commerce summary unavailable")
  })?;

  let orders = sqlx::query_as::<_, CommerceOrder>(
    r#"
      SELECT o.order_id, o.workspace_id, w.workspace_name, u.email AS owner_email,
             o.plan, o.billing_period, o.seat_count, o.amount_rial, o.status,
             o.authority, o.reference_id, o.gateway_fee_rial, o.created_at, o.paid_at
      FROM public.hambaft_commerce_order o
      JOIN public.af_user u ON u.uid = o.owner_uid
      LEFT JOIN public.af_workspace w ON w.workspace_id = o.workspace_id
      ORDER BY o.created_at DESC, o.order_id DESC
      LIMIT 30
    "#,
  )
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to load Hambaft commerce orders: {:?}", error);
    actix_web::error::ErrorInternalServerError("commerce orders unavailable")
  })?;

  let subscriptions = sqlx::query_as::<_, CommerceSubscription>(
    r#"
      SELECT s.subscription_id, s.workspace_id, w.workspace_name, u.email AS owner_email,
             s.plan, s.billing_period, s.seat_count,
             CASE WHEN s.status = 'active' AND s.ends_at <= NOW() THEN 'expired' ELSE s.status END AS status,
             s.starts_at, s.ends_at
      FROM public.hambaft_commerce_subscription s
      JOIN public.af_user u ON u.uid = s.owner_uid
      LEFT JOIN public.af_workspace w ON w.workspace_id = s.workspace_id
      ORDER BY s.created_at DESC, s.subscription_id DESC
      LIMIT 30
    "#,
  )
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to load Hambaft commerce subscriptions: {:?}", error);
    actix_web::error::ErrorInternalServerError("commerce subscriptions unavailable")
  })?;

  let expenses = sqlx::query_as::<_, CommerceExpense>(
    r#"
      SELECT expense_id, category, description, amount_rial, occurred_at, created_at,
             voided_at, void_reason
      FROM public.hambaft_commerce_expense
      ORDER BY occurred_at DESC, expense_id DESC
      LIMIT 30
    "#,
  )
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to load Hambaft commerce expenses: {:?}", error);
    actix_web::error::ErrorInternalServerError("commerce expenses unavailable")
  })?;

  let checkout_enabled = state.config.hambaft_commerce.zarinpal_merchant_id.is_some()
    && state.config.hambaft_commerce.return_url.is_some();
  Ok(
    AppResponse::Ok()
      .with_data(CommerceOverview {
        summary,
        orders,
        subscriptions,
        expenses,
        checkout_enabled,
      })
      .into(),
  )
}

async fn list_orders_handler(
  auth: Authorization,
  state: Data<AppState>,
  query: Query<ListQuery>,
) -> actix_web::Result<JsonAppResponse<Vec<CommerceOrder>>> {
  require_admin(&auth)?;
  let (_, page_size, offset) = normalized_pagination(&query);
  let orders = sqlx::query_as::<_, CommerceOrder>(
    r#"
      SELECT o.order_id, o.workspace_id, w.workspace_name, u.email AS owner_email,
             o.plan, o.billing_period, o.seat_count, o.amount_rial, o.status,
             o.authority, o.reference_id, o.gateway_fee_rial, o.created_at, o.paid_at
      FROM public.hambaft_commerce_order o
      JOIN public.af_user u ON u.uid = o.owner_uid
      LEFT JOIN public.af_workspace w ON w.workspace_id = o.workspace_id
      ORDER BY o.created_at DESC, o.order_id DESC LIMIT $1 OFFSET $2
    "#,
  )
  .bind(i64::from(page_size))
  .bind(offset)
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to list Hambaft commerce orders: {:?}", error);
    actix_web::error::ErrorInternalServerError("commerce orders unavailable")
  })?;
  Ok(AppResponse::Ok().with_data(orders).into())
}

async fn list_expenses_handler(
  auth: Authorization,
  state: Data<AppState>,
  query: Query<ListQuery>,
) -> actix_web::Result<JsonAppResponse<Vec<CommerceExpense>>> {
  require_admin(&auth)?;
  let (_, page_size, offset) = normalized_pagination(&query);
  let expenses = sqlx::query_as::<_, CommerceExpense>(
    r#"
      SELECT expense_id, category, description, amount_rial, occurred_at, created_at,
             voided_at, void_reason
      FROM public.hambaft_commerce_expense
      ORDER BY occurred_at DESC, expense_id DESC LIMIT $1 OFFSET $2
    "#,
  )
  .bind(i64::from(page_size))
  .bind(offset)
  .fetch_all(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to list Hambaft commerce expenses: {:?}", error);
    actix_web::error::ErrorInternalServerError("commerce expenses unavailable")
  })?;
  Ok(AppResponse::Ok().with_data(expenses).into())
}

async fn create_expense_handler(
  auth: Authorization,
  state: Data<AppState>,
  request: Json<CreateExpenseRequest>,
) -> actix_web::Result<JsonAppResponse<CommerceExpense>> {
  require_admin(&auth)?;
  let request = request.into_inner();
  let category = request.category.trim();
  let description = request.description.trim();
  if !(1..=80).contains(&category.chars().count())
    || !(1..=1000).contains(&description.chars().count())
    || request.amount_rial <= 0
  {
    return Err(actix_web::error::ErrorBadRequest("invalid expense fields"));
  }
  let admin_uuid = auth.uuid()?;
  let admin_uid = user_uid_for_uuid(&state, admin_uuid).await?;
  let occurred_at = request.occurred_at.unwrap_or_else(Utc::now);
  let expense = sqlx::query_as::<_, CommerceExpense>(
    r#"
      INSERT INTO public.hambaft_commerce_expense
        (expense_id, category, description, amount_rial, occurred_at, created_by_uid)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING expense_id, category, description, amount_rial, occurred_at,
                created_at, voided_at, void_reason
    "#,
  )
  .bind(Uuid::new_v4())
  .bind(category)
  .bind(description)
  .bind(request.amount_rial)
  .bind(occurred_at)
  .bind(admin_uid)
  .fetch_one(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to record Hambaft expense: {:?}", error);
    actix_web::error::ErrorInternalServerError("expense recording failed")
  })?;
  Ok(AppResponse::Ok().with_data(expense).into())
}

async fn void_expense_handler(
  auth: Authorization,
  state: Data<AppState>,
  expense_id: web::Path<Uuid>,
  request: Json<VoidExpenseRequest>,
) -> actix_web::Result<JsonAppResponse<CommerceExpense>> {
  require_admin(&auth)?;
  let reason = request.reason.trim();
  if !(1..=500).contains(&reason.chars().count()) {
    return Err(actix_web::error::ErrorBadRequest("invalid void reason"));
  }
  let admin_uid = user_uid_for_uuid(&state, auth.uuid()?).await?;
  let expense = sqlx::query_as::<_, CommerceExpense>(
    r#"
      UPDATE public.hambaft_commerce_expense
      SET voided_at = NOW(), voided_by_uid = $2, void_reason = $3
      WHERE expense_id = $1 AND voided_at IS NULL
      RETURNING expense_id, category, description, amount_rial, occurred_at,
                created_at, voided_at, void_reason
    "#,
  )
  .bind(expense_id.into_inner())
  .bind(admin_uid)
  .bind(reason)
  .fetch_optional(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to void Hambaft expense: {:?}", error);
    actix_web::error::ErrorInternalServerError("expense correction failed")
  })?
  .ok_or_else(|| actix_web::error::ErrorConflict("expense already voided or not found"))?;
  Ok(AppResponse::Ok().with_data(expense).into())
}

async fn create_order_handler(
  auth: Authorization,
  state: Data<AppState>,
  request: Json<CreateOrderRequest>,
) -> actix_web::Result<JsonAppResponse<CreatedCommerceOrder>> {
  require_admin(&auth)?;
  let merchant_id = state
    .config
    .hambaft_commerce
    .zarinpal_merchant_id
    .as_ref()
    .map(|merchant| merchant.expose_secret().as_str())
    .ok_or_else(|| {
      actix_web::error::ErrorServiceUnavailable("Zarinpal merchant is not configured")
    })?;
  if state.config.hambaft_commerce.return_url.is_none() {
    return Err(actix_web::error::ErrorServiceUnavailable(
      "commerce return URL is not configured",
    ));
  }

  let request = request.into_inner();
  let unit_price = plan_price_rial(&request.plan, &request.billing_period)
    .ok_or_else(|| actix_web::error::ErrorBadRequest("unsupported plan or billing period"))?;
  let context = sqlx::query_as::<_, WorkspacePurchaseContext>(
    r#"
      SELECT w.owner_uid, u.email AS owner_email, w.workspace_name,
             COUNT(m.uid) FILTER (WHERE m.role_id != $2)::BIGINT AS seat_count
      FROM public.af_workspace w
      JOIN public.af_user u ON u.uid = w.owner_uid
      LEFT JOIN public.af_workspace_member m ON m.workspace_id = w.workspace_id
      WHERE w.workspace_id = $1 AND w.deleted_at IS NULL AND u.deleted_at IS NULL
      GROUP BY w.workspace_id, u.uid
    "#,
  )
  .bind(request.workspace_id)
  .bind(i32::from(AFRole::Guest))
  .fetch_optional(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to load workspace for Hambaft order: {:?}", error);
    actix_web::error::ErrorInternalServerError("workspace lookup failed")
  })?
  .ok_or_else(|| actix_web::error::ErrorNotFound("active workspace not found"))?;
  let seat_count = i32::try_from(context.seat_count.max(1))
    .map_err(|_| actix_web::error::ErrorBadRequest("workspace seat count is too large"))?;
  let amount_rial = unit_price
    .checked_mul(i64::from(seat_count))
    .ok_or_else(|| actix_web::error::ErrorBadRequest("order amount is too large"))?;

  let active_plan = sqlx::query_as::<_, (String, String)>(
    r#"
      SELECT plan, billing_period FROM public.hambaft_commerce_subscription
      WHERE workspace_id = $1 AND status = 'active'
        AND starts_at <= NOW() AND ends_at > NOW()
      ORDER BY ends_at DESC LIMIT 1
    "#,
  )
  .bind(request.workspace_id)
  .fetch_optional(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to check existing Hambaft subscription: {:?}", error);
    actix_web::error::ErrorInternalServerError("subscription lookup failed")
  })?;
  if let Some((active_plan, active_period)) = active_plan {
    if active_plan != request.plan || active_period != request.billing_period {
      return Err(actix_web::error::ErrorConflict(
        "workspace has an active subscription; changing plans requires a reviewed migration",
      ));
    }
  }

  let order_id = Uuid::new_v4();
  sqlx::query(
    r#"
      INSERT INTO public.hambaft_commerce_order
        (order_id, workspace_id, owner_uid, plan, billing_period, seat_count, amount_rial)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
    "#,
  )
  .bind(order_id)
  .bind(request.workspace_id)
  .bind(context.owner_uid)
  .bind(&request.plan)
  .bind(&request.billing_period)
  .bind(seat_count)
  .bind(amount_rial)
  .execute(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to create Hambaft commerce order: {:?}", error);
    actix_web::error::ErrorInternalServerError("order creation failed")
  })?;

  let callback_url = format!(
    "{}/api/hambaft-commerce/zarinpal/callback?order_id={}",
    state.config.appflowy_web_url.trim_end_matches('/'),
    order_id
  );
  let description = format!(
    "اشتراک هم‌بافت {} ({}) برای {}",
    request.plan,
    request.billing_period,
    context.workspace_name.as_deref().unwrap_or("فضای کاری")
  );
  let provider_result = request_zarinpal_payment(
    merchant_id,
    amount_rial,
    &description,
    &callback_url,
    &context.owner_email,
    order_id,
  )
  .await;
  let authority = match provider_result {
    Ok(authority) => authority,
    Err(error) => {
      tracing::error!(
        "Zarinpal payment request failed for order {}: {:?}",
        order_id,
        error
      );
      let _ = sqlx::query("UPDATE public.hambaft_commerce_order SET status = 'failed' WHERE order_id = $1 AND status = 'pending'")
        .bind(order_id)
        .execute(&state.pg_pool)
        .await;
      return Err(actix_web::error::ErrorBadGateway(
        "payment provider request failed",
      ));
    },
  };

  sqlx::query("UPDATE public.hambaft_commerce_order SET authority = $2 WHERE order_id = $1 AND status = 'pending'")
    .bind(order_id)
    .bind(&authority)
    .execute(&state.pg_pool)
    .await
    .map_err(|error| {
      tracing::error!("Failed to save Zarinpal authority for order {}: {:?}", order_id, error);
      actix_web::error::ErrorInternalServerError("payment order could not be finalized")
    })?;

  Ok(
    AppResponse::Ok()
      .with_data(CreatedCommerceOrder {
        order_id,
        amount_rial,
        seat_count,
        payment_url: format!("https://payment.zarinpal.com/pg/StartPay/{authority}"),
      })
      .into(),
  )
}

async fn zarinpal_callback_handler(
  state: Data<AppState>,
  query: Query<ZarinpalCallback>,
) -> actix_web::Result<HttpResponse> {
  let query = query.into_inner();
  let merchant_id = state
    .config
    .hambaft_commerce
    .zarinpal_merchant_id
    .as_ref()
    .map(|merchant| merchant.expose_secret().as_str())
    .ok_or_else(|| {
      actix_web::error::ErrorServiceUnavailable("payment provider is not configured")
    })?;
  let return_url = state
    .config
    .hambaft_commerce
    .return_url
    .as_deref()
    .ok_or_else(|| {
      actix_web::error::ErrorServiceUnavailable("commerce return URL is not configured")
    })?;

  if query.authority.is_empty() || query.authority.len() > 64 {
    return Err(actix_web::error::ErrorBadRequest(
      "invalid payment authority",
    ));
  }
  let order = sqlx::query_as::<_, PendingOrder>(
    r#"
      SELECT order_id, workspace_id, owner_uid, plan, billing_period, seat_count,
             amount_rial, status, authority
      FROM public.hambaft_commerce_order WHERE order_id = $1
    "#,
  )
  .bind(query.order_id)
  .fetch_optional(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to load Hambaft callback order: {:?}", error);
    actix_web::error::ErrorInternalServerError("payment order unavailable")
  })?
  .ok_or_else(|| actix_web::error::ErrorNotFound("payment order not found"))?;

  if order.authority.as_deref() != Some(query.authority.as_str()) {
    return Err(actix_web::error::ErrorBadRequest(
      "payment authority mismatch",
    ));
  }
  if order.status == "paid" {
    return Ok(payment_result_redirect(
      return_url,
      "success",
      query.order_id,
      None,
    ));
  }
  if order.status != "pending" {
    return Ok(payment_result_redirect(
      return_url,
      "unavailable",
      query.order_id,
      None,
    ));
  }
  if query.status.eq_ignore_ascii_case("NOK") {
    sqlx::query("UPDATE public.hambaft_commerce_order SET status = 'cancelled' WHERE order_id = $1 AND status = 'pending'")
      .bind(query.order_id)
      .execute(&state.pg_pool)
      .await
      .map_err(|error| {
        tracing::error!("Failed to mark cancelled Hambaft order: {:?}", error);
        actix_web::error::ErrorInternalServerError("payment status unavailable")
      })?;
    return Ok(payment_result_redirect(
      return_url,
      "cancelled",
      query.order_id,
      None,
    ));
  }
  if !query.status.eq_ignore_ascii_case("OK") {
    return Err(actix_web::error::ErrorBadRequest("invalid payment status"));
  }

  let verification = verify_zarinpal_payment(merchant_id, order.amount_rial, &query.authority)
    .await
    .map_err(|error| {
      tracing::error!(
        "Zarinpal verify failed for order {}: {:?}",
        query.order_id,
        error
      );
      actix_web::error::ErrorBadGateway("payment verification failed")
    })?;

  if !is_successful_zarinpal_verification(verification.code) {
    sqlx::query("UPDATE public.hambaft_commerce_order SET status = 'failed' WHERE order_id = $1 AND status = 'pending'")
      .bind(query.order_id)
      .execute(&state.pg_pool)
      .await
      .map_err(|error| {
        tracing::error!("Failed to record rejected Zarinpal payment: {:?}", error);
        actix_web::error::ErrorInternalServerError("payment status unavailable")
      })?;
    return Ok(payment_result_redirect(
      return_url,
      "failed",
      query.order_id,
      None,
    ));
  }

  if verification
    .ref_id
    .is_none_or(|reference_id| reference_id <= 0)
    || verification.fee.is_some_and(|fee| fee < 0)
  {
    sqlx::query("UPDATE public.hambaft_commerce_order SET status = 'needs_review', reference_id = $2 WHERE order_id = $1 AND status = 'pending'")
      .bind(query.order_id)
      .bind(verification.ref_id.filter(|reference_id| *reference_id > 0))
      .execute(&state.pg_pool)
      .await
      .map_err(|error| {
        tracing::error!("Failed to flag Hambaft payment for review: {:?}", error);
        actix_web::error::ErrorInternalServerError("payment status unavailable")
      })?;
    return Ok(payment_result_redirect(
      return_url,
      "review",
      query.order_id,
      None,
    ));
  }

  let mut transaction = state.pg_pool.begin().await.map_err(|error| {
    tracing::error!("Failed to start Hambaft payment transaction: {:?}", error);
    actix_web::error::ErrorInternalServerError("payment recording failed")
  })?;
  let locked_order = sqlx::query_as::<_, PendingOrder>(
    r#"
      SELECT order_id, workspace_id, owner_uid, plan, billing_period, seat_count,
             amount_rial, status, authority
      FROM public.hambaft_commerce_order WHERE order_id = $1 FOR UPDATE
    "#,
  )
  .bind(query.order_id)
  .fetch_one(&mut *transaction)
  .await
  .map_err(|error| {
    tracing::error!("Failed to lock Hambaft payment order: {:?}", error);
    actix_web::error::ErrorInternalServerError("payment recording failed")
  })?;
  if locked_order.status == "paid" {
    transaction.commit().await.map_err(|error| {
      tracing::error!("Failed to finish duplicate Hambaft callback: {:?}", error);
      actix_web::error::ErrorInternalServerError("payment recording failed")
    })?;
    return Ok(payment_result_redirect(
      return_url,
      "success",
      query.order_id,
      verification.ref_id,
    ));
  }
  if locked_order.status != "pending" {
    return Ok(payment_result_redirect(
      return_url,
      "unavailable",
      query.order_id,
      None,
    ));
  }

  sqlx::query(
    r#"
      UPDATE public.hambaft_commerce_order
      SET status = 'paid', reference_id = $2, gateway_fee_rial = $3, paid_at = NOW()
      WHERE order_id = $1 AND status = 'pending'
    "#,
  )
  .bind(query.order_id)
  .bind(verification.ref_id)
  .bind(verification.fee)
  .execute(&mut *transaction)
  .await
  .map_err(|error| {
    tracing::error!("Failed to record verified Hambaft payment: {:?}", error);
    actix_web::error::ErrorInternalServerError("payment recording failed")
  })?;

  let workspace_is_active = sqlx::query_scalar::<_, bool>(
    "SELECT EXISTS(SELECT 1 FROM public.af_workspace WHERE workspace_id = $1 AND deleted_at IS NULL)",
  )
  .bind(locked_order.workspace_id)
  .fetch_one(&mut *transaction)
  .await
  .map_err(|error| {
    tracing::error!("Failed to validate paid workspace: {:?}", error);
    actix_web::error::ErrorInternalServerError("subscription activation failed")
  })?;

  if workspace_is_active {
    sqlx::query_scalar::<_, Uuid>(
      "SELECT workspace_id FROM public.af_workspace WHERE workspace_id = $1 FOR UPDATE",
    )
    .bind(locked_order.workspace_id)
    .fetch_optional(&mut *transaction)
    .await
    .map_err(|error| {
      tracing::error!(
        "Failed to lock paid workspace for subscription update: {:?}",
        error
      );
      actix_web::error::ErrorInternalServerError("subscription activation failed")
    })?;
  }

  let current = sqlx::query_as::<_, (String, String, DateTime<Utc>)>(
    r#"
      SELECT plan, billing_period, ends_at
      FROM public.hambaft_commerce_subscription
      WHERE workspace_id = $1 AND status = 'active' AND starts_at <= NOW() AND ends_at > NOW()
      ORDER BY ends_at DESC LIMIT 1 FOR UPDATE
    "#,
  )
  .bind(locked_order.workspace_id)
  .fetch_optional(&mut *transaction)
  .await
  .map_err(|error| {
    tracing::error!("Failed to check paid workspace subscription: {:?}", error);
    actix_web::error::ErrorInternalServerError("subscription activation failed")
  })?;

  let (subscription_status, starts_at) = if !workspace_is_active {
    ("needs_review", Utc::now())
  } else if let Some((plan, period, ends_at)) = current {
    if plan == locked_order.plan && period == locked_order.billing_period {
      sqlx::query("UPDATE public.hambaft_commerce_subscription SET status = 'renewed' WHERE workspace_id = $1 AND status = 'active' AND ends_at = $2")
        .bind(locked_order.workspace_id)
        .bind(ends_at)
        .execute(&mut *transaction)
        .await
        .map_err(|error| {
          tracing::error!("Failed to close renewed Hambaft subscription: {:?}", error);
          actix_web::error::ErrorInternalServerError("subscription activation failed")
        })?;
      ("active", ends_at)
    } else {
      ("needs_review", Utc::now())
    }
  } else {
    ("active", Utc::now())
  };

  let ends_at = subscription_end(starts_at, &locked_order.billing_period)
    .ok_or_else(|| actix_web::error::ErrorInternalServerError("invalid subscription period"))?;
  sqlx::query(
    r#"
      INSERT INTO public.hambaft_commerce_subscription
        (subscription_id, order_id, workspace_id, owner_uid, plan, billing_period,
         seat_count, status, starts_at, ends_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    "#,
  )
  .bind(Uuid::new_v4())
  .bind(locked_order.order_id)
  .bind(locked_order.workspace_id)
  .bind(locked_order.owner_uid)
  .bind(&locked_order.plan)
  .bind(&locked_order.billing_period)
  .bind(locked_order.seat_count)
  .bind(subscription_status)
  .bind(starts_at)
  .bind(ends_at)
  .execute(&mut *transaction)
  .await
  .map_err(|error| {
    tracing::error!("Failed to activate Hambaft subscription: {:?}", error);
    actix_web::error::ErrorInternalServerError("subscription activation failed")
  })?;
  transaction.commit().await.map_err(|error| {
    tracing::error!("Failed to commit Hambaft payment: {:?}", error);
    actix_web::error::ErrorInternalServerError("payment recording failed")
  })?;

  Ok(payment_result_redirect(
    return_url,
    if subscription_status == "active" {
      "success"
    } else {
      "review"
    },
    query.order_id,
    verification.ref_id,
  ))
}

async fn request_zarinpal_payment(
  merchant_id: &str,
  amount_rial: i64,
  description: &str,
  callback_url: &str,
  owner_email: &str,
  order_id: Uuid,
) -> anyhow::Result<String> {
  let response = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(12))
    .build()?
    .post(format!("{ZARINPAL_API}/request.json"))
    .json(&serde_json::json!({
      "merchant_id": merchant_id,
      "amount": amount_rial,
      "currency": "IRR",
      "description": description,
      "callback_url": callback_url,
      "metadata": { "email": owner_email, "order_id": order_id.to_string() }
    }))
    .send()
    .await?
    .error_for_status()?
    .json::<ZarinpalResponse<ZarinpalRequestData>>()
    .await?;
  let data = response
    .data
    .ok_or_else(|| anyhow::anyhow!("Zarinpal response did not contain data"))?;
  if data.code != 100 {
    anyhow::bail!("Zarinpal rejected payment request with code {}", data.code);
  }
  let authority = data
    .authority
    .filter(|authority| !authority.is_empty() && authority.len() <= 64)
    .ok_or_else(|| anyhow::anyhow!("Zarinpal response did not contain a valid authority"))?;
  Ok(authority)
}

async fn verify_zarinpal_payment(
  merchant_id: &str,
  amount_rial: i64,
  authority: &str,
) -> anyhow::Result<ZarinpalVerifyData> {
  let response = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(12))
    .build()?
    .post(format!("{ZARINPAL_API}/verify.json"))
    .json(&serde_json::json!({
      "merchant_id": merchant_id,
      "amount": amount_rial,
      "authority": authority
    }))
    .send()
    .await?
    .error_for_status()?
    .json::<ZarinpalResponse<ZarinpalVerifyData>>()
    .await?;
  response
    .data
    .ok_or_else(|| anyhow::anyhow!("Zarinpal verify response did not contain data"))
}

fn payment_result_redirect(
  return_url: &str,
  status: &str,
  order_id: Uuid,
  reference_id: Option<i64>,
) -> HttpResponse {
  let separator = if return_url.contains('?') { '&' } else { '?' };
  let mut location = format!("{return_url}{separator}payment_status={status}&order_id={order_id}");
  if let Some(reference_id) = reference_id {
    location.push_str(&format!("&reference_id={reference_id}"));
  }
  HttpResponse::SeeOther()
    .append_header(("Location", location))
    .finish()
}

fn subscription_end(starts_at: DateTime<Utc>, billing_period: &str) -> Option<DateTime<Utc>> {
  match billing_period {
    "monthly" => starts_at.checked_add_months(Months::new(1)),
    "yearly" => starts_at.checked_add_months(Months::new(12)),
    _ => None,
  }
}

fn plan_price_rial(plan: &str, billing_period: &str) -> Option<i64> {
  match (plan, billing_period) {
    ("plus", "monthly") => Some(3_600_000),
    ("plus", "yearly") => Some(36_000_000),
    ("business", "monthly") => Some(7_200_000),
    ("business", "yearly") => Some(72_000_000),
    _ => None,
  }
}

fn is_successful_zarinpal_verification(code: i32) -> bool {
  code == 100 || code == 101
}

async fn user_uid_for_uuid(state: &AppState, user_uuid: Uuid) -> actix_web::Result<i64> {
  sqlx::query_scalar::<_, i64>(
    "SELECT uid FROM public.af_user WHERE uuid = $1 AND deleted_at IS NULL",
  )
  .bind(user_uuid)
  .fetch_optional(&state.pg_pool)
  .await
  .map_err(|error| {
    tracing::error!("Failed to resolve Hambaft commerce admin: {:?}", error);
    actix_web::error::ErrorInternalServerError("admin account unavailable")
  })?
  .ok_or_else(|| actix_web::error::ErrorUnauthorized("admin account unavailable"))
}

fn require_admin(auth: &Authorization) -> actix_web::Result<()> {
  if auth.claims.role == "supabase_admin" {
    Ok(())
  } else {
    Err(actix_web::error::ErrorForbidden("admin role required"))
  }
}

fn normalized_pagination(query: &ListQuery) -> (u32, u32, i64) {
  let page = query.page.unwrap_or(1).max(1);
  let page_size = query
    .page_size
    .unwrap_or(DEFAULT_PAGE_SIZE)
    .clamp(1, MAX_PAGE_SIZE);
  (
    page,
    page_size,
    i64::from(page - 1).saturating_mul(i64::from(page_size)),
  )
}

#[cfg(test)]
mod tests {
  use super::{
    is_successful_zarinpal_verification, payment_result_redirect, plan_price_rial, subscription_end,
  };
  use chrono::{TimeZone, Utc};

  #[test]
  fn hambaft_prices_match_the_published_rial_catalog() {
    assert_eq!(plan_price_rial("plus", "monthly"), Some(3_600_000));
    assert_eq!(plan_price_rial("plus", "yearly"), Some(36_000_000));
    assert_eq!(plan_price_rial("business", "monthly"), Some(7_200_000));
    assert_eq!(plan_price_rial("business", "yearly"), Some(72_000_000));
    assert_eq!(plan_price_rial("pro", "monthly"), None);
    assert_eq!(plan_price_rial("plus", "weekly"), None);
  }

  #[test]
  fn subscription_periods_use_calendar_months() {
    let start = Utc.with_ymd_and_hms(2026, 1, 31, 12, 0, 0).unwrap();
    assert_eq!(
      subscription_end(start, "monthly")
        .unwrap()
        .date_naive()
        .to_string(),
      "2026-02-28"
    );
    assert_eq!(
      subscription_end(start, "yearly")
        .unwrap()
        .date_naive()
        .to_string(),
      "2027-01-31"
    );
    assert!(subscription_end(start, "unknown").is_none());
  }

  #[test]
  fn zarinpal_success_and_idempotent_codes_are_explicit() {
    assert!(is_successful_zarinpal_verification(100));
    assert!(is_successful_zarinpal_verification(101));
    assert!(!is_successful_zarinpal_verification(0));
    assert!(!is_successful_zarinpal_verification(-9));
  }

  #[test]
  fn payment_result_redirect_preserves_configured_query_and_verified_reference() {
    let order_id = uuid::Uuid::nil();
    let response = payment_result_redirect(
      "https://hambaft.example/web/payment-result?source=commerce",
      "success",
      order_id,
      Some(12345),
    );
    let location = response
      .headers()
      .get(actix_web::http::header::LOCATION)
      .unwrap()
      .to_str()
      .unwrap();

    assert_eq!(
      location,
      "https://hambaft.example/web/payment-result?source=commerce&payment_status=success&order_id=00000000-0000-0000-0000-000000000000&reference_id=12345"
    );
  }
}
