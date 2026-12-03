use std::collections::HashSet;
use std::sync::Arc;
use std::sync::Weak;

use collab::core::collab::DataSource;
use collab::core::collab_plugin::CollabPersistence;
use collab::core::origin::CollabOrigin;
use collab::entity::EncodedCollab;
use collab::lock::RwLock;
use collab::preclude::{Collab, Map, MapExt, MapRef};
use collab_document::blocks::DocumentData;
use collab_document::document::{Document, DocumentBody};
use collab_document::document_awareness::DocumentAwarenessState;
use collab_document::document_awareness::DocumentAwarenessUser;
use collab_document::document_data::default_document_data;
use collab_entity::CollabType;

use crate::document::{
  subscribe_document_changed, subscribe_document_snapshot_state, subscribe_document_sync_state,
};
use collab_integrate::collab_builder::{
  AppFlowyCollabBuilder, CollabBuilderConfig, CollabPersistenceImpl,
};
use collab_plugins::CollabKVDB;
use dashmap::DashMap;
use flowy_document_pub::cloud::DocumentCloudService;
use flowy_error::{ErrorCode, FlowyError, FlowyResult, internal_error};
use flowy_storage_pub::storage::{CreatedUpload, StorageService};
use lib_infra::async_trait::async_trait;
use lib_infra::util::timestamp;
use tracing::{event, instrument};
use tracing::{info, trace};
use uuid::Uuid;

use crate::entities::UpdateDocumentAwarenessStatePB;
use crate::entities::{
  DocumentSnapshotData, DocumentSnapshotMeta, DocumentSnapshotMetaPB, DocumentSnapshotPB,
  DocumentSnapshotPreviewPB,
};
use crate::parser::utils::get_delta_for_block;
use crate::reminder::DocumentReminderAction;

const SNAPSHOT_PREVIEW_MAX_ENCODED_BYTES: usize = 8 * 1024 * 1024;
const SNAPSHOT_PREVIEW_MAX_BLOCKS: usize = 120;
const SNAPSHOT_PREVIEW_MAX_DELTA_BYTES: usize = 256 * 1024;
const SNAPSHOT_PREVIEW_MAX_DELTA_OPS: usize = 512;
const SNAPSHOT_PREVIEW_MAX_TEXT_CHARS: usize = 6_000;
const SNAPSHOT_RESTORE_MAX_ENCODED_BYTES: usize = 64 * 1024 * 1024;
const AUTO_SNAPSHOT_INTERVAL_SECONDS: i64 = 5 * 60;

pub trait DocumentUserService: Send + Sync {
  fn user_id(&self) -> Result<i64, FlowyError>;
  fn device_id(&self) -> Result<String, FlowyError>;
  fn workspace_id(&self) -> Result<Uuid, FlowyError>;
  fn collab_db(&self, uid: i64) -> Result<Weak<CollabKVDB>, FlowyError>;
}

pub trait DocumentSnapshotService: Send + Sync {
  fn get_document_snapshot_metas(
    &self,
    workspace_id: &str,
    document_id: &str,
    limit: usize,
  ) -> FlowyResult<Vec<DocumentSnapshotMeta>>;
  fn get_document_snapshot(
    &self,
    workspace_id: &str,
    document_id: &str,
    snapshot_id: &str,
  ) -> FlowyResult<DocumentSnapshotData>;
  fn get_document_snapshot_size(
    &self,
    workspace_id: &str,
    document_id: &str,
    snapshot_id: &str,
  ) -> FlowyResult<usize>;
  fn create_document_snapshot(
    &self,
    workspace_id: &str,
    document_id: &str,
    encoded_v1: Vec<u8>,
    preserve_snapshot_id: Option<&str>,
  ) -> FlowyResult<()>;
}

/// Validates current workspace and document access before local snapshot data
/// is returned.
#[async_trait]
pub trait DocumentSnapshotAccessService: Send + Sync {
  async fn authorize_snapshot_read(&self, document_id: &Uuid) -> FlowyResult<Uuid>;
  async fn authorize_snapshot_restore(&self, document_id: &Uuid) -> FlowyResult<Uuid>;
}

pub struct DocumentManager {
  pub user_service: Arc<dyn DocumentUserService>,
  collab_builder: Weak<AppFlowyCollabBuilder>,
  documents: Arc<DashMap<Uuid, Arc<RwLock<Document>>>>,
  removing_documents: Arc<DashMap<Uuid, Arc<RwLock<Document>>>>,
  auto_snapshot_attempts: DashMap<(Uuid, Uuid), i64>,
  cloud_service: Arc<dyn DocumentCloudService>,
  storage_service: Weak<dyn StorageService>,
  snapshot_service: Arc<dyn DocumentSnapshotService>,
  snapshot_access_service: Arc<dyn DocumentSnapshotAccessService>,
}

