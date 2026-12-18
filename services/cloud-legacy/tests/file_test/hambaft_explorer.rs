use client_api_test::{TestClient, LOCALHOST_URL};
use database_entity::dto::AFRole;
use reqwest::{Client, Response};
use serde_json::{json, Value};

async fn result(response: Response) -> Value {
  let status = response.status();
  let body: Value = response.json().await.unwrap();
  assert!(status.is_success(), "{status}: {body}");
  assert_eq!(body["code"], 0, "{body}");
  body["data"].clone()
}

async fn rejected(response: Response) {
  let status = response.status();
  if status.is_client_error() || status.is_server_error() {
    return;
  }
  let body: Value = response.json().await.unwrap();
  assert_ne!(body["code"], 0, "{body}");
}

#[tokio::test]
async fn personal_files_are_scoped_and_can_be_restored_and_deleted() {
  let owner = TestClient::new_user_without_ws_conn().await;
  let member = TestClient::new_user_without_ws_conn().await;
  let outsider = TestClient::new_user_without_ws_conn().await;
  let workspace = owner.workspace_id().await;
  owner
    .invite_and_accepted_workspace_member(&workspace, &member, AFRole::Member)
    .await
    .unwrap();
  let owner_token = owner.api_client.access_token().unwrap();
  let member_token = member.api_client.access_token().unwrap();
  let outsider_token = outsider.api_client.access_token().unwrap();
  let client = Client::new();
  let base = format!(
    "{}/api/hambaft-file-explorer/{workspace}",
    LOCALHOST_URL.trim_end_matches('/')
  );

  let folder = result(
    client
      .post(format!("{base}/folders"))
      .bearer_auth(&owner_token)
      .json(&json!({"name":"پوشه","parent_id":null}))
      .send()
      .await
      .unwrap(),
  )
  .await;
  let folder_id = folder["id"].as_str().unwrap();
  let file = result(
    client
      .post(format!("{base}/files"))
      .bearer_auth(&owner_token)
      .query(&[("name", "گزارش.txt"), ("parent_id", folder_id)])
      .header("content-type", "text/plain")
      .body("hello")
      .send()
      .await
      .unwrap(),
  )
  .await;
  let file_id = file["id"].as_str().unwrap();

  let member_page = result(
    client
      .get(format!("{base}/items"))
      .bearer_auth(&member_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  assert_eq!(member_page["items"].as_array().unwrap().len(), 0);
  rejected(
    client
      .get(format!("{base}/items"))
      .bearer_auth(&outsider_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  rejected(
    client
      .get(format!("{base}/items/{file_id}/content"))
      .bearer_auth(&member_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  rejected(
    client
      .get(format!(
        "{}/api/file_storage/{workspace}/v1/blob/hambaft-explorer-1/{file_id}",
        LOCALHOST_URL.trim_end_matches('/')
      ))
      .send()
      .await
      .unwrap(),
  )
  .await;

  rejected(
    client
      .put(format!(
        "{}/api/file_storage/{workspace}/v1/blob/hambaft-explorer-1",
        LOCALHOST_URL.trim_end_matches('/')
      ))
      .bearer_auth(&owner_token)
      .header("content-type", "text/plain")
      .body("reserved")
      .send()
      .await
      .unwrap(),
  )
  .await;

  rejected(
    client
      .patch(format!("{base}/items/{folder_id}"))
      .bearer_auth(&owner_token)
      .json(&json!({"parent_id":folder_id}))
      .send()
      .await
      .unwrap(),
  )
  .await;
  result(
    client
      .patch(format!("{base}/items/{file_id}"))
      .bearer_auth(&owner_token)
      .json(&json!({"name":"نسخه.txt","favorite":true,"tags":["کار"],"move_to_root":true}))
      .send()
      .await
      .unwrap(),
  )
  .await;
  let content = client
    .get(format!("{base}/items/{file_id}/content"))
    .bearer_auth(&owner_token)
    .send()
    .await
    .unwrap();
  assert!(content.status().is_success());
  assert_eq!(content.bytes().await.unwrap().as_ref(), b"hello");
  result(
    client
      .post(format!("{base}/items/{file_id}/trash"))
      .bearer_auth(&owner_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  rejected(
    client
      .get(format!("{base}/items/{file_id}/content"))
      .bearer_auth(&owner_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  result(
    client
      .post(format!("{base}/items/{file_id}/restore"))
      .bearer_auth(&owner_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  result(
    client
      .post(format!("{base}/items/{file_id}/trash"))
      .bearer_auth(&owner_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  result(
    client
      .delete(format!("{base}/items/{file_id}"))
      .bearer_auth(&owner_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  result(
    client
      .post(format!("{base}/items/{folder_id}/trash"))
      .bearer_auth(&owner_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
  result(
    client
      .delete(format!("{base}/items/{folder_id}"))
      .bearer_auth(&owner_token)
      .send()
      .await
      .unwrap(),
  )
  .await;
}
