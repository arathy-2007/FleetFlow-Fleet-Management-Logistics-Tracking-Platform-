
import { formatDisplayLabel } from "./formatDisplayLabel";

import { useEffect, useState } from "react";
import "./App.css";
import "./GlobalUI.css";

import VehicleManagement from "./VehicleManagement";
import ShipmentManagement from "./ShipmentManagement";
import TripManagement from "./TripManagement";
import ShipmentMap from "./ShipmentMap";
import MaintenanceManagement from "./MaintenanceManagement";
import FuelManagement from "./FuelManagement";
import NotificationsPanel from "./NotificationsPanel";
import ReportsManagement from "./ReportsManagement";
import AnalyticsDashboard from "./AnalyticsDashboard";
import AttendanceManagement from "./AttendanceManagement";
import BackgroundJobs from "./BackgroundJobs";
import DriverActivity from "./DriverActivity";
import DriverTrips from "./DriverTrips";
import DriverProfileCard from "./DriverProfileCard";
import MyAccount from "./MyAccount";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const roleDashboardInfo = {
  admin: {
    name: "Administrator",
    title: "Admin Dashboard",
    description: "Manage users and oversee FleetFlow operations.",
  },
  fleet_manager: {
    name: "Fleet Manager",
    title: "Fleet Dashboard",
    description:
      "Monitor fleet utilization, vehicle status, fuel and maintenance schedules.",
  },
  driver: {
    name: "Driver",
    title: "Driver Dashboard",
    description: "Your FleetFlow workspace.",
  },
  dispatcher: {
    name: "Dispatcher",
    title: "Logistics Dashboard",
    description: "Coordinate shipments, trips, routes and delivery timelines.",
  },
};

function FleetFlowLogo() {
  return (
    <div className="brand">
      <img
        src="/fleetflow-logo.png"
        alt="FleetFlow logo"
        className="brand-symbol"
      />
      <span className="brand-name">
        FLEET<span>FLOW</span>
      </span>
    </div>
  );
}

const NAVIGATION = {
  admin: [
    ["dashboard", "📊", "Admin Dashboard"],
    ["admin-fleet", "🚛", "Fleet Monitoring"],
    ["admin-driver-performance", "🧑‍✈️", "Driver Performance Reports"],
    ["admin-operations", "📈", "Operational Analytics"],
    ["admin-shipments", "📦", "Shipment Monitoring"],
    ["admin-maintenance", "🛠️", "Maintenance Analytics"],
    ["background-jobs", "⚙️", "System Monitoring"],
    ["users", "👥", "User Management"],
    ["account", "👤", "My Account"],
  ],

  fleet_manager: [
    ["dashboard", "📊", "Fleet Dashboard"],
    ["fleet", "🚛", "Fleet Overview"],
    ["vehicles", "🚚", "Vehicle Management"],
    ["drivers", "🧑‍✈️", "Driver Management"],
    ["trips", "🚚", "Trip Management"],
    ["maintenance", "🛠️", "Maintenance Schedules"],
    ["fuel", "⛽", "Fuel Monitoring"],
    ["attendance", "🕒", "Driver Attendance"],
    ["driver-activity", "📋", "Driver Activity Logs"],
    ["reports", "📑", "Fleet Reports"],
    ["background-jobs", "⚙️", "System Monitoring"],
    ["account", "👤", "My Account"],
  ],

  dispatcher: [
    ["dashboard", "📊", "Logistics Dashboard"],
    ["shipments", "📦", "Shipment Tracking"],
    ["trips", "🚚", "Trip Scheduling"],
    ["route", "🗺️", "Route Planner"],
    ["tracking", "📍", "Live GPS Tracking"],
    ["drivers", "🧑‍✈️", "Driver Directory"],
    ["reports", "📑", "Delivery Reports"],
    ["account", "👤", "My Account"],
  ],

  driver: [
    ["dashboard", "📊", "Driver Dashboard"],
    ["my-trips", "🚚", "My Assigned Trips"],
    ["attendance", "🕒", "My Attendance"],
    ["driver-activity", "📋", "My Activity Logs"],
    ["account", "👤", "My Account"],
  ],
};