impl Drop for DocumentManager {
  fn drop(&mut self) {
    trace!("[Drop] drop document manager");
  }
}

impl DocumentManager {
  pub fn new(
    user_service: Arc<dyn DocumentUserService>,
    collab_builder: Weak<AppFlowyCollabBuilder>,
    cloud_service: Arc<dyn DocumentCloudService>,
    storage_service: Weak<dyn StorageService>,
    snapshot_service: Arc<dyn DocumentSnapshotService>,
    snapshot_access_service: Arc<dyn DocumentSnapshotAccessService>,
  ) -> Self {
    Self {
      user_service,
      collab_builder,
      documents: Arc::new(Default::default()),
      removing_documents: Arc::new(Default::default()),
      auto_snapshot_attempts: DashMap::new(),
      cloud_service,
      storage_service,
      snapshot_service,
      snapshot_access_service,
    }
  }

  async fn authorize_snapshot_read(&self, document_id: &Uuid) -> FlowyResult<Uuid> {
    let workspace_id = self
      .snapshot_access_service
      .authorize_snapshot_read(document_id)
      .await?;
    self.editable_document(document_id).await?;
    Ok(workspace_id)
  }

  async fn reauthorize_snapshot_read(
    &self,
    document_id: &Uuid,
    expected_workspace_id: &Uuid,
  ) -> FlowyResult<()> {
    let workspace_id = self.authorize_snapshot_read(document_id).await?;
    if &workspace_id != expected_workspace_id {
      return Err(FlowyError::record_not_found());
    }
    Ok(())
  }

  async fn authorize_snapshot_restore(&self, document_id: &Uuid) -> FlowyResult<Uuid> {
    let workspace_id = self
      .snapshot_access_service
      .authorize_snapshot_restore(document_id)
      .await?;
    self.editable_document(document_id).await?;
    Ok(workspace_id)
  }

  async fn reauthorize_snapshot_restore(
    &self,
    document_id: &Uuid,
    expected_workspace_id: &Uuid,
  ) -> FlowyResult<()> {
    let workspace_id = self.authorize_snapshot_restore(document_id).await?;
    if &workspace_id != expected_workspace_id {
      return Err(FlowyError::record_not_found());
    }
    Ok(())
  }

  fn collab_builder(&self) -> FlowyResult<Arc<AppFlowyCollabBuilder>> {
    self
      .collab_builder
      .upgrade()
      .ok_or_else(FlowyError::ref_drop)
  }

  /// Get the encoded collab of the document.
  pub async fn get_encoded_collab_with_view_id(&self, doc_id: &Uuid) -> FlowyResult<EncodedCollab> {
    let uid = self.user_service.user_id()?;
    let workspace_id = self.user_service.workspace_id()?;
    let doc_state =
      CollabPersistenceImpl::new(self.user_service.collab_db(uid)?, uid, workspace_id)
        .into_data_source();
    let collab = self
      .collab_for_document(uid, doc_id, doc_state, false)
      .await?;
    let encoded_collab = collab
      .try_read()
      .unwrap()
      .encode_collab_v1(|collab| CollabType::Document.validate_require_data(collab))
      .map_err(internal_error)?;
    Ok(encoded_collab)
  }

  pub async fn initialize(&self, _uid: i64) -> FlowyResult<()> {
    trace!("initialize document manager");
    self.documents.clear();
    self.removing_documents.clear();
    Ok(())
  }

