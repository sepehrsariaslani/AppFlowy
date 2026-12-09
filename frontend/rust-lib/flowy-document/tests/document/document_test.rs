use std::{collections::HashMap, sync::Arc, vec};

use collab::core::collab::DataSource;
use collab::preclude::CollabBuilder;
use collab_document::blocks::{Block, BlockAction, BlockActionPayload, BlockActionType};
use collab_document::document_data::{PARAGRAPH_BLOCK_TYPE, default_document_data};
use collab_integrate::collab_builder::CollabPersistenceImpl;
use collab_plugins::local_storage::kv::KVTransactionDB;
use collab_plugins::local_storage::kv::doc::CollabKVAction;
use serde_json::{Value, json, to_value};

use crate::document::util::{DocumentTest, gen_document_id, gen_id};

#[tokio::test]
async fn snapshot_preview_is_denied_when_access_is_revoked_after_size_check() {
  let test = DocumentTest::revoke_on_authorization_call(2);
  let document_id = gen_document_id();
  let uid = test.user_service.user_id().unwrap();
  let data = default_document_data(&document_id.to_string());

  test
    .create_document(uid, &document_id, Some(data))
    .await
    .unwrap();
  test.open_document(&document_id).await.unwrap();

  let result = test
    .get_document_snapshot_preview(&document_id, "snapshot-id")
    .await;

  assert!(result.is_err());
  assert_eq!(test.snapshot_authorization_call_count(), 2);
}


#[tokio::test]
async fn invalid_local_document_is_preserved_when_open_fails() {
  let test = DocumentTest::new();
  let uid = test.user_service.user_id().unwrap();
  let workspace_id = test.user_service.workspace_id().unwrap();
  let doc_id = gen_document_id();
  let db = test.user_service.collab_db(uid).unwrap().upgrade().unwrap();

  // This CRDT has a marker, but lacks the required document structure.
  // It represents recoverable local data and must not be deleted on failure.
  let mut malformed = CollabBuilder::new(uid, &doc_id.to_string(), DataSource::DocStateV1(vec![]))
    .with_device_id("test-device")
    .build()
    .unwrap();
  malformed.insert("recovery_marker", "unsent-test-data");
  db.with_write_txn(|txn| {
    txn.create_new_doc(
      uid,
      &workspace_id.to_string(),
      &doc_id.to_string(),
      &malformed.transact(),
    )?;
    Ok(())
  })
  .unwrap();

  let err = test.open_document(&doc_id).await.unwrap_err();
  assert!(err.to_string().contains("Lack of document required data"));
  assert!(
    db.read_txn()
      .is_exist(uid, &workspace_id.to_string(), &doc_id.to_string())
  );
  let recovered = CollabBuilder::new(
    uid,
    &doc_id.to_string(),
    CollabPersistenceImpl::new(Arc::downgrade(&db), uid, workspace_id).into_data_source(),
  )
  .with_device_id("test-device")
  .build()
  .unwrap();
  assert_eq!(
    recovered.get::<String>("recovery_marker").as_deref(),
    Some("unsent-test-data")
  );
}

#[tokio::test]
async fn restore_document() {
  let test = DocumentTest::new();

  // create a document
  let doc_id = gen_document_id();
  let data = default_document_data(&doc_id.to_string());
  let uid = test.user_service.user_id().unwrap();
  test
    .create_document(uid, &doc_id, Some(data.clone()))
    .await
    .unwrap();
  let data_a = test.get_document_data(&doc_id).await.unwrap();
  assert_eq!(data_a, data);
  test.open_document(&doc_id).await.unwrap();

  let data_b = test
    .editable_document(&doc_id)
    .await
    .unwrap()
    .read()
    .await
    .get_document_data()
    .unwrap();
  // close a document
  _ = test.close_document(&doc_id).await;
  assert_eq!(data_b, data);

  // restore
  _ = test.create_document(uid, &doc_id, Some(data.clone())).await;
  // open a document
  let data_b = test
    .editable_document(&doc_id)
    .await
    .unwrap()
    .read()
    .await
    .get_document_data()
    .unwrap();
  // close a document
  _ = test.close_document(&doc_id).await;

  assert_eq!(data_b, data);
}

