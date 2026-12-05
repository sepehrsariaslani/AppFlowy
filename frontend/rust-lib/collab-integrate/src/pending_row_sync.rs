//! Durable markers for locally changed cloud database rows.
//!
//! A marker is written in the same RocksDB transaction as the corresponding
//! CRDT update. A future replay worker must retain it until an acknowledgement
//! proves that the exact generation was accepted; this module never clears it.

use std::sync::Weak;
use std::sync::atomic::{AtomicBool, Ordering};

use collab::core::collab_plugin::{CollabPlugin, CollabPluginType};
use collab::core::origin::{CollabClient, CollabOrigin};
use collab::preclude::{Collab, TransactionMut};
use collab_plugins::local_storage::kv::doc::CollabKVAction;
use collab_plugins::local_storage::kv::{KVEntry, KVStore, KVTransactionDB, PersistenceError};
use collab_plugins::local_storage::rocksdb::rocksdb_plugin::RocksdbDiskPlugin;
use tracing::error;
use uuid::Uuid;

use crate::CollabKVDB;

// Dedicated prefix outside the collab library's existing 1/2/3 key spaces.
const PREFIX: &[u8] = b"\xf1appflowy.pending-row.v1\0";

fn scope_prefix(uid: i64, workspace: Uuid) -> Vec<u8> {
  let mut key = Vec::with_capacity(PREFIX.len() + 24);
  key.extend_from_slice(PREFIX);
  key.extend_from_slice(&uid.to_be_bytes());
  key.extend_from_slice(workspace.as_bytes());
  key
}

fn row_key(uid: i64, workspace: Uuid, row: Uuid) -> Vec<u8> {
  let mut key = scope_prefix(uid, workspace);
  key.extend_from_slice(row.as_bytes());
  key
}

