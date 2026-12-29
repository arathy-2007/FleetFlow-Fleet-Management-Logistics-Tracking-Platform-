import { formatDisplayLabel } from "./formatDisplayLabel";

import { useCallback, useEffect, useState } from "react";
import "./App.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function AttendanceManagement({ userRole, drivers = [] }) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [driverFilter, setDriverFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [absentDriverId, setAbsentDriverId] = useState("");
  const [absentDate, setAbsentDate] = useState("");

  const isDriver = userRole === "driver";
  const isAdmin = userRole === "admin";

  const token = () => localStorage.getItem("fleetflow_token");

  const loadAttendance = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const endpoint = isDriver
        ? `${API_URL}/attendance/me`
        : `${API_URL}/attendance/`;

      const response = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${token()}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to load attendance records."
        );
      }

      setRecords(data);
    } catch (err) {
      setError(err.message || "Unable to load attendance.");
    } finally {
      setLoading(false);
    }
  }, [isDriver]);

  useEffect(() => {
    loadAttendance();
  }, [loadAttendance]);

  async function handleAttendanceAction(action) {
    setActionLoading(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        `${API_URL}/attendance/${action}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token()}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Attendance action failed.");
      }

      setMessage(
        action === "check-in"
          ? "You have successfully checked in."
          : "You have successfully checked out."
      );

      await loadAttendance();
    } catch (err) {
      setError(err.message || "Unable to update attendance.");
    } finally {
      setActionLoading(false);
    }
  }

  async function handleMarkAbsent(event) {
    event.preventDefault();
    setActionLoading(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API_URL}/attendance/absent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token()}`,
        },
        body: JSON.stringify({
          driver_id: Number(absentDriverId),
          attendance_date: absentDate,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to mark absence.");
      }

      setMessage("Driver absence recorded successfully.");
      setAbsentDriverId("");
      setAbsentDate("");

      await loadAttendance();
    } catch (err) {
      setError(err.message || "Unable to mark absence.");
    } finally {
      setActionLoading(false);
    }
  }

  const filteredRecords = records.filter((record) => {
    const matchesDriver =
      !driverFilter ||
      String(record.driver_id) === driverFilter;

    const matchesFrom =
      !fromDate || record.attendance_date >= fromDate;

    const matchesTo =
      !toDate || record.attendance_date <= toDate;

    return matchesDriver && matchesFrom && matchesTo;
  });

  const presentCount = filteredRecords.filter(
    (record) => record.status === "present"
  ).length;

  const absentCount = filteredRecords.filter(
    (record) => record.status === "absent"
  ).length;

  function getDriverName(driverId) {
    const driver = drivers.find(
      (item) => item.user_id === driverId
    );

    return driver?.full_name || `Driver #${driverId}`;
  }

  function formatDate(value) {
    if (!value) return "—";

    return new Date(`${value}T00:00:00`).toLocaleDateString(
      "en-IN",
      {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }
    );
  }

  function formatTime(value) {
    if (!value) return "—";

    return new Date(value).toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }

  return (
    <div className="admin-content attendance-page">
      <div className="admin-intro">
        <div>
          <h2>Driver Attendance</h2>
          <p>
            {isDriver
              ? "Manage your daily check-in and check-out records."
              : "Monitor and manage driver attendance records."}
          </p>
        </div>

        <button
          className="refresh-button"
          onClick={loadAttendance}
          disabled={loading}
        >
          ↻ {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="admin-error" role="alert">
          {error}
        </div>
      )}

      {message && (
        <div className="admin-success" role="status">
          {message}
        </div>
      )}

      {isDriver && (
        <section className="admin-panel attendance-action-panel">
          <div className="panel-heading">
            <div>
              <h3>Today's Attendance</h3>
              <p>Record your attendance for today.</p>
            </div>
          </div>

          <div className="attendance-actions">
            <button
              className="create-user-button attendance-checkin"
              onClick={() => handleAttendanceAction("check-in")}
              disabled={actionLoading}
            >
              {actionLoading ? "Please wait..." : "✓ Check In"}
            </button>

            <button
              className="refresh-button attendance-checkout"
              onClick={() => handleAttendanceAction("check-out")}
              disabled={actionLoading}
            >
              {actionLoading ? "Please wait..." : "↪ Check Out"}
            </button>
          </div>

          <p className="attendance-note">
            You can check out only after checking in. Each driver can
            record attendance once per day.
          </p>
        </section>
      )}

      {!isDriver && isAdmin && (
        <section className="admin-panel attendance-absence-panel">
          <div className="panel-heading">
            <div>
              <h3>Mark Driver Absent</h3>
              <p>
                Record an absence for a driver who did not attend.
              </p>
            </div>
          </div>

          <form
            className="attendance-absence-form"
            onSubmit={handleMarkAbsent}
          >
            <div className="admin-form-group">
              <label htmlFor="absent-driver">Select driver</label>
              <select
                id="absent-driver"
                value={absentDriverId}
                onChange={(event) =>
                  setAbsentDriverId(event.target.value)
                }
                required
              >
                <option value="">Choose a driver</option>
                {drivers.map((driver) => (
                  <option
                    key={driver.user_id}
                    value={driver.user_id}
                  >
                    {driver.full_name} (#{driver.user_id})
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-form-group">
              <label htmlFor="absent-date">Attendance date</label>
              <input
                id="absent-date"
                type="date"
                value={absentDate}
                max={new Date().toLocaleDateString("en-CA")}
                onChange={(event) =>
                  setAbsentDate(event.target.value)
                }
                required
              />
            </div>

            <button
              type="submit"
              className="create-user-button"
              disabled={actionLoading}
            >
              {actionLoading ? "Saving..." : "Record Absence"}
            </button>
          </form>
        </section>
      )}

      <div className="admin-stats attendance-stats">
        <div className="stat-card">
          <span className="stat-icon orange">📋</span>
          <div>
            <p>Total Records</p>
            <strong>{loading ? "..." : filteredRecords.length}</strong>
          </div>
        </div>

        <div className="stat-card">
          <span className="stat-icon green">✓</span>
          <div>
            <p>Present</p>
            <strong>{loading ? "..." : presentCount}</strong>
          </div>
        </div>

        <div className="stat-card">
          <span className="stat-icon blue">✕</span>
          <div>
            <p>Absent</p>
            <strong>{loading ? "..." : absentCount}</strong>
          </div>
        </div>
      </div>

      <section className="admin-panel">
        <div className="panel-heading">
          <div>
            <h3>{isDriver ? "My Attendance History" : "Attendance Records"}</h3>
            <p>
              {isDriver
                ? "Your recorded attendance history."
                : "Attendance records retrieved from the database."}
            </p>
          </div>

          <span className="record-count">
            {filteredRecords.length} record(s)
          </span>
        </div>

        {!isDriver && (
          <div className="attendance-filters">
            <div className="admin-form-group">
              <label htmlFor="attendance-driver-filter">
                Driver
              </label>
              <select
                id="attendance-driver-filter"
                value={driverFilter}
                onChange={(event) =>
                  setDriverFilter(event.target.value)
                }
              >
                <option value="">All drivers</option>
                {drivers.map((driver) => (
                  <option
                    key={driver.user_id}
                    value={driver.user_id}
                  >
                    {driver.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-form-group">
              <label htmlFor="attendance-from">From date</label>
              <input
                id="attendance-from"
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </div>

            <div className="admin-form-group">
              <label htmlFor="attendance-to">To date</label>
              <input
                id="attendance-to"
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </div>

            <button
              type="button"
              className="refresh-button attendance-clear"
              onClick={() => {
                setDriverFilter("");
                setFromDate("");
                setToDate("");
              }}
            >
              Clear Filters
            </button>
          </div>
        )}

        {loading ? (
          <p>Loading attendance records...</p>
        ) : (
          <div className="user-table-wrap">
            <table className="user-table attendance-table">
              <thead>
                <tr>
                  {!isDriver && <th>Driver</th>}
                  <th>Date</th>
                  <th>Check In</th>
                  <th>Check Out</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.attendance_id}>
                    {!isDriver && (
                      <td>
                        <strong>
                          {getDriverName(record.driver_id)}
                        </strong>
                        <small className="attendance-driver-id">
                          ID: {record.driver_id}
                        </small>
                      </td>
                    )}

                    <td>{formatDate(record.attendance_date)}</td>
                    <td>{formatTime(record.check_in)}</td>
                    <td>{formatTime(record.check_out)}</td>
                    <td>
                      <span
                        className={`attendance-status ${
                          record.status === "present"
                            ? "status-present"
                            : "status-absent"
                        }`}
                      >
                        {formatDisplayLabel(record.status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredRecords.length === 0 && (
              <p className="table-message">
                No attendance records found.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default AttendanceManagement;
