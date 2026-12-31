
import { useEffect, useState, useRef } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  CircleMarker,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

// Simulated traffic multipliers.
// These are estimates, not live traffic measurements.
const TRAFFIC_FACTORS = {
  Normal: 1.0,
  Moderate: 1.2,
  Heavy: 1.5,
};

// Format dates using Indian date and time conventions.
function formatDateTime(value) {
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

function FitMap({ locations }) {
  const map = useMap();

  useEffect(() => {
    if (locations.length === 2) {
      const bounds = L.latLngBounds(locations);
      map.fitBounds(bounds, { padding: [40, 40] });
    }
  }, [locations, map]);

  return null;
}

function createSimulationPoints(routeCoordinates, maxPoints = 60) {
  if (routeCoordinates.length <= maxPoints) {
    return routeCoordinates;
  }

  const points = [];
  const step = (routeCoordinates.length - 1) / (maxPoints - 1);

  for (let i = 0; i < maxPoints; i++) {
    points.push(routeCoordinates[Math.round(i * step)]);
  }

  return points;
}

// Fetch JSON with a timeout.
async function fetchJsonWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Request failed with status ${response.status}.`);
    }

    return await response.json();
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(
        "The map service took too long to respond. Please try again."
      );
    }

    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

// Validate coordinates returned by geocoding services.
function extractCoordinates(result, provider) {
  let latitude;
  let longitude;

  if (provider === "photon") {
    const coordinates = result?.geometry?.coordinates;

    if (!Array.isArray(coordinates) || coordinates.length < 2) {
      return null;
    }

    longitude = Number(coordinates[0]);
    latitude = Number(coordinates[1]);
  } else {
    latitude = Number(result?.lat);
    longitude = Number(result?.lon);
  }

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return [latitude, longitude];
}

// Find a location using Photon first and Nominatim as a fallback.
async function findLocation(address) {
  if (!address || !address.trim()) {
    throw new Error("A valid location address is required.");
  }

  const query = `${address.trim()}, India`;

  // First provider: Photon.
  try {
    const photonUrl =
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=1`;

    const photonData = await fetchJsonWithTimeout(photonUrl, 8000);

    const photonCoordinates = extractCoordinates(
      photonData.features?.[0],
      "photon"
    );

    if (photonCoordinates) {
      console.log("Location found using Photon:", address);
      return photonCoordinates;
    }
  } catch (err) {
    console.warn(
      `Photon geocoding failed for "${address}". Trying fallback.`,
      err.message
    );
  }

  // Second provider: OpenStreetMap Nominatim.
  try {
    // Avoid sending rapid consecutive requests to the public service.
    await new Promise((resolve) => setTimeout(resolve, 1100));

    const nominatimUrl =
      `https://nominatim.openstreetmap.org/search?format=jsonv2` +
      `&limit=1&countrycodes=in&q=${encodeURIComponent(query)}`;

    const nominatimData = await fetchJsonWithTimeout(
      nominatimUrl,
      12000
    );

    if (Array.isArray(nominatimData) && nominatimData.length > 0) {
      const nominatimCoordinates = extractCoordinates(
        nominatimData[0],
        "nominatim"
      );

      if (nominatimCoordinates) {
        console.log("Location found using Nominatim:", address);
        return nominatimCoordinates;
      }
    }

    throw new Error("No matching location was found.");
  } catch (err) {
    console.error(
      `Both geocoding services failed for "${address}".`,
      err
    );

    throw new Error(
      `Could not locate "${address}". Both map search services failed. ${err.message}`
    );
  }
}

