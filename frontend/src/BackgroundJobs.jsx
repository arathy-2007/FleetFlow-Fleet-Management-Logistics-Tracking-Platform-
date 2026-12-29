
import { formatDisplayLabel } from "./formatDisplayLabel";

import { useCallback, useEffect, useState } from "react";
import "./BackgroundJobs.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const TASK_DETAILS = {
  "tasks.maintenance_tasks.check_maintenance_alerts": {
    title: "Maintenance Alert Check",
    description:
      "Checks upcoming, overdue and in-progress maintenance records and creates relevant notifications.",
  },
  "tasks.maintenance_tasks.check_overdue_trips": {
    title: "Overdue Trip Monitoring",
    description:
      "Checks trips that have passed their scheduled end time and notifies the relevant users.",
  },
  "tasks.maintenance_tasks.check_overdue_shipments": {
    title: "Overdue Shipment Monitoring",
    description:
      "Checks shipments that have passed their estimated delivery time and creates relevant notifications.",
  },
};

function getTaskDetails(taskName) {
  return (
    TASK_DETAILS[taskName] || {
      title: formatDisplayLabel(taskName || "Background Task"),
      description: "Scheduled FleetFlow background task.",
    }
  );
}

function BackgroundJobs() {
  const [workerStatus, setWorkerStatus] = useState("checking");
  const [schedulerStatus, setSchedulerStatus] = useState("checking");
  const [scheduledTasks, setScheduledTasks] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadData = useCallback(async () => {
    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      setLoading(false);
      return;
    }

    try {
      const headers = {
        Authorization: `Bearer ${token}`,
      };

      const [statusResponse, historyResponse] = await Promise.all([
        fetch(`${API_URL}/background-jobs/status`, { headers }),
        fetch(`${API_URL}/background-jobs/history`, { headers }),
      ]);

      const statusData = await statusResponse.json();
      const historyData = await historyResponse.json();

      if (!statusResponse.ok) {
        throw new Error(statusData.detail || "Unable to load worker status.");
      }

      if (!historyResponse.ok) {
        throw new Error(historyData.detail || "Unable to load job history.");
      }

      setWorkerStatus(statusData.worker_status || "unknown");
      setSchedulerStatus(statusData.scheduler_status || "unknown");
      setScheduledTasks(statusData.scheduled_tasks || []);
      setJobs(historyData.jobs || []);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to load background job information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const interval = setInterval(loadData, 5000);
    return () => clearInterval(interval);
  }, [loadData]);

  async function runMaintenanceCheck() {
    const token = localStorage.getItem("fleetflow_token");

    setRunning(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `${API_URL}/background-jobs/run-maintenance-check`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to start maintenance check.");
      }

      setMessage(
        `Maintenance check queued successfully. Job ID: ${data.job_id}`
      );

      await loadData();
    } catch (err) {
      setError(err.message || "Unable to run the background task.");
    } finally {
      setRunning(false);
    }
  }

  function getStatusClass(status) {
    const value = (status || "unknown").toLowerCase();

    if (value === "online" || value === "configured" || value === "success") {
      return "job-status-good";
    }

    if (value === "pending" || value === "started") {
      return "job-status-running";
    }

    if (value === "failure" || value === "offline") {
      return "job-status-bad";
    }

    return "job-status-neutral";
  }

  function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
  }

  function formatResult(value) {
    if (!value) return null;

    try {
      return typeof value === "string" ? JSON.parse(value) : value;
    } catch {
      return { message: value };
    }
  }

  function formatSchedule(seconds) {
    const minutes = Number(seconds) / 60;

    if (!Number.isFinite(minutes) || minutes <= 0) {
      return "Schedule interval unavailable";
    }

    if (minutes >= 60 && minutes % 60 === 0) {
      const hours = minutes / 60;
      return `Every ${hours} hour${hours === 1 ? "" : "s"}`;
    }

    return `Every ${minutes} minute${minutes === 1 ? "" : "s"}`;
  }

  return (
    <div className="admin-content background-jobs-page">
      <div className="admin-intro">
        <div>
          <h2>Background Jobs</h2>
          <p>
            Monitor Celery workers, scheduled tasks and background job
            executions.
          </p>
        </div>

        <button
          className="refresh-button"
          onClick={loadData}
          disabled={loading}
        >
          ↻ {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {error && <div className="admin-error">{error}</div>}
      {message && <div className="admin-success">{message}</div>}

      <div className="background-job-stats">
        <section className="job-status-card">
          <div className="job-card-top">
            <span className="job-card-icon">⚙️</span>
            <span className={getStatusClass(workerStatus)}>
              {formatDisplayLabel(workerStatus)}
            </span>
          </div>
          <h3>Celery Worker</h3>
          <p>
            {workerStatus === "online"
              ? "Worker is connected and ready to process tasks."
              : workerStatus === "offline"
                ? "Worker is not responding. Check the Celery worker terminal."
                : "Checking worker connection..."}
          </p>
        </section>

        <section className="job-status-card">
          <div className="job-card-top">
            <span className="job-card-icon">🕒</span>
            <span className={getStatusClass(schedulerStatus)}>
              {formatDisplayLabel(schedulerStatus)}
            </span>
          </div>
          <h3>Beat Scheduler</h3>
          <p>
            {schedulerStatus === "configured"
              ? `${scheduledTasks.length} scheduled background task(s) configured in Celery Beat.`
              : "Scheduled task configuration is unavailable."}
          </p>
        </section>

        <section className="job-status-card">
          <div className="job-card-top">
            <span className="job-card-icon">📋</span>
            <span className="job-status-neutral">Recorded</span>
          </div>
          <h3>Total Executions</h3>
          <strong className="job-total-count">{jobs.length}</strong>
          <p>Background jobs recorded in the database.</p>
        </section>
      </div>

      <section className="admin-panel background-task-panel">
        <div className="panel-heading">
          <div>
            <h3>Available Background Task</h3>
            <p>Run a registered FleetFlow maintenance task.</p>
          </div>
        </div>

        <div className="available-task">
          <div className="available-task-info">
            <span className="available-task-icon">🛠️</span>
            <div>
              <h4>Maintenance Alert Check</h4>
              <p>
                Checks upcoming, overdue and in-progress maintenance records
                and creates relevant notifications.
              </p>
              <code>tasks.maintenance_tasks.check_maintenance_alerts</code>
            </div>
          </div>

          <button
            className="run-job-button"
            onClick={runMaintenanceCheck}
            disabled={running || workerStatus !== "online"}
          >
            {running ? "Starting..." : "▶ Run Task"}
          </button>
        </div>

        <div className="panel-heading" style={{ marginTop: "24px" }}>
          <div>
            <h3>Scheduled Tasks</h3>
            <p>Tasks automatically executed by Celery Beat.</p>
          </div>
          <span className="record-count">
            {scheduledTasks.length} configured
          </span>
        </div>

        {scheduledTasks.length === 0 ? (
          <p className="table-message">No scheduled tasks are available.</p>
        ) : (
          scheduledTasks.map((task, index) => {
            const details = getTaskDetails(task.task_name);

            return (
              <div
                className="scheduled-task-note"
                key={`${task.task_name}-${index}`}
              >
                <span>↻</span>
                <div>
                  <strong>{details.title}</strong>
                  <p>{details.description}</p>
                  <p>
                    <strong>{formatSchedule(task.schedule_seconds)}</strong>
                    {" "}by Celery Beat
                  </p>
                  <code>{task.task_name}</code>
                </div>
              </div>
            );
          })
        )}
      </section>

      <section className="admin-panel background-history-panel">
        <div className="panel-heading">
          <div>
            <h3>Execution History</h3>
            <p>Recent background jobs and their execution results.</p>
          </div>
          <span className="record-count">{jobs.length} job(s)</span>
        </div>

        {loading ? (
          <p className="table-message">Loading execution history...</p>
        ) : jobs.length === 0 ? (
          <p className="table-message">No background jobs recorded yet.</p>
        ) : (
          <div className="user-table-wrap">
            <table className="user-table background-jobs-table">
              <thead>
                <tr>
                  <th>Job ID</th>
                  <th>Task</th>
                  <th>Status</th>
                  <th>Started / Created</th>
                  <th>Finished</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => {
                  const result = formatResult(job.result_summary);

                  return (
                    <tr key={job.job_id}>
                      <td>#{job.job_id}</td>
                      <td>
                        <strong>{job.task_name}</strong>
                      </td>
                      <td>
                        <span className={getStatusClass(job.status)}>
                          {formatDisplayLabel(job.status)}
                        </span>
                      </td>
                      <td>{formatDate(job.created_at)}</td>
                      <td>{formatDate(job.finished_at)}</td>
                      <td>
                        {job.error_message ? (
                          <span className="job-result-error">
                            {job.error_message}
                          </span>
                        ) : result ? (
                          <details className="job-result-details">
                            <summary>View result</summary>
                            <pre>{JSON.stringify(result, null, 2)}</pre>
                          </details>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default BackgroundJobs;
