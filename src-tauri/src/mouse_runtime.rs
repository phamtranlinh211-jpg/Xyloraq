use std::{
    collections::HashMap,
    panic::{catch_unwind, AssertUnwindSafe},
    sync::{
        atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering},
        mpsc::{self, Receiver, RecvTimeoutError, SyncSender, TrySendError},
        Arc, Mutex,
    },
    thread,
    time::Duration,
};

const RUNTIME_QUEUE_CAPACITY: usize = 16;
const RUNTIME_POLL_INTERVAL: Duration = Duration::from_millis(100);

struct RuntimeJob {
    id: u64,
    operation: Box<dyn FnOnce() + Send + 'static>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MouseRuntimeSnapshot {
    pub running: bool,
    pub queue_capacity: usize,
    pub queued: usize,
    pub active: usize,
    pub completed: u64,
    pub rejected: u64,
    pub cancelled: u64,
    pub queued_job_ids: Vec<u64>,
    pub active_job_id: Option<u64>,
    pub last_completed_job_id: Option<u64>,
    pub last_submitted_job_id: Option<u64>,
}

impl MouseRuntimeSnapshot {
    pub fn idle() -> Self {
        Self {
            running: false,
            queue_capacity: RUNTIME_QUEUE_CAPACITY,
            queued: 0,
            active: 0,
            completed: 0,
            rejected: 0,
            cancelled: 0,
            queued_job_ids: Vec::new(),
            active_job_id: None,
            last_completed_job_id: None,
            last_submitted_job_id: None,
        }
    }
}

fn runtime_job_may_start(cancelled: bool, shutting_down: bool) -> bool {
    !cancelled && !shutting_down
}

struct RuntimeMetrics {
    stopping: AtomicBool,
    queued: AtomicUsize,
    active: AtomicUsize,
    completed: AtomicU64,
    rejected: AtomicU64,
    cancelled: AtomicU64,
    worker_alive: AtomicBool,
    next_job_id: AtomicU64,
    active_job_id: AtomicU64,
    last_completed_job_id: AtomicU64,
    last_submitted_job_id: AtomicU64,
}

/// Dedicated, bounded, single-consumer Windows mouse/keyboard execution lane.
///
/// The runtime owns scheduling only. Every job must still perform its own
/// authorization, generation, foreground-window and dispatch-gate checks.
pub struct MouseRuntime {
    sender: SyncSender<RuntimeJob>,
    metrics: Arc<RuntimeMetrics>,
    shutdown_latch: Arc<AtomicBool>,
    submission_gate: Mutex<()>,
    job_cancellations: Arc<Mutex<HashMap<u64, Arc<AtomicBool>>>>,
}