#[tokio::test]
async fn document_apply_insert_action() {
  let test = DocumentTest::new();
  let uid = test.user_service.user_id().unwrap();
  let doc_id = gen_document_id();
  let data = default_document_data(&doc_id.to_string());

  // create a document
  _ = test.create_document(uid, &doc_id, Some(data.clone())).await;

  // open a document
  test.open_document(&doc_id).await.unwrap();
  let document = test.editable_document(&doc_id).await.unwrap();
  let mut document = document.write().await;
  let page_block = document.get_block(&data.page_id).unwrap();

  // insert a text block
  let text_block = Block {
    id: gen_id(),
    ty: PARAGRAPH_BLOCK_TYPE.to_string(),
    parent: page_block.id,
    children: gen_id(),
    external_id: None,
    external_type: None,
    data: HashMap::new(),
  };
  let insert_text_action = BlockAction {
    action: BlockActionType::Insert,
    payload: BlockActionPayload {
      parent_id: None,
      prev_id: None,
      block: Some(text_block),
      delta: None,
      text_id: None,
    },
  };
  document.apply_action(vec![insert_text_action]).unwrap();
  let data_a = document.get_document_data().unwrap();
  drop(document);
  // close the original document
  _ = test.close_document(&doc_id).await;

  // re-open the document
  let data_b = test
    .editable_document(&doc_id)
    .await
    .unwrap()
    .read()
    .await
    .get_document_data()
    .unwrap();
  // close a document
  _ = test.close_document(&doc_id).await;

  assert_eq!(data_b, data_a);
}

#[tokio::test]
async fn document_apply_update_page_action() {
  let test = DocumentTest::new();
  let doc_id = gen_document_id();
  let uid = test.user_service.user_id().unwrap();
  let data = default_document_data(&doc_id.to_string());

  // create a document
  _ = test.create_document(uid, &doc_id, Some(data.clone())).await;

  // open a document
  test.open_document(&doc_id).await.unwrap();
  let document = test.editable_document(&doc_id).await.unwrap();
  let mut document = document.write().await;
  let page_block = document.get_block(&data.page_id).unwrap();

  let mut page_block_clone = page_block;
  page_block_clone.data = HashMap::new();
  page_block_clone.data.insert(
    "delta".to_string(),
    to_value(json!([{"insert": "Hello World!"}])).unwrap(),
  );
  let action = BlockAction {
    action: BlockActionType::Update,
    payload: BlockActionPayload {
      parent_id: None,
      prev_id: None,
      block: Some(page_block_clone),
      delta: None,
      text_id: None,
    },
  };
  let actions = vec![action];
  tracing::trace!("{:?}", &actions);
  document.apply_action(actions).unwrap();
  let page_block_old = document.get_block(&data.page_id).unwrap();
  drop(document);
  _ = test.close_document(&doc_id).await;

  // re-open the document
  let document = test.editable_document(&doc_id).await.unwrap();
  let page_block_new = document.read().await.get_block(&data.page_id).unwrap();
  assert_eq!(page_block_old, page_block_new);
  assert!(page_block_new.data.contains_key("delta"));
}

#[tokio::test]
async fn document_apply_update_action() {
  let test = DocumentTest::new();
  let uid = test.user_service.user_id().unwrap();
  let doc_id = gen_document_id();
  let data = default_document_data(&doc_id.to_string());

  // create a document
  _ = test.create_document(uid, &doc_id, Some(data.clone())).await;

  // open a document
  test.open_document(&doc_id).await.unwrap();
  let document = test.editable_document(&doc_id).await.unwrap();
  let mut document = document.write().await;
  let page_block = document.get_block(&data.page_id).unwrap();

  // insert a text block
  let text_block_id = gen_id();
  let text_block = Block {
    id: text_block_id.clone(),
    ty: PARAGRAPH_BLOCK_TYPE.to_string(),
    parent: page_block.id,
    children: gen_id(),
    external_id: None,
    external_type: None,
    data: HashMap::new(),
  };
  let insert_text_action = BlockAction {
    action: BlockActionType::Insert,
    payload: BlockActionPayload {
      block: Some(text_block),
      parent_id: None,
      prev_id: None,
      delta: None,
      text_id: None,
    },
  };
  document.apply_action(vec![insert_text_action]).unwrap();

  // update the text block
  let existing_text_block = document.get_block(&text_block_id).unwrap();
  let mut updated_text_block_data = HashMap::new();
  updated_text_block_data.insert("delta".to_string(), Value::String("delta".to_string()));
  let updated_text_block = Block {
    id: existing_text_block.id,
    ty: existing_text_block.ty,
    parent: existing_text_block.parent,
    children: existing_text_block.children,
    external_id: None,
    external_type: None,
    data: updated_text_block_data.clone(),
  };
  let update_text_action = BlockAction {
    action: BlockActionType::Update,
    payload: BlockActionPayload {
      block: Some(updated_text_block),
      parent_id: None,
      prev_id: None,
      delta: None,
      text_id: None,
    },
  };
  document.apply_action(vec![update_text_action]).unwrap();
  drop(document);
  // close the original document
  _ = test.close_document(&doc_id).await;

  // re-open the document
  let document = test.editable_document(&doc_id).await.unwrap();
  let block = document.read().await.get_block(&text_block_id).unwrap();
  assert_eq!(block.data, updated_text_block_data);
  // close a document
  _ = test.close_document(&doc_id).await;
}
