import { formatDisplayLabel } from "./formatDisplayLabel";
import { useEffect, useState } from "react";
import "./MyAccount.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function MyAccount({ user, onUserUpdated, onLogout }) {
  const [fullName, setFullName] = useState(user.full_name || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const token = localStorage.getItem("fleetflow_token");

  useEffect(() => setFullName(user.full_name || ""), [user.full_name]);

  function getHeaders() {
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${localStorage.getItem("fleetflow_token")}`,
    };
  }

  async function saveProfile(event) {
    event.preventDefault();
    setSavingProfile(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API_URL}/auth/me/profile`, {
        method: "PATCH",
        headers: getHeaders(),
        body: JSON.stringify({ full_name: fullName.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to update profile.");
      onUserUpdated(data);
      setMessage("Profile details updated successfully.");
    } catch (err) {
      setError(err.message || "Unable to update profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setSavingPassword(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(`${API_URL}/auth/me/password`, {
        method: "PATCH",
        headers: getHeaders(),
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || "Unable to change password.");
      setCurrentPassword("");
      setNewPassword("");
      setMessage("Password changed successfully. Please sign in again.");
      window.setTimeout(onLogout, 1200);
    } catch (err) {
      setError(err.message || "Unable to change password.");
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <div className="admin-content account-page">
      <div className="admin-intro account-intro">
        <div>
          <h2>My Account</h2>
          <p>View your account details and manage your sign-in security.</p>
        </div>
        <div className="account-role-chip">{formatDisplayLabel(user.role)}</div>
      </div>

      {error && <div className="admin-error" role="alert">{error}</div>}
      {message && <div className="admin-success" role="status">{message}</div>}

      <div className="account-grid">
        <section className="admin-panel account-panel">
          <div className="account-panel-heading">
            <span className="account-panel-icon">👤</span>
            <div>
              <h3>Profile information</h3>
              <p>Update the name displayed across your FleetFlow account.</p>
            </div>
          </div>

          <form onSubmit={saveProfile} className="account-form">
            <label htmlFor="account-full-name">Full name</label>
            <input
              id="account-full-name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              required
              maxLength={100}
            />

            <label htmlFor="account-email">Email address</label>
            <input id="account-email" value={user.email || ""} readOnly />

            <label htmlFor="account-role">Account role</label>
            <input id="account-role" value={formatDisplayLabel(user.role)} readOnly />

            <button className="create-user-button account-submit" type="submit" disabled={savingProfile || !fullName.trim()}>
              {savingProfile ? "Saving..." : "Save profile changes"}
            </button>
          </form>
        </section>

        <section className="admin-panel account-panel">
          <div className="account-panel-heading">
            <span className="account-panel-icon account-lock-icon">🔒</span>
            <div>
              <h3>Password &amp; security</h3>
              <p>Choose a strong password to keep your account secure.</p>
            </div>
          </div>

          <form onSubmit={changePassword} className="account-form">
            <label htmlFor="account-current-password">Current password</label>
            <input
              id="account-current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />

            <label htmlFor="account-new-password">New password</label>
            <input
              id="account-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={8}
              maxLength={128}
              required
            />
            <p className="account-password-hint">Use at least 8 characters.</p>

            <button className="create-user-button account-submit" type="submit" disabled={savingPassword || !currentPassword || newPassword.length < 8}>
              {savingPassword ? "Updating..." : "Update password"}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
