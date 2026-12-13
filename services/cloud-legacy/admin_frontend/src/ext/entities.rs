use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct JsonResponse<T> {
  pub code: u16,
  pub data: T,
}

#[derive(Deserialize)]
pub struct UserUsageLimit {
  pub workspace_count: i64,
}

#[derive(Serialize)]
pub struct WorkspaceUsageLimits {
  pub name: String,
  pub member_count: usize,
  pub total_doc_size: String,
  pub total_blob_size: String,
}

#[derive(Deserialize)]
#[allow(dead_code)]
pub struct WorkspaceMember {
  pub name: String,
  pub email: String,
  pub role: String,
}

#[derive(Deserialize, Serialize)]
pub struct WorkspaceBlobUsage {
  pub consumed_capacity: u64,
}

#[derive(Deserialize)]
pub struct WorkspaceDocUsage {
  pub total_document_size: i64,
}

#[derive(Debug, Deserialize)]
pub struct AdminWorkspacePage {
  pub workspaces: Vec<AdminWorkspace>,
  pub page: u32,
  pub page_size: u32,
  pub total_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct AdminWorkspaceMemberPage {
  pub workspace_id: Uuid,
  pub workspace_name: Option<String>,
  pub members: Vec<AdminWorkspaceMember>,
  pub page: u32,
  pub page_size: u32,
  pub total_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct AdminWorkspaceMember {
  pub user_id: Uuid,
  pub name: Option<String>,
  pub email: String,
  pub role_id: i32,
  pub joined_at: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AdminWorkspace {
  pub workspace_id: Uuid,
  pub workspace_name: Option<String>,
  pub owner_name: Option<String>,
  pub owner_email: Option<String>,
  pub created_at: Option<String>,
  pub deleted_at: Option<String>,
  pub member_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct AdminInvitationPage {
  pub invitations: Vec<AdminInvitation>,
  pub page: u32,
  pub page_size: u32,
  pub total_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct AdminInvitation {
  pub invite_id: Uuid,
  pub workspace_id: Uuid,
  pub workspace_name: Option<String>,
  pub invitee_email: String,
  pub inviter_name: Option<String>,
  pub inviter_email: Option<String>,
  pub role_id: i32,
  pub status: i16,
  pub created_at: Option<String>,
  pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct AdminGuestPage {
  pub guests: Vec<AdminGuest>,
  pub page: u32,
  pub page_size: u32,
  pub total_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct AdminGuest {
  pub guest_id: Uuid,
  pub guest_name: Option<String>,
  pub guest_email: String,
  pub workspace_id: Uuid,
  pub workspace_name: Option<String>,
  pub joined_at: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AdminImportTaskPage {
  pub imports: Vec<AdminImportTask>,
  pub page: u32,
  pub page_size: u32,
  pub total_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct AdminImportTask {
  pub task_id: Uuid,
  pub file_size: i64,
  pub workspace_id: String,
  pub workspace_name: Option<String>,
  pub user_name: Option<String>,
  pub user_email: Option<String>,
  pub status: i16,
  pub created_at: String,
}

#[derive(Deserialize)]
#[allow(dead_code)]
pub struct UserProfile {
  pub uid: i64,
  pub uuid: Uuid,
  pub email: Option<String>,
  pub password: Option<String>,
  pub name: Option<String>,
  pub metadata: Option<serde_json::Value>,
  pub encryption_sign: Option<String>,
  pub latest_workspace_id: Uuid,
  pub updated_at: i64,
}
