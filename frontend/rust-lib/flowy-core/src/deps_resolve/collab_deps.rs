use collab_entity::CollabType;
use collab_integrate::collab_builder::WorkspaceCollabIntegrate;
use collab_integrate::{CollabSnapshot, PersistenceError, SnapshotPersistence};
use diesel::dsl::{count_star, sql as raw_sql};
use diesel::sql_types::BigInt;
use diesel::SqliteConnection;
use flowy_error::FlowyError;
use flowy_sqlite::{
  prelude::*,
  schema::{collab_snapshot, collab_snapshot::dsl},
};
use flowy_user::services::authenticate_user::AuthenticateUser;
use lib_infra::util::timestamp;
use std::sync::{Arc, Weak};
use tracing::debug;
use uuid::Uuid;

const MAX_SNAPSHOTS_PER_OBJECT: i64 = 5;

pub struct SnapshotDBImpl(pub Weak<AuthenticateUser>);

impl SnapshotPersistence for SnapshotDBImpl {
  fn create_snapshot(
    &self,
    uid: i64,
    object_id: &str,
    collab_type: &CollabType,
    encoded_v1: Vec<u8>,
  ) -> Result<(), PersistenceError> {
    let collab_type = *collab_type;
    let object_id = object_id.to_string();
    // Capture before the DB worker is scheduled so a later workspace switch
    // cannot relabel this queued write. The persistence callback itself does
    // not yet provide its originating workspace; see the P10 access contract.
    let workspace_id = match self
      .0
      .upgrade()
      .and_then(|authenticate_user| authenticate_user.workspace_id().ok())
    {
      Some(workspace_id) => workspace_id.to_string(),
      None => return Ok(()),
    };
    let weak_user = self.0.clone();
    tokio::task::spawn_blocking(move || {
      if let Some(mut conn) = weak_user
        .upgrade()
        .and_then(|authenticate_user| authenticate_user.get_sqlite_connection(uid).ok())
      {
        // Save the snapshot data to disk
        let result = CollabSnapshotSql::create(
          CollabSnapshotRow::new(
            workspace_id,
            object_id.clone(),
            collab_type.to_string(),
            encoded_v1,
          ),
          &mut conn,
        )
        .map_err(|e| PersistenceError::Internal(e.into()));
        if let Err(e) = result {
          tracing::warn!("create snapshot error: {:?}", e);
        }
      }
      Ok::<(), PersistenceError>(())
    });
    Ok(())
  }
}

#[derive(PartialEq, Clone, Debug, Queryable, Identifiable, Insertable)]
#[diesel(table_name = collab_snapshot)]
pub(crate) struct CollabSnapshotRow {
  pub(crate) id: String,
  pub(crate) workspace_id: Option<String>,
  pub(crate) object_id: String,
  title: String,
  desc: String,
  collab_type: String,
  pub(crate) timestamp: i64,
  pub(crate) data: Vec<u8>,
}

impl CollabSnapshotRow {
  pub fn new(
    workspace_id: String,
    object_id: String,
    collab_type: String,
    data: Vec<u8>,
  ) -> Self {
    Self {
      id: uuid::Uuid::new_v4().to_string(),
      workspace_id: Some(workspace_id),
      object_id,
      title: "".to_string(),
      desc: "".to_string(),
      collab_type,
      timestamp: timestamp(),
      data,
    }
  }
}

impl From<CollabSnapshotRow> for CollabSnapshot {
  fn from(table: CollabSnapshotRow) -> Self {
    Self {
      data: table.data,
      created_at: table.timestamp,
    }
  }
}

pub struct CollabSnapshotMeta {
  pub id: String,
  pub object_id: String,
  pub timestamp: i64,
}

pub(crate) struct CollabSnapshotSql;
impl CollabSnapshotSql {
  pub(crate) fn create(
    row: CollabSnapshotRow,
    conn: &mut SqliteConnection,
  ) -> Result<(), FlowyError> {
    Self::create_with_preserved_snapshot(row, None, conn)
  }

  pub(crate) fn create_preserving(
    row: CollabSnapshotRow,
    preserve_snapshot_id: &str,
    conn: &mut SqliteConnection,
  ) -> Result<(), FlowyError> {
    Self::create_with_preserved_snapshot(row, Some(preserve_snapshot_id), conn)
  }