  #[instrument(
    name = "document_initialize_after_sign_up",
    level = "debug",
    skip_all,
    err
  )]
  pub async fn initialize_after_sign_up(&self, uid: i64) -> FlowyResult<()> {
    self.initialize(uid).await?;
    Ok(())
  }

  pub async fn initialize_after_open_workspace(&self, uid: i64) -> FlowyResult<()> {
    self.initialize(uid).await?;
    Ok(())
  }

  #[instrument(level = "debug", skip_all, err)]
  pub async fn initialize_after_sign_in(&self, uid: i64) -> FlowyResult<()> {
    self.initialize(uid).await?;
    Ok(())
  }

  pub async fn handle_reminder_action(&self, action: DocumentReminderAction) {
    match action {
      DocumentReminderAction::Add { reminder: _ } => {},
      DocumentReminderAction::Remove { reminder_id: _ } => {},
      DocumentReminderAction::Update { reminder: _ } => {},
    }
  }

  fn persistence(&self) -> FlowyResult<CollabPersistenceImpl> {
    let uid = self.user_service.user_id()?;
    let workspace_id = self.user_service.workspace_id()?;
    let db = self.user_service.collab_db(uid)?;
    Ok(CollabPersistenceImpl::new(db, uid, workspace_id))
  }

  /// Create a new document.
  ///
  /// if the document already exists, return the existing document.
  /// if the data is None, will create a document with default data.
  #[instrument(level = "info", skip(self, data))]
  pub async fn create_document(
    &self,
    _uid: i64,
    doc_id: &Uuid,
    data: Option<DocumentData>,
  ) -> FlowyResult<EncodedCollab> {
    if self.is_doc_exist(doc_id).await.unwrap_or(false) {
      Err(FlowyError::new(
        ErrorCode::RecordAlreadyExists,
        format!("document {} already exists", doc_id),
      ))
    } else {
      let encoded_collab = doc_state_from_document_data(doc_id, data).await?;
      self
        .persistence()?
        .save_collab_to_disk(doc_id.to_string().as_str(), encoded_collab.clone())
        .map_err(internal_error)?;

      // Send the collab data to server with a background task.
      let cloud_service = self.cloud_service.clone();
      let cloned_encoded_collab = encoded_collab.clone();
      let workspace_id = self.user_service.workspace_id()?;
      let doc_id = *doc_id;
      tokio::spawn(async move {
        let _ = cloud_service
          .create_document_collab(&workspace_id, &doc_id, cloned_encoded_collab)
          .await;
      });
      Ok(encoded_collab)
    }
  }

  async fn collab_for_document(
    &self,
    uid: i64,
    doc_id: &Uuid,
    data_source: DataSource,
    sync_enable: bool,
  ) -> FlowyResult<Arc<RwLock<Document>>> {
    let db = self.user_service.collab_db(uid)?;
    let workspace_id = self.user_service.workspace_id()?;
    let collab_object =
      self
        .collab_builder()?
        .collab_object(&workspace_id, uid, doc_id, CollabType::Document)?;
    let document = self
      .collab_builder()?
      .create_document(
        collab_object,
        data_source,
        db,
        CollabBuilderConfig::default().sync_enable(sync_enable),
        None,
      )
      .await?;
    Ok(document)
  }

  /// Return a document instance if the document is already opened.
  pub async fn editable_document(&self, doc_id: &Uuid) -> FlowyResult<Arc<RwLock<Document>>> {
    if let Some(doc) = self.documents.get(doc_id).map(|item| item.value().clone()) {
      return Ok(doc);
    }

    if let Some(doc) = self.restore_document_from_removing(doc_id) {
      return Ok(doc);
    }

    Err(FlowyError::internal().with_context("Call open document first"))
  }

  /// Returns Document for given object id
  /// If the document does not exist in local disk, try get the doc state from the cloud.
  /// If the document exists, open the document and cache it
  #[tracing::instrument(level = "info", skip(self), err)]
  async fn create_document_instance(
    &self,
    doc_id: &Uuid,
    enable_sync: bool,
  ) -> FlowyResult<Arc<RwLock<Document>>> {
    let uid = self.user_service.user_id()?;
    let mut doc_state = self.persistence()?.into_data_source();
    // If the document does not exist in local disk, try get the doc state from the cloud. This happens
    // When user_device_a create a document and user_device_b open the document.
    if !self.is_doc_exist(doc_id).await? {
      info!(
        "document {} not found in local disk, try to get the doc state from the cloud",
        doc_id
      );
      doc_state = DataSource::DocStateV1(
        self
          .cloud_service
          .get_document_doc_state(doc_id, &self.user_service.workspace_id()?)
          .await?,
      );

      // the doc_state should not be empty if remote return the doc state without error.
      if doc_state.is_empty() {
        return Err(FlowyError::new(
          ErrorCode::RecordNotFound,
          format!("document {} not found", doc_id),
        ));
      }
    }

    event!(
      tracing::Level::DEBUG,
      "Initialize document: {}, workspace_id: {:?}",
      doc_id,
      self.user_service.workspace_id()
    );
    let result = self
      .collab_for_document(uid, doc_id, doc_state, enable_sync)
      .await;
    match result {
      Ok(document) => {
        // Only push the document to the cache if the sync is enabled.
        if enable_sync {
          {
            let mut lock = document.write().await;
            subscribe_document_changed(doc_id, &mut lock);
            subscribe_document_snapshot_state(&lock);
            subscribe_document_sync_state(&lock);
          }
          self.documents.insert(*doc_id, document.clone());
        }
        Ok(document)
      },
      Err(err) => {
        // A failed open does not prove that the local document has no
        // recoverable or unsynced changes. Leave it intact for recovery.
        Err(err)
      },
    }
  }

  pub async fn get_document_data(&self, doc_id: &Uuid) -> FlowyResult<DocumentData> {
    let document = self.get_document(doc_id).await?;
    let document = document.read().await;
    document.get_document_data().map_err(internal_error)
  }
  pub async fn get_document_text(&self, doc_id: &Uuid) -> FlowyResult<String> {
    let document = self.get_document(doc_id).await?;
    let document = document.read().await;
    let text = document.paragraphs().join("\n");
    Ok(text)
  }

  /// Return a document instance.
  /// The returned document might or might not be able to sync with the cloud.
  async fn get_document(&self, doc_id: &Uuid) -> FlowyResult<Arc<RwLock<Document>>> {
    if let Some(doc) = self.documents.get(doc_id).map(|item| item.value().clone()) {
      return Ok(doc);
    }

    if let Some(doc) = self.restore_document_from_removing(doc_id) {
      return Ok(doc);
    }

    let document = self.create_document_instance(doc_id, false).await?;
    Ok(document)
  }

  pub async fn open_document(&self, doc_id: &Uuid) -> FlowyResult<()> {
    if let Some(mutex_document) = self.restore_document_from_removing(doc_id) {
      let lock = mutex_document.read().await;
      lock.start_init_sync();
    }

    if self.documents.contains_key(doc_id) {
      return Ok(());
    }

    let _ = self.create_document_instance(doc_id, true).await?;
    Ok(())
  }

  pub async fn close_document(&self, doc_id: &Uuid) -> FlowyResult<()> {
    self
      .auto_snapshot_attempts
      .retain(|key, _| key.1 != *doc_id);
    if let Some((doc_id, document)) = self.documents.remove(doc_id) {
      {
        // clear the awareness state when close the document
        let mut lock = document.write().await;
        lock.clean_awareness_local_state();
      }

      let clone_doc_id = doc_id;
      trace!("move document to removing_documents: {}", doc_id);
      self.removing_documents.insert(doc_id, document);

      let weak_removing_documents = Arc::downgrade(&self.removing_documents);
      tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(120)).await;
        if let Some(removing_documents) = weak_removing_documents.upgrade() {
          if removing_documents.remove(&clone_doc_id).is_some() {
            trace!("drop document from removing_documents: {}", clone_doc_id);
          }
        }
      });
    }

    Ok(())
  }

  pub async fn delete_document(&self, doc_id: &Uuid) -> FlowyResult<()> {
    self
      .auto_snapshot_attempts
      .retain(|key, _| key.1 != *doc_id);
    let uid = self.user_service.user_id()?;
    let workspace_id = self.user_service.workspace_id()?;
    if let Some(db) = self.user_service.collab_db(uid)?.upgrade() {
      db.delete_doc(uid, &workspace_id.to_string(), &doc_id.to_string())
        .await?;
      // When deleting a document, we need to remove it from the cache.
      self.documents.remove(doc_id);
    }
    Ok(())
  }

  #[instrument(level = "debug", skip_all, err)]
  pub async fn set_document_awareness_local_state(
    &self,
    doc_id: &Uuid,
    state: UpdateDocumentAwarenessStatePB,
  ) -> FlowyResult<bool> {
    let uid = self.user_service.user_id()?;
    let device_id = self.user_service.device_id()?;
    if let Ok(doc) = self.editable_document(doc_id).await {
      let doc = doc.write().await;
      let user = DocumentAwarenessUser { uid, device_id };
      let selection = state.selection.map(|s| s.into());
      let state = DocumentAwarenessState {
        version: 1,
        user,
        selection,
        metadata: state.metadata,
        timestamp: timestamp(),
      };
      doc.set_awareness_local_state(state);
      return Ok(true);
    }
    Ok(false)
  }

  /// Return the list of snapshots of the document.
  pub async fn get_document_snapshot_meta(
    &self,
    document_id: &Uuid,
    limit: usize,
  ) -> FlowyResult<Vec<DocumentSnapshotMetaPB>> {
    let authorized_workspace_id = self.authorize_snapshot_read(document_id).await?;
    let metas = self
      .snapshot_service
      .get_document_snapshot_metas(
        &authorized_workspace_id.to_string(),
        document_id.to_string().as_str(),
        limit,
      )?
      .into_iter()
      .map(|meta| DocumentSnapshotMetaPB {
        snapshot_id: meta.snapshot_id,
        object_id: meta.object_id,
        created_at: meta.created_at,
      })
      .collect::<Vec<_>>();

    self
      .reauthorize_snapshot_read(document_id, &authorized_workspace_id)
      .await?;

    Ok(metas)
  }

  /// Preserve the last authorized state before a document mutation, at most
  /// once per workspace/document every five minutes. Callers must log errors
  /// and continue with the user's edit if snapshot storage is unavailable.
  pub async fn maybe_create_snapshot_before_edit(&self, document_id: &Uuid) -> FlowyResult<()> {
    let active_workspace_id = self.user_service.workspace_id()?;
    let now = timestamp();
    let active_key = (active_workspace_id, *document_id);
    if self
      .auto_snapshot_attempts
      .get(&active_key)
      .is_some_and(|last_attempt| {
        now.saturating_sub(*last_attempt) < AUTO_SNAPSHOT_INTERVAL_SECONDS
      })
    {
      return Ok(());
    }

    let workspace_id = self.authorize_snapshot_read(document_id).await?;
    let key = (workspace_id, *document_id);
    let should_snapshot = match self.auto_snapshot_attempts.entry(key) {
      dashmap::mapref::entry::Entry::Occupied(mut entry) => {
        if now.saturating_sub(*entry.get()) < AUTO_SNAPSHOT_INTERVAL_SECONDS {
          false
        } else {
          entry.insert(now);
          true
        }
      },
      dashmap::mapref::entry::Entry::Vacant(entry) => {
        entry.insert(now);
        true
      },
    };
    if !should_snapshot {
      return Ok(());
    }

    let document_id_string = document_id.to_string();
    let workspace_id_string = workspace_id.to_string();
    let latest = self.snapshot_service.get_document_snapshot_metas(
      &workspace_id_string,
      &document_id_string,
      1,
    )?;
    if latest.first().is_some_and(|snapshot| {
      now.saturating_sub(snapshot.created_at) < AUTO_SNAPSHOT_INTERVAL_SECONDS
    }) {
      return Ok(());
    }

    let document = self.editable_document(document_id).await?;
    let encoded_v1 = {
      let document = document.read().await;
      if document.get_page_id().as_deref() != Some(document_id_string.as_str()) {
        return Err(FlowyError::record_not_found()
          .with_context("Open document does not match the requested snapshot document"));
      }
      document
        .encode_collab()
        .map_err(internal_error)?
        .doc_state
        .to_vec()
    };
    if encoded_v1.len() > SNAPSHOT_RESTORE_MAX_ENCODED_BYTES {
      return Err(FlowyError::not_support()
        .with_context("Document is too large for a restorable local snapshot"));
    }
    self
      .reauthorize_snapshot_read(document_id, &workspace_id)
      .await?;
    self.snapshot_service.create_document_snapshot(
      &workspace_id_string,
      &document_id_string,
      encoded_v1,
      None,
    )?;
    Ok(())
  }

  pub async fn get_document_snapshot(
    &self,
    document_id: &Uuid,
    snapshot_id: &str,
  ) -> FlowyResult<DocumentSnapshotPB> {
    let authorized_workspace_id = self.authorize_snapshot_read(document_id).await?;
    let snapshot = self
      .snapshot_service
      .get_document_snapshot(
        &authorized_workspace_id.to_string(),
        document_id.to_string().as_str(),
        snapshot_id,
      )?;
    if snapshot.object_id != document_id.to_string() {
      return Err(FlowyError::record_not_found()
        .with_context("Snapshot does not belong to the requested document"));
    }
    self
      .reauthorize_snapshot_read(document_id, &authorized_workspace_id)
      .await?;
    Ok(DocumentSnapshotPB {
      object_id: snapshot.object_id,
      encoded_v1: snapshot.encoded_v1,
    })
  }

  /// Decode a small, read-only text preview for an authorized, open document.
  /// The encoded snapshot stays inside Rust and is never returned to the caller.
  pub async fn get_document_snapshot_preview(
    &self,
    document_id: &Uuid,
    snapshot_id: &str,
  ) -> FlowyResult<DocumentSnapshotPreviewPB> {
    let authorized_workspace_id = self.authorize_snapshot_read(document_id).await?;
    let document_id_string = document_id.to_string();
    let encoded_size = self
      .snapshot_service
      .get_document_snapshot_size(
        &authorized_workspace_id.to_string(),
        &document_id_string,
        snapshot_id,
      )?;
    self
      .reauthorize_snapshot_read(document_id, &authorized_workspace_id)
      .await?;
    if encoded_size > SNAPSHOT_PREVIEW_MAX_ENCODED_BYTES {
      return Ok(DocumentSnapshotPreviewPB {
        object_id: document_id_string,
        text: String::new(),
        is_available: false,
        is_truncated: true,
      });
    }

    let snapshot = self
      .snapshot_service
      .get_document_snapshot(
        &authorized_workspace_id.to_string(),
        &document_id_string,
        snapshot_id,
      )?;
    if snapshot.object_id != document_id_string {
      return Err(FlowyError::record_not_found()
        .with_context("Snapshot does not belong to the requested document"));
    }

    // Keep a defensive check in case the stored size changed between the
    // size query and the read.
    if snapshot.encoded_v1.len() > SNAPSHOT_PREVIEW_MAX_ENCODED_BYTES {
      self
        .reauthorize_snapshot_read(document_id, &authorized_workspace_id)
        .await?;
      return Ok(DocumentSnapshotPreviewPB {
        object_id: snapshot.object_id,
        text: String::new(),
        is_available: false,
        is_truncated: true,
      });
    }

    let encoded_v1 = snapshot.encoded_v1;
    let preview_document_id = document_id_string.clone();
    let (text, is_truncated) = tokio::task::spawn_blocking(move || {
      decode_snapshot_preview(&preview_document_id, encoded_v1)
    })
    .await??;

    // Recheck current access, workspace identity, and the open-document gate
    // after decoding so a revoke or close cannot return snapshot contents.
    self
      .reauthorize_snapshot_read(document_id, &authorized_workspace_id)
      .await?;

    Ok(DocumentSnapshotPreviewPB {
      object_id: document_id_string,
      text,
      is_available: true,
      is_truncated,
    })
  }

  /// Restore a local snapshot as a new document transaction.
  /// The current document state is saved as a safety snapshot before it changes.
  pub async fn restore_document_snapshot(
    &self,
    document_id: &Uuid,
    snapshot_id: &str,
  ) -> FlowyResult<()> {
    let authorized_workspace_id = self.authorize_snapshot_restore(document_id).await?;
    let document_id_string = document_id.to_string();
    let encoded_size = self
      .snapshot_service
      .get_document_snapshot_size(
        &authorized_workspace_id.to_string(),
        &document_id_string,
        snapshot_id,
      )?;
    self
      .reauthorize_snapshot_restore(document_id, &authorized_workspace_id)
      .await?;
    if encoded_size > SNAPSHOT_RESTORE_MAX_ENCODED_BYTES {
      return Err(FlowyError::not_support()
        .with_context("Snapshot is too large to restore safely"));
    }

    let snapshot = self
      .snapshot_service
      .get_document_snapshot(
        &authorized_workspace_id.to_string(),
        &document_id_string,
        snapshot_id,
      )?;
    if snapshot.object_id != document_id_string {
      return Err(FlowyError::record_not_found()
        .with_context("Snapshot does not belong to the requested document"));
    }
    if snapshot.encoded_v1.len() > SNAPSHOT_RESTORE_MAX_ENCODED_BYTES {
      return Err(FlowyError::not_support()
        .with_context("Snapshot is too large to restore safely"));
    }

    let decode_document_id = document_id_string.clone();
    let snapshot_data = tokio::task::spawn_blocking(move || {
      decode_snapshot_document(&decode_document_id, snapshot.encoded_v1)
    })
    .await??;
    self
      .reauthorize_snapshot_restore(document_id, &authorized_workspace_id)
      .await?;

    let document = self.editable_document(document_id).await?;
    let mut document = document.write().await;
    if document.get_page_id().as_deref() != Some(document_id_string.as_str())
      || snapshot_data.page_id != document_id_string
    {
      return Err(FlowyError::record_not_found()
        .with_context("Snapshot page does not match the requested document"));
    }
    self
      .reauthorize_snapshot_restore(document_id, &authorized_workspace_id)
      .await?;

    // Keep an immediately recoverable copy before any document mutation while
    // protecting the selected source from retention eviction during this write.
    let current_state = document
      .encode_collab()
      .map_err(internal_error)?
      .doc_state
      .to_vec();
    self
      .snapshot_service
      .create_document_snapshot(
        &authorized_workspace_id.to_string(),
        &document_id_string,
        current_state,
        Some(snapshot_id),
      )?;

    // Recheck after the backup write and immediately before applying the
    // restore. Server workspaces are rejected by the access service until a
    // fresh server-side write ACL and revision/CAS contract exists.
    self
      .reauthorize_snapshot_restore(document_id, &authorized_workspace_id)
      .await?;
    restore_document_data(&mut document, snapshot_data)?;
    Ok(())
  }

  #[instrument(level = "debug", skip_all, err)]
  pub async fn upload_file(
    &self,
    workspace_id: String,
    document_id: &str,
    local_file_path: &str,
  ) -> FlowyResult<CreatedUpload> {
    let storage_service = self.storage_service_upgrade()?;
    let upload = storage_service
      .create_upload(&workspace_id, document_id, local_file_path)
      .await?
      .0;
    Ok(upload)
  }

  #[instrument(level = "debug", skip_all, err)]
  pub async fn upload_file_bytes(
    &self,
    workspace_id: String,
    document_id: &str,
    file_name: &str,
    file_bytes: &[u8],
  ) -> FlowyResult<CreatedUpload> {
    let storage_service = self.storage_service_upgrade()?;
    let upload = storage_service
      .create_upload_from_bytes(&workspace_id, document_id, file_name, file_bytes)
      .await?
      .0;
    Ok(upload)
  }

  pub async fn download_file(&self, local_file_path: String, url: String) -> FlowyResult<()> {
    let storage_service = self.storage_service_upgrade()?;
    storage_service.download_object(url, local_file_path)?;
    Ok(())
  }

  pub async fn delete_file(&self, url: String) -> FlowyResult<()> {
    let storage_service = self.storage_service_upgrade()?;
    storage_service.delete_object(url).await?;
    Ok(())
  }

  async fn is_doc_exist(&self, doc_id: &Uuid) -> FlowyResult<bool> {
    let uid = self.user_service.user_id()?;
    let workspace_id = self.user_service.workspace_id()?;
    if let Some(collab_db) = self.user_service.collab_db(uid)?.upgrade() {
      let is_exist = collab_db
        .is_exist(uid, &workspace_id.to_string(), &doc_id.to_string())
        .await?;
      Ok(is_exist)
    } else {
      Ok(false)
    }
  }

  fn storage_service_upgrade(&self) -> FlowyResult<Arc<dyn StorageService>> {
    let storage_service = self.storage_service.upgrade().ok_or_else(|| {
      FlowyError::internal().with_context("The file storage service is already dropped")
    })?;
    Ok(storage_service)
  }

  /// Only expose this method for testing
  #[cfg(debug_assertions)]
  pub fn get_cloud_service(&self) -> &Arc<dyn DocumentCloudService> {
    &self.cloud_service
  }
  /// Only expose this method for testing
  #[cfg(debug_assertions)]
  pub fn get_file_storage_service(&self) -> &Weak<dyn StorageService> {
    &self.storage_service
  }

  fn restore_document_from_removing(&self, doc_id: &Uuid) -> Option<Arc<RwLock<Document>>> {
    let (doc_id, doc) = self.removing_documents.remove(doc_id)?;
    trace!(
      "move document {} from removing_documents to documents",
      doc_id
    );
    self.documents.insert(doc_id, doc.clone());
    Some(doc)
  }
}

