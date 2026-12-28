import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Alert, AlertDescription } from "../ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  ShieldAlert,
  Download,
  RefreshCw,
  Search,
  Eye,
  ArrowRight,
  Clock,
} from "lucide-react";
import {
  exportAdminAuditLogsCsv,
  formatApiError,
  getAdminAuditLogs,
  getOrderEvents,
} from "../../lib/api";
import { hasPermission } from "../../lib/auth";
import type { AdminAuditLog, OrderEvent, PaginationMeta, User } from "../../lib/models";
import { PaginationBar } from "../shared/PaginationBar";

function formatTimestamp(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "N/A";
  return parsed.toLocaleString("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function AuditLogViewer({ adminUser }: { adminUser?: User | null }) {
  const canExport = hasPermission(adminUser, "audit:export");

  // Admin Audit Trail state (`admin_audit_logs`)
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [auditPagination, setAuditPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
  });
  const [severityFilter, setSeverityFilter] = useState("all");
  const [resourceFilter, setResourceFilter] = useState("all");
  const [auditSearch, setAuditSearch] = useState("");
  const [selectedAudit, setSelectedAudit] = useState<AdminAuditLog | null>(null);
  const [loadingAudit, setLoadingAudit] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Order Lifecycle Events state (`order_events`)
  const [events, setEvents] = useState<OrderEvent[]>([]);
  const [eventsPagination, setEventsPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
  });
  const [orderTypeFilter, setOrderTypeFilter] = useState("all");
  const [actorRoleFilter, setActorRoleFilter] = useState("all");
  const [orderIdQuery, setOrderIdQuery] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<OrderEvent | null>(null);
  const [loadingEvents, setLoadingEvents] = useState(true);

  const [error, setError] = useState("");

  const fetchAuditLogs = async (page = auditPagination.page) => {
    try {
      setLoadingAudit(true);
      setError("");
      const res = await getAdminAuditLogs({
        page,
        limit: 25,
        severity: severityFilter,
        resource_type: resourceFilter,
        search: auditSearch,
      });
      setAuditLogs(res.logs);
      setAuditPagination(res.pagination);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setLoadingAudit(false);
    }
  };

  const fetchOrderEvents = async (page = eventsPagination.page) => {
    try {
      setLoadingEvents(true);
      const res = await getOrderEvents({
        page,
        limit: 25,
        order_type: orderTypeFilter,
        actor_role: actorRoleFilter,
        order_id: orderIdQuery.trim() || undefined,
      });
      setEvents(res.events);
      setEventsPagination(res.pagination);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoadingEvents(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchAuditLogs(1);
    }, 200);
    return () => clearTimeout(t);
  }, [severityFilter, resourceFilter, auditSearch]);

  useEffect(() => {
    void fetchOrderEvents(1);
  }, [orderTypeFilter, actorRoleFilter]);

  const handleServerWatermarkedExport = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await exportAdminAuditLogsCsv({
        severity: severityFilter,
        resource_type: resourceFilter,
        search: auditSearch,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Watermarked audit CSV downloaded (export logged in audit trail).");
      void fetchAuditLogs(1);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setExporting(false);
    }
  };

  const renderSeverityBadge = (severity: string) => {
    if (severity === "critical") return <Badge variant="destructive">CRITICAL</Badge>;
    if (severity === "warning") {
      return <Badge className="bg-amber-100 text-amber-800 border-amber-300">WARNING</Badge>;
    }
    return <Badge variant="outline">INFO</Badge>;
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <ShieldAlert className="w-6 h-6 text-indigo-600" />
            Unified Audit Logs &amp; Order Events
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Dedicated immutable admin audit ledger (`admin_audit_logs`), order transition events, and server-watermarked CSV export.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void fetchAuditLogs(auditPagination.page);
              void fetchOrderEvents(eventsPagination.page);
            }}
          >
            <RefreshCw className="w-4 h-4 mr-2" />
            Refresh
          </Button>
          {canExport && (
            <Button
              size="sm"
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
              disabled={exporting}
              onClick={() => void handleServerWatermarkedExport()}
            >
              <Download className="w-4 h-4 mr-2" />
              {exporting ? "Exporting..." : "Export Watermarked CSV"}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="admin-audit" className="space-y-4">
        <TabsList>
          <TabsTrigger value="admin-audit">
            Admin Audit Trail ({auditPagination.total})
          </TabsTrigger>
          <TabsTrigger value="order-events">
            Order Lifecycle Events ({eventsPagination.total})
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Dedicated Admin Audit Logs */}
        <TabsContent value="admin-audit">
          <Card>
            <CardHeader className="border-b pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Administrator Action Ledger</CardTitle>
                  <CardDescription className="text-xs">
                    Tracks logins, MFA, step-up checks, KYC approvals, suspensions, refunds, pricing versions, and CSV exports.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={severityFilter} onValueChange={setSeverityFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue placeholder="Severity" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Severity</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                      <SelectItem value="warning">Warning</SelectItem>
                      <SelectItem value="info">Info</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={resourceFilter} onValueChange={setResourceFilter}>
                    <SelectTrigger className="w-40">
                      <SelectValue placeholder="Resource" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Resources</SelectItem>
                      <SelectItem value="auth_session">Auth Session</SelectItem>
                      <SelectItem value="profile">Profile / RBAC</SelectItem>
                      <SelectItem value="rider_profile">Rider KYC</SelectItem>
                      <SelectItem value="courier_order">Courier Order</SelectItem>
                      <SelectItem value="pricing_config">Pricing Config</SelectItem>
                      <SelectItem value="finance_approval">Finance Approval</SelectItem>
                      <SelectItem value="platform_settings">System Settings</SelectItem>
                      <SelectItem value="support_case">Support Case</SelectItem>
                      <SelectItem value="admin_audit_logs">Audit Export</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="relative w-full sm:w-60">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <Input
                      placeholder="Search action, email, reason..."
                      className="pl-9"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4">
              {loadingAudit ? (
                <div className="py-10 text-center text-gray-500 text-sm">Loading audit records...</div>
              ) : auditLogs.length === 0 ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  No admin audit logs recorded yet for these filters.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Timestamp</TableHead>
                        <TableHead>Severity</TableHead>
                        <TableHead>Action</TableHead>
                        <TableHead>Resource</TableHead>
                        <TableHead>Actor</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead className="text-right">Details</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditLogs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="text-xs text-gray-600 whitespace-nowrap">
                            <Clock className="w-3.5 h-3.5 inline mr-1 text-gray-400" />
                            {formatTimestamp(log.created_at)}
                          </TableCell>
                          <TableCell>{renderSeverityBadge(log.severity)}</TableCell>
                          <TableCell className="font-mono text-xs font-medium text-indigo-800">
                            {log.action}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium">{log.resource_type}</div>
                            {log.resource_id && (
                              <div className="font-mono text-[11px] text-gray-500">
                                {log.resource_id.slice(0, 12)}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs">
                            <div className="font-medium">{log.actor_email || "System"}</div>
                            {log.actor_sub_role && (
                              <div className="text-[11px] text-gray-500">{log.actor_sub_role}</div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-gray-700 max-w-xs truncate">
                            {log.reason || "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs text-indigo-600"
                              onClick={() => setSelectedAudit(log)}
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              <PaginationBar
                pagination={auditPagination}
                onPageChange={(nextPage) => void fetchAuditLogs(nextPage)}
                itemLabel="audit logs"
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Order Lifecycle Events */}
        <TabsContent value="order-events">
          <Card>
            <CardHeader className="border-b pb-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle className="text-base">Order State Transition Events</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={orderTypeFilter} onValueChange={setOrderTypeFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue placeholder="Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Types</SelectItem>
                      <SelectItem value="courier">Courier</SelectItem>
                      <SelectItem value="freight">Freight</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={actorRoleFilter} onValueChange={setActorRoleFilter}>
                    <SelectTrigger className="w-36">
                      <SelectValue placeholder="Actor" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Roles</SelectItem>
                      <SelectItem value="user">Customer</SelectItem>
                      <SelectItem value="rider">Courier</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void fetchOrderEvents(1);
                    }}
                    className="flex gap-1.5"
                  >
                    <Input
                      placeholder="Order UUID..."
                      className="w-full sm:w-48 font-mono text-xs"
                      value={orderIdQuery}
                      onChange={(e) => setOrderIdQuery(e.target.value)}
                    />
                    <Button type="submit" size="sm" variant="secondary">
                      <Search className="w-4 h-4" />
                    </Button>
                  </form>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4">
              {loadingEvents ? (
                <div className="py-10 text-center text-gray-500 text-sm">Loading events...</div>
              ) : events.length === 0 ? (
                <div className="py-10 text-center text-gray-500 text-sm">No order events found.</div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Timestamp</TableHead>
                        <TableHead>Order</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Transition</TableHead>
                        <TableHead>Actor</TableHead>
                        <TableHead className="text-right">Details</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {events.map((evt) => (
                        <TableRow key={evt.id}>
                          <TableCell className="text-xs text-gray-600 whitespace-nowrap">
                            {formatTimestamp(evt.created_at)}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            #{evt.order_id.slice(0, 8)}
                          </TableCell>
                          <TableCell className="capitalize text-xs">{evt.order_type}</TableCell>
                          <TableCell className="text-xs">
                            <span className="text-gray-500">{evt.from_status || "initial"}</span>
                            <ArrowRight className="w-3 h-3 inline mx-1 text-gray-400" />
                            <Badge variant="outline" className="capitalize">
                              {evt.to_status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs">
                            <Badge variant="secondary" className="mr-1.5 uppercase text-[10px]">
                              {evt.actor_role || "system"}
                            </Badge>
                            {evt.actor?.email || evt.actor?.name || ""}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-xs text-indigo-600"
                              onClick={() => setSelectedEvent(evt)}
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              <PaginationBar
                pagination={eventsPagination}
                onPageChange={(nextPage) => void fetchOrderEvents(nextPage)}
                itemLabel="order events"
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Admin Audit Entry Inspector */}
      <Dialog open={Boolean(selectedAudit)} onOpenChange={(open) => !open && setSelectedAudit(null)}>
        <DialogContent className="max-w-2xl p-0 flex flex-col max-h-[85vh] overflow-hidden gap-0">
          <DialogHeader className="shrink-0 border-b border-gray-200 bg-white px-5 sm:px-6 py-4 pr-12 text-left">
            <DialogTitle className="break-all">Audit Entry: {selectedAudit?.action}</DialogTitle>
            <DialogDescription>
              {selectedAudit ? formatTimestamp(selectedAudit.created_at) : ""} • IP:{" "}
              {selectedAudit?.ip_address || "N/A"}
            </DialogDescription>
          </DialogHeader>
          {selectedAudit && (
            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-gray-50 rounded border">
                <div className="min-w-0">
                  <span className="text-gray-500 block">Actor</span>
                  <span className="font-medium break-all">
                    {selectedAudit.actor_email || "System"} ({selectedAudit.actor_sub_role || "admin"})
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-gray-500 block">Resource</span>
                  <span className="font-mono break-all">
                    {selectedAudit.resource_type} / {selectedAudit.resource_id || "—"}
                  </span>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-gray-500 block">Audit Reason</span>
                  <span className="font-medium break-words">{selectedAudit.reason || "—"}</span>
                </div>
              </div>
              {selectedAudit.before_state && (
                <div>
                  <div className="font-semibold mb-1">Before State</div>
                  <pre className="bg-slate-900 text-slate-100 p-2.5 rounded overflow-auto max-h-60">
                    {JSON.stringify(selectedAudit.before_state, null, 2)}
                  </pre>
                </div>
              )}
              {selectedAudit.after_state && (
                <div>
                  <div className="font-semibold mb-1">After State</div>
                  <pre className="bg-slate-900 text-slate-100 p-2.5 rounded overflow-auto max-h-60">
                    {JSON.stringify(selectedAudit.after_state, null, 2)}
                  </pre>
                </div>
              )}
              <div>
                <div className="font-semibold mb-1">Metadata</div>
                <pre className="bg-slate-900 text-slate-100 p-2.5 rounded overflow-auto max-h-60">
                  {JSON.stringify(selectedAudit.metadata || {}, null, 2)}
                </pre>
              </div>
            </div>
          )}
          <DialogFooter className="shrink-0 border-t border-gray-200 bg-gray-50 px-5 sm:px-6 py-3">
            <Button variant="outline" onClick={() => setSelectedAudit(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Order Event Inspector */}
      <Dialog open={Boolean(selectedEvent)} onOpenChange={(open) => !open && setSelectedEvent(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Order Event Metadata</DialogTitle>
            <DialogDescription className="break-all">
              Order {selectedEvent?.order_id} • {selectedEvent ? formatTimestamp(selectedEvent.created_at) : ""}
            </DialogDescription>
          </DialogHeader>
          {selectedEvent && (
            <pre className="bg-slate-900 text-slate-100 p-3 rounded text-xs overflow-auto max-h-72">
              {JSON.stringify(selectedEvent.metadata || {}, null, 2)}
            </pre>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedEvent(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