fn prefix_end(prefix: &[u8]) -> Vec<u8> {
  let mut end = prefix.to_vec();
  while let Some(last) = end.pop() {
    if last != u8::MAX {
      end.push(last + 1);
      return end;
    }
  }
  unreachable!("pending-row prefix contains a non-maximum byte")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PendingRowChange {
  pub row_id: Uuid,
  /// New random generation for each committed local update.
  pub generation: Uuid,
}

/// Return at most `limit` pending rows belonging to one user and workspace.
/// `has_more` reports additional rows observed in this snapshot. The current
/// RocksDB iterator suppresses iteration errors, so `false` cannot establish
/// that every marker was read and must not be used to acknowledge completion.
pub fn list_pending_rows(
  db: &CollabKVDB,
  uid: i64,
  workspace: Uuid,
  limit: usize,
) -> Result<(Vec<PendingRowChange>, bool), PersistenceError> {
  if !(1..=4096).contains(&limit) {
    return Err(PersistenceError::InvalidData(
      "invalid pending-row limit".into(),
    ));
  }
  let prefix = scope_prefix(uid, workspace);
  let end = prefix_end(&prefix);
  let txn = db.read_txn();
  let mut rows = Vec::new();
  let mut has_more = false;
  for entry in txn.range(prefix.as_slice()..end.as_slice())? {
    if rows.len() == limit {
      has_more = true;
      break;
    }
    let key = entry.key();
    if !key.starts_with(&prefix) || key.len() != prefix.len() + 16 {
      return Err(PersistenceError::InvalidData(
        "invalid pending-row key".into(),
      ));
    }
    let row_id = Uuid::from_slice(&key[prefix.len()..])
      .map_err(|_| PersistenceError::InvalidData("invalid pending-row id".into()))?;
    let generation = Uuid::from_slice(entry.value())
      .map_err(|_| PersistenceError::InvalidData("invalid pending-row generation".into()))?;
    rows.push(PendingRowChange { row_id, generation });
  }
  Ok((rows, has_more))
}

/// Wraps the existing disk plugin while atomically recording local row updates.
pub(crate) struct PendingRowPersistencePlugin {
  disk: RocksdbDiskPlugin,
  db: Weak<CollabKVDB>,
  uid: i64,
  workspace: Uuid,
  row: Uuid,
  local_origin: CollabOrigin,
  initialized: AtomicBool,
}

impl PendingRowPersistencePlugin {
  pub(crate) fn new(
    disk: RocksdbDiskPlugin,
    db: Weak<CollabKVDB>,
    uid: i64,
    workspace: Uuid,
    row: Uuid,
    device_id: String,
  ) -> Self {
    Self {
      disk,
      db,
      uid,
      workspace,
      row,
      local_origin: CollabOrigin::Client(CollabClient::new(uid, device_id)),
      initialized: AtomicBool::new(false),
    }
  }
}

impl CollabPlugin for PendingRowPersistencePlugin {
  fn did_init(&self, collab: &Collab, object_id: &str) {
    self.disk.did_init(collab, object_id);
    self.initialized.store(true, Ordering::SeqCst);
  }

  fn receive_update(&self, object_id: &str, txn: &TransactionMut, update: &[u8]) {
    if !self.initialized.load(Ordering::SeqCst) {
      return;
    }
    if CollabOrigin::from(txn) != self.local_origin {
      self.disk.receive_update(object_id, txn, update);
      return;
    }
    let Some(db) = self.db.upgrade() else {
      error!("Pending row persistence failed: database is closed");
      return;
    };
    let result = db.with_write_txn(|store| {
      store.push_update(self.uid, &self.workspace.to_string(), object_id, update)?;
      store.insert(
        row_key(self.uid, self.workspace, self.row),
        Uuid::new_v4().as_bytes(),
      )?;
      Ok(())
    });
    if let Err(err) = result {
      // The collab plugin API cannot return this error to the edit caller.
      error!("Pending row persistence failed for {}: {}", self.row, err);
    }
  }

  fn plugin_type(&self) -> CollabPluginType {
    self.disk.plugin_type()
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::collab_builder::CollabPersistenceImpl;
  use collab::core::collab::DataSource;
  use collab::preclude::{CollabBuilder, Map, MapPrelim, Transact};
  use collab_entity::CollabType;
  use collab_entity::define::{DATABASE_ROW_DATA, DATABASE_ROW_ID};
  use collab_plugins::local_storage::CollabPersistenceConfig;
  use std::sync::Arc;

  fn test_db() -> (std::path::PathBuf, Arc<CollabKVDB>) {
    let path = std::env::temp_dir().join(format!("appflowy-pending-row-test-{}", Uuid::new_v4()));
    std::fs::create_dir(&path).unwrap();
    let db = Arc::new(CollabKVDB::open(&path).unwrap());
    (path, db)
  }

  fn test_collab(db: &Arc<CollabKVDB>, uid: i64, workspace: Uuid, row: Uuid) -> Collab {
    let mut collab = CollabBuilder::new(uid, &row.to_string(), DataSource::DocStateV1(vec![]))
      .with_device_id("test-device")
      .build()
      .unwrap();
    let data = collab.insert(DATABASE_ROW_DATA, MapPrelim::default());
    data.insert(
      &mut collab.context.transact_mut(),
      DATABASE_ROW_ID,
      row.to_string(),
    );
    let disk = RocksdbDiskPlugin::new_with_config(
      uid,
      workspace.to_string(),
      row.to_string(),
      CollabType::DatabaseRow,
      Arc::downgrade(db),
      CollabPersistenceConfig::default(),
    );
    collab.add_plugin(Box::new(PendingRowPersistencePlugin::new(
      disk,
      Arc::downgrade(db),
      uid,
      workspace,
      row,
      "test-device".to_owned(),
    )));
    collab.initialize();
    collab
  }

  #[test]
  fn local_update_and_generation_survive_reopen_and_remote_update_does_not_mark() {
    let (path, db) = test_db();
    let workspace = Uuid::new_v4();
    let other_workspace = Uuid::new_v4();
    let row = Uuid::new_v4();
    let mut collab = test_collab(&db, 42, workspace, row);

    // A transaction without the local origin represents a remote update.
    {
      let mut txn = collab.context.doc().transact_mut();
      collab.data.insert(&mut txn, "remote", "server-value");
    }
    assert!(
      list_pending_rows(&db, 42, workspace, 10)
        .unwrap()
        .0
        .is_empty()
    );
    collab.insert("local", "first-value");
    let (first, more) = list_pending_rows(&db, 42, workspace, 10).unwrap();
    assert!(!more);
    assert_eq!(first.len(), 1);
    assert_eq!(first[0].row_id, row);
    assert!(
      list_pending_rows(&db, 43, workspace, 10)
        .unwrap()
        .0
        .is_empty()
    );
    assert!(
      list_pending_rows(&db, 42, other_workspace, 10)
        .unwrap()
        .0
        .is_empty()
    );

    collab.insert("local", "second-value");
    let second = list_pending_rows(&db, 42, workspace, 10).unwrap().0;
    assert_ne!(first[0].generation, second[0].generation);
    drop(collab);
    drop(db);

    let reopened = Arc::new(CollabKVDB::open(&path).unwrap());
    assert_eq!(
      list_pending_rows(&reopened, 42, workspace, 10).unwrap().0,
      second
    );
    let recovered = CollabBuilder::new(
      42,
      &row.to_string(),
      CollabPersistenceImpl::new(Arc::downgrade(&reopened), 42, workspace).into_data_source(),
    )
    .with_device_id("test-device")
    .build()
    .unwrap();
    assert_eq!(
      recovered.get::<String>("local").as_deref(),
      Some("second-value")
    );
    assert_eq!(
      recovered.get::<String>("remote").as_deref(),
      Some("server-value")
    );
  }

  #[tokio::test]
  async fn failed_update_does_not_commit_a_marker() {
    let (_, db) = test_db();
    let workspace = Uuid::new_v4();
    let row = Uuid::new_v4();
    let mut collab = test_collab(&db, 42, workspace, row);
    db.delete_doc(42, &workspace.to_string(), &row.to_string())
      .await
      .unwrap();
    collab.insert("local", "cannot-be-persisted");
    assert!(
      list_pending_rows(&db, 42, workspace, 10)
        .unwrap()
        .0
        .is_empty()
    );
  }

  #[test]
  fn transaction_failure_rolls_back_both_update_and_marker() {
    let (_, db) = test_db();
    let workspace = Uuid::new_v4();
    let row = Uuid::new_v4();
    let collab = test_collab(&db, 42, workspace, row);
    let result: Result<(), PersistenceError> = db.with_write_txn(|store| {
      store.push_update(42, &workspace.to_string(), &row.to_string(), &[0, 0])?;
      store.insert(row_key(42, workspace, row), Uuid::new_v4().as_bytes())?;
      Err(PersistenceError::InvalidData(
        "injected transaction failure".into(),
      ))
    });
    assert!(result.is_err());
    assert!(
      list_pending_rows(&db, 42, workspace, 10)
        .unwrap()
        .0
        .is_empty()
    );
    let mut loaded = CollabBuilder::new(
      42,
      &row.to_string(),
      CollabPersistenceImpl::new(Arc::downgrade(&db), 42, workspace).into_data_source(),
    )
    .with_device_id("test-device")
    .build()
    .unwrap();
    let count = db
      .read_txn()
      .load_doc_with_txn(
        42,
        &workspace.to_string(),
        &row.to_string(),
        &mut loaded.transact_mut(),
      )
      .unwrap();
    assert_eq!(count, 0);
    drop(collab);
  }

  #[test]
  fn scoped_listing_is_bounded_even_for_maximum_uuid_bytes() {
    let (_, db) = test_db();
    let workspace = Uuid::from_bytes([0xff; 16]);
    let last_row = Uuid::from_bytes([0xff; 16]);
    let first_row = Uuid::from_bytes([0; 16]);
    let generation = Uuid::new_v4();
    db.with_write_txn(|store| {
      store.insert(row_key(42, workspace, first_row), generation.as_bytes())?;
      store.insert(row_key(42, workspace, last_row), generation.as_bytes())?;
      Ok(())
    })
    .unwrap();
    let (page, more) = list_pending_rows(&db, 42, workspace, 1).unwrap();
    assert_eq!(page[0].row_id, first_row);
    assert!(more);
    let (all, more) = list_pending_rows(&db, 42, workspace, 2).unwrap();
    assert_eq!(
      all.iter().map(|item| item.row_id).collect::<Vec<_>>(),
      vec![first_row, last_row]
    );
    assert!(!more);
    assert!(list_pending_rows(&db, 42, workspace, 0).is_err());
  }

  #[test]
  #[ignore = "requires a disposable native Cloud fixture after the writer exits"]
  fn inspect_disposable_native_fixture() {
    let fixture =
      std::fs::canonicalize(std::env::var("APPFLOWY_PENDING_FIXTURE").unwrap()).unwrap();
    let session =
      std::fs::canonicalize(std::env::var("APPFLOWY_PENDING_SESSION").unwrap()).unwrap();
    assert!(session.parent() == Some(fixture.as_path()));
    assert!(
      session
        .file_name()
        .unwrap()
        .to_string_lossy()
        .starts_with("native-session-")
    );
    let account: serde_json::Value =
      serde_json::from_slice(&std::fs::read(fixture.join("owner.json")).unwrap()).unwrap();
    assert!(
      account["email"]
        .as_str()
        .unwrap()
        .ends_with("@example.invalid")
    );
    let fixture_data: serde_json::Value =
      serde_json::from_slice(&std::fs::read(fixture.join("fixture.json")).unwrap()).unwrap();
    let marker = fixture_data["marker"].as_str().unwrap();
    assert!(marker.len() == 32 && marker.bytes().all(|c| c.is_ascii_hexdigit()));
    let workspace = Uuid::parse_str(fixture_data["workspace"].as_str().unwrap()).unwrap();
    let grid_probe: serde_json::Value =
      serde_json::from_slice(&std::fs::read(session.join("grid-probe.json")).unwrap()).unwrap();
    assert!(
      grid_probe["value"]
        .as_str()
        .unwrap()
        .starts_with("P05 grid offline native-session-")
    );
    let row = Uuid::parse_str(grid_probe["row"].as_str().unwrap()).unwrap();
    let uid: i64 = std::env::var("APPFLOWY_PENDING_UID")
      .unwrap()
      .parse()
      .unwrap();
    let db_path = std::fs::canonicalize(
      session
        .join(".sandbox_127.0.0.1")
        .join(uid.to_string())
        .join("collab_db"),
    )
    .unwrap();
    assert!(db_path.starts_with(&session));
    let db = CollabKVDB::open(db_path).unwrap();
    let (pending, _) = list_pending_rows(&db, uid, workspace, 4096).unwrap();
    assert!(
      pending.iter().any(|entry| entry.row_id == row),
      "test row has no pending marker"
    );
  }
}
