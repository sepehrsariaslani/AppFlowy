use askama::Template;
use database_entity::dto::{AFWorkspace, AFWorkspaceInvitation};
use gotrue_entity::{dto::User, sso::SSOProvider};

use crate::{
  askama_entities::WorkspaceWithMembers,
  ext::entities::WorkspaceUsageLimits,
  i18n::{
    AdminCommerceLabels, AdminGuestLabels, AdminHealthLabels, AdminImportLabels,
    AdminInvitationLabels, AdminSyncGuideLabels, AdminUserAccessLabels, AdminWorkspaceLabels,
    AdminWorkspaceMemberLabels, WebConsoleLabels,
  },
};

#[derive(Template)]
#[template(path = "pages/redirect.html")]
pub struct Redirect<'a> {
  pub redirect_url: String,
  pub path_prefix: &'a str,
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "pages/open_appflowy_or_download.html")]
pub struct OpenAppFlowyOrDownload<'a> {
  pub path_prefix: &'a str,
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "pages/login_callback.html")]
pub struct LoginCallback<'a> {
  pub path_prefix: &'a str,
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "pages/payment_success_redirect.html")]
pub struct PaymentSuccessRedirect<'a> {
  pub path_prefix: &'a str,
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "components/user_usage.html")]
pub struct UserUsage<'a> {
  pub workspace_count: usize,
  pub workspace_limit: String,
  pub web_console: &'a WebConsoleLabels,
}

// ./../templates/components/workspace_usage.html
#[derive(Template)]
#[template(path = "components/workspace_usage.html")]
pub struct WorkspaceUsageList<'a> {
  pub workspace_usages: Vec<WorkspaceUsageLimits>,
  pub data_unavailable: bool,
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "components/admin_sso_detail.html")]
pub struct SsoDetail {
  pub sso_provider: SSOProvider,
  pub mapping_json: String,
}

#[derive(Template)]
#[template(path = "components/admin_sso_create.html")]
pub struct SsoCreate;

#[derive(Template)]
#[template(path = "components/admin_sso_list.html")]
pub struct SsoList {
  pub sso_providers: Vec<SSOProvider>,
}

#[derive(Template)]
#[template(path = "components/change_password.html")]
pub struct ChangePassword<'a> {
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "pages/login.html")]
pub struct Login<'a> {
  pub path_prefix: &'a str,
  pub oauth_providers: &'a [&'a str],
  pub redirect_to: Option<&'a str>,
  pub oauth_redirect_to: &'a str,
}

#[derive(Template)]
#[template(path = "pages/login_v2.html")]
pub struct LoginV2<'a> {
  pub oauth_providers: &'a [&'a str],
  pub redirect_to: Option<&'a str>,
  pub oauth_redirect_to: &'a str,
  pub path_prefix: &'a str,
}

#[derive(Template)]
#[template(path = "pages/home.html")]
pub struct Home<'a> {
  pub user: &'a User,
  pub is_admin: bool,
  pub path_prefix: &'a str,
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "components/create_user.html")]
pub struct CreateUser;

#[derive(Template)]
#[template(path = "components/invite.html")]
pub struct Invite<'a> {
  pub shared_workspaces: Vec<AFWorkspace>,
  pub owned_workspaces: Vec<WorkspaceWithMembers>,
  pub pending_workspace_invitations: Vec<AFWorkspaceInvitation>,
  pub workspace_data_unavailable: bool,
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "components/shared_workspaces.html")]
pub struct SharedWorkspaces<'a> {
  pub shared_workspaces: Vec<AFWorkspace>,
  pub workspace_data_unavailable: bool,
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "components/admin_navigate.html")]
pub struct AdminNavigate;

