
import { useEffect, useState } from "react";
import "./ReportsManagement.css";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

const REPORT_OPTIONS = [
  { value: "fleet", label: "Fleet Report", description: "Vehicle records and fleet status." },
  { value: "fuel", label: "Fuel Report", description: "Fuel usage, expenditure and efficiency." },
  { value: "drivers", label: "Driver Performance", description: "Driver trip and completion statistics." },
  { value: "deliveries", label: "Delivery Report", description: "Shipment status and delivery records." },
  { value: "maintenance", label: "Maintenance Report", description: "Vehicle servicing, maintenance status and cost." },
];

function formatLabel(value) {
  return String(value)
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function ReportsManagement({ userRole = "admin" }) {
  const availableReportOptions =
    userRole === "dispatcher"
      ? REPORT_OPTIONS.filter((option) => option.value === "deliveries")
      : userRole === "fleet_manager"
        ? REPORT_OPTIONS.filter((option) =>
            ["fleet", "fuel", "drivers", "maintenance"].includes(option.value)
          )
        : REPORT_OPTIONS;
  const [reportType, setReportType] = useState(availableReportOptions[0]?.value || "fleet");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadReport(event) {
    if (event) event.preventDefault();

    setLoading(true);
    setError("");
    setMessage("");
    setReport(null);

    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      setLoading(false);
      return;
    }

    const params = new URLSearchParams();
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);

    const query = params.toString();
    const url = `${API_URL}/reports/${reportType}${query ? `?${query}` : ""}`;

    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Unable to load the selected report.");
      }

      setReport(data);
      setMessage("Report generated successfully.");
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

  async function downloadReport(format) {
    setExporting(format);
    setError("");
    setMessage("");

    const token = localStorage.getItem("fleetflow_token");

    if (!token) {
      setError("Your session has expired. Please sign in again.");
      setExporting("");
      return;
    }

    const params = new URLSearchParams({ format });
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);

    try {
      const response = await fetch(
        `${API_URL}/reports/${reportType}/export?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!response.ok) {
        let detail = "Unable to export the selected report.";
        try {
          const data = await response.json();
          detail = data.detail || detail;
        } catch {
          // Keep the default error if the response is not JSON.
        }
        throw new Error(detail);
      }

      const blob = await response.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const extension = format === "excel" ? "xlsx" : "pdf";
      const link = document.createElement("a");

      link.href = objectUrl;
      link.download = `fleetflow_${reportType}_report.${extension}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);

      setMessage(
        `${format === "excel" ? "Excel" : "PDF"} report downloaded successfully.`
      );
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Cannot connect to FleetFlow. Check that the backend is running."
          : err.message
      );
    } finally {
      setExporting("");
    }
  }

  useEffect(() => {
    loadReport();
    // Load the default Fleet report when the page is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const summaryEntries = report?.summary
    ? Object.entries(report.summary).filter(
        ([, value]) => !Array.isArray(value) && (value === null || typeof value !== "object")
      )
    : [];

  const records = Array.isArray(report?.records) ? report.records : [];
  const columns = records.length > 0 ? Object.keys(records[0]) : [];

  return (
    <div className="admin-content reports-page">
      <div className="admin-intro reports-intro">
        <div>
          <h2>Reports &amp; Exports</h2>
          <p>
            Generate operational reports from FleetFlow database records and
            export them for review.
          </p>
        </div>
      </div>

      <section className="admin-panel reports-filter-panel">
        <div className="panel-heading">
          <div>
            <h3>Report Configuration</h3>
            <p>Select a report and optionally specify a date range.</p>
          </div>
          <span className="reports-heading-icon">📑</span>
        </div>

        <form className="reports-filter-form" onSubmit={loadReport}>
          <div className="reports-form-group reports-type-field">
            <label htmlFor="reportType">Report type</label>
            <select
              id="reportType"
              value={reportType}
              onChange={(event) => setReportType(event.target.value)}
            >
              {availableReportOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <small>
              {REPORT_OPTIONS.find((option) => option.value === reportType)?.description}
            </small>
          </div>

          <div className="reports-form-group">
            <label htmlFor="reportStartDate">Start date</label>
            <input
              id="reportStartDate"
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </div>

          <div className="reports-form-group">
            <label htmlFor="reportEndDate">End date</label>
            <input
              id="reportEndDate"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </div>

          <button
            className="reports-generate-button"
            type="submit"
            disabled={loading || exporting !== ""}
          >
            {loading ? "Generating..." : "Generate Report"}
          </button>
        </form>

        <p className="reports-date-hint">
          Leave both dates empty to include all available records.
        </p>
      </section>

      {error && (
        <div className="reports-alert reports-alert-error" role="alert">
          {error}
        </div>
      )}

      {message && !error && (
        <div className="reports-alert reports-alert-success" role="status">
          {message}
        </div>
      )}

      {loading ? (
        <section className="admin-panel reports-loading">
          <div className="reports-loader" />
          <p>Generating report from database records...</p>
        </section>
      ) : report ? (
        <>
          <div className="reports-result-heading">
            <div>
              <h3>{formatLabel(report.report_type)} Report</h3>
              <p>
                Generated {report.generated_at
                  ? new Date(report.generated_at).toLocaleString()
                  : "—"}
              </p>
            </div>

            <div className="reports-export-actions">
              <button
                type="button"
                className="reports-pdf-button"
                onClick={() => downloadReport("pdf")}
                disabled={exporting !== ""}
              >
                {exporting === "pdf" ? "Preparing PDF..." : "↓ Export PDF"}
              </button>
              <button
                type="button"
                className="reports-excel-button"
                onClick={() => downloadReport("excel")}
                disabled={exporting !== ""}
              >
                {exporting === "excel" ? "Preparing Excel..." : "↓ Export Excel"}
              </button>
            </div>
          </div>

          <section className="reports-summary-grid">
            {summaryEntries.map(([key, value]) => (
              <div className="reports-summary-card" key={key}>
                <span>{formatLabel(key)}</span>
                <strong>{formatValue(value)}</strong>
              </div>
            ))}
          </section>

          {report.summary?.status_breakdown && (
            <section className="admin-panel reports-extra-summary">
              <h3>Vehicle Status Breakdown</h3>
              <div className="reports-status-list">
                {Object.entries(report.summary.status_breakdown).map(
                  ([status, count]) => (
                    <div className="reports-status-item" key={status}>
                      <span>{formatLabel(status)}</span>
                      <strong>{count}</strong>
                    </div>
                  )
                )}
              </div>
            </section>
          )}

          {Array.isArray(report.summary?.efficiency_details) &&
            report.summary.efficiency_details.length > 0 && (
              <section className="admin-panel reports-extra-summary">
                <h3>Full-to-Full Fuel Efficiency</h3>
                <div className="user-table-wrap">
                  <table className="user-table">
                    <thead>
                      <tr>
                        <th>Vehicle</th>
                        <th>Distance (km)</th>
                        <th>Fuel Used (L)</th>
                        <th>Efficiency (km/L)</th>
                        <th>Interval Ending</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.summary.efficiency_details.map((item, index) => (
                        <tr key={`${item.vehicle}-${index}`}>
                          <td>{item.vehicle}</td>
                          <td>{formatValue(item.distance_km)}</td>
                          <td>{formatValue(item.fuel_used_litres)}</td>
                          <td>{formatValue(item.efficiency_km_per_litre)}</td>
                          <td>
                            {item.interval_ending
                              ? new Date(item.interval_ending).toLocaleString()
                              : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

          <section className="admin-panel reports-records-panel">
            <div className="panel-heading">
              <div>
                <h3>Report Records</h3>
                <p>
                  {records.length} record(s) returned for the selected report.
                </p>
              </div>
              <span className="record-count">{records.length} records</span>
            </div>

            {records.length > 0 ? (
              <div className="user-table-wrap">
                <table className="user-table reports-data-table">
                  <thead>
                    <tr>
                      {columns.map((column) => (
                        <th key={column}>{formatLabel(column)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {records.map((record, index) => (
                      <tr key={record.vehicle_id || record.shipment_id || record.driver_id || record.maintenance_id || record.fuel_log_id || index}>
                        {columns.map((column) => (
                          <td key={column}>{formatValue(record[column])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="reports-empty-state">
                <span>📂</span>
                <strong>No records found</strong>
                <p>
                  There are no database records for this report and selected
                  date range.
                </p>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

export default ReportsManagement;
