
import { useEffect, useState } from "react";
import ShipmentMap from "./ShipmentMap";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const allowedTransitions = {
  created: ["assigned", "cancelled"],
  assigned: ["in_transit", "cancelled"],
  in_transit: ["delayed", "delivered", "cancelled"],
  delayed: ["in_transit", "delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

function ShipmentManagement({ onNavigateToTracking }) {
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");

  const [selectedShipment, setSelectedShipment] = useState(null);
  const [trackingHistory, setTrackingHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [tripDepartureAt, setTripDepartureAt] = useState(null);

  const [formData, setFormData] = useState({
    sender_name: "",
    receiver_name: "",
    pickup_address: "",
    delivery_address: "",
    estimated_delivery_at: "",
  });

  const getHeaders = () => ({
    "Content-Type": "application/json",
    Authorization: `Bearer ${localStorage.getItem("fleetflow_token")}`,
  });

  const formatStatus = (status) =>
    status.replaceAll("_", " ").replace(/\b\w/g, (letter) =>
      letter.toUpperCase()
    );

  // Display timestamps in DD/MM/YYYY format and Indian Standard Time.
  const formatDate = (date) => {
    if (!date) return "Not specified";

    const parsedDate = new Date(date);

    if (Number.isNaN(parsedDate.getTime())) {
      return "Not available";
    }

    return parsedDate.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  };

  const fetchShipments = async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_URL}/shipments/`, {
        headers: getHeaders(),
      });

      if (!response.ok) {
        throw new Error(
          response.status === 401
            ? "Your session has expired. Please log in again."
            : "Unable to load shipments."
        );
      }

      const data = await response.json();
      setShipments(data);
    } catch (err) {
      setError(err.message || "Unable to load shipments.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchShipments();
  }, []);

  const handleInputChange = (event) => {
    const { name, value } = event.target;

    setFormData((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  const handleCreateShipment = async (event) => {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSaving(true);

    const payload = {
      ...formData,
      estimated_delivery_at: formData.estimated_delivery_at
        ? new Date(formData.estimated_delivery_at).toISOString()
        : null,
    };

    try {
      const response = await fetch(`${API_URL}/shipments/`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify(payload),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not create shipment.");
      }

      setSuccess(`Shipment #${data.shipment_id} created successfully.`);

      setFormData({
        sender_name: "",
        receiver_name: "",
        pickup_address: "",
        delivery_address: "",
        estimated_delivery_at: "",
      });

      await fetchShipments();
    } catch (err) {
      setError(err.message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (shipmentId, newStatus) => {
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        `${API_URL}/shipments/${shipmentId}/status`,
        {
          method: "PATCH",
          headers: getHeaders(),
          body: JSON.stringify({ status: newStatus }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not update shipment status.");
      }

      setSuccess(`Shipment #${shipmentId} status updated.`);

      await fetchShipments();

      if (selectedShipment?.shipment_id === shipmentId) {
        await viewTracking(shipmentId);
      }
    } catch (err) {
      setError(err.message || "Something went wrong.");
    }
  };

  const viewTracking = async (shipmentId) => {
    const shipment = shipments.find(
      (item) => item.shipment_id === shipmentId
    );

    if (!shipment) {
      setHistoryError("Shipment details could not be found.");
      return;
    }

    setHistoryError("");
    setHistoryLoading(true);

    let departureAt = null;
    let history = [];

    try {
      const tripResponse = await fetch(`${API_URL}/trips/`, {
        headers: getHeaders(),
      });

      if (tripResponse.ok) {
        const trips = await tripResponse.json();

        const matchingTrips = trips
          .filter(
            (trip) =>
              trip.shipment_id === shipmentId &&
              ["scheduled", "in_progress"].includes(trip.status)
          )
          .sort(
            (a, b) =>
              new Date(a.scheduled_start) -
              new Date(b.scheduled_start)
          );

        if (matchingTrips.length > 0) {
          const trip = matchingTrips[0];

          departureAt =
            trip.status === "scheduled"
              ? trip.scheduled_start
              : new Date().toISOString();
        }
      }

      const response = await fetch(
        `${API_URL}/shipments/${shipmentId}/history`,
        {
          headers: getHeaders(),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.detail || "Could not load tracking history."
        );
      }

      history = data;

      if (onNavigateToTracking) {
        onNavigateToTracking({
          shipment,
          trackingHistory: history,
          tripDepartureAt: departureAt,
        });
      } else {
        setSelectedShipment(shipment);
        setTrackingHistory(history);
        setTripDepartureAt(departureAt);
      }
    } catch (err) {
      setHistoryError(
        err.message || "Unable to load tracking information."
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleEtaSaved = (updatedShipment) => {
    setShipments((previous) =>
      previous.map((shipment) =>
        shipment.shipment_id === updatedShipment.shipment_id
          ? updatedShipment
          : shipment
      )
    );

    setSelectedShipment(updatedShipment);

    setSuccess(
      `ETA saved for Shipment #${updatedShipment.shipment_id}.`
    );
  };

  const filteredShipments = shipments.filter((shipment) => {
    const searchText = search.toLowerCase();

    return (
      String(shipment.shipment_id).includes(searchText) ||
      shipment.sender_name.toLowerCase().includes(searchText) ||
      shipment.receiver_name.toLowerCase().includes(searchText) ||
      shipment.status.toLowerCase().includes(searchText)
    );
  });

  const countByStatus = (status) =>
    shipments.filter((shipment) => shipment.status === status).length;

  return (
    <div className="shipment-page">
      <div className="shipment-intro">
        <div>
          <h2>Shipment Tracking</h2>
          <p>
            Create shipments, monitor deliveries and update shipment status.
          </p>
        </div>

        <button
          className="shipment-refresh-button"
          onClick={fetchShipments}
          type="button"
        >
          Refresh
        </button>
      </div>

      <div className="shipment-stats">
        <div className="shipment-stat-card">
          <span>Total Shipments</span>
          <strong>{shipments.length}</strong>
        </div>

        <div className="shipment-stat-card">
          <span>Created</span>
          <strong>{countByStatus("created")}</strong>
        </div>

        <div className="shipment-stat-card">
          <span>In Transit</span>
          <strong>{countByStatus("in_transit")}</strong>
        </div>

        <div className="shipment-stat-card">
          <span>Delivered</span>
          <strong>{countByStatus("delivered")}</strong>
        </div>

        <div className="shipment-stat-card">
          <span>Delayed</span>
          <strong>{countByStatus("delayed")}</strong>
        </div>
      </div>

      {error && <div className="shipment-error">{error}</div>}
      {success && <div className="shipment-success">{success}</div>}

      <section className="shipment-panel">
        <div className="shipment-panel-heading">
          <h3>Create New Shipment</h3>
        </div>

        <form onSubmit={handleCreateShipment} className="shipment-form">
          <div className="shipment-form-grid">
            <div className="shipment-form-group">
              <label>Sender Name</label>
              <input
                name="sender_name"
                value={formData.sender_name}
                onChange={handleInputChange}
                placeholder="Enter sender name"
                maxLength="100"
                required
              />
            </div>

            <div className="shipment-form-group">
              <label>Receiver Name</label>
              <input
                name="receiver_name"
                value={formData.receiver_name}
                onChange={handleInputChange}
                placeholder="Enter receiver name"
                maxLength="100"
                required
              />
            </div>

            <div className="shipment-form-group">
              <label>Pickup Address</label>
              <textarea
                name="pickup_address"
                value={formData.pickup_address}
                onChange={handleInputChange}
                placeholder="Enter pickup address"
                required
              />
            </div>

            <div className="shipment-form-group">
              <label>Delivery Address</label>
              <textarea
                name="delivery_address"
                value={formData.delivery_address}
                onChange={handleInputChange}
                placeholder="Enter delivery address"
                required
              />
            </div>

            <div className="shipment-form-group">
              <label>Estimated Delivery Date &amp; Time</label>
              <input
                type="datetime-local"
                name="estimated_delivery_at"
                value={formData.estimated_delivery_at}
                onChange={handleInputChange}
              />
            </div>
          </div>

          <button
            type="submit"
            className="shipment-create-button"
            disabled={saving}
          >
            {saving ? "Creating..." : "Create Shipment"}
          </button>
        </form>
      </section>

      <section className="shipment-panel">
        <div className="shipment-panel-heading shipment-table-heading">
          <div>
            <h3>Shipment Records</h3>
            <p>{filteredShipments.length} shipment(s) found</p>
          </div>

          <input
            className="shipment-search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search ID, sender, receiver or status"
          />
        </div>

        {loading ? (
          <p className="shipment-table-message">Loading shipments...</p>
        ) : filteredShipments.length === 0 ? (
          <p className="shipment-table-message">No shipments found.</p>
        ) : (
          <div className="shipment-table-wrap">
            <table className="shipment-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Sender</th>
                  <th>Receiver</th>
                  <th>Pickup</th>
                  <th>Delivery</th>
                  <th>ETA</th>
                  <th>Status</th>
                  <th>Update Status</th>
                  <th>Tracking</th>
                </tr>
              </thead>

              <tbody>
                {filteredShipments.map((shipment) => (
                  <tr key={shipment.shipment_id}>
                    <td>#{shipment.shipment_id}</td>
                    <td>{shipment.sender_name}</td>
                    <td>{shipment.receiver_name}</td>
                    <td>{shipment.pickup_address}</td>
                    <td>{shipment.delivery_address}</td>
                    <td>{formatDate(shipment.estimated_delivery_at)}</td>

                    <td>
                      <span
                        className={`shipment-status status-${shipment.status}`}
                      >
                        {formatStatus(shipment.status)}
                      </span>
                    </td>

                    <td>
                      <select
                        value={shipment.status}
                        onChange={(event) =>
                          handleStatusChange(
                            shipment.shipment_id,
                            event.target.value
                          )
                        }
                        disabled={
                          allowedTransitions[shipment.status]?.length === 0
                        }
                      >
                        <option value={shipment.status}>
                          {formatStatus(shipment.status)}
                        </option>

                        {(allowedTransitions[shipment.status] || []).map(
                          (status) => (
                            <option key={status} value={status}>
                              {formatStatus(status)}
                            </option>
                          )
                        )}
                      </select>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="shipment-track-button"
                        onClick={() => viewTracking(shipment.shipment_id)}
                      >
                        View Tracking
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selectedShipment && !onNavigateToTracking && (
        <section className="shipment-panel shipment-tracking-panel">
          <div className="shipment-panel-heading shipment-tracking-heading">
            <div>
              <h3>
                Shipment Tracking – #{selectedShipment.shipment_id}
              </h3>
              <p>
                {selectedShipment.sender_name} →{" "}
                {selectedShipment.receiver_name}
              </p>
            </div>

            <button
              type="button"
              className="shipment-refresh-button"
              onClick={() => {
                setSelectedShipment(null);
                setTrackingHistory([]);
                setHistoryError("");
                setTripDepartureAt(null);
              }}
            >
              Close Tracking
            </button>
          </div>

          <div className="shipment-tracking-details">
            <p>
              <strong>Pickup:</strong> {selectedShipment.pickup_address}
            </p>

            <p>
              <strong>Delivery:</strong> {selectedShipment.delivery_address}
            </p>

            <p>
              <strong>Current Status:</strong>{" "}
              {formatStatus(selectedShipment.status)}
            </p>

            <p>
              <strong>Estimated Delivery:</strong>{" "}
              {formatDate(selectedShipment.estimated_delivery_at)}
            </p>
          </div>

          <ShipmentMap
            shipmentId={selectedShipment.shipment_id}
            pickupAddress={selectedShipment.pickup_address}
            deliveryAddress={selectedShipment.delivery_address}
            departureAt={tripDepartureAt}
            onEtaSaved={handleEtaSaved}
          />

          <h4 className="shipment-timeline-title">
            Tracking Timeline
          </h4>

          {historyLoading ? (
            <p className="shipment-table-message">
              Loading tracking history...
            </p>
          ) : historyError ? (
            <div className="shipment-error">{historyError}</div>
          ) : trackingHistory.length === 0 ? (
            <p className="shipment-table-message">
              No tracking history available.
            </p>
          ) : (
            <div className="shipment-timeline">
              {trackingHistory.map((event) => (
                <div
                  className="shipment-timeline-item"
                  key={event.history_id}
                >
                  <div className="shipment-timeline-marker" />

                  <div className="shipment-timeline-content">
                    <strong>{formatStatus(event.new_status)}</strong>

                    <p>
                      {event.previous_status
                        ? `${formatStatus(event.previous_status)} → ${formatStatus(event.new_status)}`
                        : "Shipment registered"}
                    </p>

                    <span>{formatDate(event.changed_at)}</span>

                    <span>
                      Updated by User #{event.changed_by_user_id}
                    </span>

                    {event.remarks && <p>{event.remarks}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

export default ShipmentManagement;
