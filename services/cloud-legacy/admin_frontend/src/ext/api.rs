use database_entity::dto::{AFRole, AFWorkspace, AFWorkspaceInvitation};
use shared_entity::dto::{auth_dto::SignInTokenResponse, workspace_dto::WorkspaceMemberInvitation};

use super::{
  check_response,
  entities::{
    AdminGuestPage, AdminImportTaskPage, AdminInvitationPage, AdminWorkspaceMemberPage,
    AdminWorkspacePage, CommerceExpense, CommerceOrder, CommerceOverview, CreateCommerceExpense,
    CreateCommerceOrder, CreatedCommerceOrder, UserProfile, UserUsageLimit, VoidCommerceExpense,
    WorkspaceBlobUsage, WorkspaceDocUsage, WorkspaceMember, WorkspaceUsageLimits,
  },
  error::Error,
  from_json_response,
};

pub async fn get_admin_commerce_overview(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<CommerceOverview, Error> {
  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(12))
    .build()?;
  let response = client
    .get(format!(
      "{}/api/admin/hambaft-commerce/overview",
      appflowy_cloud_base_url.trim_end_matches('/')
    ))
    .header("Authorization", format!("Bearer {access_token}"))
    .send()
    .await?;
  from_json_response(response).await
}

pub async fn get_admin_commerce_orders(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  page: u32,
  page_size: u32,
) -> Result<Vec<CommerceOrder>, Error> {
  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(12))
    .build()?;
  let response = client
    .get(format!(
      "{}/api/admin/hambaft-commerce/orders",
      appflowy_cloud_base_url.trim_end_matches('/')
    ))
    .query(&[("page", page), ("page_size", page_size)])
    .header("Authorization", format!("Bearer {access_token}"))
    .send()
    .await?;
  from_json_response(response).await
}

pub async fn get_admin_commerce_expenses(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  page: u32,
  page_size: u32,
) -> Result<Vec<CommerceExpense>, Error> {
  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(12))
    .build()?;
  let response = client
    .get(format!(
      "{}/api/admin/hambaft-commerce/expenses",
      appflowy_cloud_base_url.trim_end_matches('/')
    ))
    .query(&[("page", page), ("page_size", page_size)])
    .header("Authorization", format!("Bearer {access_token}"))
    .send()
    .await?;
  from_json_response(response).await
}

pub async fn create_admin_commerce_order(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  request: &CreateCommerceOrder,
) -> Result<CreatedCommerceOrder, Error> {
  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(20))
    .build()?;
  let response = client
    .post(format!(
      "{}/api/admin/hambaft-commerce/orders",
      appflowy_cloud_base_url.trim_end_matches('/')
    ))
    .header("Authorization", format!("Bearer {access_token}"))
    .json(request)
    .send()
    .await?;
  from_json_response(response).await
}

pub async fn create_admin_commerce_expense(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  request: &CreateCommerceExpense,
) -> Result<(), Error> {
  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(15))
    .build()?;
  let response = client
    .post(format!(
      "{}/api/admin/hambaft-commerce/expenses",
      appflowy_cloud_base_url.trim_end_matches('/')
    ))
    .header("Authorization", format!("Bearer {access_token}"))
    .json(request)
    .send()
    .await?;
  check_response(response).await
}

pub async fn void_admin_commerce_expense(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  expense_id: &str,
  request: &VoidCommerceExpense,
) -> Result<(), Error> {
  let client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(15))
    .build()?;
  let response = client
    .post(format!(
      "{}/api/admin/hambaft-commerce/expenses/{}/void",
      appflowy_cloud_base_url.trim_end_matches('/'),
      expense_id
    ))
    .header("Authorization", format!("Bearer {access_token}"))
    .json(request)
    .send()
    .await?;
  check_response(response).await
}

