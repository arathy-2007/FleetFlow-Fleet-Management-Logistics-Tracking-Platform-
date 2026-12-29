import { useEffect, useState } from "react";
import { formatDisplayLabel } from "./formatDisplayLabel";
import "./AnalyticsDashboard.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function formatNumber(value, digits = 1) {
  return Number(value ?? 0).toLocaleString("en-IN", {
    maximumFractionDigits: digits,
  });
}

function formatCurrency(value) {
  return `₹${formatNumber(value, 2)}`;
}

function StatCard({ label, value, detail }) {
  return (
    <div className="analytics-stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function BarChart({ title, items, valueSuffix = "" }) {
  const max = Math.max(1, ...items.map((item) => Number(item.value ?? 0)));

  return (
    <section className="analytics-panel">
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="analytics-empty">No data available yet.</p>
      ) : (
        <div className="analytics-bars">
          {items.map((item, index) => {
            const value = Number(item.value ?? 0);
            return (
              <div className="analytics-bar-row" key={`${item.label}-${index}`}>
                <span className="analytics-bar-label">{item.label}</span>
                <div className="analytics-bar-track">
                  <div
                    className="analytics-bar-fill"
                    style={{ width: `${Math.max(0, (value / max) * 100)}%` }}
                  />
                </div>
                <strong>{formatNumber(value)}{valueSuffix}</strong>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}


function DonutChart({ title, items }) {
  const total = items.reduce((sum, item) => sum + Math.max(0, Number(item.value ?? 0)), 0);
  let cursor = 0;
  const colors = ["#f28a35", "#315f91", "#36a37a", "#e0b14c", "#8b78bd", "#cf6b6b"];
  const segments = items.map((item, index) => {
    const value = Math.max(0, Number(item.value ?? 0));
    const start = total ? (cursor / total) * 100 : 0;
    cursor += value;
    const end = total ? (cursor / total) * 100 : 0;
    return { ...item, color: colors[index % colors.length], start, end, value };
  });
  const gradient = total
    ? `conic-gradient(${segments.filter((item) => item.value > 0).map((item) => `${item.color} ${item.start}% ${item.end}%`).join(", ")})`
    : "#edf1f6";

  return (
    <section className="analytics-panel analytics-donut-panel">
      <h3>{title}</h3>
      {total === 0 ? <p className="analytics-empty">No data available yet.</p> : (
        <div className="analytics-donut-layout">
          <div className="analytics-donut" style={{ background: gradient }} aria-label={`${total} total records`}>
            <div className="analytics-donut-hole"><strong>{formatNumber(total, 0)}</strong><span>Total</span></div>
          </div>
          <div className="analytics-donut-legend">
            {segments.map((item) => (
              <div className="analytics-legend-row" key={item.label}>
                <span className="analytics-legend-dot" style={{ background: item.color }} />
                <span>{item.label}</span>
                <strong>{formatNumber(item.value, 0)}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function statusItems(statusObject) {
  if (!statusObject || typeof statusObject !== "object") return [];
  return Object.entries(statusObject).map(([label, value]) => ({
    label: formatDisplayLabel(label),
    value: Number(value ?? 0),
  }));
}

function DashboardHeading({ title, subtitle, generatedAt }) {
  return (
    <div className="analytics-heading">
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      <span>
        Updated: {generatedAt ? new Date(generatedAt).toLocaleString() : "—"}
      </span>
    </div>
  );
}

function SystemMonitoringSummary() {
  const [system, setSystem] = useState({
    worker: "Checking",
    scheduler: "Checking",
    executions: "—",
  });

  useEffect(() => {
    let active = true;

    async function loadSystemStatus() {
      const token = localStorage.getItem("fleetflow_token");
      const headers = { Authorization: `Bearer ${token}` };

      try {
        const [statusResponse, historyResponse] = await Promise.all([
          fetch(`${API_URL}/background-jobs/status`, { headers }),
          fetch(`${API_URL}/background-jobs/history`, { headers }),
        ]);
        const [status, history] = await Promise.all([
          statusResponse.json(),
          historyResponse.json(),
        ]);

        if (!statusResponse.ok || !historyResponse.ok) {
          throw new Error("System status is unavailable.");
        }

        if (active) {
          setSystem({
            worker: formatDisplayLabel(status.worker_status || "unknown"),
            scheduler: formatDisplayLabel(status.scheduler_status || "unknown"),
            executions: Array.isArray(history.jobs) ? history.jobs.length : 0,
          });
        }
      } catch {
        if (active) {
          setSystem({ worker: "Unavailable", scheduler: "Unavailable", executions: "—" });
        }
      }
    }

    loadSystemStatus();
    return () => {
      active = false;
    };
  }, []);

  return (
    <>
      <h3 className="analytics-section-title">System Monitoring</h3>
      <div className="analytics-stat-grid">
        <StatCard label="Background Worker" value={system.worker} />
        <StatCard label="Task Scheduler" value={system.scheduler} />
        <StatCard label="Recorded Job Executions" value={system.executions} />
      </div>
    </>
  );
}

export default function AnalyticsDashboard({ role = "admin", section = "overview" }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAnalytics() {
      try {
        const token = localStorage.getItem("fleetflow_token");
        if (!token) throw new Error("Please log in again to view your dashboard.");

        const endpoint = role === "driver" ? `${API_URL}/trips/my` : `${API_URL}/analytics/overview`;
        const response = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${token}` },
        });

        if (!response.ok) {
          throw new Error(
            response.status === 403
              ? "You do not have permission to view this dashboard."
              : `Unable to load dashboard data. Error ${response.status}.`
          );
        }

        const result = await response.json();
        if (active) {
          setData(result);
          setError("");
        }
      } catch (err) {
        if (active) setError(err.message || "Unable to load dashboard data.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadAnalytics();
    return () => {
      active = false;
    };
  }, [role]);

  if (loading) return <div className="analytics-message">Loading dashboard...</div>;
  if (error) return <div className="analytics-error">{error}</div>;
  if (!data) return <div className="analytics-message">No dashboard data available.</div>;

  if (role === "driver") {
    const assignedTrips = Array.isArray(data) ? data : [];
    const driverStatuses = ["scheduled", "in_progress", "completed", "cancelled"].map((status) => ({
      label: formatDisplayLabel(status),
      value: assignedTrips.filter((trip) => trip.status === status).length,
    }));
    const completed = assignedTrips.filter((trip) => trip.status === "completed").length;
    const completion = assignedTrips.length ? (completed / assignedTrips.length) * 100 : 0;
    return (
      <div className="analytics-dashboard">
        <DashboardHeading title="Driver Analytics" subtitle="Your assigned trips, delivery progress and performance summary." />
        <div className="analytics-stat-grid">
          <StatCard label="Assigned Trips" value={assignedTrips.length} />
          <StatCard label="Completed Trips" value={completed} />
          <StatCard label="Trips In Progress" value={driverStatuses.find((item) => item.label === "In Progress")?.value ?? 0} />
          <StatCard label="Trip Completion Rate" value={`${formatNumber(completion)}%`} />
        </div>
        <div className="analytics-chart-grid">
          <DonutChart title="My Trip Status Distribution" items={driverStatuses} />
          <BarChart title="My Trip Performance" items={driverStatuses} />
        </div>
        <p className="analytics-footnote">Performance indicators are calculated from trip assignments and status updates recorded in FleetFlow.</p>
      </div>
    );
  }

  const fleet = data.fleet || {};
  const trips = data.trips || {};
  const shipments = data.shipments || {};
  const logistics = data.logistics || {};
  const maintenance = data.maintenance || {};
  const fuel = data.fuel || {};
  const fleetItems = statusItems(fleet.vehicle_status);
  const tripItems = statusItems(trips.trip_status);
  const shipmentItems = statusItems(shipments.shipment_status);
  const maintenanceItems = statusItems(maintenance.maintenance_status);
  const driverItems = Array.isArray(data.drivers?.performance)
    ? data.drivers.performance.map((driver) => ({
        label: driver.full_name || driver.driver_name || driver.name || `Driver ${driver.driver_id ?? ""}`,
        value: Number(driver.total_trips ?? driver.trip_count ?? 0),
        completed_trips: Number(driver.completed_trips ?? 0),
      }))
    : [];
  const fuelVehicleItems = Array.isArray(fuel.by_vehicle)
    ? fuel.by_vehicle.map((item) => ({
        label: item.registration_number || `Vehicle ${item.vehicle_id ?? ""}`,
        value: Number(item.total_litres ?? item.quantity_litres ?? 0),
      }))
    : [];
  const efficiency = Number(fuel.average_efficiency_km_per_litre ?? 0);

  if (role === "fleet_manager") {
    return (
      <div className="analytics-dashboard">
        <DashboardHeading
          title="Fleet Overview"
          subtitle="Vehicle availability, fleet utilization, fuel consumption and maintenance overview."
          generatedAt={data.generated_at}
        />

        <h3 className="analytics-section-title">Fleet Overview</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Active Vehicles" value={fleet.active_fleet_vehicles ?? 0} />
          <StatCard label="Total Vehicles" value={fleet.total_vehicles ?? 0} />
          <StatCard label="Fleet Utilization" value={`${formatNumber(fleet.fleet_utilization_percentage)}%`} />
          <StatCard label="Available Vehicles" value={fleet.vehicle_status?.available ?? 0} />
        </div>

        <div className="analytics-chart-grid">
          <DonutChart title="Vehicle Status Distribution" items={fleetItems} />
          <BarChart title="Vehicle Status Overview" items={fleetItems} />
        </div>

        <h3 className="analytics-section-title">Fuel Consumption Reports</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Fuel Consumed" value={`${formatNumber(fuel.total_litres)} L`} />
          <StatCard label="Fuel Expenditure" value={formatCurrency(fuel.total_cost)} />
          <StatCard label="Average Fuel Efficiency" value={efficiency > 0 ? `${formatNumber(efficiency, 2)} km/L` : "Not available"} />
          <StatCard label="Fuel Entries" value={fuel.total_entries ?? 0} />
        </div>
        <div className="analytics-chart-grid">
          <BarChart title="Fuel Consumption by Vehicle" items={fuelVehicleItems} valueSuffix=" L" />
          <DonutChart title="Maintenance Status Distribution" items={maintenanceItems} />
        </div>
        <div className="analytics-stat-grid analytics-maintenance-summary">
          <StatCard label="Scheduled Maintenance" value={maintenance.maintenance_status?.scheduled ?? 0} />
          <StatCard label="Maintenance Records" value={maintenance.total_records ?? 0} />
          <StatCard label="Maintenance Cost" value={formatCurrency(maintenance.total_recorded_cost)} />
        </div>
        <p className="analytics-footnote">Fuel efficiency is calculated from available full-tank refuelling records.</p>
      </div>
    );
  }

  if (role === "dispatcher") {
    return (
      <div className="analytics-dashboard">
        <DashboardHeading
          title="Logistics Overview"
          subtitle="Shipment progress, route activity, estimated delivery times and completion performance."
          generatedAt={data.generated_at}
        />

        <h3 className="analytics-section-title">Shipment Overview</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Active Shipments" value={shipments.active_shipments ?? 0} />
          <StatCard label="Total Shipments" value={shipments.total_shipments ?? 0} />
          <StatCard label="Delivered Shipments" value={shipments.shipment_status?.delivered ?? 0} />
          <StatCard label="Delivery Completion" value={`${formatNumber(shipments.delivery_completion_rate)}%`} />
        </div>

        <h3 className="analytics-section-title">Delivery Status Tracking</h3>
        <div className="analytics-chart-grid">
          <DonutChart title="Shipment Status Distribution" items={shipmentItems} />
          <DonutChart title="Trip Status Distribution" items={tripItems} />
        </div>
        <div className="analytics-chart-grid">
          <BarChart title="Shipment Status Overview" items={shipmentItems} />
          <BarChart title="Trip Status Overview" items={tripItems} />
        </div>

        <h3 className="analytics-section-title">Route Performance</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Trips Currently on Route" value={logistics.trips_on_route ?? 0} />
          <StatCard label="Completed Routes" value={logistics.completed_routes ?? 0} />
          <StatCard label="Average Route Duration" value={logistics.average_route_duration_minutes ? `${formatNumber(logistics.average_route_duration_minutes)} min` : "Not available"} />
          <StatCard label="On-time Route Completion" value={`${formatNumber(logistics.route_on_time_rate)}%`} />
        </div>

        <h3 className="analytics-section-title">ETA Analytics</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Shipments with ETA" value={logistics.shipments_with_eta ?? 0} />
          <StatCard label="Overdue Shipments" value={logistics.overdue_shipments ?? 0} />
          <StatCard label="Upcoming ETAs" value={logistics.upcoming_eta_shipments ?? 0} />
          <StatCard label="Shipments Without ETA" value={Math.max(0, (shipments.active_shipments ?? 0) - (logistics.shipments_with_eta ?? 0))} />
        </div>
        <p className="analytics-footnote">Overdue ETA counts active shipments whose saved estimated delivery time has passed. Route duration and on-time completion use recorded trip start/end times. Live traffic-based performance requires a traffic data integration.</p>
      </div>
    );
  }

  // Admin overview is a concise landing page; detailed analytics live in separate tabs.
  if (role === "admin" && section === "overview") {
    return (
      <div className="analytics-dashboard analytics-admin-dashboard">
        <DashboardHeading title="Admin Dashboard Overview" subtitle="A summary of FleetFlow operations. Open a section from the sidebar for detailed analytics." generatedAt={data.generated_at} />
        <div className="analytics-stat-grid">
          <StatCard label="Active Vehicles" value={fleet.active_fleet_vehicles ?? 0} />
          <StatCard label="Active Drivers" value={data.drivers?.active_driver_count ?? 0} />
          <StatCard label="Active Shipments" value={shipments.active_shipments ?? 0} />
          <StatCard label="Total Trips" value={trips.total_trips ?? 0} />
        </div>
        <div className="analytics-chart-grid">
          <DonutChart title="Trip Status Distribution" items={tripItems} />
          <DonutChart title="Shipment Status Distribution" items={shipmentItems} />
        </div>
      </div>
    );
  }

  // Administrator detailed sections are selected independently from the sidebar.
  const adminSectionTitles = {
    fleet: "Fleet Monitoring",
    "driver-performance": "Driver Performance Reports",
    operations: "Operational Analytics",
    shipments: "Shipment Monitoring",
    maintenance: "Maintenance Analytics",
  };
  return (
    <div className="analytics-dashboard analytics-admin-dashboard">
      <DashboardHeading
        title={adminSectionTitles[section] || "Admin Dashboard"}
        subtitle={`Detailed ${adminSectionTitles[section]?.toLowerCase() || "operational"} insights from FleetFlow records.`}
        generatedAt={data.generated_at}
      />

      {section === "fleet" && (
      <>
        <section className="analytics-role-section">
        <h3 className="analytics-section-title">Fleet Monitoring</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Active Vehicles" value={fleet.active_fleet_vehicles ?? 0} />
          <StatCard label="Total Vehicles" value={fleet.total_vehicles ?? 0} />
          <StatCard label="Fleet Utilization" value={`${formatNumber(fleet.fleet_utilization_percentage)}%`} />
          <StatCard label="Available Vehicles" value={fleet.vehicle_status?.available ?? 0} />
        </div>
        <div className="analytics-chart-grid">
          <DonutChart title="Vehicle Status Distribution" items={fleetItems} />
          <BarChart title="Vehicle Status Overview" items={fleetItems} />
        </div>
      </section>
      </>
    )}

      {section === "driver-performance" && (
      <>
        <section className="analytics-role-section">
        <h3 className="analytics-section-title">Driver Performance Reports</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Active Drivers" value={data.drivers?.active_driver_count ?? 0} />
          <StatCard label="Trips by Drivers" value={trips.total_trips ?? 0} />
          <StatCard label="Completed Driver Trips" value={driverItems.reduce((sum, item) => sum + Number(item.completed_trips ?? 0), 0)} />
          <StatCard label="Average Driver Completion" value={`${formatNumber(driverItems.length ? data.drivers.performance.reduce((sum, driver) => sum + Number(driver.completion_rate ?? 0), 0) / driverItems.length : 0)}%`} />
        </div>
        <div className="analytics-chart-grid">
          <DonutChart title="Driver Trip Distribution" items={driverItems.map((item) => ({ label: item.label, value: item.value }))} />
          <BarChart title="Driver Trip Performance" items={driverItems} />
        </div>
      </section>
      </>
    )}

      {section === "operations" && (
      <>
        <section className="analytics-role-section">
        <h3 className="analytics-section-title">Operational Analytics</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Total Trips" value={trips.total_trips ?? 0} />
          <StatCard label="Completed Trips" value={driverItems.reduce((sum, item) => sum + Number(item.completed_trips ?? 0), 0)} />
          <StatCard label="Trip Completion Rate" value={`${formatNumber(trips.trip_completion_rate)}%`} />
          <StatCard label="Trips In Progress" value={trips.trip_status?.in_progress ?? 0} />
        </div>
        <div className="analytics-chart-grid">
          <DonutChart title="Trip Status Distribution" items={tripItems} />
          <BarChart title="Trip Status Overview" items={tripItems} />
        </div>
      </section>
      </>
    )}

      {section === "shipments" && (
      <>
        <section className="analytics-role-section">
        <h3 className="analytics-section-title">Shipment Monitoring</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Active Shipments" value={shipments.active_shipments ?? 0} />
          <StatCard label="Total Shipments" value={shipments.total_shipments ?? 0} />
          <StatCard label="Delivered Shipments" value={shipments.shipment_status?.delivered ?? 0} />
          <StatCard label="Delivery Completion" value={`${formatNumber(shipments.delivery_completion_rate)}%`} />
        </div>
        <div className="analytics-chart-grid">
          <DonutChart title="Shipment Status Distribution" items={shipmentItems} />
          <BarChart title="Shipment Status Overview" items={shipmentItems} />
        </div>
      </section>
      </>
    )}

      {section === "maintenance" && (
      <>
        <section className="analytics-role-section">
        <h3 className="analytics-section-title">Maintenance Analytics</h3>
        <div className="analytics-stat-grid">
          <StatCard label="Maintenance Records" value={maintenance.total_records ?? 0} />
          <StatCard label="Scheduled Maintenance" value={maintenance.maintenance_status?.scheduled ?? 0} />
          <StatCard label="In-progress Maintenance" value={maintenance.maintenance_status?.in_progress ?? 0} />
          <StatCard label="Recorded Maintenance Cost" value={formatCurrency(maintenance.total_recorded_cost)} />
        </div>
        <div className="analytics-chart-grid">
          <DonutChart title="Maintenance Status Distribution" items={maintenanceItems} />
          <BarChart title="Maintenance Records by Status" items={maintenanceItems} />
        </div>
      </section>
      </>
    )}
      <p className="analytics-footnote">Analytics are calculated from records stored in the FleetFlow database. Live GPS and live traffic indicators require their respective external integrations.</p>
    </div>
  );
}