impl MouseRuntime {
    pub fn start(shutdown_latch: Arc<AtomicBool>) -> Result<Self, String> {
        let (sender, receiver) = mpsc::sync_channel::<RuntimeJob>(RUNTIME_QUEUE_CAPACITY);
        let metrics = Arc::new(RuntimeMetrics {
            stopping: AtomicBool::new(false),
            queued: AtomicUsize::new(0),
            active: AtomicUsize::new(0),
            completed: AtomicU64::new(0),
            rejected: AtomicU64::new(0),
            cancelled: AtomicU64::new(0),
            worker_alive: AtomicBool::new(true),
            next_job_id: AtomicU64::new(1),
            active_job_id: AtomicU64::new(0),
            last_completed_job_id: AtomicU64::new(0),
            last_submitted_job_id: AtomicU64::new(0),
        });
        let job_cancellations = Arc::new(Mutex::new(HashMap::new()));
        let worker_cancellations = Arc::clone(&job_cancellations);
        let supervisor_cancellations = Arc::clone(&job_cancellations);
        let worker_metrics = Arc::clone(&metrics);
        let supervisor_metrics = Arc::clone(&metrics);
        let worker_shutdown_latch = Arc::clone(&shutdown_latch);
        let spawn_result = thread::Builder::new()
            .name("xyloraq-mouse-runtime".to_string())
            .spawn(move || {
                // Keep the worker-health contract truthful even if an
                // unexpected panic escapes the per-job isolation boundary.
                let result = catch_unwind(AssertUnwindSafe(|| {
                    worker_loop(
                        receiver,
                        worker_metrics,
                        worker_shutdown_latch,
                        worker_cancellations,
                    )
                }));
                if result.is_err() {
                    let mut jobs = match supervisor_cancellations.lock() {
                        Ok(jobs) => jobs,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    for token in jobs.values() {
                        token.store(true, Ordering::SeqCst);
                    }
                    jobs.clear();
                    supervisor_metrics.queued.store(0, Ordering::SeqCst);
                    supervisor_metrics.active.store(0, Ordering::SeqCst);
                    supervisor_metrics.active_job_id.store(0, Ordering::SeqCst);
                    supervisor_metrics.stopping.store(true, Ordering::SeqCst);
                    supervisor_metrics
                        .worker_alive
                        .store(false, Ordering::SeqCst);
                }
            });
        if let Err(error) = spawn_result {
            metrics.worker_alive.store(false, Ordering::SeqCst);
            return Err(format!(
                "Could not start the dedicated mouse runtime: {error}"
            ));
        }
        Ok(Self {
            sender,
            metrics,
            shutdown_latch,
            submission_gate: Mutex::new(()),
            job_cancellations,
        })
    }

    /// Submit work and wait for its typed result. Call from a blocking worker,
    /// never directly from an async executor thread.
    pub fn execute<T, F>(&self, operation: F) -> Result<T, String>
    where
        T: Send + 'static,
        F: FnOnce() -> T + Send + 'static,
    {
        let submission_guard = self
            .submission_gate
            .lock()
            .map_err(|_| "The mouse runtime submission gate is unavailable.".to_string())?;
        if self.metrics.stopping.load(Ordering::SeqCst)
            || self.shutdown_latch.load(Ordering::SeqCst)
            || !self.metrics.worker_alive.load(Ordering::SeqCst)
        {
            return Err("The mouse runtime is stopping or its worker is unavailable.".to_string());
        }

        let job_id = self
            .metrics
            .next_job_id
            .fetch_update(Ordering::SeqCst, Ordering::SeqCst, |current| {
                current.checked_add(1)
            })
            .map_err(|_| "The mouse runtime exhausted its job identifier space.".to_string())?;
        let (reply_tx, reply_rx) = mpsc::sync_channel(1);
        let cancelled = Arc::new(AtomicBool::new(false));
        let cancellation_token = Arc::clone(&cancelled);
        let operation_cancellation_token = Arc::clone(&cancellation_token);
        let shutdown_latch = Arc::clone(&self.shutdown_latch);
        let metrics = Arc::clone(&self.metrics);
        let job = RuntimeJob {
            id: job_id,
            operation: Box::new(move || {
                metrics.queued.fetch_sub(1, Ordering::SeqCst);
                let is_cancelled = operation_cancellation_token.load(Ordering::SeqCst);
                let is_shutting_down = shutdown_latch.load(Ordering::SeqCst);
                let result = if !runtime_job_may_start(is_cancelled, is_shutting_down) {
                    metrics.cancelled.fetch_add(1, Ordering::SeqCst);
                    Err(if is_shutting_down {
                        "The application shutdown latch cancelled this mouse runtime job before its operation started.".to_string()
                    } else {
                        "The mouse runtime job was cancelled before dispatch.".to_string()
                    })
                } else {
                    catch_unwind(AssertUnwindSafe(operation)).map_err(|_| {
                        "The mouse runtime isolated an unexpected worker panic.".to_string()
                    })
                };
                let _ = reply_tx.send(result);
            }),
        };

        self.job_cancellations
            .lock()
            .map_err(|_| "The mouse runtime cancellation registry is unavailable.".to_string())?
            .insert(job_id, cancellation_token);
        self.metrics.queued.fetch_add(1, Ordering::SeqCst);
        match self.sender.try_send(job) {
            Ok(()) => {
                self.metrics
                    .last_submitted_job_id
                    .store(job_id, Ordering::SeqCst);
            }
            Err(TrySendError::Full(_)) => {
                if let Ok(mut jobs) = self.job_cancellations.lock() {
                    jobs.remove(&job_id);
                }
                self.metrics.queued.fetch_sub(1, Ordering::SeqCst);
                self.metrics.rejected.fetch_add(1, Ordering::SeqCst);
                return Err(
                    "The mouse runtime queue is full. Wait for the current action to finish."
                        .to_string(),
                );
            }
            Err(TrySendError::Disconnected(_)) => {
                if let Ok(mut jobs) = self.job_cancellations.lock() {
                    jobs.remove(&job_id);
                }
                self.metrics.queued.fetch_sub(1, Ordering::SeqCst);
                self.metrics.rejected.fetch_add(1, Ordering::SeqCst);
                return Err("The mouse runtime worker is unavailable.".to_string());
            }
        }
        drop(submission_guard);

        reply_rx.recv().map_err(|_| {
            "The mouse runtime stopped before returning the action result.".to_string()
        })?
    }

    pub fn snapshot(&self) -> MouseRuntimeSnapshot {
        MouseRuntimeSnapshot {
            running: !self.metrics.stopping.load(Ordering::SeqCst)
                && !self.shutdown_latch.load(Ordering::SeqCst)
                && self.metrics.worker_alive.load(Ordering::SeqCst),
            queue_capacity: RUNTIME_QUEUE_CAPACITY,
            queued: self.metrics.queued.load(Ordering::SeqCst),
            active: self.metrics.active.load(Ordering::SeqCst),
            completed: self.metrics.completed.load(Ordering::SeqCst),
            rejected: self.metrics.rejected.load(Ordering::SeqCst),
            cancelled: self.metrics.cancelled.load(Ordering::SeqCst),
            queued_job_ids: {
                let mut ids = match self.job_cancellations.lock() {
                    Ok(jobs) => jobs.keys().copied().collect::<Vec<_>>(),
                    Err(poisoned) => poisoned.into_inner().keys().copied().collect::<Vec<_>>(),
                };
                ids.sort_unstable();
                ids
            },
            active_job_id: match self.metrics.active_job_id.load(Ordering::SeqCst) {
                0 => None,
                id => Some(id),
            },
            last_completed_job_id: match self.metrics.last_completed_job_id.load(Ordering::SeqCst) {
                0 => None,
                id => Some(id),
            },
            last_submitted_job_id: match self.metrics.last_submitted_job_id.load(Ordering::SeqCst) {
                0 => None,
                id => Some(id),
            },
        }
    }

    /// Cancel one job only while it is still queued. Once the worker removes
    /// its token, the job has crossed the dispatch boundary and cannot be
    /// interrupted through this API.
    pub fn cancel_job(&self, job_id: u64) -> bool {
        if job_id == 0 {
            return false;
        }
        let jobs = match self.job_cancellations.lock() {
            Ok(jobs) => jobs,
            Err(poisoned) => poisoned.into_inner(),
        };
        jobs.get(&job_id)
            .map(|token| !token.swap(true, Ordering::SeqCst))
            .unwrap_or(false)
    }

    /// Mark every not-yet-dispatched job for cancellation. The worker checks
    /// each token immediately before invoking its operation; active native input
    /// is deliberately not interrupted mid-call.
    pub fn cancel_pending(&self) -> usize {
        let jobs = match self.job_cancellations.lock() {
            Ok(jobs) => jobs,
            Err(poisoned) => poisoned.into_inner(),
        };
        let mut cancelled = 0;
        for token in jobs.values() {
            if !token.swap(true, Ordering::SeqCst) {
                cancelled += 1;
            }
        }
        cancelled
    }

    pub fn shutdown(&self) {
        // Serialize the stop transition with try_send so no new job can be
        // accepted after shutdown has closed the submission gate.
        let _submission = self
            .submission_gate
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        self.cancel_pending();
        self.metrics.stopping.store(true, Ordering::SeqCst);
    }
}

impl Drop for MouseRuntime {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn remove_job_cancellation(cancellations: &Mutex<HashMap<u64, Arc<AtomicBool>>>, job_id: u64) {
    match cancellations.lock() {
        Ok(mut jobs) => {
            jobs.remove(&job_id);
        }
        Err(poisoned) => {
            poisoned.into_inner().remove(&job_id);
        }
    }
}

fn run_cancelled_job(
    job: RuntimeJob,
    metrics: &RuntimeMetrics,
    cancellations: &Mutex<HashMap<u64, Arc<AtomicBool>>>,
) {
    // Remove the token before publishing the active ID. This is the exact
    // queue-to-worker boundary observed by cancel_job() and the UI snapshot.
    remove_job_cancellation(cancellations, job.id);
    // The closure observes the cancellation token and resolves the waiting
    // caller without entering the native-operation active section.
    (job.operation)();
    metrics.completed.fetch_add(1, Ordering::SeqCst);
    metrics
        .last_completed_job_id
        .store(job.id, Ordering::SeqCst);
}

fn drain_cancelled_jobs(
    receiver: &Receiver<RuntimeJob>,
    metrics: &RuntimeMetrics,
    cancellations: &Mutex<HashMap<u64, Arc<AtomicBool>>>,
) {
    while let Ok(job) = receiver.try_recv() {
        run_cancelled_job(job, metrics, cancellations);
    }
}

fn worker_loop(
    receiver: Receiver<RuntimeJob>,
    metrics: Arc<RuntimeMetrics>,
    shutdown_latch: Arc<AtomicBool>,
    cancellations: Arc<Mutex<HashMap<u64, Arc<AtomicBool>>>>,
) {
    loop {
        if metrics.stopping.load(Ordering::SeqCst) || shutdown_latch.load(Ordering::SeqCst) {
            drain_cancelled_jobs(&receiver, &metrics, &cancellations);
            break;
        }
        match receiver.recv_timeout(RUNTIME_POLL_INTERVAL) {
            Ok(job) => {
                if metrics.stopping.load(Ordering::SeqCst) || shutdown_latch.load(Ordering::SeqCst)
                {
                    run_cancelled_job(job, &metrics, &cancellations);
                    drain_cancelled_jobs(&receiver, &metrics, &cancellations);
                    break;
                }
                remove_job_cancellation(&cancellations, job.id);
                metrics.active.fetch_add(1, Ordering::SeqCst);
                metrics.active_job_id.store(job.id, Ordering::SeqCst);
                (job.operation)();
                metrics.active_job_id.store(0, Ordering::SeqCst);
                metrics.active.fetch_sub(1, Ordering::SeqCst);
                metrics.completed.fetch_add(1, Ordering::SeqCst);
                metrics
                    .last_completed_job_id
                    .store(job.id, Ordering::SeqCst);
            }
            Err(RecvTimeoutError::Timeout) => continue,
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    metrics.queued.store(0, Ordering::SeqCst);
    metrics.worker_alive.store(false, Ordering::SeqCst);
    metrics.stopping.store(true, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::{runtime_job_may_start, MouseRuntime};
    use std::{
        sync::{
            atomic::AtomicBool,
            mpsc::{self, TryRecvError},
            Arc,
        },
        thread,
        time::{Duration, Instant},
    };

    #[test]
    fn queued_job_never_starts_after_shutdown_latch() {
        assert!(runtime_job_may_start(false, false));
        assert!(!runtime_job_may_start(true, false));
        assert!(!runtime_job_may_start(false, true));
        assert!(!runtime_job_may_start(true, true));
    }

    #[test]
    fn queued_job_can_be_cancelled_before_dispatch_and_resolves_waiter() {
        let runtime = Arc::new(
            MouseRuntime::start(Arc::new(AtomicBool::new(false)))
                .expect("mouse runtime should start"),
        );
        let (active_started_tx, active_started_rx) = mpsc::sync_channel(1);
        let (release_active_tx, release_active_rx) = mpsc::sync_channel(1);
        let active_runtime = Arc::clone(&runtime);
        let active_thread = thread::spawn(move || {
            active_runtime.execute(move || {
                active_started_tx
                    .send(())
                    .expect("active-start receiver should remain connected");
                release_active_rx
                    .recv_timeout(Duration::from_secs(3))
                    .expect("test should release the active job");
                11
            })
        });

        active_started_rx
            .recv_timeout(Duration::from_secs(3))
            .expect("first job should occupy the worker");

        let (queued_started_tx, queued_started_rx) = mpsc::sync_channel(1);
        let queued_runtime = Arc::clone(&runtime);
        let queued_thread = thread::spawn(move || {
            queued_runtime.execute(move || {
                queued_started_tx
                    .send(())
                    .expect("queued-start receiver should remain connected");
                22
            })
        });

        let deadline = Instant::now() + Duration::from_secs(3);
        let queued_job_id = loop {
            if let Some(job_id) = runtime.snapshot().queued_job_ids.first().copied() {
                break job_id;
            }
            assert!(
                Instant::now() < deadline,
                "second job should enter the queue while the first job is active"
            );
            thread::yield_now();
        };

        assert!(
            runtime.cancel_job(queued_job_id),
            "a queued job must be cancellable before the worker claims it"
        );
        release_active_tx
            .send(())
            .expect("active job should be waiting for release");

        assert_eq!(
            active_thread
                .join()
                .expect("active execution thread should not panic")
                .expect("active job should finish successfully"),
            11
        );
        let queued_result = queued_thread
            .join()
            .expect("queued execution thread should not panic");
        assert!(
            queued_result
                .expect_err("cancelled queued work must not run")
                .contains("cancelled before dispatch")
        );
        assert!(matches!(queued_started_rx.try_recv(), Err(TryRecvError::Empty)));
        assert_eq!(runtime.snapshot().cancelled, 1);
        runtime.shutdown();
    }

    #[test]
    fn active_job_is_not_reported_as_queued_or_cancellable() {
        let runtime = Arc::new(
            MouseRuntime::start(Arc::new(AtomicBool::new(false)))
                .expect("mouse runtime should start"),
        );
        let (started_tx, started_rx) = mpsc::sync_channel(1);
        let (release_tx, release_rx) = mpsc::sync_channel(1);
        let job_runtime = Arc::clone(&runtime);
        let job_thread = thread::spawn(move || {
            job_runtime.execute(move || {
                started_tx
                    .send(())
                    .expect("active-start receiver should remain connected");
                release_rx
                    .recv_timeout(Duration::from_secs(3))
                    .expect("test should release the active job");
                33
            })
        });

        started_rx
            .recv_timeout(Duration::from_secs(3))
            .expect("job should enter the active section");
        let snapshot = runtime.snapshot();
        let active_job_id = snapshot
            .active_job_id
            .expect("active snapshot should publish its job ID");
        assert!(snapshot.queued_job_ids.is_empty());
        assert!(
            !runtime.cancel_job(active_job_id),
            "cancellation must not claim to interrupt an already active native operation"
        );

        release_tx.send(()).expect("active job should be waiting");
        assert_eq!(
            job_thread
                .join()
                .expect("execution thread should not panic")
                .expect("active operation should finish"),
            33
        );
        runtime.shutdown();
    }

    #[test]
    fn worker_survives_a_panicking_job_and_accepts_the_next_job() {
        let runtime = MouseRuntime::start(Arc::new(AtomicBool::new(false)))
            .expect("mouse runtime should start");

        let panic_result = runtime.execute(|| -> usize {
            panic!("intentional mouse runtime isolation test");
        });
        assert!(
            panic_result
                .expect_err("panicking job should return an isolated error")
                .contains("isolated an unexpected worker panic")
        );

        assert_eq!(
            runtime
                .execute(|| 44)
                .expect("worker should remain available after isolated panic"),
            44
        );
        assert!(runtime.snapshot().running);
        runtime.shutdown();
    }
}