#[derive(Template)]
#[template(path = "components/navigate.html")]
pub struct Navigate<'a> {
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "pages/admin_home.html")]
pub struct AdminHome<'a> {
  pub path_prefix: &'a str,
  pub user: &'a User,
  pub web_console: &'a WebConsoleLabels,
  pub dashboard_title: &'a str,
  pub dashboard_description: &'a str,
  pub dashboard_metrics: &'a [AdminDashboardMetric],
  pub health_nav_label: &'a str,
  pub workspaces_nav_label: &'a str,
  pub invitations_nav_label: &'a str,
  pub guests_nav_label: &'a str,
  pub sync_guide_nav_label: &'a str,
  pub imports_nav_label: &'a str,
  pub commerce_nav_label: &'a str,
}

#[derive(Template)]
#[template(path = "components/admin_sync_guide.html")]
pub struct AdminSyncGuide<'a> {
  pub labels: &'a AdminSyncGuideLabels,
}

#[derive(Template)]
#[template(path = "components/admin_imports.html")]
pub struct AdminImports<'a> {
  pub rows: &'a [AdminImportRow],
  pub data_unavailable: bool,
  pub total_count: i64,
  pub current_page: u32,
  pub page_count: u32,
  pub previous_page: u32,
  pub next_page: u32,
  pub show_previous: bool,
  pub show_next: bool,
  pub labels: &'a AdminImportLabels,
}

pub struct AdminImportRow {
  pub task_id: String,
  pub user_name: String,
  pub user_email: String,
  pub workspace_name: String,
  pub workspace_id: String,
  pub file_size: String,
  pub status: String,
  pub created_at: String,
}

pub struct AdminDashboardMetric {
  pub label: String,
  pub value: String,
}

#[derive(Template)]
#[template(path = "components/admin_workspaces.html")]
pub struct AdminWorkspaces<'a> {
  pub rows: &'a [AdminWorkspaceRow],
  pub total_count: i64,
  pub current_page: u32,
  pub page_count: u32,
  pub previous_page: u32,
  pub next_page: u32,
  pub show_previous: bool,
  pub show_next: bool,
  pub data_unavailable: bool,
  pub labels: &'a AdminWorkspaceLabels,
}

pub struct AdminWorkspaceRow {
  pub workspace_id: String,
  pub workspace_name: String,
  pub owner_name: String,
  pub owner_email: String,
  pub member_count: i64,
  pub created_at: String,
  pub is_deleted: bool,
}

#[derive(Template)]
#[template(path = "components/admin_workspace_members.html")]
pub struct AdminWorkspaceMembers<'a> {
  pub rows: &'a [AdminWorkspaceMemberRow],
  pub workspace_id: &'a str,
  pub workspace_name: &'a str,
  pub refresh_url: &'a str,
  pub total_count: i64,
  pub current_page: u32,
  pub page_count: u32,
  pub previous_page: u32,
  pub next_page: u32,
  pub show_previous: bool,
  pub show_next: bool,
  pub data_unavailable: bool,
  pub labels: &'a AdminWorkspaceMemberLabels,
}

pub struct AdminWorkspaceMemberRow {
  pub user_id: String,
  pub name: String,
  pub email: String,
  pub role: String,
  pub joined_at: String,
  pub can_remove: bool,
  pub can_demote_to_guest: bool,
}

#[derive(Template)]
#[template(path = "components/admin_invitations.html")]
pub struct AdminInvitations<'a> {
  pub rows: &'a [AdminInvitationRow],
  pub data_unavailable: bool,
  pub total_count: i64,
  pub current_page: u32,
  pub page_count: u32,
  pub previous_page: u32,
  pub next_page: u32,
  pub show_previous: bool,
  pub show_next: bool,
  pub labels: &'a AdminInvitationLabels,
}

pub struct AdminInvitationRow {
  pub invite_id: String,
  pub workspace_id: String,
  pub workspace_name: String,
  pub invitee_email: String,
  pub inviter_name: String,
  pub inviter_email: String,
  pub role: String,
  pub status: String,
  pub is_pending: bool,
  pub created_at: String,
  pub updated_at: String,
}

#[derive(Template)]
#[template(path = "components/admin_guests.html")]
pub struct AdminGuests<'a> {
  pub rows: &'a [AdminGuestRow],
  pub data_unavailable: bool,
  pub total_count: i64,
  pub current_page: u32,
  pub page_count: u32,
  pub previous_page: u32,
  pub next_page: u32,
  pub show_previous: bool,
  pub show_next: bool,
  pub labels: &'a AdminGuestLabels,
}

