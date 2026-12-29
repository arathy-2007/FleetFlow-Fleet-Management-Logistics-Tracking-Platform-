
import { useCallback, useEffect, useMemo, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const activityLabels = {
  trip_assigned: "Trip Assigned",
  trip_reassigned: "Trip Reassigned",
  trip_started: "Trip Started",
  trip_completed: "Trip Completed",
  trip_cancelled: "Trip Cancelled",
  attendance_check_in: "Attendance Check-in",
  attendance_check_out: "Attendance Check-out",
  attendance_marked_absent: "Marked Absent",
};

function DriverActivity({ userRole, drivers = [] }) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDriver, setSelectedDriver] = useState("all");

  const canViewAll = ["admin", "fleet_manager"].includes(userRole);

  const fetchActivities = useCallback(async () => {
    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Please sign in again.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const endpoint = canViewAll
        ? `${API_URL}/driver-activity/`
        : `${API_URL}/driver-activity/me`;

      const response = await fetch(endpoint, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to load driver activity."
        );
      }

      setActivities(data);
    } catch (err) {
      setError(err.message || "Unable to load driver activity.");
    } finally {
      setLoading(false);
    }
  }, [canViewAll]);

  useEffect(() => {
    fetchActivities();
  }, [fetchActivities]);

  const filteredActivities = useMemo(() => {
    if (!canViewAll || selectedDriver === "all") {
      return activities;
    }

    return activities.filter(
      (activity) => String(activity.driver_id) === selectedDriver
    );
  }, [activities, selectedDriver, canViewAll]);

  function getDriverName(driverId) {
    const driver = drivers.find(
      (item) => item.user_id === driverId
    );

    return driver
      ? driver.full_name
      : `Driver #${driverId}`;
  }

  function formatDate(value) {
    if (!value) return "—";

    return new Date(value).toLocaleString([], {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return (
    <div className="admin-content">
      <div className="admin-intro">
        <div>
          <h2>Driver Activity Logs</h2>
          <p>
            {canViewAll
              ? "Monitor driver assignments, trip updates and attendance activities."
              : "Review your recorded trip and attendance activities."}
          </p>
        </div>

        <button
          className="refresh-button"
          onClick={fetchActivities}
          disabled={loading}
        >
          ↻ {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="admin-stats">
        <div className="stat-card">
          <span className="stat-icon orange">📋</span>
          <div>
            <p>Total Activities</p>
            <strong>{activities.length}</strong>
          </div>
        </div>

        <div className="stat-card">
          <span className="stat-icon blue">🚚</span>
          <div>
            <p>Trip Activities</p>
            <strong>
              {activities.filter((item) =>
                item.activity_type.startsWith("trip_")
              ).length}
            </strong>
          </div>
        </div>

        <div className="stat-card">
          <span className="stat-icon green">🕒</span>
          <div>
            <p>Attendance Activities</p>
            <strong>
              {activities.filter((item) =>
                item.activity_type.startsWith("attendance_")
              ).length}
            </strong>
          </div>
        </div>
      </div>

      <section className="admin-panel">
        <div className="panel-heading">
          <div>
            <h3>Activity History</h3>
            <p>
              {filteredActivities.length} activity record(s)
            </p>
          </div>
        </div>

        {canViewAll && (
          <div className="admin-form-group">
            <label htmlFor="activity-driver-filter">
              Filter by driver
            </label>
            <select
              id="activity-driver-filter"
              value={selectedDriver}
              onChange={(event) =>
                setSelectedDriver(event.target.value)
              }
            >
              <option value="all">All Drivers</option>
              {drivers.map((driver) => (
                <option
                  key={driver.user_id}
                  value={String(driver.user_id)}
                >
                  {driver.full_name} (#{driver.user_id})
                </option>
              ))}
            </select>
          </div>
        )}

        {error && <div className="admin-error">{error}</div>}

        {loading ? (
          <p>Loading activity records...</p>
        ) : !error && filteredActivities.length === 0 ? (
          <p className="table-message">
            No activity records found.
          </p>
        ) : (
          !error && (
            <div className="user-table-wrap">
              <table className="user-table">
                <thead>
                  <tr>
                    <th>Activity</th>
                    {canViewAll && <th>Driver</th>}
                    <th>Description</th>
                    <th>Related Record</th>
                    <th>Performed By</th>
                    <th>Date & Time</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredActivities.map((activity) => (
                    <tr key={activity.activity_id}>
                      <td>
                        <strong>
                          {activityLabels[activity.activity_type] ||
                            activity.activity_type}
                        </strong>
                      </td>

                      {canViewAll && (
                        <td>
                          {getDriverName(activity.driver_id)}
                        </td>
                      )}

                      <td>{activity.description}</td>

                      <td>
                        {activity.related_entity_type
                          ? `${activity.related_entity_type} #${activity.related_entity_id}`
                          : "—"}
                      </td>

                      <td>#{activity.performed_by_user_id}</td>

                      <td>{formatDate(activity.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>
    </div>
  );
}

export default DriverActivity;