fn decode_snapshot_preview(
  document_id: &str,
  encoded_v1: Vec<u8>,
) -> FlowyResult<(String, bool)> {
  let collab = Collab::new_with_source(
    CollabOrigin::Empty,
    document_id,
    DataSource::DocStateV1(encoded_v1),
    vec![],
    true,
  )
  .map_err(internal_error)?;
  let document = Document::open(collab).map_err(internal_error)?;
  let data = document.get_document_data().map_err(internal_error)?;
  Ok(bounded_snapshot_text(&data))
}

fn decode_snapshot_document(
  document_id: &str,
  encoded_v1: Vec<u8>,
) -> FlowyResult<DocumentData> {
  let collab = Collab::new_with_source(
    CollabOrigin::Empty,
    document_id,
    DataSource::DocStateV1(encoded_v1),
    vec![],
    true,
  )
  .map_err(internal_error)?;
  let document = Document::open(collab).map_err(internal_error)?;
  let data = document.get_document_data().map_err(internal_error)?;
  if data.page_id != document_id {
    return Err(FlowyError::record_not_found()
      .with_context("Snapshot page does not match the requested document"));
  }
  Ok(data)
}

fn restore_document_data(
  document: &mut Document,
  data: DocumentData,
) -> FlowyResult<()> {
  let mut body = DocumentBody::from_collab(document)
    .ok_or_else(|| FlowyError::record_not_found())?;
  let mut txn = document.transact_mut();
  let meta = body
    .root
    .get_with_txn::<_, MapRef>(&txn, "meta")
    .ok_or_else(|| FlowyError::internal().with_context("Document metadata is missing"))?;
  let text_map = meta
    .get_with_txn::<_, MapRef>(&txn, "text_map")
    .ok_or_else(|| FlowyError::internal().with_context("Document text map is missing"))?;
  let old_text_ids = text_map
    .iter(&txn)
    .map(|(key, _)| key.to_string())
    .collect::<Vec<_>>();
  for text_id in old_text_ids {
    text_map.remove(&mut txn, &text_id);
  }

  body
    .reset_with_data(&mut txn, Some(data))
    .map_err(internal_error)?;
  Ok(())
}