pub struct AdminGuestRow {
  pub guest_id: String,
  pub guest_name: String,
  pub guest_email: String,
  pub workspace_id: String,
  pub workspace_name: String,
  pub joined_at: String,
}

pub struct AdminHealthCheck {
  pub name: String,
  pub status: String,
  pub detail: String,
  pub is_healthy: bool,
  pub response_time_ms: u128,
}

#[derive(Template)]
#[template(path = "components/admin_health.html")]
pub struct AdminHealth<'a> {
  pub checks: &'a [AdminHealthCheck],
  pub email_configured: bool,
  pub email_unavailable: bool,
  pub labels: &'a AdminHealthLabels,
}

#[derive(Template)]
#[template(path = "components/admin_commerce.html")]
pub struct AdminCommerce<'a> {
  pub labels: &'a AdminCommerceLabels,
  pub overview_unavailable: bool,
  pub checkout_enabled: bool,
  pub summary: &'a [AdminDashboardMetric],
  pub orders: &'a [AdminCommerceOrderRow],
  pub orders_page: u32,
  pub orders_unavailable: bool,
  pub show_previous_orders: bool,
  pub show_next_orders: bool,
  pub previous_orders_page: u32,
  pub next_orders_page: u32,
  pub subscriptions: &'a [AdminCommerceSubscriptionRow],
  pub expenses: &'a [AdminCommerceExpenseRow],
  pub expenses_page: u32,
  pub expenses_unavailable: bool,
  pub show_previous_expenses: bool,
  pub show_next_expenses: bool,
  pub previous_expenses_page: u32,
  pub next_expenses_page: u32,
}

#[derive(Template)]
#[template(path = "pages/commerce_result.html")]
pub struct CommerceResult<'a> {
  pub labels: &'a AdminCommerceLabels,
  pub path_prefix: &'a str,
  pub status: &'a str,
  pub order_id: &'a str,
  pub reference_id: &'a str,
}

#[derive(Template)]
#[template(path = "components/admin_commerce_payment_link.html")]
pub struct CommercePaymentLink<'a> {
  pub labels: &'a AdminCommerceLabels,
  pub payment_url: &'a str,
  pub order_id: &'a str,
  pub amount_rial: i64,
  pub seat_count: i32,
}

pub struct AdminCommerceOrderRow {
  pub order_id: String,
  pub workspace_id: String,
  pub workspace_name: String,
  pub owner_email: String,
  pub plan: String,
  pub billing_period: String,
  pub seat_count: i32,
  pub amount: String,
  pub status: String,
  pub reference_id: String,
  pub created_at: String,
  pub paid_at: String,
}

pub struct AdminCommerceSubscriptionRow {
  pub workspace_id: String,
  pub workspace_name: String,
  pub owner_email: String,
  pub plan: String,
  pub billing_period: String,
  pub seat_count: i32,
  pub status: String,
  pub starts_at: String,
  pub ends_at: String,
}

pub struct AdminCommerceExpenseRow {
  pub expense_id: String,
  pub category: String,
  pub description: String,
  pub amount: String,
  pub occurred_at: String,
  pub is_voided: bool,
  pub void_reason: String,
}

#[derive(Template)]
#[template(path = "components/admin_users.html")]
pub struct AdminUsers<'a> {
  pub users: &'a [gotrue_entity::dto::User],
  pub user_count: usize,
}

#[derive(Template)]
#[template(path = "components/user_details.html")]
pub struct UserDetails<'a> {
  pub user: &'a gotrue_entity::dto::User,
}

#[derive(Template)]
#[template(path = "components/admin_user_details.html")]
pub struct AdminUserDetails<'a> {
  pub user: &'a gotrue_entity::dto::User,
  pub labels: &'a AdminUserAccessLabels,
  pub can_manage_access: bool,
  pub is_access_banned: bool,
  pub access_status_unknown: bool,
}

