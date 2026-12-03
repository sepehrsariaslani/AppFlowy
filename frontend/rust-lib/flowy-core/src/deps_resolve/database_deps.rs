use collab_integrate::collab_builder::AppFlowyCollabBuilder;
use collab_integrate::CollabKVDB;
use flowy_ai::ai_manager::AIManager;
use flowy_database2::{DatabaseManager, DatabaseUser};
use flowy_database2::automation::LocalAutomationScope;
use crate::server_layer::ServerProvider;
use flowy_folder::manager::FolderManager;
use flowy_user_pub::entities::{AuthType, WorkspaceType};
use std::path::PathBuf;
use flowy_database_pub::cloud::{
  DatabaseAIService, DatabaseCloudService, SummaryRowContent, TranslateRowContent,
  TranslateRowResponse,
};
use flowy_error::FlowyError;
use flowy_user::services::authenticate_user::AuthenticateUser;
use lib_infra::async_trait::async_trait;
use lib_infra::priority_task::TaskDispatcher;
use std::sync::{Arc, Weak};
use tokio::sync::RwLock;
use uuid::Uuid;

pub struct DatabaseDepsResolver();

impl DatabaseDepsResolver {
  pub async fn resolve(
    authenticate_user: Weak<AuthenticateUser>,
    task_scheduler: Arc<RwLock<TaskDispatcher>>,
    collab_builder: Weak<AppFlowyCollabBuilder>,
    cloud_service: Arc<dyn DatabaseCloudService>,
    ai_service: Arc<dyn DatabaseAIService>,
    ai_manager: Arc<AIManager>,
    folder_manager: Weak<FolderManager>,
    server_provider: Weak<ServerProvider>,
    storage_root: PathBuf,
  ) -> Arc<DatabaseManager> {
    let user = Arc::new(DatabaseUserImpl { authenticate_user, folder_manager, server_provider, storage_root });
    Arc::new(DatabaseManager::new(
      user,
      task_scheduler,
      collab_builder,
      cloud_service,
      Arc::new(DatabaseAIServiceMiddleware {
        ai_manager,
        ai_service,
      }),
    ))
  }
}

struct DatabaseAIServiceMiddleware {
  ai_manager: Arc<AIManager>,
  ai_service: Arc<dyn DatabaseAIService>,
}
#[async_trait]
impl DatabaseAIService for DatabaseAIServiceMiddleware {
  async fn summary_database_row(
    &self,
    workspace_id: &Uuid,
    object_id: &Uuid,
    summary_row: SummaryRowContent,
  ) -> Result<String, FlowyError> {
    if self
      .ai_manager
      .local_ai
      .is_enabled_on_workspace(&workspace_id.to_string())
    {
      let model = self
        .ai_manager
        .get_active_model(&object_id.to_string())
        .await;
      self
        .ai_manager
        .local_ai
        .summarize_database_row(&model.name, summary_row)
        .await
    } else {
      self
        .ai_service
        .summary_database_row(workspace_id, object_id, summary_row)
        .await
    }
  }

  async fn translate_database_row(
    &self,
    workspace_id: &Uuid,
    translate_row: TranslateRowContent,
    language: &str,
  ) -> Result<TranslateRowResponse, FlowyError> {
    if self
      .ai_manager
      .local_ai
      .is_enabled_on_workspace(&workspace_id.to_string())
    {
      let model = self
        .ai_manager
        .get_active_model(&workspace_id.to_string())
        .await;
      self
        .ai_manager
        .local_ai
        .translate_database_row(&model.name, translate_row, language)
        .await
    } else {
      self
        .ai_service
        .translate_database_row(workspace_id, translate_row, language)
        .await
    }
  }
}

struct DatabaseUserImpl {
  authenticate_user: Weak<AuthenticateUser>,
  folder_manager: Weak<FolderManager>,
  server_provider: Weak<ServerProvider>,
  storage_root: PathBuf,
}
impl DatabaseUserImpl {
  fn upgrade_user(&self) -> Result<Arc<AuthenticateUser>, FlowyError> {
    let user = self
      .authenticate_user
      .upgrade()
      .ok_or(FlowyError::internal().with_context("Unexpected error: UserSession is None"))?;
    Ok(user)
  }
}

#[async_trait]
impl DatabaseUser for DatabaseUserImpl {
  fn user_id(&self) -> Result<i64, FlowyError> {
    self.upgrade_user()?.user_id()
  }

  fn collab_db(&self, uid: i64) -> Result<Weak<CollabKVDB>, FlowyError> {
    self.upgrade_user()?.get_collab_db(uid)
  }

  fn workspace_id(&self) -> Result<Uuid, FlowyError> {
    self.upgrade_user()?.workspace_id()
  }

  fn workspace_database_object_id(&self) -> Result<Uuid, FlowyError> {
    self.upgrade_user()?.workspace_database_object_id()
  }

  async fn authorize_local_automation(&self, scope: &LocalAutomationScope) -> Result<PathBuf, FlowyError> {
    let user = self.upgrade_user()?;
    let provider = self.server_provider.upgrade().ok_or_else(FlowyError::ref_drop)?;
    let workspace = user.get_active_user_workspace()?;
    let workspace_id = user.workspace_id()?;
    if !scope.valid() || workspace.workspace_type != WorkspaceType::Local
      || provider.get_auth_type() != AuthType::Local
      || workspace.id != scope.workspace_id || workspace_id.to_string() != scope.workspace_id
      || user.user_id()?.to_string() != scope.owner_id {
      return Err(FlowyError::not_support().with_context("Local automation authorization denied"));
    }
    let folder = self.folder_manager.upgrade().ok_or_else(FlowyError::ref_drop)?;
    folder.ensure_local_database_automation_access(&workspace_id, &scope.view_id).await?;
    if user.workspace_id()? != workspace_id || user.user_id()?.to_string() != scope.owner_id
      || user.workspace_type()? != WorkspaceType::Local || provider.get_auth_type() != AuthType::Local {
      return Err(FlowyError::not_support().with_context("Local automation authorization denied"));
    }
    Ok(self.storage_root.clone())
  }
}
