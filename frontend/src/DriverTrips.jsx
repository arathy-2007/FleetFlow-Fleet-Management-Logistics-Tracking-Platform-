import { formatDisplayLabel } from "./formatDisplayLabel";
import { useCallback, useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function DriverTrips() {
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadTrips = useCallback(async () => {
    const token = localStorage.getItem("fleetflow_token");
    try {
      const response = await fetch(`${API_URL}/trips/my`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to load assigned trips.");
      setTrips(data);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTrips(); }, [loadTrips]);

  async function updateStatus(tripId, status) {
    const token = localStorage.getItem("fleetflow_token");
    setBusyId(tripId);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`${API_URL}/trips/${tripId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to update trip.");
      setMessage(`Trip #${tripId} updated successfully.`);
      await loadTrips();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="admin-content driver-trips-page">
      <div className="admin-intro">
        <div><h2>My Assigned Trips</h2><p>Review your trip assignments and update delivery progress.</p></div>
        <button className="refresh-button" onClick={loadTrips}>↻ Refresh</button>
      </div>
      {error && <div className="admin-error" role="alert">{error}</div>}
      {message && <div className="admin-success" role="status">{message}</div>}
      {loading ? <section className="admin-panel">Loading assigned trips...</section> : trips.length === 0 ? (
        <section className="admin-panel"><h3>No trips assigned</h3><p>Your assigned trips will appear here.</p></section>
      ) : (
        <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>Trip</th><th>Shipment</th><th>Vehicle</th><th>Scheduled start</th><th>Scheduled end</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>{trips.map((trip) => <tr key={trip.trip_id}>
            <td>#{trip.trip_id}</td><td>#{trip.shipment_id}</td><td>#{trip.vehicle_id}</td>
            <td>{new Date(trip.scheduled_start).toLocaleString()}</td><td>{new Date(trip.scheduled_end).toLocaleString()}</td>
            <td>{formatDisplayLabel(trip.status)}</td>
            <td className="driver-trip-actions">
              {trip.status === "scheduled" && <button disabled={busyId === trip.trip_id} onClick={() => updateStatus(trip.trip_id, "in_progress")}>Start trip</button>}
              {trip.status === "in_progress" && <button disabled={busyId === trip.trip_id} onClick={() => updateStatus(trip.trip_id, "completed")}>Complete trip</button>}
              {trip.status === "scheduled" && <button disabled={busyId === trip.trip_id} onClick={() => updateStatus(trip.trip_id, "cancelled")}>Cancel</button>}
              {!["scheduled", "in_progress"].includes(trip.status) && "—"}
            </td>
          </tr>)}</tbody>
        </table></div>
      )}
    </div>
  );
}
