import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import {
  AlertTriangle,
  RefreshCw,
  ShieldAlert,
  Search,
  UserCheck,
  CheckCircle2,
  PhoneCall,
} from "lucide-react";
import {
  formatApiError,
  getDeliveries,
  getSupportCases,
  updateSupportCase,
} from "../../lib/api";
import { hasPermission } from "../../lib/auth";
import type { AdminDelivery, PaginationMeta, SupportCase, User } from "../../lib/models";
import { PaginationBar } from "../shared/PaginationBar";

export function DisputeManagement({ adminUser }: { adminUser?: User | null }) {
  const canWrite = hasPermission(adminUser, "support:write");

  const [cases, setCases] = useState<SupportCase[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);

  // Selected support case drawer state
  const [selectedCase, setSelectedCase] = useState<SupportCase | null>(null);
  const [editStatus, setEditStatus] = useState<SupportCase["status"]>("open");
  const [editSeverity, setEditSeverity] = useState<SupportCase["severity"]>("normal");
  const [editNotes, setEditNotes] = useState("");
  const [savingCase, setSavingCase] = useState(false);

  // Secondary tab: failed / returned / cancelled order exceptions
  const [flaggedDeliveries, setFlaggedDeliveries] = useState<AdminDelivery[]>([]);

  const loadCases = async (page = pagination.page) => {
    try {
      setLoading(true);
      const res = await getSupportCases({
        page,
        limit: 20,
        status: statusFilter,
        severity: severityFilter,
        category: categoryFilter,
        search: searchQuery,
      });
      setCases(res.cases);
      setPagination(res.pagination);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const loadExceptions = async () => {
    try {
      const res = await getDeliveries({ limit: 50 });
      setFlaggedDeliveries(
        (res.deliveries || []).filter((d) => ["failed", "returned", "cancelled"].includes(d.status)),
      );
    } catch {
      // Optional secondary tab
    }
  };

  useEffect(() => {
    void loadExceptions();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadCases(1);
    }, 200);
    return () => clearTimeout(t);
  }, [statusFilter, severityFilter, categoryFilter, searchQuery]);

  const openCaseDrawer = (item: SupportCase) => {
    setSelectedCase(item);
    setEditStatus(item.status);
    setEditSeverity(item.severity);
    setEditNotes(item.resolution_notes || "");
  };

  const handleSaveCase = async (assignToSelf = false) => {
    if (!selectedCase) return;
    setSavingCase(true);
    try {
      const res = await updateSupportCase(selectedCase.id, {
        status: assignToSelf && editStatus === "open" ? "in_progress" : editStatus,
        severity: editSeverity,
        assigned_to: assignToSelf && adminUser ? adminUser.id : selectedCase.assigned_to ?? null,
        resolution_notes: editNotes.trim() || null,
      });
      toast.success(res.message);
      setSelectedCase(null);
      await loadCases(pagination.page);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setSavingCase(false);
    }
  };

  const criticalOpenCount = cases.filter(
    (c) => (c.severity === "critical" || c.category === "safety_999") && ["open", "in_progress"].includes(c.status),
  ).length;

  const getSeverityBadge = (sev: string, cat: string) => {
    if (cat === "safety_999" || sev === "critical") {
      return <Badge variant="destructive">CRITICAL / 999</Badge>;
    }
    if (sev === "high") {
      return <Badge className="bg-orange-600 text-white">High</Badge>;
    }
    if (sev === "normal") {
      return <Badge variant="secondary">Normal</Badge>;
    }
    return <Badge variant="outline">Low</Badge>;
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Support, Disputes &amp; Safety 999 Queue</h1>
          <p className="text-sm text-gray-600 mt-1">
            Triage live customer and courier support cases, damage claims, payment disputes, and UK 999 safety escalations.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void loadCases(pagination.page);
            void loadExceptions();
          }}
          disabled={loading}
        >
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {criticalOpenCount > 0 && (
        <Card className="border-red-300 bg-red-50">
          <CardHeader className="py-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-red-900">
              <PhoneCall className="w-4 h-4 text-red-700" />
              {criticalOpenCount} Open Critical / Safety 999 Incident{criticalOpenCount > 1 ? "s" : ""} Requiring Immediate Review
            </CardTitle>
          </CardHeader>
        </Card>
      )}

      <Tabs defaultValue="cases" className="space-y-4">
        <TabsList>
          <TabsTrigger value="cases">Support Cases ({pagination.total})</TabsTrigger>
          <TabsTrigger value="exceptions">
            Order Exceptions ({flaggedDeliveries.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="cases">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle>Support &amp; Safety Cases</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Status</SelectItem>
                      <SelectItem value="open">Open</SelectItem>
                      <SelectItem value="in_progress">In Progress</SelectItem>
                      <SelectItem value="resolved">Resolved</SelectItem>
                      <SelectItem value="closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={severityFilter} onValueChange={setSeverityFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue placeholder="Severity" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Severity</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="low">Low</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                    <SelectTrigger className="w-40">
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Categories</SelectItem>
                      <SelectItem value="safety_999">Safety 999</SelectItem>
                      <SelectItem value="delivery_issue">Delivery Issue</SelectItem>
                      <SelectItem value="payment_refund">Payment / Refund</SelectItem>
                      <SelectItem value="damaged_lost">Damaged / Lost</SelectItem>
                      <SelectItem value="rider_breakdown">Courier Breakdown</SelectItem>
                      <SelectItem value="account">Account</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>

                  <div className="relative w-full sm:w-56">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <Input
                      placeholder="Search subject or order ID..."
                      className="pl-9"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="py-10 text-center text-gray-500 text-sm">Loading support queue...</div>
              ) : cases.length === 0 ? (
                <div className="py-10 text-center text-gray-500 text-sm">
                  <ShieldAlert className="w-8 h-8 mx-auto mb-2 text-gray-300" />
                  No support cases match your current filters.
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Severity</TableHead>
                          <TableHead>Subject &amp; Category</TableHead>
                          <TableHead>Reporter</TableHead>
                          <TableHead>Order</TableHead>
                          <TableHead>Assignee</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Created</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {cases.map((item) => (
                          <TableRow
                            key={item.id}
                            className={item.category === "safety_999" ? "bg-red-50/40" : ""}
                          >
                            <TableCell>{getSeverityBadge(item.severity, item.category)}</TableCell>
                            <TableCell className="max-w-xs">
                              <div className="font-medium text-sm text-gray-900 truncate">
                                {item.subject}
                              </div>
                              <div className="text-xs text-gray-500 capitalize">
                                {item.category.replace(/_/g, " ")}
                              </div>
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="font-medium">
                                {item.reporter?.name || item.user_role}
                              </div>
                              <div className="text-gray-500">
                                {item.reporter?.email || item.user_id.slice(0, 8)}
                              </div>
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {item.order_id ? `#${item.order_id.slice(0, 8)}` : "—"}
                            </TableCell>
                            <TableCell className="text-xs">
                              {item.assignee?.name || item.assignee?.email || (
                                <span className="text-gray-400">Unassigned</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  item.status === "resolved" || item.status === "closed"
                                    ? "default"
                                    : item.status === "in_progress"
                                    ? "secondary"
                                    : "destructive"
                                }
                              >
                                {item.status.replace(/_/g, " ")}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs text-gray-500 whitespace-nowrap">
                              {new Date(item.created_at).toLocaleString("en-GB")}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openCaseDrawer(item)}
                              >
                                Manage
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <PaginationBar
                    pagination={pagination}
                    onPageChange={(nextPage) => void loadCases(nextPage)}
                    itemLabel="support cases"
                  />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="exceptions">
          <Card>
            <CardHeader>
              <CardTitle>Failed, Returned &amp; Cancelled Orders</CardTitle>
              <CardDescription>
                Cross-reference order exceptions that may require customer follow-up or refund review.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {flaggedDeliveries.length === 0 ? (
                <div className="text-center py-8 text-gray-500 text-sm">
                  <AlertTriangle className="w-7 h-7 mx-auto mb-2 text-gray-300" />
                  No failed, returned, or cancelled deliveries.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Reason / Notes</TableHead>
                      <TableHead>Fare (£)</TableHead>
                      <TableHead>Date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {flaggedDeliveries.map((d) => (
                      <TableRow key={`${d.order_type}-${d.id}`}>
                        <TableCell className="font-mono text-xs">#{d.id.slice(0, 8)}</TableCell>
                        <TableCell className="capitalize">{d.order_type}</TableCell>
                        <TableCell>
                          <Badge variant={d.status === "failed" ? "destructive" : "secondary"}>
                            {d.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-gray-700">
                          {d.failure_reason || d.failure_notes || "—"}
                        </TableCell>
                        <TableCell className="font-medium">
                          £{Number(d.total_fare || 0).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-xs text-gray-500">
                          {new Date(d.created_at).toLocaleString("en-GB")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Case Triage & Resolution Dialog */}
      <Dialog open={Boolean(selectedCase)} onOpenChange={(open) => !open && setSelectedCase(null)}>
        <DialogContent className="max-w-2xl p-0 flex flex-col max-h-[90vh] overflow-hidden gap-0">
          <DialogHeader className="shrink-0 border-b border-gray-200 bg-white px-5 sm:px-6 py-4 pr-12 text-left">
            <DialogTitle className="flex flex-wrap items-center gap-2">
              <span className="break-words">{selectedCase?.subject}</span>
              {selectedCase && getSeverityBadge(selectedCase.severity, selectedCase.category)}
            </DialogTitle>
            <DialogDescription className="break-all">
              Case ID: {selectedCase?.id} • Category: {selectedCase?.category.replace(/_/g, " ")}
            </DialogDescription>
          </DialogHeader>

          {selectedCase && (
            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 space-y-4 text-sm">
              <div className="p-3.5 rounded-lg bg-gray-50 border space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="min-w-0">
                    <span className="text-gray-500">Reporter: </span>
                    <span className="font-medium break-all">
                      {selectedCase.reporter?.name || selectedCase.user_role} ({selectedCase.reporter?.email || "—"})
                    </span>
                  </div>
                  <div>
                    <span className="text-gray-500">Phone: </span>
                    <span className="font-medium">{selectedCase.reporter?.phone || "N/A"}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-gray-500">Order ID: </span>
                    <span className="font-mono break-all">{selectedCase.order_id || "None"}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-gray-500">Assigned To: </span>
                    <span className="font-medium break-all">
                      {selectedCase.assignee?.name || selectedCase.assignee?.email || "Unassigned"}
                    </span>
                  </div>
                </div>
                <div className="pt-2 border-t text-gray-800 whitespace-pre-wrap break-words">
                  {selectedCase.description}
                </div>
                {selectedCase.metadata && Object.keys(selectedCase.metadata).length > 0 && (
                  <pre className="text-[11px] bg-slate-900 text-slate-100 p-2 rounded overflow-x-auto max-h-48 mt-2">
                    {JSON.stringify(selectedCase.metadata, null, 2)}
                  </pre>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Case Status</Label>
                  <Select
                    disabled={!canWrite}
                    value={editStatus}
                    onValueChange={(v) => setEditStatus(v as SupportCase["status"])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">Open</SelectItem>
                      <SelectItem value="in_progress">In Progress</SelectItem>
                      <SelectItem value="resolved">Resolved</SelectItem>
                      <SelectItem value="closed">Closed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Severity</Label>
                  <Select
                    disabled={!canWrite}
                    value={editSeverity}
                    onValueChange={(v) => setEditSeverity(v as SupportCase["severity"])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="normal">Normal</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="critical">Critical</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="resolution-notes">Resolution / Investigation Notes</Label>
                <Textarea
                  id="resolution-notes"
                  rows={4}
                  disabled={!canWrite}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Document steps taken, contact made, and resolution outcome..."
                />
              </div>
            </div>
          )}

          <DialogFooter className="shrink-0 border-t border-gray-200 bg-gray-50 px-5 sm:px-6 py-3.5 gap-2">
            <Button variant="outline" onClick={() => setSelectedCase(null)} disabled={savingCase}>
              Close
            </Button>
            {canWrite && selectedCase && (
              <>
                <Button
                  variant="secondary"
                  disabled={savingCase}
                  onClick={() => void handleSaveCase(true)}
                >
                  <UserCheck className="w-4 h-4 mr-1.5" />
                  Assign to Me &amp; Save
                </Button>
                <Button disabled={savingCase} onClick={() => void handleSaveCase(false)}>
                  <CheckCircle2 className="w-4 h-4 mr-1.5" />
                  {savingCase ? "Saving..." : "Save Update"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
