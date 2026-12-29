
import { useCallback, useEffect, useState } from "react";
import "./NotificationsPanel.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function getNotificationIcon(type) {
  const icons = {
    maintenance: "🛠️",
    delivery: "🚚",
    driver_assignment: "🧑‍✈️",
    shipment_status: "📦",
    route_change: "🗺️",
  };

  return icons[type] || "🔔";
}

function formatNotificationDate(value) {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function readResponse(response) {
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data.detail || "Unable to communicate with the notification service."
    );
  }

  return data;
}

function NotificationsPanel() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState(null);

  const fetchNotifications = useCallback(async () => {
    const token = localStorage.getItem("fleetflow_token");

    if (!token) return;

    setLoading(true);
    setError("");

    try {
      const headers = {
        Authorization: `Bearer ${token}`,
      };

      const [notificationsResponse, countResponse] = await Promise.all([
        fetch(`${API_URL}/notifications/?limit=50&offset=0`, {
          headers,
        }),
        fetch(`${API_URL}/notifications/unread-count`, {
          headers,
        }),
      ]);

      const [notificationData, countData] = await Promise.all([
        readResponse(notificationsResponse),
        readResponse(countResponse),
      ]);

      if (!Array.isArray(notificationData)) {
        throw new Error("Unexpected notifications response from server.");
      }

      setNotifications(notificationData);
      setUnreadCount(countData.unread_count ?? 0);
    } catch (err) {
      setError(err.message || "Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  async function handleMarkAsRead(notificationId) {
    const token = localStorage.getItem("fleetflow_token");

    if (!token) return;

    setActionLoading(notificationId);
    setError("");

    try {
      const response = await fetch(
        `${API_URL}/notifications/${notificationId}/read`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      await readResponse(response);
      await fetchNotifications();
    } catch (err) {
      setError(err.message || "Unable to update notification.");
    } finally {
      setActionLoading(null);
    }
  }

  async function handleMarkAllAsRead() {
    const token = localStorage.getItem("fleetflow_token");

    if (!token || unreadCount === 0) return;

    setActionLoading("all");
    setError("");

    try {
      const response = await fetch(
        `${API_URL}/notifications/read-all`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      await readResponse(response);
      await fetchNotifications();
    } catch (err) {
      setError(err.message || "Unable to mark notifications as read.");
    } finally {
      setActionLoading(null);
    }
  }

  return (
    <div className="notification-wrapper">
      <button
        type="button"
        className={`notification-bell ${isOpen ? "active" : ""}`}
        onClick={() => setIsOpen((current) => !current)}
        aria-label={`Notifications. ${unreadCount} unread`}
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        <span className="notification-bell-icon">🔔</span>

        {unreadCount > 0 && (
          <span className="notification-badge">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          className="notification-dropdown"
          aria-label="Notifications"
        >
          <div className="notification-header">
            <div>
              <h2>Notifications</h2>
              <p>
                {unreadCount} unread notification
                {unreadCount === 1 ? "" : "s"}
              </p>
            </div>

            <button
              type="button"
              className="notification-close"
              onClick={() => setIsOpen(false)}
              aria-label="Close notifications"
            >
              ×
            </button>
          </div>

          <div className="notification-toolbar">
            <button
              type="button"
              onClick={fetchNotifications}
              disabled={loading}
            >
              ↻ {loading ? "Refreshing..." : "Refresh"}
            </button>

            <button
              type="button"
              onClick={handleMarkAllAsRead}
              disabled={loading || actionLoading !== null || unreadCount === 0}
            >
              {actionLoading === "all"
                ? "Updating..."
                : "Mark all as read"}
            </button>
          </div>

          {error && (
            <div className="notification-error" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div className="notification-message">
              <span className="notification-spinner" />
              <p>Loading notifications...</p>
            </div>
          ) : notifications.length === 0 ? (
            <div className="notification-empty">
              <span>🔔</span>
              <h3>You're all caught up</h3>
              <p>New FleetFlow notifications will appear here.</p>
            </div>
          ) : (
            <div className="notification-list">
              {notifications.map((notification) => (
                <article
                  key={notification.notification_id}
                  className={`notification-item ${
                    notification.is_read ? "read" : "unread"
                  }`}
                >
                  <div className="notification-item-icon">
                    {getNotificationIcon(notification.notification_type)}
                  </div>

                  <div className="notification-item-content">
                    <div className="notification-item-heading">
                      <h3>{notification.title}</h3>
                      {!notification.is_read && (
                        <span className="notification-unread-dot" />
                      )}
                    </div>

                    <p className="notification-item-message">
                      {notification.message}
                    </p>

                    <time>
                      {formatNotificationDate(notification.created_at)}
                    </time>

                    {!notification.is_read && (
                      <button
                        type="button"
                        className="notification-read-button"
                        onClick={() =>
                          handleMarkAsRead(notification.notification_id)
                        }
                        disabled={
                          actionLoading !== null
                        }
                      >
                        {actionLoading === notification.notification_id
                          ? "Updating..."
                          : "Mark as read"}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default NotificationsPanel;
