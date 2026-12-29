
import { useCallback, useEffect, useState } from "react";
import "./FuelManagement.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function getLocalDateTime() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 16);
}

async function apiRequest(endpoint, options = {}) {
  const token = localStorage.getItem("fleetflow_token");

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : "The request could not be completed."
    );
  }

  return data;
}

function formatCurrency(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatNumber(value, digits = 2) {
  return Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-IN");
}

function FuelManagement({ userRole }) {
  const canManage = ["admin", "fleet_manager"].includes(userRole);

  const [records, setRecords] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [analytics, setAnalytics] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [form, setForm] = useState({
    vehicle_id: "",
    recorded_at: getLocalDateTime(),
    quantity_litres: "",
    cost: "",
    odometer_km: "",
    is_full_tank: false,
    fuel_station: "",
    notes: "",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [recordsData, analyticsData, vehiclesData] = await Promise.all([
        apiRequest("/fuel/records"),
        apiRequest("/fuel/analytics"),
        apiRequest("/fleet/vehicles"),
      ]);

      setRecords(Array.isArray(recordsData) ? recordsData : []);
      setAnalytics(analyticsData || {});
      setVehicles(Array.isArray(vehiclesData) ? vehiclesData : []);
    } catch (err) {
      setError(err.message || "Unable to load fuel monitoring information.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function handleChange(event) {
    const { name, value, type, checked } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!form.vehicle_id) {
      setError("Please select a vehicle.");
      return;
    }

    if (
      !form.recorded_at ||
      !form.quantity_litres ||
      !form.cost ||
      !form.odometer_km
    ) {
      setError("Please complete all required fuel entry fields.");
      return;
    }

    if (
      Number(form.quantity_litres) <= 0 ||
      Number(form.cost) < 0 ||
      Number(form.odometer_km) < 0
    ) {
      setError("Enter valid fuel quantity, cost and odometer readings.");
      return;
    }

    setSubmitting(true);

    try {
      await apiRequest("/fuel/records", {
        method: "POST",
        body: JSON.stringify({
          vehicle_id: Number(form.vehicle_id),
          recorded_at: new Date(form.recorded_at).toISOString(),
          quantity_litres: Number(form.quantity_litres),
          cost: Number(form.cost),
          odometer_km: Number(form.odometer_km),
          is_full_tank: form.is_full_tank,
          fuel_station: form.fuel_station.trim() || null,
          notes: form.notes.trim() || null,
        }),
      });

      setSuccess("Fuel record saved successfully.");

      setForm({
        vehicle_id: "",
        recorded_at: getLocalDateTime(),
        quantity_litres: "",
        cost: "",
        odometer_km: "",
        is_full_tank: false,
        fuel_station: "",
        notes: "",
      });

      await loadData();
    } catch (err) {
      setError(err.message || "Unable to save the fuel record.");
    } finally {
      setSubmitting(false);
    }
  }

  const totalRecords = analytics?.total_records ?? records.length;

  const totalLitres =
    analytics?.total_litres ??
    analytics?.total_quantity_litres ??
    analytics?.total_fuel_litres ??
    0;

  const totalCost =
    analytics?.total_fuel_cost ??
    analytics?.total_cost ??
    0;

  const averageCostPerLitre =
    Number(totalLitres) > 0
      ? Number(totalCost) / Number(totalLitres)
      : 0;

  // Match the exact structure returned by GET /fuel/analytics.
  const vehicleBreakdown = analytics?.vehicle_summaries ?? [];

  const vehicleName = (vehicleId) => {
    const vehicle = vehicles.find(
      (item) => item.vehicle_id === vehicleId
    );

    return vehicle?.registration_number || `Vehicle #${vehicleId}`;
  };

  return (
    <div className="admin-content fuel-page">
      <div className="admin-intro">
        <div>
          <h2>Fuel Monitoring</h2>
          <p>
            Monitor recorded fuel consumption, refuelling costs and vehicle-wise
            fuel information.
          </p>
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

      <div className="fuel-stat-grid">
        <div className="fuel-stat-card">
          <div className="fuel-stat-icon fuel-orange">⛽</div>
          <div>
            <p>Total Fuel Recorded</p>
            <strong>
              {loading ? "..." : `${formatNumber(totalLitres)} L`}
            </strong>
          </div>
        </div>

        <div className="fuel-stat-card">
          <div className="fuel-stat-icon fuel-green">💰</div>
          <div>
            <p>Total Fuel Cost</p>
            <strong>{loading ? "..." : formatCurrency(totalCost)}</strong>
          </div>
        </div>

        <div className="fuel-stat-card">
          <div className="fuel-stat-icon fuel-blue">🧾</div>
          <div>
            <p>Fuel Entries</p>
            <strong>{loading ? "..." : totalRecords}</strong>
          </div>
        </div>

        <div className="fuel-stat-card">
          <div className="fuel-stat-icon fuel-purple">📊</div>
          <div>
            <p>Average Cost / Litre</p>
            <strong>
              {loading ? "..." : formatCurrency(averageCostPerLitre)}
            </strong>
          </div>
        </div>
      </div>

      {canManage && (
        <section className="admin-panel fuel-form-panel">
          <div className="panel-heading">
            <div>
              <h3>⛽ Record Fuel Refill</h3>
              <p>
                Enter an actual refuelling transaction for a registered vehicle.
              </p>
            </div>
          </div>

          {vehicles.length === 0 && !loading && (
            <p className="fuel-empty-notice">
              No vehicles are currently available. Register a vehicle before
              recording fuel.
            </p>
          )}

          <form className="fuel-entry-form" onSubmit={handleSubmit}>
            <div className="fuel-form-grid">
              <div className="admin-form-group">
                <label htmlFor="fuel-vehicle">Vehicle *</label>
                <select
                  id="fuel-vehicle"
                  name="vehicle_id"
                  value={form.vehicle_id}
                  onChange={handleChange}
                  required
                >
                  <option value="">Select a vehicle</option>
                  {vehicles.map((vehicle) => (
                    <option
                      key={vehicle.vehicle_id}
                      value={vehicle.vehicle_id}
                    >
                      {vehicle.registration_number} — {vehicle.vehicle_type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="admin-form-group">
                <label htmlFor="fuel-recorded-at">
                  Refuelling date and time *
                </label>
                <input
                  id="fuel-recorded-at"
                  type="datetime-local"
                  name="recorded_at"
                  value={form.recorded_at}
                  max={getLocalDateTime()}
                  onChange={handleChange}
                  required
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="fuel-quantity">Fuel quantity (litres) *</label>
                <input
                  id="fuel-quantity"
                  type="number"
                  name="quantity_litres"
                  value={form.quantity_litres}
                  onChange={handleChange}
                  min="0.01"
                  step="0.01"
                  placeholder="Enter litres"
                  required
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="fuel-cost">Total cost (₹) *</label>
                <input
                  id="fuel-cost"
                  type="number"
                  name="cost"
                  value={form.cost}
                  onChange={handleChange}
                  min="0"
                  step="0.01"
                  placeholder="Enter amount"
                  required
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="fuel-odometer">Odometer reading (km) *</label>
                <input
                  id="fuel-odometer"
                  type="number"
                  name="odometer_km"
                  value={form.odometer_km}
                  onChange={handleChange}
                  min="0"
                  step="0.01"
                  placeholder="Current odometer"
                  required
                />
              </div>

              <div className="admin-form-group">
                <label htmlFor="fuel-station">Fuel station</label>
                <input
                  id="fuel-station"
                  type="text"
                  name="fuel_station"
                  value={form.fuel_station}
                  onChange={handleChange}
                  maxLength={150}
                  placeholder="Station name"
                />
              </div>
            </div>

            <div className="fuel-checkbox-row">
              <label>
                <input
                  type="checkbox"
                  name="is_full_tank"
                  checked={form.is_full_tank}
                  onChange={handleChange}
                />
                <span>This refill filled the tank completely</span>
              </label>
              <small>
                Full-tank entries are used by the backend for fuel-efficiency
                calculations.
              </small>
            </div>

            <div className="admin-form-group fuel-notes-field">
              <label htmlFor="fuel-notes">Notes</label>
              <textarea
                id="fuel-notes"
                name="notes"
                value={form.notes}
                onChange={handleChange}
                maxLength={1000}
                rows={3}
                placeholder="Optional notes about this refuelling entry"
              />
            </div>

            <button
              className="create-user-button fuel-submit-button"
              type="submit"
              disabled={submitting || vehicles.length === 0}
            >
              {submitting ? "Saving fuel record..." : "Save Fuel Record"}
            </button>
          </form>
        </section>
      )}

      <section className="admin-panel fuel-breakdown-panel">
        <div className="panel-heading">
          <div>
            <h3>Vehicle-wise Fuel Analytics</h3>
            <p>
              Fuel totals grouped by vehicle using the available backend
              analytics.
            </p>
          </div>
        </div>

        {loading ? (
          <p>Loading vehicle analytics...</p>
        ) : vehicleBreakdown.length > 0 ? (
          <div className="user-table-wrap">
            <table className="user-table">
              <thead>
                <tr>
                  <th>Vehicle</th>
                  <th>Fuel Used (L)</th>
                  <th>Total Cost</th>
                  <th>Records</th>
                  <th>Average Efficiency</th>
                </tr>
              </thead>
              <tbody>
                {vehicleBreakdown.map((item) => (
                  <tr key={item.vehicle_id}>
                    <td>
                      <strong>
                        {item.registration_number ||
                          vehicleName(item.vehicle_id)}
                      </strong>
                    </td>
                    <td>{formatNumber(item.total_litres)} L</td>
                    <td>{formatCurrency(item.total_cost)}</td>
                    <td>{item.fuel_records ?? "—"}</td>
                    <td>
                      {item.average_fuel_efficiency_km_per_litre != null
                        ? `${formatNumber(
                            item.average_fuel_efficiency_km_per_litre
                          )} km/L`
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="table-message">
            No vehicle-wise fuel analytics are available yet. They will appear
            when fuel records have been recorded.
          </p>
        )}
      </section>

      <section className="admin-panel fuel-history-panel">
        <div className="panel-heading">
          <div>
            <h3>Refuelling History</h3>
            <p>Fuel entries retrieved from the FleetFlow database.</p>
          </div>
          <span className="record-count">{records.length} record(s)</span>
        </div>

        {loading ? (
          <p>Loading fuel records...</p>
        ) : records.length > 0 ? (
          <div className="user-table-wrap">
            <table className="user-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Vehicle</th>
                  <th>Quantity</th>
                  <th>Cost</th>
                  <th>Odometer</th>
                  <th>Full Tank</th>
                  <th>Fuel Station</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.fuel_log_id}>
                    <td>{formatDate(record.recorded_at)}</td>
                    <td>
                      <strong>
                        {record.registration_number ||
                          vehicleName(record.vehicle_id)}
                      </strong>
                    </td>
                    <td>{formatNumber(record.quantity_litres)} L</td>
                    <td>{formatCurrency(record.cost)}</td>
                    <td>{formatNumber(record.odometer_km)} km</td>
                    <td>{record.is_full_tank ? "Yes" : "No"}</td>
                    <td>{record.fuel_station || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="table-message">
            No fuel records have been entered yet. This section will display
            fuel records after they are saved.
          </p>
        )}
      </section>
    </div>
  );
}

export default FuelManagement;