pub async fn get_user_owned_workspaces(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<Vec<AFWorkspace>, Error> {
  let user_profile = get_user_profile(access_token, appflowy_cloud_base_url).await?;
  let owned_workspaces = get_user_workspaces(access_token, appflowy_cloud_base_url)
    .await?
    .into_iter()
    .filter(|w| w.owner_uid == user_profile.uid)
    .collect::<Vec<_>>();
  Ok(owned_workspaces)
}

pub async fn get_user_workspaces(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<Vec<AFWorkspace>, Error> {
  let http_client = reqwest::Client::new();
  let resp = http_client
    .get(format!("{}/api/workspace", appflowy_cloud_base_url))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn get_user_workspace_limit(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<UserUsageLimit, Error> {
  let http_client = reqwest::Client::new();
  let resp = http_client
    .get(format!("{}/api/user/limit", appflowy_cloud_base_url))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn get_admin_workspaces(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  page: u32,
  page_size: u32,
) -> Result<AdminWorkspacePage, Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(10))
    .build()?;
  let resp = http_client
    .get(format!(
      "{}/api/admin/workspaces?page={}&page_size={}",
      appflowy_cloud_base_url.trim_end_matches('/'),
      page,
      page_size
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn get_admin_workspace_members(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  workspace_id: &str,
  page: u32,
  page_size: u32,
) -> Result<AdminWorkspaceMemberPage, Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(10))
    .build()?;
  let resp = http_client
    .get(format!(
      "{}/api/admin/workspaces/{}/members?page={}&page_size={}",
      appflowy_cloud_base_url.trim_end_matches('/'),
      workspace_id,
      page,
      page_size
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn create_admin_workspace_invitation(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  workspace_id: &str,
  email: &str,
  role: AFRole,
) -> Result<(), Error> {
  let invitation = vec![WorkspaceMemberInvitation {
    email: email.to_owned(),
    role,
    skip_email_send: false,
    wait_email_send: true,
  }];
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(30))
    .build()?;
  let resp = http_client
    .post(format!(
      "{}/api/admin/workspaces/{}/invitations",
      appflowy_cloud_base_url.trim_end_matches('/'),
      workspace_id
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .json(&invitation)
    .send()
    .await?;

  check_response(resp).await
}

pub async fn get_admin_invitations(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  page: u32,
  page_size: u32,
) -> Result<AdminInvitationPage, Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(10))
    .build()?;
  let resp = http_client
    .get(format!(
      "{}/api/admin/invitations?page={}&page_size={}",
      appflowy_cloud_base_url.trim_end_matches('/'),
      page,
      page_size
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn cancel_admin_workspace_invitation(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  invite_id: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(15))
    .build()?;
  let resp = http_client
    .delete(format!(
      "{}/api/admin/invitations/{}",
      appflowy_cloud_base_url.trim_end_matches('/'),
      invite_id
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  check_response(resp).await
}

pub async fn get_admin_guests(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  page: u32,
  page_size: u32,
) -> Result<AdminGuestPage, Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(10))
    .build()?;
  let resp = http_client
    .get(format!(
      "{}/api/admin/guests?page={}&page_size={}",
      appflowy_cloud_base_url.trim_end_matches('/'),
      page,
      page_size
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn get_admin_import_tasks(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  page: u32,
  page_size: u32,
) -> Result<AdminImportTaskPage, Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(10))
    .build()?;
  let resp = http_client
    .get(format!(
      "{}/api/admin/imports?page={}&page_size={}",
      appflowy_cloud_base_url.trim_end_matches('/'),
      page,
      page_size
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn promote_admin_workspace_guest(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  workspace_id: &str,
  guest_id: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(15))
    .build()?;
  let resp = http_client
    .post(format!(
      "{}/api/admin/workspaces/{}/guests/{}/promote",
      appflowy_cloud_base_url.trim_end_matches('/'),
      workspace_id,
      guest_id
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  check_response(resp).await
}

pub async fn remove_admin_workspace_guest(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  workspace_id: &str,
  guest_id: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(15))
    .build()?;
  let resp = http_client
    .delete(format!(
      "{}/api/admin/workspaces/{}/guests/{}",
      appflowy_cloud_base_url.trim_end_matches('/'),
      workspace_id,
      guest_id
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  check_response(resp).await
}

pub async fn remove_admin_workspace_member(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  workspace_id: &str,
  member_id: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(15))
    .build()?;
  let resp = http_client
    .delete(format!(
      "{}/api/admin/workspaces/{}/members/{}",
      appflowy_cloud_base_url.trim_end_matches('/'),
      workspace_id,
      member_id
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  check_response(resp).await
}

pub async fn demote_admin_workspace_member_to_guest(
  access_token: &str,
  appflowy_cloud_base_url: &str,
  workspace_id: &str,
  member_id: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::builder()
    .timeout(std::time::Duration::from_secs(15))
    .build()?;
  let resp = http_client
    .post(format!(
      "{}/api/admin/workspaces/{}/members/{}/demote",
      appflowy_cloud_base_url.trim_end_matches('/'),
      workspace_id,
      member_id
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  check_response(resp).await
}

pub async fn get_user_workspace_usages(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<Vec<WorkspaceUsageLimits>, Error> {
  let user_workspaces = get_user_owned_workspaces(access_token, appflowy_cloud_base_url).await?;

  let mut workspace_usages: Vec<WorkspaceUsageLimits> = Vec::with_capacity(user_workspaces.len());
  for user_workspace in user_workspaces {
    let workspace_id = user_workspace.workspace_id.to_string();
    let total_blob_size =
      get_user_workspace_blob_usage(&workspace_id, access_token, appflowy_cloud_base_url)
        .await
        .map(|u| human_bytes::human_bytes(u.consumed_capacity as f64))
        .unwrap_or_else(|err| {
          tracing::error!("Error getting user workspace blob usage: {:?}", err);
          "—".to_owned()
        });
    let total_doc_size = {
      get_user_workspace_doc_usage(&workspace_id, access_token, appflowy_cloud_base_url)
        .await
        .map(|u| human_bytes::human_bytes(u.total_document_size as f64))
        .unwrap_or_else(|err| {
          tracing::error!("Error getting user workspace doc usage: {:?}", err);
          "—".to_owned()
        })
    };

    workspace_usages.push(WorkspaceUsageLimits {
      name: user_workspace.workspace_name,
      member_count: format_workspace_member_count(user_workspace.member_count),
      total_doc_size,
      total_blob_size,
    });
  }

  Ok(workspace_usages)
}

fn format_workspace_member_count(member_count: Option<i64>) -> String {
  member_count
    .map(|count| count.max(0).to_string())
    .unwrap_or_else(|| "—".to_owned())
}

pub async fn get_workspace_members(
  workspace_id: &str,
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<Vec<WorkspaceMember>, Error> {
  let http_client = reqwest::Client::new();
  let resp = http_client
    .get(format!(
      "{}/api/workspace/{}/member",
      appflowy_cloud_base_url, workspace_id
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn get_pending_workspace_invitations(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<Vec<AFWorkspaceInvitation>, Error> {
  let http_client = reqwest::Client::new();
  let resp = http_client
    .get(format!(
      "{}/api/workspace/invite?status=Pending",
      appflowy_cloud_base_url
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn get_accepted_workspace_invitations(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<Vec<AFWorkspaceInvitation>, Error> {
  let http_client = reqwest::Client::new();
  let resp = http_client
    .get(format!(
      "{}/api/workspace/invite?status=Accepted",
      appflowy_cloud_base_url
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

async fn get_user_workspace_blob_usage(
  workspace_id: &str,
  access_token: &str,
  appflowy_cloud_gateway_base_url: &str,
) -> Result<WorkspaceBlobUsage, Error> {
  let http_client = reqwest::Client::new();
  let resp = http_client
    .get(format!(
      "{}/api/file_storage/{}/usage",
      appflowy_cloud_gateway_base_url, workspace_id
    ))
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

async fn get_user_workspace_doc_usage(
  workspace_id: &str,
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<WorkspaceDocUsage, Error> {
  let http_client = reqwest::Client::new();
  let url = format!(
    "{}/api/workspace/{}/usage",
    appflowy_cloud_base_url, workspace_id
  );
  let resp = http_client
    .get(url)
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;

  from_json_response(resp).await
}

pub async fn get_user_profile(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<UserProfile, Error> {
  let http_client = reqwest::Client::new();
  let url = format!("{}/api/user/profile", appflowy_cloud_base_url);
  let resp = http_client
    .get(url)
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;
  from_json_response(resp).await
}

pub async fn invite_user_to_workspace(
  access_token: &str,
  workspace_id: &str,
  user_email: &str,
  appflowy_cloud_base_url: &str,
) -> Result<(), Error> {
  let invi = vec![WorkspaceMemberInvitation {
    email: user_email.to_string(),
    role: AFRole::Member,
    skip_email_send: true,
    ..Default::default()
  }];

  let http_client = reqwest::Client::new();
  let url = format!(
    "{}/api/workspace/{}/invite",
    appflowy_cloud_base_url, workspace_id
  );
  let resp = http_client
    .post(url)
    .header("Authorization", format!("Bearer {}", access_token))
    .json(&invi)
    .send()
    .await?;

  check_response(resp).await
}

pub async fn leave_workspace(
  access_token: &str,
  workspace_id: &str,
  appflowy_cloud_base_url: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::new();
  let url = format!(
    "{}/api/workspace/{}/leave",
    appflowy_cloud_base_url, workspace_id
  );
  let resp = http_client
    .post(url)
    .header("Authorization", format!("Bearer {}", access_token))
    .json(&())
    .send()
    .await?;

  check_response(resp).await
}

pub async fn accept_workspace_invitation(
  access_token: &str,
  invite_id: &str,
  appflowy_cloud_base_url: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::new();
  let url = format!(
    "{}/api/workspace/accept-invite/{}",
    appflowy_cloud_base_url, invite_id
  );
  let resp = http_client
    .post(url)
    .header("Authorization", format!("Bearer {}", access_token))
    .json(&())
    .send()
    .await?;

  check_response(resp).await
}

pub async fn verify_token_cloud(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::new();
  let url = format!(
    "{}/api/user/verify/{}",
    appflowy_cloud_base_url, access_token
  );
  let resp = http_client
    .get(url)
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;
  let _: SignInTokenResponse = from_json_response(resp).await?;
  Ok(())
}

pub async fn delete_current_user(
  access_token: &str,
  appflowy_cloud_base_url: &str,
) -> Result<(), Error> {
  let http_client = reqwest::Client::new();
  let url = format!("{}/api/user", appflowy_cloud_base_url);
  let resp = http_client
    .delete(url)
    .header("Authorization", format!("Bearer {}", access_token))
    .send()
    .await?;
  check_response(resp).await?;
  Ok(())
}

#[cfg(test)]
mod tests {
  use super::format_workspace_member_count;

  #[test]
  fn workspace_member_count_uses_the_workspace_summary_without_fabricating_zero() {
    assert_eq!(format_workspace_member_count(Some(4)), "4");
    assert_eq!(format_workspace_member_count(Some(-1)), "0");
    assert_eq!(format_workspace_member_count(None), "—");
  }
}