fn bounded_snapshot_text(data: &DocumentData) -> (String, bool) {
  let mut pending = vec![data.page_id.clone()];
  let mut visited = HashSet::with_capacity(SNAPSHOT_PREVIEW_MAX_BLOCKS);
  let mut visited_text_ids = HashSet::with_capacity(SNAPSHOT_PREVIEW_MAX_BLOCKS);
  let mut preview = String::new();
  let mut written_chars: usize = 0;
  let mut is_truncated = false;

  while let Some(block_id) = pending.pop() {
    if visited.contains(&block_id) {
      continue;
    }
    if visited.len() >= SNAPSHOT_PREVIEW_MAX_BLOCKS {
      is_truncated = true;
      break;
    }
    visited.insert(block_id.clone());

    let Some(block) = data.blocks.get(&block_id) else {
      continue;
    };

    if let Some(children) = data.meta.children_map.get(&block.children) {
      let available_slots = SNAPSHOT_PREVIEW_MAX_BLOCKS
        .saturating_sub(visited.len().saturating_add(pending.len()));
      if children.len() > available_slots {
        is_truncated = true;
      }
      pending.extend(children.iter().take(available_slots).rev().cloned());
    }

    if block_id == data.page_id {
      continue;
    }

    if block.external_type.as_deref() != Some("text") {
      continue;
    }
    let Some(text_id) = block.external_id.as_ref() else {
      continue;
    };
    if !visited_text_ids.insert(text_id.clone()) {
      is_truncated = true;
      continue;
    }
    let Some(delta_json) = data
      .meta
      .text_map
      .as_ref()
      .and_then(|text_map| text_map.get(text_id))
    else {
      continue;
    };
    if delta_json.len() > SNAPSHOT_PREVIEW_MAX_DELTA_BYTES {
      is_truncated = true;
      continue;
    }
    let Some(delta) = get_delta_for_block(&block_id, data) else {
      is_truncated = true;
      continue;
    };
    let mut block_text = String::new();
    let mut block_chars: usize = 0;
    for operation in delta.iter().take(SNAPSHOT_PREVIEW_MAX_DELTA_OPS) {
      if operation.insert.is_empty() {
        continue;
      }
      let separator_chars = if preview.is_empty() { 0 } else { 1 };
      let remaining = SNAPSHOT_PREVIEW_MAX_TEXT_CHARS
        .saturating_sub(
          written_chars
            .saturating_add(separator_chars)
            .saturating_add(block_chars),
        );
      if remaining == 0 {
        is_truncated = true;
        break;
      }

      let mut source_chars = operation.insert.chars();
      for character in source_chars.by_ref().take(remaining) {
        block_text.push(character);
        block_chars += 1;
      }
      if source_chars.next().is_some() {
        is_truncated = true;
        break;
      }
    }

    if delta.len() > SNAPSHOT_PREVIEW_MAX_DELTA_OPS {
      is_truncated = true;
    }
    if !block_text.is_empty() {
      if !preview.is_empty() {
        preview.push('\n');
        written_chars += 1;
      }
      preview.push_str(&block_text);
      written_chars += block_chars;
    }
    if is_truncated {
      break;
    }
  }

  if !pending.is_empty() {
    is_truncated = true;
  }
  (preview, is_truncated)
}

