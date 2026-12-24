import StatusBadge from "../../component/StatusBadge";
import DataChart from "../../component/DataChart";
import { useEffect, useState } from "react";
import Section from "../../component/Section";
import Select from "../../component/Select";
import MetricGrid from "../../component/MetricGrid";
import Table from "../../component/Table";
import TrendChart from "../../component/TrendChart";
import { formatValue } from "../../utils/formatters";
import { getErrorMessage } from "../../utils/apiErrors";
import { useMarketplace } from "../../context API/MarketplaceContext";

// Display marketplace metrics, sales trends, category shares, and vendor records.
// This page owns filters and screen state; useMarketplace supplies the API functions.
function Marketplace() {
  const { getMarketplace } = useMarketplace();
  const [filters, setFilters] = useState({ range: "30d" });
  const [data, setData] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  // Load on entry and whenever the filters or refresh counter change.
  // Cancel the previous load during cleanup so an older response cannot replace newer results.
  useEffect(() => {
    const controller = new AbortController();
    // Show loading feedback, request the sections, and update state only while this load is active.
    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await getMarketplace({ ...filters, refresh: revision > 0 }, controller.signal);
        if (!controller.signal.aborted) setData(result);
      } catch (failure) {
        if (!controller.signal.aborted) setError(getErrorMessage(failure));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [filters, revision, getMarketplace]);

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
          <h1 className="founder-page-heading">Marketplace</h1>
          <p className="founder-page-description">Product sales, category performance, and vendor settlements.</p>
        </div>
        <div className="founder-filters">
          <Select aria-label="Marketplace date range" value={filters.range} onChange={(value) => setFilters({ range: value })}>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="qtd">Quarter to date</option>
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

      <Section title="Marketplace overview" result={data.kpis} loading={loading} onRetry={refresh}>
        <MetricGrid items={data.kpis?.data} />
      </Section>
      <div className="founder-section-grid">
        <Section title="GMV trend" result={data.gmv} loading={loading} onRetry={refresh}>
          <TrendChart title="GMV trend" data={data.gmv?.data} unit="INR" />
        </Section>
        <Section title="Category performance" result={data.categories} loading={loading} onRetry={refresh}>
          <DataChart
            title="Category performance"
            horizontal
            unit="INR"
            categoryLabel="Category"
            series={[{ key: "amount", align: "right", label: "Sales" }]}
            rowKey="key"
            rows={data.categories?.data || []}
            columns={[
              { key: "label", label: "Category" },
              { key: "amount", align: "right", label: "Sales", render: (row) => formatValue(row.amount, "INR") },
              { key: "pct", align: "right", label: "Share", render: (row) => formatValue(row.pct, "percent") },
            ]}
          />
        </Section>
      </div>
      <Section title="Top vendors" result={data.vendors} loading={loading} onRetry={refresh}>
        <Table
          label="Top vendors"
          rowKey="vendorId"
          rows={data.vendors?.data || []}
          columns={[
            { key: "name", label: "Vendor", rowHeader: true },
            { key: "category", label: "Category" },
            { key: "orders", align: "right", label: "Orders" },
            { key: "commissionEarned", align: "right", label: "Commission", render: (row) => formatValue(row.commissionEarned, "INR") },
            { key: "settlement", label: "Settlement", render: (row) => <StatusBadge value={row.settlement} /> },
          ]}
        />
      </Section>
    </>
  );
}
export default Marketplace;
