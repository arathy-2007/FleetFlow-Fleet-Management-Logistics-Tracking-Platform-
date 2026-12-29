import { useEffect, useState } from "react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function DriverProfileCard() {
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const token = localStorage.getItem("fleetflow_token");
    fetch(`${API_URL}/drivers/me/profile`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.detail || "Unable to load driver profile."); return data; })
      .then(setProfile).catch((err) => setError(err.message));
  }, []);
  if (error) return <section className="admin-panel"><p className="admin-error">{error}</p></section>;
  if (!profile) return <section className="admin-panel">Loading driver information...</section>;
  const fields = [
    ["Driver ID", profile.driver_id], ["License Number", profile.license_number || "Not provided"],
    ["License Expiry", profile.license_expiry_date || "Not provided"], ["Assigned Vehicle", profile.assigned_vehicle || "Not assigned"],
    ["Attendance Records", profile.attendance_records], ["Performance Metrics", `${profile.performance_rate}% completion (${profile.completed_trips}/${profile.total_trips} trips)`],
  ];
  return <section className="admin-panel driver-profile-panel"><h3>Driver Information</h3><div className="analytics-stat-grid">{fields.map(([label, value]) => <div className="analytics-stat-card" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div></section>;
}
