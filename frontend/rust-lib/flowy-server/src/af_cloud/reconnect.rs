use std::future::Future;
use std::sync::Arc;
use std::time::Duration;

use tokio::sync::Mutex;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

struct State {
  authenticated: bool,
  closed: bool,
  pending: CancellationToken,
}

/// Serializes connection transitions with token invalidation and cancels superseded attempts.
pub(super) struct ReconnectCoordinator {
  state: Mutex<State>,
  transition: Mutex<()>,
}

impl ReconnectCoordinator {
  pub(super) fn new() -> Arc<Self> {
    Arc::new(Self {
      state: Mutex::new(State {
        authenticated: false,
        closed: false,
        pending: CancellationToken::new(),
      }),
      transition: Mutex::new(()),
    })
  }

  pub(super) async fn authenticated(&self) {
    let mut state = self.state.lock().await;
    if !state.closed {
      state.authenticated = true;
    }
  }

  pub(super) async fn is_authenticated(&self) -> bool {
    self.state.lock().await.authenticated
  }

  pub(super) async fn schedule<F, Fut>(
    self: &Arc<Self>,
    delay: Duration,
    connect: F,
  ) -> Option<JoinHandle<()>>
  where
    F: FnOnce() -> Fut + Send + 'static,
    Fut: Future<Output = ()> + Send + 'static,
  {
    let token = {
      let mut state = self.state.lock().await;
      if !state.authenticated {
        return None;
      }
      state.pending.cancel();
      state.pending = CancellationToken::new();
      state.pending.clone()
    };
    let coordinator = Arc::clone(self);
    Some(tokio::spawn(async move {
      tokio::select! {
        biased;
        _ = token.cancelled() => {},
        _ = async {
          tokio::time::sleep(delay).await;
          let _transition = coordinator.transition.lock().await;
          tokio::select! {
            biased;
            _ = token.cancelled() => {},
            _ = connect() => {},
          }
        } => {},
      }
    }))
  }

  pub(super) async fn invalidate<F, Fut>(&self, disconnect: F)
  where
    F: FnOnce() -> Fut,
    Fut: Future<Output = ()>,
  {
    {
      let mut state = self.state.lock().await;
      state.authenticated = false;
      state.pending.cancel();
    }
    // Await any cancelled connection attempt before disconnecting. A connect
    // future must not complete after invalidation and revive the old session.
    let _transition = self.transition.lock().await;
    disconnect().await;
  }

  /// Permanently retires this server instance; late token refreshes cannot revive it.
  pub(super) async fn close<F, Fut>(&self, disconnect: F)
  where
    F: FnOnce() -> Fut,
    Fut: Future<Output = ()>,
  {
    {
      let mut state = self.state.lock().await;
      state.closed = true;
      state.authenticated = false;
      state.pending.cancel();
    }
    let _transition = self.transition.lock().await;
    disconnect().await;
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::sync::atomic::{AtomicBool, Ordering};
  use tokio::sync::oneshot;

  fn run(test: impl Future<Output = ()>) {
    tokio::runtime::Builder::new_current_thread()
      .enable_all()
      .build()
      .unwrap()
      .block_on(test);
  }

  #[test]
  fn invalidation_cancels_pending_and_rejects_lost_state_retry() {
    run(async {
      let coordinator = ReconnectCoordinator::new();
      coordinator.authenticated().await;
      let called = Arc::new(AtomicBool::new(false));
      let flag = Arc::clone(&called);
      let task = coordinator
        .schedule(Duration::from_secs(30), move || async move {
          flag.store(true, Ordering::SeqCst);
        })
        .await
        .unwrap();
      coordinator.invalidate(|| async {}).await;
      task.await.unwrap();
      assert!(!called.load(Ordering::SeqCst));
      assert!(
        coordinator
          .schedule(Duration::ZERO, || async {})
          .await
          .is_none()
      );
      coordinator.authenticated().await;
      coordinator
        .schedule(Duration::ZERO, || async {})
        .await
        .unwrap()
        .await
        .unwrap();
    });
  }

  #[test]
  fn invalidation_waits_for_inflight_connection_to_be_cancelled() {
    struct OnDrop(Arc<AtomicBool>);
    impl Drop for OnDrop {
      fn drop(&mut self) {
        self.0.store(true, Ordering::SeqCst);
      }
    }
    run(async {
      let coordinator = ReconnectCoordinator::new();
      coordinator.authenticated().await;
      let dropped = Arc::new(AtomicBool::new(false));
      let observed = Arc::clone(&dropped);
      let (started_tx, started_rx) = oneshot::channel();
      let task = coordinator
        .schedule(Duration::ZERO, move || async move {
          let _on_drop = OnDrop(observed);
          let _ = started_tx.send(());
          std::future::pending::<()>().await;
        })
        .await
        .unwrap();
      started_rx.await.unwrap();
      coordinator
        .invalidate(|| async {
          assert!(dropped.load(Ordering::SeqCst));
        })
        .await;
      task.await.unwrap();
    });
  }

  #[test]
  fn a_new_attempt_supersedes_a_pending_attempt() {
    run(async {
      let coordinator = ReconnectCoordinator::new();
      coordinator.authenticated().await;
      let first_called = Arc::new(AtomicBool::new(false));
      let first_flag = Arc::clone(&first_called);
      let first = coordinator
        .schedule(Duration::from_secs(30), move || async move {
          first_flag.store(true, Ordering::SeqCst);
        })
        .await
        .unwrap();
      let second_called = Arc::new(AtomicBool::new(false));
      let second_flag = Arc::clone(&second_called);
      let second = coordinator
        .schedule(Duration::ZERO, move || async move {
          second_flag.store(true, Ordering::SeqCst);
        })
        .await
        .unwrap();
      first.await.unwrap();
      second.await.unwrap();
      assert!(!first_called.load(Ordering::SeqCst));
      assert!(second_called.load(Ordering::SeqCst));
    });
  }

  #[test]
  fn closed_server_cannot_be_revived_by_late_refresh() {
    run(async {
      let coordinator = ReconnectCoordinator::new();
      coordinator.authenticated().await;
      coordinator.close(|| async {}).await;
      coordinator.authenticated().await;
      assert!(!coordinator.is_authenticated().await);
      assert!(
        coordinator
          .schedule(Duration::ZERO, || async {})
          .await
          .is_none()
      );
    });
  }

  #[test]
  fn close_cancels_inflight_before_disconnect_and_stays_closed() {
    struct OnDrop(Arc<AtomicBool>);
    impl Drop for OnDrop {
      fn drop(&mut self) {
        self.0.store(true, Ordering::SeqCst);
      }
    }
    run(async {
      let coordinator = ReconnectCoordinator::new();
      coordinator.authenticated().await;
      let dropped = Arc::new(AtomicBool::new(false));
      let observed = Arc::clone(&dropped);
      let (started_tx, started_rx) = oneshot::channel();
      let task = coordinator
        .schedule(Duration::ZERO, move || async move {
          let _on_drop = OnDrop(observed);
          let _ = started_tx.send(());
          std::future::pending::<()>().await;
        })
        .await
        .unwrap();
      started_rx.await.unwrap();
      coordinator
        .close(|| async {
          assert!(dropped.load(Ordering::SeqCst));
        })
        .await;
      task.await.unwrap();
      coordinator.authenticated().await;
      assert!(
        coordinator
          .schedule(Duration::ZERO, || async {})
          .await
          .is_none()
      );
    });
  }
}
