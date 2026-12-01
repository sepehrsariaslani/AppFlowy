use crate::deps_resolve::CollabSnapshotSql;
use crate::server_layer::ServerProvider;
use collab_integrate::collab_builder::AppFlowyCollabBuilder;
use collab_integrate::CollabKVDB;
use flowy_document::entities::{DocumentSnapshotData, DocumentSnapshotMeta};
use flowy_document::manager::{
  DocumentManager, DocumentSnapshotAccessService, DocumentSnapshotService, DocumentUserService,
};
use flowy_document_pub::cloud::DocumentCloudService;
use flowy_error::{ErrorCode, FlowyError, FlowyResult};
use flowy_folder::entities::ViewLayoutPB;
use flowy_folder::manager::FolderManager;
use flowy_folder::ViewLayout;
use flowy_storage_pub::storage::StorageService;
use flowy_user::services::authenticate_user::AuthenticateUser;
use flowy_user_pub::entities::{AuthType, Role, WorkspaceType};
use lib_infra::async_trait::async_trait;
use std::collections::HashSet;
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
    FlowyError::new(
      ErrorCode::RecordNotFound,
      "Document is not available in the active workspace",
    )
  }

  async fn get_current_shared_view_ids(
    &self,
    folder_manager: &FolderManager,
    workspace_id: &Uuid,
  ) -> FlowyResult<HashSet<String>> {
    // This call is intentionally made directly for each authorization check.
    // FolderManager::get_shared_pages returns cached rows and refreshes them in
    // the background, which is not sufficient for a revocation-sensitive read.
    let current_shared_view_ids = folder_manager
      .cloud_service()?
      .get_shared_views(workspace_id)
      .await?
      .shared_views
      .into_iter()
      .map(|shared_view| shared_view.view_id.to_string())
      .collect::<HashSet<_>>();

    Ok(current_shared_view_ids)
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

    let role: Option<Role> = match workspace.workspace_type {
      WorkspaceType::Local => workspace.role,
      WorkspaceType::Server => {
        // The current workspace list is only a local cache. Re-open the active
        // workspace with the configured server so a removed member cannot
        // continue reading snapshots kept in this account's SQLite database.
        let current_workspace = self
          .server_provider
          .get_server()?
          .user_service()
          .open_workspace(&workspace_id)
          .await?;
        if Uuid::parse_str(&current_workspace.id)? != workspace_id {
          return Err(Self::deny_document_access());
        }
        if current_workspace.workspace_type != WorkspaceType::Server {
          return Err(Self::deny_document_access());
        }
        // Ask the current backend ACL for this exact collab. The response is
        // intentionally discarded; snapshot bytes still come from the local,
        // document-and-snapshot-scoped SQLite query below.
        self
          .server_provider
          .get_document_doc_state(document_id, &workspace_id)
          .await?;
        Some(
          current_workspace
            .role
            .ok_or_else(Self::deny_document_access)?,
        )
      },
    };

    let folder_manager = self
      .folder_manager
      .upgrade()
      .ok_or_else(FlowyError::ref_drop)?;
    let document_id_string = document_id.to_string();
    match workspace.workspace_type {
      WorkspaceType::Local => {
        // Local workspaces have no backend ACL. Use the existing local view
        // gate for the target document only; parent checks below are structural.
        let view = folder_manager
          .get_view_pb(&document_id_string)
          .await?;
        if view.id != document_id_string || view.layout != ViewLayoutPB::Document {
          return Err(Self::deny_document_access());
        }
      },
      WorkspaceType::Server => {
        // Cloud access has already been checked by the current collab ACL.
        // Read only the target's local layout; ancestors are inspected through
        // a boolean workspace-membership check, without per-ancestor view ACLs.
        let view = folder_manager
          .get_view(&document_id_string)
          .await
          .map_err(|_| Self::deny_document_access())?;
        if view.id != document_id_string || view.layout != ViewLayout::Document {
          return Err(Self::deny_document_access());
        }
      },
    }

    let shared_view_ids = if role == Some(Role::Guest) {
      if workspace.workspace_type != WorkspaceType::Server {
        return Err(Self::deny_document_access());
      }
      Some(
        self
          .get_current_shared_view_ids(&folder_manager, &workspace_id)
          .await?,
      )
    } else {
      None
    };
    if !folder_manager
      .is_view_in_workspace(
        &document_id_string,
        &workspace_id,
        shared_view_ids.as_ref(),
      )
      .await?
    {
      return Err(Self::deny_document_access());
    }

    // Reject a workspace switch that happened while the service checks were
    // in flight. DocumentManager also compares this ID before and after each
    // snapshot query/decode.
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
    document_id: &str,
    limit: usize,
  ) -> FlowyResult<Vec<DocumentSnapshotMeta>> {
    let authenticate_user = self.get_authenticate_user()?;
    let uid = authenticate_user.user_id()?;
    let mut db = authenticate_user.get_sqlite_connection(uid)?;
    CollabSnapshotSql::get_all_snapshots(document_id, limit, &mut db).map(|rows| {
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
    document_id: &str,
    snapshot_id: &str,
  ) -> FlowyResult<DocumentSnapshotData> {
    let authenticate_user = self.get_authenticate_user()?;
    let uid = authenticate_user.user_id()?;
    let mut db = authenticate_user.get_sqlite_connection(uid)?;
    CollabSnapshotSql::get_snapshot(document_id, snapshot_id, &mut db)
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
    document_id: &str,
    snapshot_id: &str,
  ) -> FlowyResult<usize> {
    let authenticate_user = self.get_authenticate_user()?;
    let uid = authenticate_user.user_id()?;
    let mut db = authenticate_user.get_sqlite_connection(uid)?;
    CollabSnapshotSql::get_snapshot_size(document_id, snapshot_id, &mut db)?
      .ok_or_else(|| {
        FlowyError::record_not_found()
          .with_context(format!("Snapshot {} not found", snapshot_id))
      })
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
