
import { formatDisplayLabel } from "./formatDisplayLabel";
import { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function VehicleManagement({ onVehiclesChanged }) {
  const [vehicles, setVehicles] = useState([]);
  const [drivers, setDrivers] = useState([]);

  const [registrationNumber, setRegistrationNumber] = useState("");
  const [vehicleType, setVehicleType] = useState("");
  const [capacity, setCapacity] = useState("");
  const [fuelType, setFuelType] = useState("");
  const [driverId, setDriverId] = useState("");
  const [status, setStatus] = useState("available");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function loadData() {
    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [vehicleResponse, driverResponse] = await Promise.all([
        fetch(`${API_URL}/fleet/vehicles`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),
        fetch(`${API_URL}/fleet/drivers`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }),
      ]);

      const vehicleData = await vehicleResponse.json();
      const driverData = await driverResponse.json();

      if (!vehicleResponse.ok) {
        throw new Error(vehicleData.detail || "Unable to load vehicles.");
      }

      if (!driverResponse.ok) {
        throw new Error(driverData.detail || "Unable to load drivers.");
      }

      setVehicles(vehicleData);
      setDrivers(driverData);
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
    loadData();
  }, []);

  async function handleRegisterVehicle(event) {
    event.preventDefault();

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const token = localStorage.getItem("fleetflow_token");

      if (!token) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      const response = await fetch(`${API_URL}/fleet/vehicles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          registration_number: registrationNumber.trim().toUpperCase(),
          vehicle_type: vehicleType.trim(),
          capacity: Number(capacity),
          fuel_type: fuelType,
          assigned_driver_id: driverId ? Number(driverId) : null,
          current_status: status,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to register vehicle.");
      }

      setSuccess(
        `Vehicle ${data.registration_number} registered successfully.`
      );

      setRegistrationNumber("");
      setVehicleType("");
      setCapacity("");
      setFuelType("");
      setDriverId("");
      setStatus("available");

      await loadData();

      if (onVehiclesChanged) {
        await onVehiclesChanged();
      }
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to the FleetFlow server."
          : err.message
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-content">
      <div className="admin-intro">
        <div>
          <h2>Vehicle Management</h2>
          <p>Register vehicles and manage their fleet information.</p>
        </div>

        <button
          type="button"
          className="refresh-button"
          onClick={loadData}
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

      {success && (
        <div className="admin-success" role="status">
          {success}
        </div>
      )}

      <div className="admin-grid">
        <section className="admin-panel create-user-panel">
          <div className="panel-heading">
            <div>
              <h3>Register New Vehicle</h3>
              <p>Enter the details of the vehicle.</p>
            </div>
            <span className="add-user-icon">＋</span>
          </div>

          <form
            className="create-user-form"
            onSubmit={handleRegisterVehicle}
          >
            <div className="admin-form-group">
              <label htmlFor="registrationNumber">
                Registration Number
              </label>
              <input
                id="registrationNumber"
                type="text"
                placeholder="e.g. KL01AB1234"
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
                maxLength={30}
                required
              />
            </div>

            <div className="admin-form-group">
              <label htmlFor="vehicleType">Vehicle Type</label>
              <select
                id="vehicleType"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                required
              >
                <option value="">Select vehicle type</option>
                <option value="Truck">Truck</option>
                <option value="Mini Truck">Mini Truck</option>
                <option value="Van">Van</option>
                <option value="Car">Car</option>
                <option value="Bus">Bus</option>
                <option value="Trailer">Trailer</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div className="admin-form-group">
              <label htmlFor="capacity">Capacity</label>
              <input
                id="capacity"
                type="number"
                placeholder="Enter capacity"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                min="0.01"
                step="any"
                required
              />
            </div>

            <div className="admin-form-group">
              <label htmlFor="fuelType">Fuel Type</label>
              <select
                id="fuelType"
                value={fuelType}
                onChange={(e) => setFuelType(e.target.value)}
                required
              >
                <option value="">Select fuel type</option>
                <option value="Diesel">Diesel</option>
                <option value="Petrol">Petrol</option>
                <option value="Electric">Electric</option>
                <option value="CNG">CNG</option>
                <option value="Hybrid">Hybrid</option>
              </select>
            </div>

            <div className="admin-form-group">
              <label htmlFor="assignedDriver">Assign Driver</label>
              <select
                id="assignedDriver"
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
              >
                <option value="">Unassigned</option>

                {drivers.map((driver) => (
                  <option key={driver.user_id} value={driver.user_id}>
                    {driver.full_name} ({driver.email})
                  </option>
                ))}
              </select>

              {drivers.length === 0 && (
                <small>No active Driver accounts available.</small>
              )}
            </div>

            <div className="admin-form-group">
              <label htmlFor="vehicleStatus">Vehicle Status</label>
              <select
                id="vehicleStatus"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="available">Available</option>
                <option value="on_trip">On Trip</option>
                <option value="under_maintenance">
                  Under Maintenance
                </option>
                <option value="inactive">Inactive</option>
              </select>
            </div>

            <button
              className="create-user-button"
              type="submit"
              disabled={saving}
            >
              {saving ? "Registering..." : "Register Vehicle"}
              {!saving && <span>→</span>}
            </button>
          </form>

          <p className="form-security-note">
            Vehicle information is stored in the FleetFlow PostgreSQL database.
          </p>
        </section>

        <section className="admin-panel user-list-panel">
          <div className="panel-heading">
            <div>
              <h3>Registered Vehicles</h3>
              <p>Vehicles currently stored in the database.</p>
            </div>

            <span className="record-count">
              {vehicles.length} vehicles
            </span>
          </div>

          {loading ? (
            <div className="table-message">
              <div className="loader" />
              <p>Loading vehicles...</p>
            </div>
          ) : (
            <div className="user-table-wrap">
              <table className="user-table">
                <thead>
                  <tr>
                    <th>Vehicle ID</th>
                    <th>Registration No.</th>
                    <th>Type</th>
                    <th>Capacity</th>
                    <th>Fuel</th>
                    <th>Driver</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>
                  {vehicles.map((vehicle) => {
                    const assignedDriver = drivers.find(
                      (driver) =>
                        Number(driver.user_id) ===
                        Number(vehicle.assigned_driver_id)
                    );

                    const driverName = assignedDriver
                      ? assignedDriver.full_name
                      : vehicle.assigned_driver_id
                        ? `Driver #${vehicle.assigned_driver_id}`
                        : "Unassigned";

                    return (
                      <tr key={vehicle.vehicle_id}>
                        <td>
                          <strong>{vehicle.vehicle_id}</strong>
                        </td>

                        <td>
                          <strong>{vehicle.registration_number}</strong>
                        </td>

                        <td>{vehicle.vehicle_type}</td>
                        <td>{vehicle.capacity}</td>
                        <td>{vehicle.fuel_type}</td>
                        <td>{driverName}</td>

                        <td>
                          <span
                            className={`status-pill ${
                              vehicle.current_status === "available" ||
                              vehicle.current_status === "on_trip"
                                ? "is-active"
                                : "is-inactive"
                            }`}
                          >
                            {formatDisplayLabel(vehicle.current_status)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {vehicles.length === 0 && (
                <div className="table-message">
                  <p>No vehicles registered yet.</p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default VehicleManagement;
