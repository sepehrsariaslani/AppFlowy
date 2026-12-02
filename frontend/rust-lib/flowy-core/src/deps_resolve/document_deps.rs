use crate::deps_resolve::{CollabSnapshotRow, CollabSnapshotSql};
use crate::server_layer::ServerProvider;
use collab_integrate::collab_builder::AppFlowyCollabBuilder;
use collab_integrate::CollabKVDB;
use collab_entity::CollabType;
use flowy_document::entities::{DocumentSnapshotData, DocumentSnapshotMeta};
use flowy_document::manager::{
  DocumentManager, DocumentSnapshotAccessService, DocumentSnapshotService, DocumentUserService,
};
use flowy_document_pub::cloud::DocumentCloudService;
use flowy_error::{FlowyError, FlowyResult};
use flowy_folder::manager::FolderManager;
use flowy_storage_pub::storage::StorageService;
use flowy_user::services::authenticate_user::AuthenticateUser;
use flowy_user_pub::entities::{AuthType, WorkspaceType};
use lib_infra::async_trait::async_trait;
use std::sync::{Arc, Weak};
use uuid::Uuid;

pub struct DocumentDepsResolver();
impl DocumentDepsResolver {
  pub fn resolve(
    authenticate_user: Weak<AuthenticateUser>,
    collab_builder: Weak<AppFlowyCollabBuilder>,
    folder_manager: Weak<FolderManager>,
    server_provider: Arc<ServerProvider>,
    storage_service: Weak<dyn StorageService>,
  ) -> Arc<DocumentManager> {
    let user_service: Arc<dyn DocumentUserService> =
      Arc::new(DocumentUserImpl(authenticate_user.clone()));
    let snapshot_service = Arc::new(DocumentSnapshotImpl(authenticate_user.clone()));
    let snapshot_access_service = Arc::new(DocumentSnapshotAccessImpl {
      authenticate_user,
      folder_manager,
      server_provider: server_provider.clone(),
    });
    let cloud_service: Arc<dyn DocumentCloudService> = server_provider.clone();
    Arc::new(DocumentManager::new(
      user_service.clone(),
      collab_builder,
      cloud_service,
      storage_service,
      snapshot_service,
      snapshot_access_service,
    ))
  }
}

struct DocumentSnapshotAccessImpl {
  authenticate_user: Weak<AuthenticateUser>,
  folder_manager: Weak<FolderManager>,
  server_provider: Arc<ServerProvider>,
}

impl DocumentSnapshotAccessImpl {
  fn deny_document_access() -> FlowyError {
    FlowyError::record_not_found()
  }
}

#[async_trait]
impl DocumentSnapshotAccessService for DocumentSnapshotAccessImpl {
  async fn authorize_snapshot_read(&self, document_id: &Uuid) -> FlowyResult<Uuid> {
    let authenticate_user = self
      .authenticate_user
      .upgrade()
      .ok_or_else(|| FlowyError::internal().with_context("UserSession is unavailable"))?;
    let workspace = authenticate_user.get_active_user_workspace()?;
    let workspace_id = Uuid::parse_str(&workspace.id)?;
    if authenticate_user.workspace_id()? != workspace_id {
      return Err(Self::deny_document_access());
    }

    let expected_auth_type = AuthType::from(workspace.workspace_type);
    if self.server_provider.get_auth_type() != expected_auth_type {
      return Err(Self::deny_document_access());
    }

    match workspace.workspace_type {
      WorkspaceType::Local => {
        // Local workspaces have no backend ACL. Require the active folder root
        // to match the current workspace and the target to be a visible document.
        let folder_manager = self
          .folder_manager
          .upgrade()
          .ok_or_else(FlowyError::ref_drop)?;
        folder_manager
          .ensure_local_document_snapshot_access(
            &workspace_id,
            &document_id.to_string(),
          )
          .await?;
      },
      WorkspaceType::Server => {
        // Membership must still be valid on the server for this request.
        let current_workspace = self
          .server_provider
          .get_server()?
          .user_service()
          .open_workspace(&workspace_id)
          .await?;
        if Uuid::parse_str(&current_workspace.id)? != workspace_id
          || current_workspace.workspace_type != WorkspaceType::Server
          || current_workspace.role.is_none()
        {
          return Err(Self::deny_document_access());
        }

        // This performs an authenticated, target-scoped backend collab read
        // on every gate; the backend is the ACL source. Guest/direct/nested
        // share semantics must be supported by that endpoint. Local folder
        // caches, shared-root lists, and parent ancestry are not inputs here.
        drop(
          self
            .server_provider
            .get_document_doc_state(document_id, &workspace_id)
            .await?,
        );
      },
    }

    if authenticate_user.workspace_id()? != workspace_id {
      return Err(Self::deny_document_access());
    }
    Ok(workspace_id)
  }