#[derive(Template)]
#[template(path = "components/admin_templates.html")]
pub struct AdminTemplates<'a> {
  pub rows: &'a [AdminTemplateRow],
  pub app_url: &'a str,
  pub category_api_url: &'a str,
  pub template_api_url: &'a str,
  pub creator_api_url: &'a str,
  pub can_manage: bool,
}

pub struct AdminTemplateRow {
  pub id: String,
  pub name: String,
  pub description: String,
  pub view_url: String,
  pub edit_url: String,
}

// Any filter defined in the module `filters` is accessible in your template.
mod filters {
  pub fn default<T: std::fmt::Display>(
    input: &Option<T>,
    default_val: &str,
  ) -> ::askama::Result<String> {
    Ok(
      input
        .as_ref()
        .map(|i| i.to_string())
        .unwrap_or_else(|| default_val.to_string()),
    )
  }
}

#[cfg(test)]
mod commerce_template_tests {
  use super::{
    AdminCommerce, AdminCommerceExpenseRow, AdminCommerceOrderRow, AdminCommerceSubscriptionRow,
    AdminDashboardMetric, CommercePaymentLink, CommerceResult,
  };
  use askama::Template;

  #[test]
  fn commerce_panel_renders_financial_summary_and_safe_forms() {
    let labels = crate::i18n::admin_commerce_labels();
    let summary = [AdminDashboardMetric {
      label: labels.estimated_profit.clone(),
      value: "1,234".to_owned(),
    }];
    let html = AdminCommerce {
      labels: &labels,
      overview_unavailable: false,
      checkout_enabled: false,
      summary: &summary,
      orders: &[],
      orders_page: 1,
      orders_unavailable: false,
      show_previous_orders: false,
      show_next_orders: false,
      previous_orders_page: 1,
      next_orders_page: 2,
      subscriptions: &[],
      expenses: &[],
      expenses_page: 1,
      expenses_unavailable: false,
      show_previous_expenses: false,
      show_next_expenses: false,
      previous_expenses_page: 1,
      next_expenses_page: 2,
    }
    .render()
    .unwrap();

    assert!(html.contains("فروش، اشتراک و امور مالی"));
    assert!(html.contains("پرداخت فعال نیست"));
    assert!(html.contains("1,234"));
    assert!(html.contains("admin/commerce/expenses"));
    assert!(html.contains("admin/commerce/orders"));
  }

  #[test]
  fn commerce_panel_renders_payment_subscription_and_audited_expense_rows() {
    let labels = crate::i18n::admin_commerce_labels();
    let orders = [AdminCommerceOrderRow {
      order_id: "order-1".to_owned(),
      workspace_id: "workspace-1".to_owned(),
      workspace_name: "<workspace>".to_owned(),
      owner_email: "owner@example.invalid".to_owned(),
      plan: labels.plus.clone(),
      billing_period: labels.monthly.clone(),
      seat_count: 2,
      amount: "7,200,000".to_owned(),
      status: labels.paid.clone(),
      reference_id: "12345".to_owned(),
      created_at: "2026-12-14T10:00:00Z".to_owned(),
      paid_at: "2026-12-14T10:01:00Z".to_owned(),
    }];
    let subscriptions = [AdminCommerceSubscriptionRow {
      workspace_id: "workspace-1".to_owned(),
      workspace_name: "Workspace".to_owned(),
      owner_email: "owner@example.invalid".to_owned(),
      plan: labels.plus.clone(),
      billing_period: labels.monthly.clone(),
      seat_count: 2,
      status: labels.active.clone(),
      starts_at: "2026-12-14T10:01:00Z".to_owned(),
      ends_at: "2027-01-14T10:01:00Z".to_owned(),
    }];
    let expenses = [AdminCommerceExpenseRow {
      expense_id: "expense-1".to_owned(),
      category: "hosting".to_owned(),
      description: "Monthly hosting".to_owned(),
      amount: "500,000".to_owned(),
      occurred_at: "2026-12-14T10:00:00Z".to_owned(),
      is_voided: true,
      void_reason: "duplicate entry".to_owned(),
    }];
    let html = AdminCommerce {
      labels: &labels,
      overview_unavailable: false,
      checkout_enabled: true,
      summary: &[],
      orders: &orders,
      orders_page: 2,
      orders_unavailable: false,
      show_previous_orders: true,
      show_next_orders: true,
      previous_orders_page: 1,
      next_orders_page: 3,
      subscriptions: &subscriptions,
      expenses: &expenses,
      expenses_page: 1,
      expenses_unavailable: false,
      show_previous_expenses: false,
      show_next_expenses: false,
      previous_expenses_page: 1,
      next_expenses_page: 2,
    }
    .render()
    .unwrap();

    assert!(html.contains("order-1"));
    assert!(html.contains("&lt;workspace&gt;"));
    assert!(html.contains("owner@example.invalid"));
    assert!(html.contains("12345"));
    assert!(html.contains("Monthly hosting"));
    assert!(html.contains("duplicate entry"));
    assert!(html.contains("name=\"occurred_at\" type=\"date\""));
    assert!(html.contains(&labels.expense_date));
    assert!(html.contains("orders_page=1&amp;expenses_page=1"));
    assert!(html.contains("orders_page=3&amp;expenses_page=1"));
    assert!(!html.contains("<workspace>"));
  }

