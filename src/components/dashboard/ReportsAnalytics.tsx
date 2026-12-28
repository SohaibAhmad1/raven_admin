import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import {
  Download,
  RefreshCw,
  Package,
  PoundSterling,
  CheckCircle2,
  Bike,
  ShieldAlert,
  MapPin,
} from "lucide-react";
import { formatApiError, getAnalyticsReport } from "../../lib/api";
import type { AnalyticsReport } from "../../lib/models";

export function ReportsAnalytics() {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = async (targetRange = range) => {
    try {
      setLoading(true);
      const data = await getAnalyticsReport(targetRange);
      setReport(data);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics(range);
  }, [range]);

  const exportDailyCsv = () => {
    if (!report || !report.daily_series.length) {
      toast.info("No analytics data to export.");
      return;
    }
    const headers = ["Date", "Total Deliveries", "Completed", "Cancelled", "Gross Revenue (GBP)"];
    const rows = report.daily_series.map((d) => [
      d.date,
      d.deliveries,
      d.completed,
      d.cancelled,
      d.revenue_gbp.toFixed(2),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `deliveryhub-analytics-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Analytics CSV downloaded.");
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Server-Side Operations Analytics</h1>
          <p className="text-sm text-gray-600 mt-1">
            Real-time GBP revenue, completion trends, fleet capacity, and top UK corridors aggregated on Express.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(["7d", "30d", "90d"] as const).map((r) => (
            <Button
              key={r}
              size="sm"
              variant={range === r ? "default" : "outline"}
              onClick={() => setRange(r)}
            >
              Last {r}
            </Button>
          ))}
          <Button variant="outline" size="sm" onClick={() => void loadAnalytics(range)} disabled={loading}>
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" onClick={exportDailyCsv} disabled={loading || !report}>
            <Download className="w-4 h-4 mr-2" />
            Export CSV
          </Button>
        </div>
      </div>

      {loading && !report ? (
        <div className="flex items-center justify-center h-48">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600" />
        </div>
      ) : report ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Gross Delivered Revenue ({range})</CardDescription>
                <CardTitle className="text-2xl flex items-center gap-2">
                  <PoundSterling className="w-5 h-5 text-emerald-600" />
                  £{report.kpis.gross_revenue_gbp.toFixed(2)}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-gray-500">
                Avg order value: £{report.kpis.avg_order_value_gbp.toFixed(2)}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Deliveries &amp; Completion</CardDescription>
                <CardTitle className="text-2xl flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-indigo-600" />
                  {report.kpis.completion_rate_percent}%
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-gray-500">
                {report.kpis.completed_deliveries} / {report.kpis.total_deliveries} completed ({report.kpis.cancellation_rate_percent}% cancelled)
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Verified &amp; Online Fleet</CardDescription>
                <CardTitle className="text-2xl flex items-center gap-2">
                  <Bike className="w-5 h-5 text-amber-600" />
                  {report.kpis.online_riders} / {report.kpis.verified_riders}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-gray-500">
                +{report.kpis.new_users_in_range} new accounts in {range}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Open Support &amp; Safety</CardDescription>
                <CardTitle className="text-2xl flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-red-600" />
                  {report.kpis.open_support_cases}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-gray-500">
                Critical / 999 cases: {report.kpis.critical_safety_cases}
              </CardContent>
            </Card>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle className="text-base">Daily Revenue (£ GBP)</CardTitle>
                <CardDescription className="text-xs">
                  Completed delivery revenue across the selected window
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={report.daily_series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v) => String(v).slice(5)}
                    />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `£${v}`} />
                    <Tooltip formatter={(val: unknown) => [`£${Number(val).toFixed(2)}`, "Revenue"]} />
                    <Area
                      type="monotone"
                      dataKey="revenue_gbp"
                      stroke="#4f46e5"
                      fill="#e0e7ff"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="min-w-0">
              <CardHeader>
                <CardTitle className="text-base">Daily Order Volume</CardTitle>
                <CardDescription className="text-xs">
                  Completed vs cancelled deliveries per day
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72 min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.daily_series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11 }}
                      tickFormatter={(v) => String(v).slice(5)}
                    />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="completed" name="Completed" fill="#10b981" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="cancelled" name="Cancelled" fill="#ef4444" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Breakdowns Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Package className="w-4 h-4 text-indigo-600" />
                  Status Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {report.status_breakdown.length === 0 ? (
                  <p className="text-xs text-gray-500">No orders in range.</p>
                ) : (
                  report.status_breakdown.map((item) => (
                    <div key={item.status} className="flex items-center justify-between">
                      <span className="capitalize text-gray-700">{item.status.replace(/_/g, " ")}</span>
                      <Badge variant="outline">{item.count}</Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Bike className="w-4 h-4 text-amber-600" />
                  Vehicle Class Mix
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {report.vehicle_breakdown.length === 0 ? (
                  <p className="text-xs text-gray-500">No vehicle usage in range.</p>
                ) : (
                  report.vehicle_breakdown.map((item) => (
                    <div key={item.vehicle} className="flex items-center justify-between">
                      <span className="text-gray-700">{item.vehicle}</span>
                      <Badge variant="secondary">{item.count}</Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  Top UK Corridors
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {report.top_corridors.length === 0 ? (
                  <p className="text-gray-500">No routes recorded in range.</p>
                ) : (
                  report.top_corridors.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2">
                      <span className="text-gray-700 truncate" title={item.corridor}>
                        {item.corridor}
                      </span>
                      <Badge variant="outline">{item.count}</Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}