  async fn authorize_snapshot_restore(&self, document_id: &Uuid) -> FlowyResult<Uuid> {
    let authenticate_user = self
      .authenticate_user
      .upgrade()
      .ok_or_else(|| FlowyError::internal().with_context("UserSession is unavailable"))?;
    let workspace = authenticate_user.get_active_user_workspace()?;
    let workspace_id = Uuid::parse_str(&workspace.id)?;
    if authenticate_user.workspace_id()? != workspace_id {
      return Err(Self::deny_document_access());
    }

    let expected_auth_type = AuthType::from(workspace.workspace_type);
    if self.server_provider.get_auth_type() != expected_auth_type {
      return Err(Self::deny_document_access());
    }

    match workspace.workspace_type {
      WorkspaceType::Local => {
        let folder_manager = self
          .folder_manager
          .upgrade()
          .ok_or_else(FlowyError::ref_drop)?;
        folder_manager
          .ensure_local_document_snapshot_restore_access(
            &workspace_id,
            &document_id.to_string(),
          )
          .await?;
      },
      WorkspaceType::Server => {
        // A successful document read is not proof of write permission. Keep
        // restore disabled until the server offers a fresh write-ACL and
        // revision/CAS contract for this document.
        return Err(FlowyError::not_support()
          .with_context("Snapshot restore requires a server write authorization contract"));
      },
    }

    if authenticate_user.workspace_id()? != workspace_id {
      return Err(Self::deny_document_access());
    }
    Ok(workspace_id)
  }
}

struct DocumentSnapshotImpl(Weak<AuthenticateUser>);

impl DocumentSnapshotImpl {
  pub fn get_authenticate_user(&self) -> FlowyResult<Arc<AuthenticateUser>> {
    self
      .0
      .upgrade()
      .ok_or(FlowyError::internal().with_context("Unexpected error: UserSession is None"))
  }
}

impl DocumentSnapshotService for DocumentSnapshotImpl {
  fn get_document_snapshot_metas(
    &self,
    workspace_id: &str,
    document_id: &str,
    limit: usize,
  ) -> FlowyResult<Vec<DocumentSnapshotMeta>> {
    let authenticate_user = self.get_authenticate_user()?;
    let uid = authenticate_user.user_id()?;
    let mut db = authenticate_user.get_sqlite_connection(uid)?;
    CollabSnapshotSql::get_all_snapshots(workspace_id, document_id, limit, &mut db).map(|rows| {
      rows
        .into_iter()
        .map(|row| DocumentSnapshotMeta {
          snapshot_id: row.id,
          object_id: row.object_id,
          created_at: row.timestamp,
        })
        .collect()
    })
  }

  fn get_document_snapshot(
    &self,
    workspace_id: &str,
    document_id: &str,
    snapshot_id: &str,
  ) -> FlowyResult<DocumentSnapshotData> {
    let authenticate_user = self.get_authenticate_user()?;
    let uid = authenticate_user.user_id()?;
    let mut db = authenticate_user.get_sqlite_connection(uid)?;
    CollabSnapshotSql::get_snapshot(workspace_id, document_id, snapshot_id, &mut db)
      .map(|row| DocumentSnapshotData {
        object_id: row.object_id,
        encoded_v1: row.data,
      })
      .ok_or(
        FlowyError::record_not_found().with_context(format!("Snapshot {} not found", snapshot_id)),
      )
  }

  fn get_document_snapshot_size(
    &self,
    workspace_id: &str,
    document_id: &str,
    snapshot_id: &str,
  ) -> FlowyResult<usize> {
    let authenticate_user = self.get_authenticate_user()?;
    let uid = authenticate_user.user_id()?;
    let mut db = authenticate_user.get_sqlite_connection(uid)?;
    CollabSnapshotSql::get_snapshot_size(workspace_id, document_id, snapshot_id, &mut db)?
      .ok_or_else(|| {
        FlowyError::record_not_found()
          .with_context(format!("Snapshot {} not found", snapshot_id))
      })
  }

  fn create_document_snapshot(
    &self,
    workspace_id: &str,
    document_id: &str,
    encoded_v1: Vec<u8>,
    preserve_snapshot_id: Option<&str>,
  ) -> FlowyResult<()> {
    let authenticate_user = self.get_authenticate_user()?;
    let uid = authenticate_user.user_id()?;
    let mut db = authenticate_user.get_sqlite_connection(uid)?;
    let row = CollabSnapshotRow::new(
      Some(workspace_id.to_string()),
      document_id.to_string(),
      CollabType::Document.to_string(),
      encoded_v1,
    );
    match preserve_snapshot_id {
      Some(snapshot_id) => CollabSnapshotSql::create_preserving(row, snapshot_id, &mut db),
      None => CollabSnapshotSql::create(row, &mut db),
    }
  }
}

struct DocumentUserImpl(Weak<AuthenticateUser>);
impl DocumentUserService for DocumentUserImpl {
  fn user_id(&self) -> Result<i64, FlowyError> {
    self
      .0
      .upgrade()
      .ok_or(FlowyError::internal().with_context("Unexpected error: UserSession is None"))?
      .user_id()
  }

  fn device_id(&self) -> Result<String, FlowyError> {
    self
      .0
      .upgrade()
      .ok_or(FlowyError::internal().with_context("Unexpected error: UserSession is None"))?
      .device_id()
  }

  fn workspace_id(&self) -> Result<Uuid, FlowyError> {
    self
      .0
      .upgrade()
      .ok_or(FlowyError::internal().with_context("Unexpected error: UserSession is None"))?
      .workspace_id()
  }

  fn collab_db(&self, uid: i64) -> Result<Weak<CollabKVDB>, FlowyError> {
    self
      .0
      .upgrade()
      .ok_or(FlowyError::internal().with_context("Unexpected error: UserSession is None"))?
      .get_collab_db(uid)
  }
}