  #[test]
  fn commerce_panel_reports_unavailable_lists_without_showing_empty_states() {
    let labels = crate::i18n::admin_commerce_labels();
    let html = AdminCommerce {
      labels: &labels,
      overview_unavailable: false,
      checkout_enabled: false,
      summary: &[],
      orders: &[],
      orders_page: 1,
      orders_unavailable: true,
      show_previous_orders: false,
      show_next_orders: false,
      previous_orders_page: 1,
      next_orders_page: 2,
      subscriptions: &[],
      expenses: &[],
      expenses_page: 1,
      expenses_unavailable: true,
      show_previous_expenses: false,
      show_next_expenses: false,
      previous_expenses_page: 1,
      next_expenses_page: 2,
    }
    .render()
    .unwrap();

    assert!(html.contains("فهرست سفارش‌ها در دسترس نیست"));
    assert!(html.contains("فهرست هزینه‌ها در دسترس نیست"));
    assert!(!html.contains("هنوز پرداختی ثبت نشده است"));
    assert!(!html.contains("هنوز هزینه‌ای ثبت نشده است"));
  }

  #[test]
  fn commerce_panel_reports_an_unavailable_overview_without_fabricating_totals() {
    let labels = crate::i18n::admin_commerce_labels();
    let html = AdminCommerce {
      labels: &labels,
      overview_unavailable: true,
      checkout_enabled: false,
      summary: &[],
      orders: &[],
      orders_page: 1,
      orders_unavailable: true,
      show_previous_orders: false,
      show_next_orders: false,
      previous_orders_page: 1,
      next_orders_page: 2,
      subscriptions: &[],
      expenses: &[],
      expenses_page: 1,
      expenses_unavailable: true,
      show_previous_expenses: false,
      show_next_expenses: false,
      previous_expenses_page: 1,
      next_expenses_page: 2,
    }
    .render()
    .unwrap();

    assert!(html.contains("admin-commerce-overview-unavailable"));
    assert!(html.contains(&labels.overview_unavailable));
    assert!(html.contains(&labels.subscriptions_unavailable));
    assert!(html.contains(&labels.retry));
    assert!(!html.contains("درآمد کل"));
    assert!(!html.contains(&labels.no_subscriptions));
    assert!(!html.contains("name=\"workspace_id\""));
    assert!(!html.contains("name=\"category\""));
  }

  #[test]
  fn commerce_result_escapes_untrusted_identifiers() {
    let labels = crate::i18n::admin_commerce_labels();
    let html = CommerceResult {
      labels: &labels,
      path_prefix: "/web",
      status: "&lt;success&gt;",
      order_id: "<invalid>",
      reference_id: "<invalid>",
    }
    .render()
    .unwrap();

    assert!(html.contains("&lt;invalid&gt;"));
    assert!(!html.contains("<invalid>"));
  }

