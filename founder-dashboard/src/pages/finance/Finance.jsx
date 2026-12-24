import StatusBadge from "../../component/StatusBadge";
import { useEffect, useState } from "react";
import Section from "../../component/Section";
import Select from "../../component/Select";
import MetricGrid from "../../component/MetricGrid";
import Table from "../../component/Table";
import TrendChart from "../../component/TrendChart";
import { formatValue } from "../../utils/formatters";
import { getErrorMessage } from "../../utils/apiErrors";
import { useFinance } from "../../context API/FinanceContext";

// Display financial metrics, profit and loss, cash runway, and monthly summaries.
// This page owns filters and screen state; useFinance supplies the API functions.
function Finance() {
  const { getFinance } = useFinance();
  const [filters, setFilters] = useState({ granularity: "monthly" });
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  // Load on entry and whenever the filters or refresh counter change.
  // Cancel the previous load an older response cannot replace newer results.
  useEffect(() => {
    const controller = new AbortController();
    // Show loading feedback, request the sections, and update state only while this load is active.
    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await getFinance({ ...filters, refresh: revision > 0 }, controller.signal);
        if (!controller.signal.aborted) setData(result);
      } catch (failure) {
        if (!controller.signal.aborted) setError(getErrorMessage(failure));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [filters, revision, getFinance]);

  // Incrementing this counter reruns the effect and requests a backend cache refresh.
  function refresh() {
    setRevision((value) => value + 1);
  }

  // Render the controls, overview, and detailed sections from the latest state.
  // Each Section handles its own API error and retry; shared charts and tables display its data.
  return (
    <>
      <div className="founder-page-head">
        <div>
          <h1 className="founder-page-heading">Finance</h1>
          <p className="founder-page-description">Profit and loss, cash runway, and financial reporting.</p>
        </div>
        <div className="founder-filters">
          <Select aria-label="Financial granularity" value={filters.granularity} onChange={(value) => setFilters({ granularity: value })}>
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
          </Select>
          <button type="button" onClick={refresh} disabled={loading}>
            {loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="section-error">
          {error}
        </p>
      )}

      <Section title="Financial overview" result={data.kpis} loading={loading} onRetry={refresh}>
        <MetricGrid items={data.kpis?.data} />
      </Section>
      <div className="founder-section-grid">
        <Section title="Profit and loss trend" result={data.pnl} loading={loading} onRetry={refresh}>
          <TrendChart type="bar" title="Profit and loss trend" data={data.pnl?.data} unit="INR" />
        </Section>
        <Section title="Cash runway projection" result={data.runway} loading={loading} onRetry={refresh}>
          {data.runway?.data?.message && <p className="founder-page-description">{data.runway.data.message}</p>}
          {data.runway?.data?.balanceAsOf && <p className="founder-page-description">Based on cash balance dated {new Date(data.runway.data.balanceAsOf).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}.</p>}
          <TrendChart title="Cash runway projection" data={data.runway?.data} unit="INR" />
        </Section>
      </div>
      <Section title="Financial summary" result={data.summary} loading={loading} onRetry={refresh}>
        <p className="founder-page-description">Current period includes records to date. Expense follows its assigned reporting month; payroll is shown separately and is not added again to expense. Missing GST records are shown as not recorded.</p>
        <Table
          label="Financial summary"
          rowKey="period"
          rows={data.summary?.data || []}
          columns={[
            { key: "period", label: filters.granularity === 'quarterly' ? 'Quarter' : 'Month' },
            ...["revenue", "expense", "profit", "gstLiability"].map((key) => ({
              key,
              align: "right",
              label: { revenue: "Revenue", expense: "Expense", profit: "Profit", gstLiability: "GST liability" }[key],
              render: (row) => formatValue(row[key], "INR"),
            })),
            { key: "gstStatus", label: "GST status", render: (row) => <StatusBadge value={row.gstStatus} /> },
          ]}
        />
      </Section>
    </>
  );
}
export default Finance;