#[cfg(test)]
mod snapshot_preview_tests {
  use super::*;

  #[test]
  fn truncates_preview_at_unicode_character_limit() {
    let mut data = default_document_data(&Uuid::new_v4().to_string());
    let text_block = data
      .blocks
      .values()
      .find(|block| block.external_type.as_deref() == Some("text"))
      .expect("default document has a text block");
    let text_id = text_block
      .external_id
      .clone()
      .expect("default text block has an external ID");
    let source = "🙂".repeat(SNAPSHOT_PREVIEW_MAX_TEXT_CHARS + 1);
    data
      .meta
      .text_map
      .as_mut()
      .expect("default document has a text map")
      .insert(
        text_id,
        serde_json::json!([{ "insert": source }]).to_string(),
      );

    let (preview, is_truncated) = bounded_snapshot_text(&data);

    assert_eq!(preview, "🙂".repeat(SNAPSHOT_PREVIEW_MAX_TEXT_CHARS));
    assert!(is_truncated);
  }
}

async fn doc_state_from_document_data(
  doc_id: &Uuid,
  data: Option<DocumentData>,
) -> Result<EncodedCollab, FlowyError> {
  let doc_id = doc_id.to_string();
  let data = data.unwrap_or_else(|| {
    trace!(
      "{} document data is None, use default document data",
      doc_id.to_string()
    );
    default_document_data(&doc_id)
  });
  // spawn_blocking is used to avoid blocking the tokio thread pool if the document is large.
  let encoded_collab = tokio::task::spawn_blocking(move || {
    let collab = Collab::new_with_origin(CollabOrigin::Empty, doc_id, vec![], false);
    let document = Document::create_with_data(collab, data).map_err(internal_error)?;
    let encode_collab = document.encode_collab()?;
    Ok::<_, FlowyError>(encode_collab)
  })
  .await??;
  Ok(encoded_collab)
}
