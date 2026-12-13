use askama::Template;
use database_entity::dto::{AFWorkspace, AFWorkspaceInvitation};
use gotrue_entity::{dto::User, sso::SSOProvider};

use crate::{
  askama_entities::WorkspaceWithMembers,
  ext::entities::WorkspaceUsageLimits,
  i18n::{
    AdminGuestLabels, AdminHealthLabels, AdminImportLabels, AdminInvitationLabels,
    AdminSyncGuideLabels, AdminUserAccessLabels, AdminWorkspaceLabels, AdminWorkspaceMemberLabels,
    WebConsoleLabels,
  },
};

#[derive(Template)]
#[template(path = "pages/redirect.html")]
pub struct Redirect {
  pub redirect_url: String,
}

#[derive(Template)]
#[template(path = "pages/open_appflowy_or_download.html")]
pub struct OpenAppFlowyOrDownload {}

#[derive(Template)]
#[template(path = "pages/login_callback.html")]
pub struct LoginCallback {}

#[derive(Template)]
#[template(path = "pages/payment_success_redirect.html")]
pub struct PaymentSuccessRedirect {}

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
  pub web_console: &'a WebConsoleLabels,
}

#[derive(Template)]
#[template(path = "components/shared_workspaces.html")]
pub struct SharedWorkspaces<'a> {
  pub shared_workspaces: Vec<AFWorkspace>,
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
}

#[derive(Template)]
#[template(path = "components/admin_health.html")]
pub struct AdminHealth<'a> {
  pub checks: &'a [AdminHealthCheck],
  pub labels: &'a AdminHealthLabels,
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
}

pub struct AdminTemplateRow {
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