function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [authMode, setAuthMode] = useState("login");

  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerRole, setRegisterRole] = useState("fleet_manager");
  const [registerLicenseNumber, setRegisterLicenseNumber] = useState("");
  const [registerLicenseExpiry, setRegisterLicenseExpiry] = useState("");
  const [registerPhone, setRegisterPhone] = useState("");
  const [registerAddress, setRegisterAddress] = useState("");
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerError, setRegisterError] = useState("");
  const [registerSuccess, setRegisterSuccess] = useState("");

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [error, setError] = useState("");
  const [activePage, setActivePage] = useState("dashboard");

  const [fleetData, setFleetData] = useState(null);
  const [fleetVehicles, setFleetVehicles] = useState([]);
  const [fleetLoading, setFleetLoading] = useState(false);
  const [fleetError, setFleetError] = useState("");

  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState("fleet_manager");
  const [newLicenseNumber, setNewLicenseNumber] = useState("");
  const [newLicenseExpiry, setNewLicenseExpiry] = useState("");
  const [newDriverPhone, setNewDriverPhone] = useState("");
  const [newDriverAddress, setNewDriverAddress] = useState("");
  const [creatingUser, setCreatingUser] = useState(false);
  const [createMessage, setCreateMessage] = useState("");
  const [createError, setCreateError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [approvalLoadingUserId, setApprovalLoadingUserId] = useState(null);

  const [trackingData, setTrackingData] = useState(null);

  const [drivers, setDrivers] = useState([]);
  const [driversLoading, setDriversLoading] = useState(false);
  const [driversError, setDriversError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setCheckingSession(false);
      return;
    }

    fetch(`${API_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Session expired");
        return response.json();
      })
      .then((data) => {
        if (!cancelled) {
          setUser(data);
          setActivePage("dashboard");
        }
      })
      .catch(() => {
        localStorage.removeItem("fleetflow_token");
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setCheckingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function fetchFleetData() {
    const token = localStorage.getItem("fleetflow_token");
    if (!token) return;

    setFleetLoading(true);
    setFleetError("");

    try {
      const [dashRes, vehiclesRes] = await Promise.all([
        fetch(`${API_URL}/fleet/dashboard`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/fleet/vehicles`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      const dash = await dashRes.json();
      const vehicles = await vehiclesRes.json();

      if (!dashRes.ok) {
        throw new Error(dash.detail || "Unable to load fleet statistics.");
      }

      if (!vehiclesRes.ok) {
        throw new Error(vehicles.detail || "Unable to load vehicles.");
      }

      setFleetData(dash);
      setFleetVehicles(vehicles);
    } catch (err) {
      setFleetError(err.message || "Unable to load fleet data.");
    } finally {
      setFleetLoading(false);
    }
  }

  async function fetchUsers() {
    const token = localStorage.getItem("fleetflow_token");
    if (!token) return;

    setUsersLoading(true);
    setUsersError("");

    try {
      const response = await fetch(`${API_URL}/admin/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load users.");
      }

      setUsers(data);
    } catch (err) {
      setUsersError(err.message || "Unable to load users.");
    } finally {
      setUsersLoading(false);
    }
  }

  async function fetchDrivers() {
    const token = localStorage.getItem("fleetflow_token");
    if (!token) return;

    setDriversLoading(true);
    setDriversError("");

    try {
      const response = await fetch(`${API_URL}/fleet/drivers`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load drivers.");
      }

      setDrivers(data);
    } catch (err) {
      setDriversError(err.message || "Unable to load drivers.");
    } finally {
      setDriversLoading(false);
    }
  }

  useEffect(() => {
    if (!user) return;

    if (["admin", "fleet_manager"].includes(user.role)) {
      fetchFleetData();
    }

    if (user.role === "admin") {
      fetchUsers();
    }

    if (["admin", "fleet_manager", "dispatcher"].includes(user.role)) {
      fetchDrivers();
    }
  }, [user]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setRegisterSuccess("");
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to sign in.");
      }

      if (!data.access_token || !data.user) {
        throw new Error("Invalid login response from server.");
      }

      localStorage.setItem("fleetflow_token", data.access_token);
      setUser(data.user);
      setActivePage("dashboard");
      setEmail("");
      setPassword("");
      setShowPassword(false);
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to FleetFlow. Check that the backend is running."
          : err.message
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(event) {
    event.preventDefault();
    setRegisterError("");
    setRegisterSuccess("");
    setRegisterLoading(true);

    try {
      const response = await fetch(`${API_URL}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: registerName.trim(),
          email: registerEmail.trim(),
          password: registerPassword,
          role: registerRole,
          ...(registerRole === "driver"
            ? {
                license_number: registerLicenseNumber.trim(),
                license_expiry_date: registerLicenseExpiry || null,
                phone_number: registerPhone.trim() || null,
                address: registerAddress.trim() || null,
              }
            : {}),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to create your account.");
      }

      // Admin registration waits for approval.
      if (data.status === "pending") {
        setRegisterSuccess(
          data.message ||
            "Your Admin registration has been submitted and is awaiting approval."
        );

        setRegisterName("");
        setRegisterEmail("");
        setRegisterPassword("");
        setRegisterLicenseNumber("");
        setRegisterLicenseExpiry("");
        setRegisterPhone("");
        setRegisterAddress("");
        setAuthMode("login");
        return;
      }

      // Existing automatic login for other roles.
      if (!data.access_token || !data.user) {
        throw new Error("Invalid registration response from server.");
      }

      localStorage.setItem("fleetflow_token", data.access_token);
      setUser(data.user);
      setActivePage("dashboard");
      setRegisterName("");
      setRegisterEmail("");
      setRegisterPassword("");
      setRegisterLicenseNumber("");
      setRegisterLicenseExpiry("");
      setRegisterPhone("");
      setRegisterAddress("");
      setAuthMode("login");
    } catch (err) {
      setRegisterError(
        err.message === "Failed to fetch"
          ? "Cannot connect to FleetFlow. Check that the backend is running."
          : err.message
      );
    } finally {
      setRegisterLoading(false);
    }
  }

  async function handleRemoveUser(userId) {
    const target = users.find((item) => item.user_id === userId);
    if (!target) return;
    if (!window.confirm(`Remove access for ${target.full_name}?`)) return;

    try {
      const response = await fetch(`${API_URL}/admin/users/${userId}`, {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("fleetflow_token")}`,
        },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to remove user.");
      }

      await fetchUsers();
    } catch (err) {
      setUsersError(err.message || "Unable to remove user.");
    }
  }

  async function handleAdminApproval(userId, approvalStatus) {
    const target = users.find((item) => item.user_id === userId);
    if (!target) return;

    const action = approvalStatus === "approved" ? "approve" : "reject";

    if (
      !window.confirm(
        `${action === "approve" ? "Approve" : "Reject"} Admin registration for ${target.full_name}?`
      )
    ) {
      return;
    }

    setApprovalLoadingUserId(userId);
    setUsersError("");

    try {
      const response = await fetch(
        `${API_URL}/admin/users/${userId}/approval`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("fleetflow_token")}`,
          },
          body: JSON.stringify({
            approval_status: approvalStatus,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to update Admin approval.");
      }

      await fetchUsers();
    } catch (err) {
      setUsersError(err.message || "Unable to update Admin approval.");
    } finally {
      setApprovalLoadingUserId(null);
    }
  }

  async function handleCreateUser(event) {
    event.preventDefault();
    setCreateMessage("");
    setCreateError("");
    setCreatingUser(true);

    try {
      const response = await fetch(`${API_URL}/admin/users`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("fleetflow_token")}`,
        },
        body: JSON.stringify({
          full_name: newFullName.trim(),
          email: newEmail.trim(),
          password: newPassword,
          role: newRole,
          ...(newRole === "driver"
            ? {
                license_number: newLicenseNumber.trim(),
                license_expiry_date: newLicenseExpiry || null,
                phone_number: newDriverPhone.trim() || null,
                address: newDriverAddress.trim() || null,
              }
            : {}),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to create account.");
      }

      setCreateMessage(`Account created successfully for ${data.full_name}.`);
      setNewFullName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("fleet_manager");
      setNewLicenseNumber("");
      setNewLicenseExpiry("");
      setNewDriverPhone("");
      setNewDriverAddress("");
      await fetchUsers();
    } catch (err) {
      setCreateError(err.message || "Unable to create account.");
    } finally {
      setCreatingUser(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem("fleetflow_token");
    setUser(null);
    setActivePage("dashboard");
    setTrackingData(null);
    setFleetData(null);
    setFleetVehicles([]);
    setUsers([]);
    setDrivers([]);
    setEmail("");
    setPassword("");
    setError("");
    setRegisterSuccess("");
  }

  function openTracking(payload) {
    setTrackingData(payload);
    setActivePage("tracking");
  }

  function renderDashboard() {
    const roleName = roleDashboardInfo[user.role]?.name || user.role;
    const isDriver = user.role === "driver";

    return (
      <div className="admin-content dashboard-overview">
        <div className="admin-intro">
          <div>
            <h2>Welcome back, {user.full_name}</h2>
            <p>
              {roleDashboardInfo[user.role]?.description ||
                "Your FleetFlow workspace."}
            </p>
          </div>
          {["admin", "fleet_manager"].includes(user.role) && (
            <button
              className="refresh-button"
              onClick={fetchFleetData}
              disabled={fleetLoading}
            >
              ↻ {fleetLoading ? "Refreshing..." : "Refresh"}
            </button>
          )}
        </div>

        {fleetError && ["admin", "fleet_manager"].includes(user.role) && (
          <div className="admin-error">{fleetError}</div>
        )}

        {isDriver && (
          <section className="admin-panel">
            <div className="panel-heading">
              <div>
                <h3>{roleName} workspace</h3>
                <p>
                  Open your assigned trips, attendance and activity records.
                </p>
              </div>
            </div>
            <div className="workspace-shortcuts">
              {NAVIGATION.driver
                .filter(([id]) => id !== "dashboard" && id !== "account")
                .map(([id, icon, label]) => (
                  <button
                    key={id}
                    className="workspace-shortcut"
                    onClick={() => setActivePage(id)}
                  >
                    <span className="shortcut-icon">{icon}</span>
                    <strong>{label}</strong>
                    <small>Open module →</small>
                  </button>
                ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  function renderFleetPage() {
    return (
      <div className="admin-content">
        <div className="admin-intro">
          <div>
            <h2>Fleet Management</h2>
            <p>Monitor vehicle availability and current fleet information.</p>
          </div>

          <button
            className="refresh-button"
            onClick={fetchFleetData}
            disabled={fleetLoading}
          >
            ↻ {fleetLoading ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        {fleetError && <div className="admin-error">{fleetError}</div>}

        <div className="admin-stats">
          <div className="stat-card">
            <span className="stat-icon orange">🚛</span>
            <div>
              <p>Total Vehicles</p>
              <strong>{fleetData?.total_vehicles ?? 0}</strong>
            </div>
          </div>

          <div className="stat-card">
            <span className="stat-icon green">✅</span>
            <div>
              <p>Available</p>
              <strong>{fleetData?.available_vehicles ?? 0}</strong>
            </div>
          </div>

          <div className="stat-card">
            <span className="stat-icon blue">🚚</span>
            <div>
              <p>On Trip</p>
              <strong>{fleetData?.vehicles_on_trip ?? 0}</strong>
            </div>
          </div>
        </div>

        <section className="admin-panel">
          <div className="panel-heading">
            <div>
              <h3>Fleet Vehicles</h3>
              <p>Vehicle records retrieved from the FleetFlow database.</p>
            </div>
            <span className="record-count">
              {fleetVehicles.length} vehicles
            </span>
          </div>

          {fleetLoading ? (
            <p>Loading vehicles...</p>
          ) : (
            <div className="user-table-wrap">
              <table className="user-table">
                <thead>
                  <tr>
                    <th>Registration No.</th>
                    <th>Type</th>
                    <th>Capacity</th>
                    <th>Fuel</th>
                    <th>Driver</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {fleetVehicles.map((v) => (
                    <tr key={v.vehicle_id}>
                      <td>
                        <strong>{v.registration_number}</strong>
                      </td>
                      <td>{v.vehicle_type}</td>
                      <td>{v.capacity}</td>
                      <td>{v.fuel_type}</td>
                      <td>{v.assigned_driver || "Unassigned"}</td>
                      <td>{formatDisplayLabel(v.current_status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {fleetVehicles.length === 0 && (
                <p className="table-message">No vehicles registered yet.</p>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  function renderUsersPage() {
    const filtered = users.filter((u) =>
      `${u.full_name} ${u.email} ${u.role}`
        .toLowerCase()
        .includes(searchTerm.toLowerCase())
    );

    return (
      <div className="admin-content">
        <div className="admin-intro">
          <div>
            <h2>User Management</h2>
            <p>Review registered accounts and remove access when required.</p>
          </div>
          <button
            className="refresh-button"
            onClick={fetchUsers}
            disabled={usersLoading}
          >
            ↻ Refresh
          </button>
        </div>

        {usersError && <div className="admin-error">{usersError}</div>}

        <div className="admin-grid">
          <section className="admin-panel">
            <div className="panel-heading">
              <div>
                <h3>Create User Account</h3>
                <p>Only administrators can create accounts.</p>
              </div>
            </div>

            <form className="create-user-form" onSubmit={handleCreateUser}>
              <div className="admin-form-group">
                <label>Full name</label>
                <input
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  required
                  maxLength={100}
                />
              </div>

              <div className="admin-form-group">
                <label>Email</label>
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  required
                  maxLength={150}
                />
              </div>

              <div className="admin-form-group">
                <label>Temporary password</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  maxLength={128}
                />
              </div>

              <div className="admin-form-group">
                <label>Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                >
                  <option value="fleet_manager">Fleet Manager</option>
                  <option value="driver">Driver</option>
                  <option value="dispatcher">Dispatcher</option>
                </select>
              </div>

              {newRole === "driver" && (
                <>
                  <div className="admin-form-group">
                    <label>Driving license number</label>
                    <input
                      value={newLicenseNumber}
                      onChange={(e) => setNewLicenseNumber(e.target.value)}
                      required
                      maxLength={80}
                    />
                  </div>
                  <div className="admin-form-group">
                    <label>License expiry date</label>
                    <input
                      type="date"
                      value={newLicenseExpiry}
                      onChange={(e) => setNewLicenseExpiry(e.target.value)}
                    />
                  </div>
                  <div className="admin-form-group">
                    <label>Phone number</label>
                    <input
                      type="tel"
                      value={newDriverPhone}
                      onChange={(e) => setNewDriverPhone(e.target.value)}
                      maxLength={25}
                    />
                  </div>
                  <div className="admin-form-group">
                    <label>Address</label>
                    <textarea
                      value={newDriverAddress}
                      onChange={(e) => setNewDriverAddress(e.target.value)}
                      rows={2}
                    />
                  </div>
                </>
              )}

              {createMessage && (
                <div className="admin-success">{createMessage}</div>
              )}
              {createError && <div className="admin-error">{createError}</div>}

              <button
                className="create-user-button"
                type="submit"
                disabled={creatingUser}
              >
                {creatingUser ? "Creating..." : "Create Account"}
              </button>
            </form>
          </section>

          <section className="admin-panel">
            <div className="panel-heading">
              <div>
                <h3>Registered Users</h3>
                <p>{users.length} account(s)</p>
              </div>
            </div>

            <input
              className="user-search"
              placeholder="Search users"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />

            {usersLoading ? (
              <p>Loading users...</p>
            ) : (
              <div className="user-table-wrap">
                <table className="user-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((u) => (
                      <tr key={u.user_id}>
                        <td>{u.full_name}</td>
                        <td>{u.email}</td>
                        <td>{formatDisplayLabel(u.role)}</td>
                        <td>
                          {u.role === "admin"
                            ? formatDisplayLabel(u.approval_status || "approved")
                            : u.is_active
                              ? "Active"
                              : "Inactive"}
                        </td>
                        <td>
                          {u.role === "admin" &&
                          u.approval_status === "pending" ? (
                            <div className="user-actions">
                              <button
                                type="button"
                                className="create-user-button"
                                disabled={approvalLoadingUserId === u.user_id}
                                onClick={() =>
                                  handleAdminApproval(u.user_id, "approved")
                                }
                              >
                                {approvalLoadingUserId === u.user_id
                                  ? "Please wait..."
                                  : "Approve"}
                              </button>

                              <button
                                type="button"
                                className="user-remove-button"
                                disabled={approvalLoadingUserId === u.user_id}
                                onClick={() =>
                                  handleAdminApproval(u.user_id, "rejected")
                                }
                              >
                                Reject
                              </button>
                            </div>
                          ) : u.role !== "admin" && u.is_active ? (
                            <button
                              type="button"
                              className="user-remove-button"
                              onClick={() => handleRemoveUser(u.user_id)}
                            >
                              Remove
                            </button>
                          ) : (
                            <span>—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    );
  }

  function renderDriversPage() {
    return (
      <div className="admin-content">
        <div className="admin-intro">
          <div>
            <h2>Driver Management</h2>
            <p>Review active driver accounts available for trip assignment.</p>
          </div>
          <button
            className="refresh-button"
            onClick={fetchDrivers}
            disabled={driversLoading}
          >
            ↻ Refresh
          </button>
        </div>

        {driversError && <div className="admin-error">{driversError}</div>}

        <section className="admin-panel">
          <div className="panel-heading">
            <div>
              <h3>Registered Drivers</h3>
              <p>
                {drivers.length} driver account(s) returned by the backend.
              </p>
            </div>
          </div>

          {driversLoading ? (
            <p>Loading drivers...</p>
          ) : (
            <div className="user-table-wrap">
              <table className="user-table">
                <thead>
                  <tr>
                    <th>Driver</th>
                    <th>Driver ID</th>
                    <th>License Details</th>
                    <th>Assigned Vehicle</th>
                    <th>Attendance Records</th>
                    <th>Performance Metrics</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.map((d) => (
                    <tr key={d.user_id}>
                      <td>
                        <strong>{d.full_name}</strong>
                        <br />
                        <small>{d.email}</small>
                      </td>
                      <td>
                        {d.driver_id ||
                          `DRV-${String(d.user_id).padStart(5, "0")}`}
                      </td>
                      <td>
                        {d.license_number || "Not provided"}
                        {d.license_expiry_date ? (
                          <>
                            <br />
                            <small>Expires: {d.license_expiry_date}</small>
                          </>
                        ) : null}
                      </td>
                      <td>{d.assigned_vehicle || "Not assigned"}</td>
                      <td>{d.attendance_records ?? 0}</td>
                      <td>
                        {d.performance_rate ?? 0}% (
                        {d.completed_trips ?? 0}/{d.total_trips ?? 0} completed)
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {drivers.length === 0 && (
                <p className="table-message">
                  No active driver accounts found.
                </p>
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  if (checkingSession) {
    return (
      <div className="loading-screen">
        <div className="loader" />
        <p>Loading FleetFlow...</p>
      </div>
    );
  }

  if (user) {
    const role = roleDashboardInfo[user.role]?.name || user.role;
    const nav = NAVIGATION[user.role] || NAVIGATION.driver;
    const currentLabel =
      nav.find((item) => item[0] === activePage)?.[2] || role + " Dashboard";

    return (
      <main className="admin-dashboard fleetflow-shell">
        <aside className="admin-sidebar fleetflow-sidebar">
          <div className="sidebar-brand">
            <FleetFlowLogo />
          </div>

          <p className="sidebar-section-label">MAIN MENU</p>

          <nav className="sidebar-navigation">
            {nav.map(([id, icon, label]) => (
              <button
                key={id}
                type="button"
                className={`sidebar-link ${
                  activePage === id ? "selected" : ""
                }`}
                onClick={() => setActivePage(id)}
              >
                <span className="sidebar-menu-icon" aria-hidden="true">
                  {icon}
                </span>
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="sidebar-footer">
            <div className="sidebar-user">
              <div className="user-avatar">
                {user.full_name?.charAt(0)?.toUpperCase()}
              </div>
              <div>
                <strong>{user.full_name}</strong>
                <span>{role}</span>
              </div>
            </div>

            <button className="sidebar-logout" onClick={handleLogout}>
              ↪ Log out
            </button>
          </div>
        </aside>

        <section className="admin-main fleetflow-main">
          <header className="admin-topbar">
            <div>
              <p className="admin-breadcrumb">FleetFlow / {currentLabel}</p>
              <h1>{currentLabel}</h1>
            </div>

            <div className="admin-topbar-actions">
              <NotificationsPanel />
              <span className="admin-role-label">{role}</span>
            </div>
          </header>

          {activePage === "dashboard" && (
            <>
              {renderDashboard()}
              {user.role === "driver" && <DriverProfileCard />}
              {["admin", "fleet_manager", "dispatcher", "driver"].includes(
                user.role
              ) && (
                <AnalyticsDashboard role={user.role} section="overview" />
              )}
            </>
          )}

          {activePage === "admin-fleet" && user.role === "admin" && (
            <AnalyticsDashboard role="admin" section="fleet" />
          )}
          {activePage === "admin-driver-performance" &&
            user.role === "admin" && (
              <AnalyticsDashboard role="admin" section="driver-performance" />
            )}
          {activePage === "admin-operations" && user.role === "admin" && (
            <AnalyticsDashboard role="admin" section="operations" />
          )}
          {activePage === "admin-shipments" && user.role === "admin" && (
            <AnalyticsDashboard role="admin" section="shipments" />
          )}
          {activePage === "admin-maintenance" && user.role === "admin" && (
            <AnalyticsDashboard role="admin" section="maintenance" />
          )}

          {activePage === "shipments" && (
            <ShipmentManagement onNavigateToTracking={openTracking} />
          )}

          {activePage === "trips" && <TripManagement />}
          {activePage === "my-trips" && user.role === "driver" && (
            <DriverTrips />
          )}
          {activePage === "account" && (
            <MyAccount
              user={user}
              onUserUpdated={setUser}
              onLogout={handleLogout}
            />
          )}

          {activePage === "maintenance" &&
            ["admin", "fleet_manager"].includes(user.role) && (
              <MaintenanceManagement userRole={user.role} />
            )}

          {activePage === "fuel" &&
            ["admin", "fleet_manager"].includes(user.role) && (
              <FuelManagement userRole={user.role} />
            )}

          {activePage === "reports" &&
            ["admin", "fleet_manager", "dispatcher"].includes(user.role) && (
              <ReportsManagement userRole={user.role} />
            )}

          {activePage === "fleet" &&
            ["admin", "fleet_manager"].includes(user.role) &&
            renderFleetPage()}

          {activePage === "vehicles" &&
            ["admin", "fleet_manager"].includes(user.role) && (
              <VehicleManagement onVehiclesChanged={fetchFleetData} />
            )}

          {activePage === "users" &&
            user.role === "admin" &&
            renderUsersPage()}

          {activePage === "drivers" &&
            ["admin", "fleet_manager", "dispatcher"].includes(user.role) &&
            renderDriversPage()}

          {activePage === "attendance" &&
            ["admin", "fleet_manager", "driver"].includes(user.role) && (
              <AttendanceManagement userRole={user.role} drivers={drivers} />
            )}

          {activePage === "driver-activity" &&
            ["admin", "fleet_manager", "driver"].includes(user.role) && (
              <DriverActivity userRole={user.role} drivers={drivers} />
            )}

          {(activePage === "route" || activePage === "tracking") &&
            user.role === "dispatcher" &&
            (trackingData ? (
              <div className="admin-content">
                <div className="admin-intro">
                  <div>
                    <h2>
                      {activePage === "route"
                        ? "Route Planner"
                        : "Live GPS Tracking"}
                    </h2>
                    <p>
                      Shipment #{trackingData.shipment.shipment_id}:{" "}
                      {trackingData.shipment.pickup_address} →{" "}
                      {trackingData.shipment.delivery_address}
                    </p>
                  </div>

                  <button
                    className="refresh-button"
                    onClick={() => setActivePage("shipments")}
                  >
                    Back to Shipments
                  </button>
                </div>

                <div className="tracking-page-switch">
                  <button
                    className={activePage === "route" ? "active" : ""}
                    onClick={() => setActivePage("route")}
                  >
                    Route Planner
                  </button>
                  <button
                    className={activePage === "tracking" ? "active" : ""}
                    onClick={() => setActivePage("tracking")}
                  >
                    Live GPS Tracking
                  </button>
                </div>

                <ShipmentMap
                  key={`${trackingData.shipment.shipment_id}-${activePage}`}
                  shipmentId={trackingData.shipment.shipment_id}
                  pickupAddress={trackingData.shipment.pickup_address}
                  deliveryAddress={trackingData.shipment.delivery_address}
                  departureAt={trackingData.tripDepartureAt}
                  onEtaSaved={(updated) =>
                    setTrackingData((previous) => ({
                      ...previous,
                      shipment: updated,
                    }))
                  }
                  mode={activePage === "tracking" ? "tracking" : "route"}
                />

                {activePage === "tracking" && (
                  <section className="admin-panel tracking-history-panel">
                    <h3>Shipment Tracking Timeline</h3>

                    {trackingData.trackingHistory?.length ? (
                      trackingData.trackingHistory.map((event) => (
                        <div
                          className="tracking-history-row"
                          key={event.history_id}
                        >
                          <strong>
                            {formatDisplayLabel(event.new_status)}
                          </strong>
                          <span>
                            {event.changed_at
                              ? new Date(event.changed_at).toLocaleString()
                              : ""}
                          </span>
                          <p>{event.remarks || "Status updated"}</p>
                        </div>
                      ))
                    ) : (
                      <p>No tracking history available.</p>
                    )}
                  </section>
                )}
              </div>
            ) : (
              <div className="admin-content">
                <section className="admin-panel">
                  <h2>
                    {activePage === "route"
                      ? "Route Planner"
                      : "Live GPS Tracking"}
                  </h2>
                  <p>
                    Select a shipment first to open its route and tracking
                    information.
                  </p>
                  <button
                    className="create-user-button"
                    onClick={() => setActivePage("shipments")}
                  >
                    Go to Shipments →
                  </button>
                </section>
              </div>
            ))}

          {activePage === "background-jobs" &&
            ["admin", "fleet_manager"].includes(user.role) && (
              <BackgroundJobs />
            )}
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <header className="page-header">
        <FleetFlowLogo />
      </header>

      <section className="hero-section">
        <div className="hero-content">
          <h1 className="welcome-script">WELCOME</h1>
          <div className="welcome-swoosh" />

          <p className="hero-subtitle">
            Your fleet. <span>One platform.</span>
          </p>

          <div className="feature-list">
            <div className="feature-item">
              <span className="feature-icon">🚛</span>
              <span>
                Fleet
                <br />
                Management
              </span>
            </div>
            <div className="feature-item">
              <span className="feature-icon">📍</span>
              <span>
                Live
                <br />
                Tracking
              </span>
            </div>
            <div className="feature-item">
              <span className="feature-icon">📈</span>
              <span>
                Smart
                <br />
                Analytics
              </span>
            </div>
          </div>
        </div>

        <div className="auth-card">
          <div className="auth-card-heading">
            <p className="auth-card-eyebrow">
              {authMode === "login" ? "SECURE ACCESS" : "JOIN FLEETFLOW"}
            </p>
            <h2>{authMode === "login" ? "Sign in" : "Create account"}</h2>
            <p>
              {authMode === "login"
                ? "Access your FleetFlow account."
                : "Register and choose your FleetFlow role."}
            </p>
            <div className="heading-accent" />
          </div>

          {authMode === "login" ? (
            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="form-group">
                <label htmlFor="email">Email address</label>
                <div className="input-wrap">
                  <span className="input-icon" aria-hidden="true">
                    ✉
                  </span>
                  <input
                    id="email"
                    type="email"
                    placeholder="Enter your email address"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    maxLength={150}
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="password">Password</label>
                <div className="input-wrap">
                  <span className="input-icon lock-icon" aria-hidden="true">
                    🔒
                  </span>
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    maxLength={128}
                    autoComplete="current-password"
                    required
                  />
                  <button
                    className="password-toggle"
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? "◉" : "◎"}
                  </button>
                </div>
              </div>

              {registerSuccess && (
                <div className="admin-success" role="status">
                  {registerSuccess}
                </div>
              )}

              {error && (
                <div className="error-message" role="alert">
                  {error}
                </div>
              )}

              <button className="submit-button" type="submit" disabled={loading}>
                {loading ? "Signing in..." : "Sign in"}
                {!loading && <span>→</span>}
              </button>
            </form>
          ) : (
            <form className="auth-form" onSubmit={handleRegister}>
              <div className="form-group">
                <label htmlFor="register-name">Full name</label>
                <div className="input-wrap">
                  <span className="input-icon" aria-hidden="true">
                    👤
                  </span>
                  <input
                    id="register-name"
                    type="text"
                    placeholder="Enter your full name"
                    value={registerName}
                    onChange={(event) => setRegisterName(event.target.value)}
                    maxLength={100}
                    autoComplete="name"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="register-email">Email address</label>
                <div className="input-wrap">
                  <span className="input-icon" aria-hidden="true">
                    ✉
                  </span>
                  <input
                    id="register-email"
                    type="email"
                    placeholder="Enter your email address"
                    value={registerEmail}
                    onChange={(event) => setRegisterEmail(event.target.value)}
                    maxLength={150}
                    autoComplete="email"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="register-password">Password</label>
                <div className="input-wrap">
                  <span className="input-icon lock-icon" aria-hidden="true">
                    🔒
                  </span>
                  <input
                    id="register-password"
                    type="password"
                    placeholder="Create a password (8+ characters)"
                    value={registerPassword}
                    onChange={(event) => setRegisterPassword(event.target.value)}
                    minLength={8}
                    maxLength={128}
                    autoComplete="new-password"
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="register-role">Register as</label>
                <select
                  id="register-role"
                  className="auth-role-select"
                  value={registerRole}
                  onChange={(event) => setRegisterRole(event.target.value)}
                  required
                >
                  <option value="fleet_manager">Fleet Manager</option>
                  <option value="driver">Driver</option>
                  <option value="dispatcher">Dispatcher</option>
                  <option value="admin">Admin (Requires Approval)</option>
                </select>
              </div>

              {registerRole === "driver" && (
                <>
                  <div className="form-group">
                    <label htmlFor="register-license">
                      Driving license number
                    </label>
                    <div className="input-wrap">
                      <span className="input-icon" aria-hidden="true">
                        🪪
                      </span>
                      <input
                        id="register-license"
                        type="text"
                        placeholder="Enter license number"
                        value={registerLicenseNumber}
                        onChange={(event) =>
                          setRegisterLicenseNumber(event.target.value)
                        }
                        maxLength={80}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label htmlFor="register-license-expiry">
                      License expiry date
                    </label>
                    <input
                      id="register-license-expiry"
                      type="date"
                      value={registerLicenseExpiry}
                      onChange={(event) =>
                        setRegisterLicenseExpiry(event.target.value)
                      }
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="register-phone">Phone number</label>
                    <input
                      id="register-phone"
                      type="tel"
                      placeholder="Enter phone number"
                      value={registerPhone}
                      onChange={(event) => setRegisterPhone(event.target.value)}
                      maxLength={25}
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="register-address">Address</label>
                    <textarea
                      id="register-address"
                      placeholder="Enter your address"
                      value={registerAddress}
                      onChange={(event) =>
                        setRegisterAddress(event.target.value)
                      }
                      rows={2}
                    />
                  </div>
                </>
              )}

              {registerError && (
                <div className="error-message" role="alert">
                  {registerError}
                </div>
              )}

              <button
                className="submit-button"
                type="submit"
                disabled={registerLoading}
              >
                {registerLoading ? "Creating account..." : "Create account"}
                {!registerLoading && <span>→</span>}
              </button>
            </form>
          )}

          <div className="auth-mode-switch">
            {authMode === "login"
              ? "New to FleetFlow?"
              : "Already have an account?"}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === "login" ? "register" : "login");
                setError("");
                setRegisterError("");
                setRegisterSuccess("");
              }}
            >
              {authMode === "login" ? "Create an account" : "Sign in"}
            </button>
          </div>

          <div className="secure-footer">
            <span className="shield-icon">✓</span>
            <span>Secure access for FleetFlow users</span>
          </div>
        </div>
      </section>
    </main>
  );
}

export default App;