  #[test]
  fn commerce_payment_link_is_rendered_for_copying_and_opening() {
    let labels = crate::i18n::admin_commerce_labels();
    let html = CommercePaymentLink {
      labels: &labels,
      payment_url: "https://payment.zarinpal.com/pg/StartPay/A00000000000000000000000000000000000",
      order_id: "00000000-0000-0000-0000-000000000000",
      amount_rial: 7_200_000,
      seat_count: 2,
    }
    .render()
    .unwrap();

    assert!(html.contains("پیوند پرداخت آماده است"));
    assert!(html.contains("readonly value=\"https://payment.zarinpal.com/pg/StartPay/"));
    assert!(html.contains("7200000"));
    assert!(html.contains("تعداد اعضای محاسبه‌شده: 2"));
    assert!(html.contains("rel=\"noopener noreferrer\""));
  }
}

#[cfg(test)]
mod workspace_usage_template_tests {
  use super::WorkspaceUsageList;
  use crate::ext::entities::WorkspaceUsageLimits;
  use askama::Template;

  #[test]
  fn workspace_usage_table_is_well_formed_and_keeps_usage_values_directional() {
    let labels = crate::i18n::web_console_labels();
    let html = WorkspaceUsageList {
      workspace_usages: vec![WorkspaceUsageLimits {
        name: "فضای نمونه".to_owned(),
        member_count: "4".to_owned(),
        total_doc_size: "1.2 MB".to_owned(),
        total_blob_size: "5 MB".to_owned(),
      }],
      data_unavailable: false,
      web_console: &labels,
    }
    .render()
    .unwrap();

    assert!(html.contains(r#"data-console-section="workspace-usage""#));
    assert!(html.contains("<tbody>"));
    assert!(html.contains("</tbody>"));
    assert!(html.contains("1.2 MB"));
    assert!(html.contains("5 MB"));
    assert!(html.contains("فضای نمونه"));
  }

  #[test]
  fn workspace_usage_reports_failures_without_rendering_an_empty_table() {
    let labels = crate::i18n::web_console_labels();
    let html = WorkspaceUsageList {
      workspace_usages: Vec::new(),
      data_unavailable: true,
      web_console: &labels,
    }
    .render()
    .unwrap();

    assert!(html.contains(r#"data-console-unavailable="true""#));
    assert!(html.contains("role=\"status\""));
    assert!(html.contains(&labels.workspace_data_unavailable));
    assert!(html.contains(&labels.console_nav_retry));
    assert!(!html.contains("<table"));
  }
}

#[cfg(test)]
mod invite_template_tests {
  use super::{Invite, SharedWorkspaces};
  use askama::Template;

  #[test]
  fn invite_panel_keeps_global_email_flow_visible_when_workspace_data_is_unavailable() {
    let labels = crate::i18n::web_console_labels();
    let html = Invite {
      shared_workspaces: Vec::new(),
      owned_workspaces: Vec::new(),
      pending_workspace_invitations: Vec::new(),
      workspace_data_unavailable: true,
      web_console: &labels,
    }
    .render()
    .unwrap();

    assert!(html.contains("hx-post=\"../web-api/invite\""));
    assert!(html.contains("role=\"status\""));
    assert!(html.contains("بخشی از اطلاعات فضای کاری بارگذاری نشد"));
  }

  #[test]
  fn shared_workspace_fragment_reports_unavailable_data_without_an_http_error_page() {
    let labels = crate::i18n::web_console_labels();
    let html = SharedWorkspaces {
      shared_workspaces: Vec::new(),
      workspace_data_unavailable: true,
      web_console: &labels,
    }
    .render()
    .unwrap();

    assert!(html.contains("role=\"status\""));
    assert!(html.contains("بخشی از اطلاعات فضای کاری بارگذاری نشد"));
  }
}