  fn create_with_preserved_snapshot(
    row: CollabSnapshotRow,
    preserve_snapshot_id: Option<&str>,
    conn: &mut SqliteConnection,
  ) -> Result<(), FlowyError> {
    let preserve_snapshot_id = preserve_snapshot_id.map(str::to_string);
    conn.immediate_transaction::<_, Error, _>(|conn| {
      // Insert the new snapshot
      insert_into(dsl::collab_snapshot)
        .values((
          dsl::id.eq(row.id),
          dsl::workspace_id.eq(&row.workspace_id),
          dsl::object_id.eq(&row.object_id),
          dsl::title.eq(row.title),
          dsl::desc.eq(row.desc),
          dsl::collab_type.eq(row.collab_type),
          dsl::data.eq(row.data),
          dsl::timestamp.eq(row.timestamp),
        ))
        .execute(conn)?;

      // Count the total number of snapshots for the specific object_id
      let total_snapshots: i64 = dsl::collab_snapshot
        .filter(dsl::workspace_id.eq(&row.workspace_id))
        .filter(dsl::object_id.eq(&row.object_id))
        .select(count_star())
        .first(conn)?;

      // Enforce the existing retention limit. A restore backup may protect
      // the selected snapshot so a failed restore never evicts its source.
      if total_snapshots > MAX_SNAPSHOTS_PER_OBJECT {
        let mut query = dsl::collab_snapshot
          .filter(dsl::workspace_id.eq(&row.workspace_id))
          .filter(dsl::object_id.eq(&row.object_id))
          .into_boxed();
        if let Some(preserve_snapshot_id) = preserve_snapshot_id.as_ref() {
          query = query.filter(dsl::id.ne(preserve_snapshot_id));
        }
        let ids_to_delete: Vec<String> = query
          .order(dsl::timestamp.asc())
          .select(dsl::id)
          .limit(total_snapshots - MAX_SNAPSHOTS_PER_OBJECT)
          .load(conn)?;

        debug!(
          "Delete {} snapshots for object_id: {}",
          ids_to_delete.len(),
          row.object_id
        );
        for id in ids_to_delete {
          delete(dsl::collab_snapshot.filter(dsl::id.eq(id))).execute(conn)?;
        }
      }

      Ok(())
    })?;
    Ok(())
  }

  pub(crate) fn get_all_snapshots(
    workspace_id: &str,
    object_id: &str,
    limit: usize,
    conn: &mut SqliteConnection,
  ) -> Result<Vec<CollabSnapshotMeta>, FlowyError> {
    let results = collab_snapshot::table
      .filter(collab_snapshot::workspace_id.eq(workspace_id))
      .filter(collab_snapshot::object_id.eq(object_id))
      .order((dsl::timestamp.desc(), dsl::id.desc()))
      .limit(limit.min(MAX_SNAPSHOTS_PER_OBJECT as usize) as i64)
      .select((
        collab_snapshot::id,
        collab_snapshot::object_id,
        collab_snapshot::timestamp,
      ))
      .load::<(String, String, i64)>(conn)?;

    // Map the results to CollabSnapshotMeta
    let snapshots: Vec<CollabSnapshotMeta> = results
      .into_iter()
      .map(|(id, object_id, timestamp)| CollabSnapshotMeta {
        id,
        object_id,
        timestamp,
      })
      .collect();

    Ok(snapshots)
  }

  pub(crate) fn get_snapshot(
    workspace_id: &str,
    document_id: &str,
    snapshot_id: &str,
    conn: &mut SqliteConnection,
  ) -> Option<CollabSnapshotRow> {
    let sql = dsl::collab_snapshot
      .filter(dsl::id.eq(snapshot_id))
      .filter(dsl::workspace_id.eq(workspace_id))
      .filter(dsl::object_id.eq(document_id))
      .into_boxed();

    sql
      .order(dsl::timestamp.desc())
      .first::<CollabSnapshotRow>(conn)
      .ok()
  }

  pub(crate) fn get_snapshot_size(
    workspace_id: &str,
    document_id: &str,
    snapshot_id: &str,
    conn: &mut SqliteConnection,
  ) -> Result<Option<usize>, FlowyError> {
    let result = collab_snapshot::table
      .filter(collab_snapshot::id.eq(snapshot_id))
      .filter(collab_snapshot::workspace_id.eq(workspace_id))
      .filter(collab_snapshot::object_id.eq(document_id))
      .select(raw_sql::<BigInt>("length(data)"))
      .first::<i64>(conn);

    match result {
      Ok(size) => Ok(Some(size.max(0) as usize)),
      Err(diesel::result::Error::NotFound) => Ok(None),
      Err(error) => Err(error.into()),
    }
  }

  #[allow(dead_code)]
  pub(crate) fn delete(
    object_id: &str,
    snapshot_ids: Option<Vec<String>>,
    conn: &mut SqliteConnection,
  ) -> Result<(), FlowyError> {
    let mut sql = diesel::delete(dsl::collab_snapshot).into_boxed();
    sql = sql.filter(dsl::object_id.eq(object_id));

    if let Some(snapshot_ids) = snapshot_ids {
      tracing::trace!(
        "[{}] Delete snapshot: {}:{:?}",
        std::any::type_name::<Self>(),
        object_id,
        snapshot_ids
      );
      sql = sql.filter(dsl::id.eq_any(snapshot_ids));
    }

    let affected_row = sql.execute(conn)?;
    tracing::trace!(
      "[{}] Delete {} rows",
      std::any::type_name::<Self>(),
      affected_row
    );
    Ok(())
  }
}

pub(crate) struct WorkspaceCollabIntegrateImpl(pub Weak<AuthenticateUser>);

impl WorkspaceCollabIntegrateImpl {
  fn upgrade_user(&self) -> Result<Arc<AuthenticateUser>, FlowyError> {
    let user = self
      .0
      .upgrade()
      .ok_or(FlowyError::internal().with_context("Unexpected error: UserSession is None"))?;
    Ok(user)
  }
}

impl WorkspaceCollabIntegrate for WorkspaceCollabIntegrateImpl {
  fn workspace_id(&self) -> Result<Uuid, FlowyError> {
    let workspace_id = self.upgrade_user()?.workspace_id()?;
    Ok(workspace_id)
  }

  fn device_id(&self) -> Result<String, FlowyError> {
    Ok(self.upgrade_user()?.user_config.device_id.clone())
  }
}
