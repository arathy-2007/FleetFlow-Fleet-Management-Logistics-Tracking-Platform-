
import { formatDisplayLabel } from "./formatDisplayLabel";
import { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function TripManagement() {
  const [trips, setTrips] = useState([]);
  const [shipments, setShipments] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);

  const [shipmentId, setShipmentId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [scheduledStart, setScheduledStart] = useState("");
  const [scheduledEnd, setScheduledEnd] = useState("");

  const [selectedDrivers, setSelectedDrivers] = useState({});
  const [reassigningTripId, setReassigningTripId] = useState(null);
  const [updatingTripId, setUpdatingTripId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadTripData() {
    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    const headers = {
      Authorization: `Bearer ${token}`,
    };

    try {
      const [
        tripsResponse,
        shipmentsResponse,
        vehiclesResponse,
        driversResponse,
      ] = await Promise.all([
        fetch(`${API_URL}/trips/`, { headers }),
        fetch(`${API_URL}/shipments/`, { headers }),
        fetch(`${API_URL}/fleet/vehicles`, { headers }),
        fetch(`${API_URL}/fleet/drivers`, { headers }),
      ]);

      const responses = [
        tripsResponse,
        shipmentsResponse,
        vehiclesResponse,
        driversResponse,
      ];

      const results = await Promise.all(
        responses.map((response) => response.json())
      );

      const failedResponse = responses.findIndex(
        (response) => !response.ok
      );

      if (failedResponse !== -1) {
        throw new Error(
          results[failedResponse].detail ||
            "Unable to load trip scheduling information."
        );
      }

      setTrips(results[0]);
      setShipments(results[1]);
      setVehicles(results[2]);
      setDrivers(results[3]);
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to the FleetFlow server."
          : err.message
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTripData();
  }, []);

  async function handleCreateTrip(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (!shipmentId || !vehicleId || !driverId) {
      setError("Please select a shipment, vehicle and driver.");
      return;
    }

    if (!scheduledStart || !scheduledEnd) {
      setError("Please enter both scheduled dates and times.");
      return;
    }

    if (new Date(scheduledEnd) <= new Date(scheduledStart)) {
      setError("Scheduled end time must be later than start time.");
      return;
    }

    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      return;
    }

    setCreating(true);

    try {
      const response = await fetch(`${API_URL}/trips/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          shipment_id: Number(shipmentId),
          vehicle_id: Number(vehicleId),
          driver_id: Number(driverId),
          scheduled_start: new Date(scheduledStart).toISOString(),
          scheduled_end: new Date(scheduledEnd).toISOString(),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to schedule the trip.");
      }

      setMessage(`Trip #${data.trip_id} scheduled successfully.`);

      setShipmentId("");
      setVehicleId("");
      setDriverId("");
      setScheduledStart("");
      setScheduledEnd("");

      await loadTripData();
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to the FleetFlow server."
          : err.message
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleReassignDriver(trip) {
    setError("");
    setMessage("");

    const newDriverId = selectedDrivers[trip.trip_id];

    if (!newDriverId) {
      setError("Please select a driver before reassignment.");
      return;
    }

    if (Number(newDriverId) === trip.driver_id) {
      setError("This driver is already assigned to the trip.");
      return;
    }

    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      return;
    }

    setReassigningTripId(trip.trip_id);

    try {
      const response = await fetch(
        `${API_URL}/trips/${trip.trip_id}/driver`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            driver_id: Number(newDriverId),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to reassign the trip."
        );
      }

      setMessage(
        `Driver for Trip #${trip.trip_id} reassigned successfully.`
      );

      setSelectedDrivers((previous) => ({
        ...previous,
        [trip.trip_id]: "",
      }));

      await loadTripData();
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to the FleetFlow server."
          : err.message
      );
    } finally {
      setReassigningTripId(null);
    }
  }

  async function handleUpdateTripStatus(trip, newStatus) {
    setError("");
    setMessage("");

    const actionLabels = {
      in_progress: "start",
      completed: "complete",
      cancelled: "cancel",
    };

    const action = actionLabels[newStatus];

    if (!action) {
      setError("Invalid trip status action.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to ${action} Trip #${trip.trip_id}?`
    );

    if (!confirmed) return;

    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      return;
    }

    setUpdatingTripId(trip.trip_id);

    try {
      const response = await fetch(
        `${API_URL}/trips/${trip.trip_id}/status`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            status: newStatus,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Unable to update trip status."
        );
      }

      const statusLabels = {
        in_progress: "In Progress",
        completed: "Completed",
        cancelled: "Cancelled",
      };

      setMessage(
        `Trip #${trip.trip_id} successfully marked as ${statusLabels[newStatus]}.`
      );

      await loadTripData();
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to the FleetFlow server."
          : err.message
      );
    } finally {
      setUpdatingTripId(null);
    }
  }

  function getShipmentName(id) {
    const shipment = shipments.find(
      (item) => item.shipment_id === id
    );

    return shipment
      ? `#${id} - ${shipment.sender_name} → ${shipment.receiver_name}`
      : `Shipment #${id}`;
  }

  function getVehicleName(id) {
    const vehicle = vehicles.find(
      (item) => item.vehicle_id === id
    );

    return vehicle
      ? `${vehicle.registration_number} (${vehicle.vehicle_type})`
      : `Vehicle #${id}`;
  }

  function getDriverName(id) {
    const driver = drivers.find(
      (item) => item.user_id === id
    );

    return driver ? driver.full_name : `Driver #${id}`;
  }

  // Indian date format with 12-hour time and Asia/Kolkata timezone.
  function formatDate(value) {
    if (!value) return "Not available";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "Invalid date";
    }

    return date.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }

  function renderStatusActions(trip) {
    if (updatingTripId === trip.trip_id) {
      return <span className="form-security-note">Updating...</span>;
    }

    if (trip.status === "scheduled") {
      return (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="create-user-button"
            onClick={() =>
              handleUpdateTripStatus(trip, "in_progress")
            }
          >
            Start Trip
          </button>

          <button
            type="button"
            className="create-user-button"
            onClick={() =>
              handleUpdateTripStatus(trip, "cancelled")
            }
          >
            Cancel Trip
          </button>
        </div>
      );
    }

    if (trip.status === "in_progress") {
      return (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            className="create-user-button"
            onClick={() =>
              handleUpdateTripStatus(trip, "completed")
            }
          >
            Complete Trip
          </button>

          <button
            type="button"
            className="create-user-button"
            onClick={() =>
              handleUpdateTripStatus(trip, "cancelled")
            }
          >
            Cancel Trip
          </button>
        </div>
      );
    }

    if (trip.status === "completed") {
      return (
        <span className="form-security-note">
          Trip completed
        </span>
      );
    }

    if (trip.status === "cancelled") {
      return (
        <span className="form-security-note">
          Trip cancelled
        </span>
      );
    }

    return <span className="form-security-note">No actions available</span>;
  }

  return (
    <div className="admin-content">
      <div className="admin-intro">
        <div>
          <h2>Trip Scheduling</h2>
          <p>Assign shipments, vehicles and drivers to scheduled trips.</p>
        </div>

        <button
          className="refresh-button"
          onClick={loadTripData}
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

      <div className="admin-grid">
        <section className="admin-panel">
          <div className="panel-heading">
            <div>
              <h3>Schedule a New Trip</h3>
              <p>Select the shipment, vehicle, driver and schedule.</p>
            </div>
            <span className="add-user-icon">＋</span>
          </div>

          <form className="create-user-form" onSubmit={handleCreateTrip}>
            <div className="admin-form-group">
              <label htmlFor="tripShipment">Shipment</label>
              <select
                id="tripShipment"
                value={shipmentId}
                onChange={(event) => setShipmentId(event.target.value)}
                required
              >
                <option value="">Select a shipment</option>
                {shipments
                  .filter((item) => item.status === "created")
                  .map((item) => (
                    <option key={item.shipment_id} value={item.shipment_id}>
                      #{item.shipment_id} - {item.sender_name} → {item.receiver_name}
                    </option>
                  ))}
              </select>

              {shipments.filter((item) => item.status === "created").length === 0 && (
                <p className="form-security-note">
                  No unassigned shipments are currently available.
                </p>
              )}
            </div>

            <div className="admin-form-group">
              <label htmlFor="tripVehicle">Available vehicle</label>
              <select
                id="tripVehicle"
                value={vehicleId}
                onChange={(event) => setVehicleId(event.target.value)}
                required
              >
                <option value="">Select a vehicle</option>
                {vehicles
                  .filter((item) => item.current_status === "available")
                  .map((item) => (
                    <option key={item.vehicle_id} value={item.vehicle_id}>
                      {item.registration_number} - {item.vehicle_type}
                    </option>
                  ))}
              </select>
            </div>

            <div className="admin-form-group">
              <label htmlFor="tripDriver">Driver</label>
              <select
                id="tripDriver"
                value={driverId}
                onChange={(event) => setDriverId(event.target.value)}
                required
              >
                <option value="">Select a driver</option>
                {drivers.map((item) => (
                  <option key={item.user_id} value={item.user_id}>
                    {item.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="admin-form-group">
              <label htmlFor="scheduledStart">Scheduled start</label>
              <input
                id="scheduledStart"
                type="datetime-local"
                value={scheduledStart}
                onChange={(event) => setScheduledStart(event.target.value)}
                required
              />
            </div>

            <div className="admin-form-group">
              <label htmlFor="scheduledEnd">Scheduled end</label>
              <input
                id="scheduledEnd"
                type="datetime-local"
                value={scheduledEnd}
                onChange={(event) => setScheduledEnd(event.target.value)}
                min={scheduledStart || undefined}
                required
              />
            </div>

            <button
              className="create-user-button"
              type="submit"
              disabled={creating || loading}
            >
              {creating ? "Scheduling..." : "Schedule Trip"}
              {!creating && <span>→</span>}
            </button>
          </form>

          <p className="form-security-note">
            A shipment can be assigned only once while it is in the Created
            status. Vehicles and drivers with overlapping scheduled trips
            cannot be assigned again.
          </p>
        </section>

        <section className="admin-panel">
          <div className="panel-heading">
            <div>
              <h3>Scheduling Availability</h3>
              <p>Resources currently available for assignment.</p>
            </div>
          </div>

          <div className="create-user-form">
            <div className="admin-form-group">
              <label>Unassigned shipments</label>
              <strong>
                {shipments.filter((item) => item.status === "created").length}
              </strong>
            </div>

            <div className="admin-form-group">
              <label>Available vehicles</label>
              <strong>
                {vehicles.filter((item) => item.current_status === "available").length}
              </strong>
            </div>

            <div className="admin-form-group">
              <label>Active drivers</label>
              <strong>{drivers.length}</strong>
            </div>

            <div className="admin-form-group">
              <label>Total scheduled trips</label>
              <strong>
                {trips.filter((item) => item.status === "scheduled").length}
              </strong>
            </div>
          </div>
        </section>
      </div>

      <section
        className="admin-panel user-list-panel"
        style={{ marginTop: "25px" }}
      >
        <div className="panel-heading">
          <div>
            <h3>Scheduled Trips</h3>
            <p>View trip assignments and their current status.</p>
          </div>
          <span className="record-count">{trips.length} trips</span>
        </div>

        {loading ? (
          <div className="table-message">
            <div className="loader" />
            <p>Loading scheduled trips...</p>
          </div>
        ) : (
          <div className="user-table-wrap">
            <table className="user-table">
              <thead>
                <tr>
                  <th>Trip ID</th>
                  <th>Shipment</th>
                  <th>Vehicle</th>
                  <th>Driver</th>
                  <th>Scheduled Start</th>
                  <th>Scheduled End</th>
                  <th>Status</th>
                  <th>Driver Assignment</th>
                  <th>Status Actions</th>
                </tr>
              </thead>

              <tbody>
                {trips.map((trip) => (
                  <tr key={trip.trip_id}>
                    <td>
                      <strong>#{trip.trip_id}</strong>
                    </td>

                    <td>{getShipmentName(trip.shipment_id)}</td>

                    <td>{getVehicleName(trip.vehicle_id)}</td>

                    <td>{getDriverName(trip.driver_id)}</td>

                    <td>{formatDate(trip.scheduled_start)}</td>

                    <td>{formatDate(trip.scheduled_end)}</td>

                    <td>
                      <span
                        className={`status-pill ${
                          trip.status === "completed"
                            ? "is-active"
                            : trip.status === "cancelled"
                              ? "is-inactive"
                              : "is-active"
                        }`}
                      >
                        {formatDisplayLabel(trip.status)}
                      </span>
                    </td>

                    <td>
                      {trip.status === "scheduled" ? (
                        <div className="admin-form-group">
                          <select
                            aria-label={`Select new driver for trip ${trip.trip_id}`}
                            value={selectedDrivers[trip.trip_id] || ""}
                            onChange={(event) =>
                              setSelectedDrivers((previous) => ({
                                ...previous,
                                [trip.trip_id]: event.target.value,
                              }))
                            }
                            disabled={reassigningTripId === trip.trip_id}
                          >
                            <option value="">Select driver</option>

                            {drivers
                              .filter(
                                (driver) =>
                                  driver.user_id !== trip.driver_id
                              )
                              .map((driver) => (
                                <option
                                  key={driver.user_id}
                                  value={driver.user_id}
                                >
                                  {driver.full_name}
                                </option>
                              ))}
                          </select>

                          <button
                            type="button"
                            className="create-user-button"
                            onClick={() => handleReassignDriver(trip)}
                            disabled={
                              !selectedDrivers[trip.trip_id] ||
                              reassigningTripId === trip.trip_id
                            }
                          >
                            {reassigningTripId === trip.trip_id
                              ? "Reassigning..."
                              : "Reassign"}
                          </button>
                        </div>
                      ) : (
                        <span className="form-security-note">
                          Not available
                        </span>
                      )}
                    </td>

                    <td>{renderStatusActions(trip)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {trips.length === 0 && (
              <div className="table-message">
                <p>No trips have been scheduled yet.</p>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

export default TripManagement;