function ShipmentMap({
  shipmentId,
  pickupAddress,
  deliveryAddress,
  departureAt,
  onEtaSaved,
  mode = "all",
}) {
  const [locations, setLocations] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);

  const [trafficCondition, setTrafficCondition] = useState("Normal");

  const [simulationPoints, setSimulationPoints] = useState([]);
  const [vehicleIndex, setVehicleIndex] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // ETA state.
  const [etaSaving, setEtaSaving] = useState(false);
  const [etaError, setEtaError] = useState("");
  const [etaSuccess, setEtaSuccess] = useState("");

  // WebSocket state.
  const socketRef = useRef(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [liveLocation, setLiveLocation] = useState(null);

  // Load pickup, delivery and route information.
  useEffect(() => {
    let cancelled = false;

    async function loadMap() {
      setLoading(true);
      setError("");
      setLocations([]);
      setRoutes([]);
      setSelectedRouteIndex(0);
      setSimulationPoints([]);
      setVehicleIndex(0);

      try {
        const pickup = await findLocation(pickupAddress);

        if (cancelled) return;

        const delivery = await findLocation(deliveryAddress);

        if (cancelled) return;

        setLocations([pickup, delivery]);

        const routeUrl =
          `https://router.project-osrm.org/route/v1/driving/` +
          `${pickup[1]},${pickup[0]};${delivery[1]},${delivery[0]}` +
          `?alternatives=true&overview=full&geometries=geojson`;

        let routeData;

        try {
          routeData = await fetchJsonWithTimeout(routeUrl, 20000);
        } catch (err) {
          throw new Error(
            `Could not calculate the driving route: ${err.message}`
          );
        }

        if (
          routeData.code !== "Ok" ||
          !routeData.routes ||
          routeData.routes.length === 0
        ) {
          throw new Error("No driving route found.");
        }

        if (cancelled) return;

        const formattedRoutes = routeData.routes.map((route) => ({
          coordinates: route.geometry.coordinates.map(
            ([longitude, latitude]) => [latitude, longitude]
          ),
          distance: (route.distance / 1000).toFixed(2),
          duration: Math.round(route.duration / 60),
        }));

        setRoutes(formattedRoutes);
        setSelectedRouteIndex(0);
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Unable to load map.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    if (pickupAddress && deliveryAddress) {
      loadMap();
    } else {
      setError("Pickup and delivery addresses are required.");
      setLoading(false);
    }

    return () => {
      cancelled = true;
    };
  }, [pickupAddress, deliveryAddress]);

  // Connect to the backend WebSocket for this shipment.
  useEffect(() => {
    if (!shipmentId) return;

    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      console.error("Authentication token not found.");
      return;
    }

    const socket = new WebSocket(
      `${API_URL.replace(/^http/, "ws")}/ws/shipments/${shipmentId}?token=${encodeURIComponent(
        token
      )}`
    );

    socketRef.current = socket;

    socket.onopen = () => {
      console.log("WebSocket connected for shipment:", shipmentId);
      setSocketConnected(true);
    };

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === "location") {
          setLiveLocation(data);
        } else if (data.type === "error") {
          console.error("Tracking error:", data.message);
        }
      } catch (err) {
        console.error("Invalid WebSocket message:", err);
      }
    };

    socket.onerror = (error) => {
      console.error("WebSocket error:", error);
    };

    socket.onclose = () => {
      console.log("WebSocket disconnected.");
      setSocketConnected(false);
    };

    return () => {
      socket.close();
      socketRef.current = null;
      setSocketConnected(false);
      setLiveLocation(null);
    };
  }, [shipmentId]);

  // Reset simulated GPS when the selected route changes.
  useEffect(() => {
    const selectedRoute = routes[selectedRouteIndex];

    if (!selectedRoute) {
      setSimulationPoints([]);
      setVehicleIndex(0);
      return;
    }

    setSimulationPoints(
      createSimulationPoints(selectedRoute.coordinates)
    );

    setVehicleIndex(0);
  }, [routes, selectedRouteIndex]);

  // Move the simulated vehicle along the selected route.
  useEffect(() => {
    if (
      simulationPoints.length < 2 ||
      vehicleIndex >= simulationPoints.length - 1
    ) {
      return;
    }

    const timer = setInterval(() => {
      setVehicleIndex((previousIndex) =>
        Math.min(previousIndex + 1, simulationPoints.length - 1)
      );
    }, 2000);

    return () => clearInterval(timer);
  }, [simulationPoints, vehicleIndex]);

  // Current simulated vehicle position.
  const vehiclePosition =
    simulationPoints.length > 0
      ? simulationPoints[vehicleIndex]
      : null;

  // Calculate route progress.
  const progress =
    simulationPoints.length > 1
      ? Math.round(
          (vehicleIndex / (simulationPoints.length - 1)) * 100
        )
      : 0;

  // Send simulated GPS coordinates through the WebSocket.
  useEffect(() => {
    const socket = socketRef.current;

    if (
      !socketConnected ||
      !socket ||
      socket.readyState !== WebSocket.OPEN ||
      !vehiclePosition
    ) {
      return;
    }

    socket.send(
      JSON.stringify({
        type: "location",
        latitude: vehiclePosition[0],
        longitude: vehiclePosition[1],
        progress,
      })
    );
  }, [vehiclePosition, progress, socketConnected]);

  // Use the received WebSocket location for the map marker.
  const displayPosition = liveLocation
    ? [liveLocation.latitude, liveLocation.longitude]
    : vehiclePosition;

  const displayProgress = liveLocation
    ? liveLocation.progress
    : progress;

  if (loading) {
    return <p>Finding locations and calculating routes...</p>;
  }

  if (locations.length === 0 || routes.length === 0) {
    return (
      <div className="shipment-map-error" role="alert">
        <p>{error || "Unable to load the shipment map."}</p>
        <p>
          The location or routing service could not complete the request.
          Please try again later.
        </p>
      </div>
    );
  }

  const trafficMultiplier = TRAFFIC_FACTORS[trafficCondition];

  // Calculate estimated travel time for the selected traffic condition.
  const getAdjustedDuration = (route) =>
    Math.round(route.duration * trafficMultiplier);

  const selectedRoute = routes[selectedRouteIndex];

  const shortestRouteIndex = routes.reduce(
    (bestIndex, route, index) =>
      Number(route.distance) <
      Number(routes[bestIndex].distance)
        ? index
        : bestIndex,
    0
  );

  // Fastest route is based on traffic-adjusted estimated time.
  const fastestRouteIndex = routes.reduce(
    (bestIndex, route, index) =>
      getAdjustedDuration(route) <
      getAdjustedDuration(routes[bestIndex])
        ? index
        : bestIndex,
    0
  );

  // Calculate and save the estimated delivery date and time.
  const calculateAndSaveETA = async () => {
    if (!selectedRoute) return;

    setEtaSaving(true);
    setEtaError("");
    setEtaSuccess("");

    try {
      const departure = departureAt
        ? new Date(departureAt)
        : new Date();

      if (Number.isNaN(departure.getTime())) {
        throw new Error("Invalid trip departure time.");
      }

      const eta = new Date(
        departure.getTime() +
          getAdjustedDuration(selectedRoute) * 60 * 1000
      );

      const response = await fetch(
        `${API_URL}/shipments/${shipmentId}/eta`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${localStorage.getItem("fleetflow_token")}`,
          },
          body: JSON.stringify({
            estimated_delivery_at: eta.toISOString(),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Could not save ETA.");
      }

      onEtaSaved?.(data);
      setEtaSuccess("Estimated delivery time saved successfully.");
    } catch (err) {
      setEtaError(err.message || "Unable to calculate ETA.");
    } finally {
      setEtaSaving(false);
    }
  };

  // Preview the ETA before saving.
  const departureTime = departureAt
    ? new Date(departureAt)
    : new Date();

  const previewETA = selectedRoute
    ? new Date(
        departureTime.getTime() +
          getAdjustedDuration(selectedRoute) * 60 * 1000
      )
    : null;

  return (
    <div className="shipment-map-section">
      <h4>
        {mode === "tracking"
          ? "Live GPS Tracking"
          : "Shipment Route Optimization"}
      </h4>

      {error && (
        <p className="shipment-map-error">{error}</p>
      )}

      <div className="shipment-map-info">
        <div>
          <span>Pickup</span>
          <strong>{pickupAddress}</strong>
        </div>

        <div>
          <span>Delivery</span>
          <strong>{deliveryAddress}</strong>
        </div>
      </div>

      {mode !== "tracking" && (
        <>
          <h4>Available Route Options</h4>

          {/* Traffic condition cards */}
          <div className="route-options">
            {Object.keys(TRAFFIC_FACTORS).map((condition) => (
              <button
                key={condition}
                type="button"
                className={`route-option traffic-condition-option ${
                  trafficCondition === condition ? "selected" : ""
                }`}
                onClick={() => {
                  setTrafficCondition(condition);
                  setEtaSuccess("");
                  setEtaError("");
                }}
              >
                <strong>{condition} Traffic</strong>

                <span>
                  {Math.round(
                    (TRAFFIC_FACTORS[condition] - 1) * 100
                  )}% additional estimated travel time
                </span>

                {trafficCondition === condition && (
                  <span>Selected</span>
                )}
              </button>
            ))}
          </div>

          {/* Available route cards */}
          <div className="route-options">
            {routes.map((route, index) => (
              <button
                key={index}
                type="button"
                className={`route-option ${
                  selectedRouteIndex === index ? "selected" : ""
                }`}
                onClick={() => {
                  setSelectedRouteIndex(index);
                  setEtaSuccess("");
                  setEtaError("");
                }}
              >
                <strong>
                  {index === shortestRouteIndex
                    ? "Shortest Route"
                    : index === fastestRouteIndex
                    ? "Fastest Route"
                    : `Alternative Route ${index + 1}`}
                </strong>

                <span>{route.distance} km</span>

                <span>
                  Estimated time:{" "}
                  {Math.floor(getAdjustedDuration(route) / 60)} hr{" "}
                  {getAdjustedDuration(route) % 60} min
                </span>

                {selectedRouteIndex === index && (
                  <span>Selected</span>
                )}
              </button>
            ))}
          </div>

          {routes.length === 1 && (
            <p className="route-note">
              Only one route was returned by the routing service.
              Alternative routes were not available for this journey.
            </p>
          )}

          {selectedRoute && (
            <div className="shipment-map-info">
              <div>
                <span>Selected Route Distance</span>
                <strong>{selectedRoute.distance} km</strong>
              </div>

              <div>
                <span>
                  Estimated Travel Time ({trafficCondition})
                </span>
                <strong>
                  {Math.floor(getAdjustedDuration(selectedRoute) / 60)} hr{" "}
                  {getAdjustedDuration(selectedRoute) % 60} min
                </strong>
              </div>
            </div>
          )}

          {/* ETA calculation and saving */}
          <h4>Estimated Delivery Calculation</h4>

          <div className="shipment-map-info">
            <div>
              <span>Departure Time</span>
              <strong>{formatDateTime(departureTime)}</strong>
            </div>

            <div>
              <span>Calculated Estimated Delivery</span>
              <strong>
                {previewETA
                  ? formatDateTime(previewETA)
                  : "Waiting for route..."}
              </strong>
            </div>
          </div>

          <button
            type="button"
            onClick={calculateAndSaveETA}
            disabled={etaSaving || !selectedRoute}
            className="shipment-create-button"
          >
            {etaSaving ? "Saving ETA..." : "Calculate & Save ETA"}
          </button>

          {etaError && (
            <p className="shipment-map-error">{etaError}</p>
          )}

          {etaSuccess && (
            <p className="shipment-success">{etaSuccess}</p>
          )}

          <p className="route-note">
            ETA is calculated using the selected route duration and simulated
            traffic condition. It is an estimate, not a live traffic prediction.
          </p>

          <p className="route-note">
            Traffic estimates are simulated and do not represent live road conditions.
          </p>
        </>
      )}

      {mode !== "route" && (
        <>
          <div className="gps-tracking-info">
            <div>
              <span className="gps-live-dot"></span>
              <strong>
                {socketConnected
                  ? "WebSocket Connected – Simulated GPS"
                  : "Connecting to Real-Time Tracking..."}
              </strong>
            </div>

            <p>Vehicle route progress: {displayProgress}%</p>

            <div className="gps-progress-bar">
              <div
                className="gps-progress-fill"
                style={{ width: `${displayProgress}%` }}
              />
            </div>

            <p>
              {displayProgress === 100
                ? "Vehicle reached the delivery location."
                : "Receiving simulated vehicle location updates."}
            </p>
          </div>
        </>
      )}

      <MapContainer
        center={locations[0]}
        zoom={7}
        scrollWheelZoom={true}
        className="shipment-map"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <FitMap locations={locations} />

        <Marker position={locations[0]}>
          <Popup>Pickup: {pickupAddress}</Popup>
        </Marker>

        <Marker position={locations[1]}>
          <Popup>Delivery: {deliveryAddress}</Popup>
        </Marker>

        {selectedRoute && (
          <Polyline
            positions={selectedRoute.coordinates}
            color="#ff963e"
            weight={5}
          />
        )}

        {displayPosition && (
          <CircleMarker
            center={displayPosition}
            radius={10}
            pathOptions={{
              color: "#ffffff",
              fillColor: "#1769ff",
              fillOpacity: 1,
              weight: 3,
            }}
          >
            <Popup>
              Simulated Vehicle Location
              <br />
              Route Progress: {displayProgress}%
            </Popup>
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}

export default ShipmentMap;
