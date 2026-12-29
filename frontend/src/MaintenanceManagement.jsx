import { useCallback, useEffect, useMemo, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function authHeaders(json = false) {
  const headers = {
    Authorization: `Bearer ${localStorage.getItem("fleetflow_token")}`,
  };
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusLabel(value) {
  return (value || "").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function MaintenanceManagement({ userRole }) {
  const canManage = ["admin", "fleet_manager"].includes(userRole);
  const [records, setRecords] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({
    vehicle_id: "",
    maintenance_type: "Oil Change",
    description: "",
    scheduled_start: "",
    scheduled_end: "",
    cost: "",
    service_provider: "",
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const requests = [
        fetch(`${API_URL}/maintenance/`, { headers: authHeaders() }),
      ];
      if (canManage) {
        requests.push(fetch(`${API_URL}/fleet/vehicles`, { headers: authHeaders() }));
      }
      const responses = await Promise.all(requests);
      const maintenanceData = await responses[0].json();
      if (!responses[0].ok) {
        throw new Error(maintenanceData.detail || "Unable to load maintenance records.");
      }
      setRecords(Array.isArray(maintenanceData) ? maintenanceData : []);
      if (canManage) {
        const vehicleData = await responses[1].json();
        if (!responses[1].ok) {
          throw new Error(vehicleData.detail || "Unable to load vehicles.");
        }
        setVehicles(Array.isArray(vehicleData) ? vehicleData : []);
      }
    } catch (err) {
      setError(err.message || "Unable to load maintenance information.");
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const summary = useMemo(() => ({
    scheduled: records.filter((item) => item.status === "scheduled").length,
    inProgress: records.filter((item) => item.status === "in_progress").length,
    completed: records.filter((item) => item.status === "completed").length,
  }), [records]);

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function createRecord(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");

    try {
      const payload = {
        vehicle_id: Number(form.vehicle_id),
        maintenance_type: form.maintenance_type.trim(),
        description: form.description.trim(),
        scheduled_start: new Date(form.scheduled_start).toISOString(),
        scheduled_end: new Date(form.scheduled_end).toISOString(),
        service_provider: form.service_provider.trim() || null,
        cost: form.cost === "" ? null : Number(form.cost),
      };

      const response = await fetch(`${API_URL}/maintenance/`, {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(typeof data.detail === "string" ? data.detail : "Unable to create maintenance record.");
      }

      setMessage(`Maintenance record #${data.maintenance_id} was created.`);
      setForm({
        vehicle_id: "",
        maintenance_type: "Oil Change",
        description: "",
        scheduled_start: "",
        scheduled_end: "",
        cost: "",
        service_provider: "",
      });
      await fetchData();
    } catch (err) {
      setError(err.message || "Unable to create maintenance record.");
    } finally {
      setSaving(false);
    }
  }

  async function updateStatus(record, nextStatus) {
    setUpdatingId(record.maintenance_id);
    setError("");
    setMessage("");
    try {
      const payload = { status: nextStatus };
      if (nextStatus === "completed" && record.cost != null) {
        payload.cost = Number(record.cost);
      }
      const response = await fetch(
        `${API_URL}/maintenance/${record.maintenance_id}/status`,
        {
          method: "PATCH",
          headers: authHeaders(true),
          body: JSON.stringify(payload),
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(typeof data.detail === "string" ? data.detail : "Unable to update maintenance status.");
      }
      setMessage(`Maintenance record #${record.maintenance_id} updated to ${statusLabel(nextStatus)}.`);
      await fetchData();
    } catch (err) {
      setError(err.message || "Unable to update maintenance status.");
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="admin-content maintenance-page">
      <div className="admin-intro">
        <div>
          <h2>Maintenance Management</h2>
          <p>Schedule vehicle servicing and track maintenance progress.</p>
        </div>
        <button className="refresh-button" onClick={fetchData} disabled={loading}>
          ↻ {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>

      <div className="maintenance-stats">
        <div className="maintenance-stat-card">
          <span>Scheduled</span><strong>{summary.scheduled}</strong>
        </div>
        <div className="maintenance-stat-card">
          <span>In progress</span><strong>{summary.inProgress}</strong>
        </div>
        <div className="maintenance-stat-card">
          <span>Completed</span><strong>{summary.completed}</strong>
        </div>
        <div className="maintenance-stat-card">
          <span>Total records</span><strong>{records.length}</strong>
        </div>
      </div>

      {error && <div className="shipment-error">{error}</div>}
      {message && <div className="shipment-success">{message}</div>}

      {canManage && (
        <section className="admin-panel maintenance-form-panel">
          <div className="panel-heading">
            <div>
              <h3>Schedule Maintenance</h3>
              <p>Create a maintenance record for a registered vehicle.</p>
            </div>
          </div>
          <form onSubmit={createRecord}>
            <div className="maintenance-form-grid">
              <div className="admin-form-group">
                <label htmlFor="maintenance-vehicle">Vehicle</label>
                <select id="maintenance-vehicle" name="vehicle_id" value={form.vehicle_id} onChange={updateField} required>
                  <option value="">Select vehicle</option>
                  {vehicles.map((vehicle) => (
                    <option key={vehicle.vehicle_id} value={vehicle.vehicle_id}>
                      {vehicle.registration_number} — {vehicle.vehicle_type} ({statusLabel(vehicle.current_status)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="admin-form-group">
                <label htmlFor="maintenance-type">Maintenance type</label>
                <select id="maintenance-type" name="maintenance_type" value={form.maintenance_type} onChange={updateField} required>
                  <option value="Oil Change">Oil Change</option>
                  <option value="Tire Replacement">Tire Replacement</option>
                  <option value="Engine Service">Engine Service</option>
                  <option value="Brake Service">Brake Service</option>
                  <option value="General Inspection">General Inspection</option>
                </select>
              </div>
              <div className="admin-form-group">
                <label htmlFor="maintenance-start">Scheduled start</label>
                <input id="maintenance-start" type="datetime-local" name="scheduled_start" value={form.scheduled_start} onChange={updateField} required />
              </div>
              <div className="admin-form-group">
                <label htmlFor="maintenance-end">Scheduled end</label>
                <input id="maintenance-end" type="datetime-local" name="scheduled_end" value={form.scheduled_end} onChange={updateField} required min={form.scheduled_start || undefined} />
              </div>
              <div className="admin-form-group">
                <label htmlFor="maintenance-provider">Service provider (optional)</label>
                <input id="maintenance-provider" name="service_provider" value={form.service_provider} onChange={updateField} maxLength={150} placeholder="Workshop or service centre" />
              </div>
              <div className="admin-form-group">
                <label htmlFor="maintenance-cost">Estimated cost (optional)</label>
                <input id="maintenance-cost" type="number" name="cost" value={form.cost} onChange={updateField} min="0" step="0.01" placeholder="0.00" />
              </div>
              <div className="admin-form-group maintenance-description">
                <label htmlFor="maintenance-description">Description</label>
                <textarea id="maintenance-description" name="description" value={form.description} onChange={updateField} required minLength={2} placeholder="Describe the required service or repair." />
              </div>
            </div>
            <button className="create-user-button maintenance-submit" type="submit" disabled={saving || vehicles.length === 0}>
              {saving ? "Scheduling..." : "＋ Schedule Maintenance"}
            </button>
            {vehicles.length === 0 && !loading && (
              <p className="maintenance-help">No vehicles are available to select. Register a vehicle first.</p>
            )}
          </form>
        </section>
      )}

      <section className="admin-panel">
        <div className="panel-heading">
          <div>
            <h3>Maintenance Records</h3>
            <p>Records stored in the FleetFlow database.</p>
          </div>
          <span className="record-count">{records.length} records</span>
        </div>
        {loading ? (
          <p className="table-message">Loading maintenance records...</p>
        ) : records.length === 0 ? (
          <p className="table-message">No maintenance records found.</p>
        ) : (
          <div className="user-table-wrap">
            <table className="user-table maintenance-table">
              <thead>
                <tr>
                  <th>Vehicle</th><th>Type / Description</th><th>Scheduled</th>
                  <th>Status</th><th>Cost</th>{canManage && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {records.map((record) => {
                  const vehicle = vehicles.find((item) => item.vehicle_id === record.vehicle_id);
                  return (
                    <tr key={record.maintenance_id}>
                      <td><strong>{vehicle?.registration_number || `Vehicle #${record.vehicle_id}`}</strong></td>
                      <td>
                        <strong>{statusLabel(record.maintenance_type)}</strong>
                        <small className="maintenance-description-cell">{record.description}</small>
                        {record.service_provider && <small className="maintenance-description-cell">{record.service_provider}</small>}
                      </td>
                      <td>{formatDate(record.scheduled_start)}<small className="maintenance-description-cell">to {formatDate(record.scheduled_end)}</small></td>
                      <td><span className={`maintenance-status status-${record.status}`}>{statusLabel(record.status)}</span></td>
                      <td>{record.cost == null ? "—" : `₹${Number(record.cost).toLocaleString("en-IN")}`}</td>
                      {canManage && (
                        <td>
                          <div className="maintenance-actions">
                            {record.status === "scheduled" && (
                              <>
                                <button disabled={updatingId === record.maintenance_id} onClick={() => updateStatus(record, "in_progress")}>Start</button>
                                <button className="maintenance-cancel" disabled={updatingId === record.maintenance_id} onClick={() => updateStatus(record, "cancelled")}>Cancel</button>
                              </>
                            )}
                            {record.status === "in_progress" && (
                              <>
                                <button disabled={updatingId === record.maintenance_id} onClick={() => updateStatus(record, "completed")}>Complete</button>
                                <button className="maintenance-cancel" disabled={updatingId === record.maintenance_id} onClick={() => updateStatus(record, "cancelled")}>Cancel</button>
                              </>
                            )}
                            {updatingId === record.maintenance_id && <small>Updating…</small>}
                          </div>
                        </td>
                      )}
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
