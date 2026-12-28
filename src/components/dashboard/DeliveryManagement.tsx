import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Alert, AlertDescription } from "../ui/alert";
import { Switch } from "../ui/switch";
import { Label } from "../ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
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
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  Search,
  Eye,
  MapPin,
  Package,
  RefreshCw,
  Ban,
  UserCheck,
  Clock,
  AlertTriangle,
  Undo2,
  Receipt,
  Camera,
} from "lucide-react";
import {
  cancelAdminDelivery,
  formatApiError,
  getDeliveries,
  getDeliveryById,
  getDeliveryImpactPreview,
  getRiders,
  reassignAdminDelivery,
  returnAdminDelivery,
} from "../../lib/api";
import { hasPermission } from "../../lib/auth";
import type {
  AdminDelivery,
  DeliveryImpactPreview,
  PaginationMeta,
  RiderProfile,
  User,
} from "../../lib/models";
import { PaginationBar } from "../shared/PaginationBar";
import { ConfirmActionDialog } from "../shared/ConfirmActionDialog";

function formatDateTime(value?: string | null): string {
  if (!value) return "N/A";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "N/A";
  return parsed.toLocaleString("en-GB");
}

function getStatusVariant(
  status: string,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "pending":
      return "secondary";
    case "accepted":
    case "arrived_at_pickup":
    case "picked_up":
    case "in_transit":
    case "arrived_at_dropoff":
    case "delivered":
      return "default";
    case "cancelled":
    case "failed":
    case "expired":
      return "destructive";
    default:
      return "outline";
  }
}

export function DeliveryManagement({ adminUser }: { adminUser?: User | null }) {
  const canWrite = hasPermission(adminUser, "deliveries:write");

  const [deliveries, setDeliveries] = useState<AdminDelivery[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [staleCount, setStaleCount] = useState(0);
  const [verifiedRiders, setVerifiedRiders] = useState<RiderProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [staleOnly, setStaleOnly] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const [selectedDelivery, setSelectedDelivery] = useState<AdminDelivery | null>(null);
  const [selectedRiderId, setSelectedRiderId] = useState("");
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");

  // Impact preview + intervention modal state (AD-022)
  const [interventionModal, setInterventionModal] = useState<{
    action: "cancel" | "reassign" | "return";
    impact: DeliveryImpactPreview | null;
    loadingImpact: boolean;
  } | null>(null);
  const [mutating, setMutating] = useState(false);

  const fetchDeliveries = async (page = pagination.page, silent = false) => {
    try {
      if (!silent) setLoading(true);
      setError("");
      const res = await getDeliveries({
        status: statusFilter,
        type: typeFilter,
        search: searchQuery,
        stale_only: staleOnly,
        page,
        limit: 20,
      });
      setDeliveries(res.deliveries);
      setStaleCount(res.stale_count ?? res.deliveries.filter((d) => d.is_stale).length);
      if (res.pagination) {
        setPagination(res.pagination);
      } else {
        setPagination({ page: 1, limit: 20, total: res.count, totalPages: 1 });
      }
    } catch (err: unknown) {
      if (!silent) setError(formatApiError(err));
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    void getRiders({ status: "verified" })
      .then((res) => setVerifiedRiders(res.riders))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchDeliveries(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [statusFilter, typeFilter, staleOnly, searchQuery]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      void fetchDeliveries(pagination.page, true);
    }, 15000);
    return () => clearInterval(interval);
  }, [autoRefresh, pagination.page, statusFilter, typeFilter, staleOnly, searchQuery]);

  const viewDeliveryDetails = async (delivery: AdminDelivery) => {
    try {
      setDetailLoading(true);
      setError("");
      const detail = await getDeliveryById(delivery.id, delivery.order_type);
      setSelectedDelivery(detail);
      setSelectedRiderId(detail.rider_id || "");
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const openInterventionPreview = async (action: "cancel" | "reassign" | "return") => {
    if (!selectedDelivery) return;
    if (action === "reassign" && !selectedRiderId) {
      toast.error("Please select a verified courier first.");
      return;
    }

    setInterventionModal({ action, impact: null, loadingImpact: true });
    try {
      const impact = await getDeliveryImpactPreview(
        selectedDelivery.id,
        action,
        selectedDelivery.order_type,
      );
      setInterventionModal({ action, impact, loadingImpact: false });
    } catch (err: unknown) {
      toast.error(formatApiError(err));
      setInterventionModal(null);
    }
  };

  const executeIntervention = async (reason: string) => {
    if (!selectedDelivery || !interventionModal) return;
    setMutating(true);
    try {
      let message = "";
      if (interventionModal.action === "cancel") {
        const res = await cancelAdminDelivery(
          selectedDelivery.id,
          selectedDelivery.order_type,
          reason,
          selectedDelivery.version,
        );
        message = res.message;
      } else if (interventionModal.action === "reassign") {
        const res = await reassignAdminDelivery(
          selectedDelivery.id,
          selectedDelivery.order_type,
          selectedRiderId,
          reason,
          selectedDelivery.version,
        );
        message = res.message;
      } else {
        const res = await returnAdminDelivery(
          selectedDelivery.id,
          selectedDelivery.order_type,
          reason,
          selectedDelivery.version,
        );
        message = res.message;
      }

      toast.success(message);
      setInterventionModal(null);

      const refreshed = await getDeliveryById(selectedDelivery.id, selectedDelivery.order_type);
      setSelectedDelivery(refreshed);
      await fetchDeliveries(pagination.page, true);
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setMutating(false);
    }
  };

  const pageCounts = {
    pending: deliveries.filter((d) => d.status === "pending").length,
    active: deliveries.filter((d) =>
      ["accepted", "arrived_at_pickup", "picked_up", "in_transit", "arrived_at_dropoff"].includes(
        d.status,
      ),
    ).length,
    delivered: deliveries.filter((d) => d.status === "delivered").length,
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Delivery Operations</h1>
          <p className="text-sm text-gray-600 mt-1">
            Live courier &amp; freight queue with stale-order alerting, full audit detail, and impact-preview interventions.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <Switch id="auto-refresh" checked={autoRefresh} onCheckedChange={setAutoRefresh} />
            <Label htmlFor="auto-refresh" className="cursor-pointer">
              Auto-refresh (15s)
            </Label>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchDeliveries(pagination.page)}
            disabled={loading}
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* Operational KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="bg-yellow-100 p-2.5 rounded-lg">
              <Package className="w-5 h-5 text-yellow-700" />
            </div>
            <div>
              <div className="text-2xl font-semibold">{pageCounts.pending}</div>
              <div className="text-xs text-gray-600">Pending (this page)</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="bg-blue-100 p-2.5 rounded-lg">
              <Package className="w-5 h-5 text-blue-700" />
            </div>
            <div>
              <div className="text-2xl font-semibold">{pageCounts.active}</div>
              <div className="text-xs text-gray-600">Active / In Transit</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <div className="bg-green-100 p-2.5 rounded-lg">
              <Package className="w-5 h-5 text-green-700" />
            </div>
            <div>
              <div className="text-2xl font-semibold">{pageCounts.delivered}</div>
              <div className="text-xs text-gray-600">Delivered</div>
            </div>
          </CardContent>
        </Card>
        <Card className={staleCount > 0 ? "border-amber-300 bg-amber-50/40" : ""}>
          <CardContent className="p-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="bg-amber-100 p-2.5 rounded-lg">
                <AlertTriangle className="w-5 h-5 text-amber-700" />
              </div>
              <div>
                <div className="text-2xl font-semibold text-amber-900">{staleCount}</div>
                <div className="text-xs text-amber-800">Stale / At-Risk Orders</div>
              </div>
            </div>
            <Button
              size="sm"
              variant={staleOnly ? "default" : "outline"}
              onClick={() => setStaleOnly((prev) => !prev)}
            >
              {staleOnly ? "Showing Stale" : "Filter"}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Main Orders Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Deliveries Queue ({pagination.total})</CardTitle>
            <div className="flex flex-wrap gap-2">
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="courier">Courier</SelectItem>
                  <SelectItem value="freight">Freight</SelectItem>
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-40">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="accepted">Accepted</SelectItem>
                  <SelectItem value="arrived_at_pickup">Arrived at Pickup</SelectItem>
                  <SelectItem value="picked_up">Picked Up</SelectItem>
                  <SelectItem value="in_transit">In Transit</SelectItem>
                  <SelectItem value="arrived_at_dropoff">Arrived at Dropoff</SelectItem>
                  <SelectItem value="delivered">Delivered</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                  <SelectItem value="returned">Returned</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                  <SelectItem value="expired">Expired</SelectItem>
                </SelectContent>
              </Select>

              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Search ID, customer, address..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="text-center py-10 text-gray-500">Loading deliveries...</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Courier</TableHead>
                      <TableHead>Route</TableHead>
                      <TableHead>Fare (£)</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {deliveries.length > 0 ? (
                      deliveries.map((delivery) => (
                        <TableRow
                          key={`${delivery.order_type}-${delivery.id}`}
                          className={delivery.is_stale ? "bg-amber-50/40" : ""}
                        >
                          <TableCell className="font-mono text-xs font-medium">
                            <div>#{delivery.id.slice(0, 8)}</div>
                            {delivery.is_stale && (
                              <span
                                className="inline-flex items-center gap-1 text-[11px] font-sans text-amber-700 font-medium mt-0.5"
                                title={delivery.stale_reason || "Stale order"}
                              >
                                <AlertTriangle className="w-3 h-3" />
                                {delivery.stale_reason || "Stale"}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="capitalize">
                            <Badge variant="outline">{delivery.order_type}</Badge>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium text-sm">
                              {delivery.customer?.name || "Customer"}
                            </div>
                            <div className="text-xs text-gray-500">
                              {delivery.customer?.phone || delivery.sender_phone}
                            </div>
                          </TableCell>
                          <TableCell>
                            {delivery.rider ? (
                              <div>
                                <div className="font-medium text-sm">
                                  {delivery.rider.name || "Courier"}
                                </div>
                                <div className="text-xs text-gray-500">{delivery.rider.phone}</div>
                              </div>
                            ) : (
                              <span className="text-gray-400 text-xs">Unassigned</span>
                            )}
                          </TableCell>
                          <TableCell className="max-w-xs">
                            <div className="text-xs truncate" title={delivery.pickup_location}>
                              <span className="text-green-700 font-medium">From:</span>{" "}
                              {delivery.pickup_location}
                            </div>
                            <div className="text-xs truncate text-gray-600" title={delivery.dropoff_location}>
                              <span className="text-red-700 font-medium">To:</span>{" "}
                              {delivery.dropoff_location}
                            </div>
                          </TableCell>
                          <TableCell className="font-medium whitespace-nowrap">
                            £{Number(delivery.total_fare).toFixed(2)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={getStatusVariant(delivery.status)}>
                              {delivery.status.replace(/_/g, " ")}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-gray-600 whitespace-nowrap">
                            {formatDateTime(delivery.created_at)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={detailLoading}
                              onClick={() => void viewDeliveryDetails(delivery)}
                            >
                              <Eye className="w-4 h-4 mr-1" />
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-8 text-gray-500">
                          No deliveries found matching your filters.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <PaginationBar
                pagination={pagination}
                onPageChange={(nextPage) => void fetchDeliveries(nextPage)}
                itemLabel="deliveries"
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Enriched Delivery Detail & Intervention Drawer (AD-021, AD-022) */}
      <Dialog
        open={Boolean(selectedDelivery)}
        onOpenChange={(open) => {
          if (!open) setSelectedDelivery(null);
        }}
      >
        <DialogContent className="max-w-4xl p-0 flex flex-col max-h-[90vh] overflow-hidden gap-0">
          <DialogHeader className="shrink-0 border-b border-gray-200 bg-white px-5 sm:px-6 py-4 pr-12 text-left">
            <DialogTitle className="flex items-center gap-2 flex-wrap">
              <span>
                Delivery #{selectedDelivery?.id.slice(0, 8)} ({selectedDelivery?.order_type})
              </span>
              {selectedDelivery && (
                <Badge variant={getStatusVariant(selectedDelivery.status)}>
                  {selectedDelivery.status.replace(/_/g, " ")}
                </Badge>
              )}
              {selectedDelivery?.is_stale && (
                <Badge className="bg-amber-100 text-amber-800 border-amber-300">
                  {selectedDelivery.stale_reason || "Stale"}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              Full order record, quote breakdown, private delivery proofs, financial ledger, support cases &amp; intervention controls.
            </DialogDescription>
          </DialogHeader>

          {selectedDelivery && (
            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5">
            <Tabs defaultValue="overview" className="space-y-4">
              <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full h-auto">
                <TabsTrigger value="overview">Overview &amp; Quote</TabsTrigger>
                <TabsTrigger value="proofs">
                  Proofs ({selectedDelivery.proofs?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="ledger">
                  Ledger ({selectedDelivery.ledger_entries?.length ?? 0})
                </TabsTrigger>
                <TabsTrigger value="timeline">
                  Timeline &amp; Cases
                </TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5 p-4 rounded-lg bg-gray-50 border text-sm">
                    <h3 className="font-semibold text-gray-900 mb-2">Parties</h3>
                    <div>
                      <span className="text-gray-500">Customer: </span>
                      <span className="font-medium">
                        {selectedDelivery.customer?.name || "N/A"} ({selectedDelivery.customer?.email || "—"})
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-500">Sender Phone: </span>
                      <span className="font-medium">{selectedDelivery.sender_phone}</span>
                    </div>
                    <div>
                      <span className="text-gray-500">Recipient Phone: </span>
                      <span className="font-medium">{selectedDelivery.recipient_phone}</span>
                    </div>
                    <div>
                      <span className="text-gray-500">Assigned Courier: </span>
                      <span className="font-medium">
                        {selectedDelivery.rider?.name || "Unassigned"}
                        {selectedDelivery.rider?.phone ? ` (${selectedDelivery.rider.phone})` : ""}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-500">Optimistic Version: </span>
                      <span className="font-mono text-xs">v{selectedDelivery.version ?? 1}</span>
                    </div>
                  </div>

                  <div className="space-y-1.5 p-4 rounded-lg bg-gray-50 border text-sm">
                    <h3 className="font-semibold text-gray-900 mb-2">Fare &amp; Quote</h3>
                    <div>
                      <span className="text-gray-500">Agreed Fare: </span>
                      <span className="font-semibold">£{Number(selectedDelivery.total_fare).toFixed(2)}</span>
                    </div>
                    {selectedDelivery.recommended_fare != null && (
                      <div>
                        <span className="text-gray-500">Recommended Fare: </span>
                        <span>£{Number(selectedDelivery.recommended_fare).toFixed(2)}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-gray-500">Payer: </span>
                      <span>{selectedDelivery.recipient_pays ? "Recipient Pays" : "Sender Prepaid"}</span>
                    </div>
                    <div>
                      <span className="text-gray-500">Vehicle: </span>
                      <span>{selectedDelivery.vehicle_type || "Any Vehicle"}</span>
                    </div>
                    {selectedDelivery.quote?.line_items && selectedDelivery.quote.line_items.length > 0 && (
                      <div className="pt-2 border-t mt-2 space-y-1">
                        <div className="text-xs font-semibold text-gray-600 uppercase">Quote Breakdown</div>
                        {selectedDelivery.quote.line_items.map((li, idx) => (
                          <div key={idx} className="flex justify-between text-xs">
                            <span className="text-gray-600">{li.label}</span>
                            <span className="font-medium">£{Number(li.amount_gbp).toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-4 rounded-lg border space-y-2.5 text-sm">
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs text-gray-500 uppercase">Pickup</div>
                      <div className="font-medium">{selectedDelivery.pickup_location}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs text-gray-500 uppercase">Dropoff</div>
                      <div className="font-medium">{selectedDelivery.dropoff_location}</div>
                    </div>
                  </div>
                </div>

                {/* Admin Intervention Controls (AD-022) */}
                {canWrite && !["delivered", "cancelled", "returned"].includes(selectedDelivery.status) && (
                  <div className="p-4 rounded-lg border border-indigo-200 bg-indigo-50/40 space-y-3">
                    <h3 className="font-semibold text-sm text-gray-900">
                      Admin Dispatch Intervention (With Financial Impact Preview)
                    </h3>
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="flex-1 min-w-[240px]">
                        <Label className="text-xs uppercase text-gray-600 mb-1 block">
                          Target Verified Courier
                        </Label>
                        <Select value={selectedRiderId} onValueChange={setSelectedRiderId}>
                          <SelectTrigger className="bg-white">
                            <SelectValue placeholder="Choose verified courier..." />
                          </SelectTrigger>
                          <SelectContent>
                            {verifiedRiders.map((r) => (
                              <SelectItem key={r.user_id} value={r.user_id}>
                                {r.user?.name || r.user?.email || r.user_id.slice(0, 8)} (
                                {r.vehicle_type || "Any"}) {r.is_online ? "• Online" : "• Offline"}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <Button
                        size="sm"
                        variant="default"
                        onClick={() => void openInterventionPreview("reassign")}
                      >
                        <UserCheck className="w-4 h-4 mr-1.5" />
                        Reassign
                      </Button>
                      {["accepted", "arrived_at_pickup", "picked_up", "in_transit", "arrived_at_dropoff", "failed"].includes(
                        selectedDelivery.status,
                      ) && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void openInterventionPreview("return")}
                        >
                          <Undo2 className="w-4 h-4 mr-1.5" />
                          Return to Sender
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => void openInterventionPreview("cancel")}
                      >
                        <Ban className="w-4 h-4 mr-1.5" />
                        Cancel Order
                      </Button>
                    </div>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="proofs" className="space-y-4">
                {selectedDelivery.proofs && selectedDelivery.proofs.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {selectedDelivery.proofs.map((proof) => (
                      <div key={proof.id} className="border rounded-lg p-3 space-y-2 bg-gray-50">
                        <div className="flex items-center justify-between">
                          <Badge variant="outline" className="capitalize">
                            <Camera className="w-3 h-3 mr-1" />
                            {proof.proof_stage || proof.proof_type || "Proof"}
                          </Badge>
                          <span className="text-xs text-gray-500">
                            {formatDateTime(proof.created_at)}
                          </span>
                        </div>
                        {proof.signed_photo_url && (
                          <a href={proof.signed_photo_url} target="_blank" rel="noreferrer">
                            <img
                              src={proof.signed_photo_url}
                              alt="Signed proof"
                              className="w-full h-40 object-cover rounded border"
                            />
                          </a>
                        )}
                        {proof.recipient_name && (
                          <div className="text-xs">
                            <span className="text-gray-500">Recipient: </span>
                            <span className="font-medium">{proof.recipient_name}</span>
                          </div>
                        )}
                        {proof.notes && <div className="text-xs text-gray-700">{proof.notes}</div>}
                        {proof.signature_data && (
                          <Badge className="bg-indigo-100 text-indigo-800 text-[11px]">
                            Digital Signature Recorded
                          </Badge>
                        )}
                      </div>
                    ))}
                  </div>
                ) : selectedDelivery.delivery_proof_url ? (
                  <div className="border rounded-lg p-4">
                    <img
                      src={selectedDelivery.delivery_proof_url}
                      alt="Delivery proof"
                      className="max-h-56 rounded border"
                    />
                  </div>
                ) : (
                  <p className="text-center py-8 text-sm text-gray-500">
                    No collection or delivery proofs uploaded for this order yet.
                  </p>
                )}

                {selectedDelivery.customer_rating && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-amber-800">
                      Customer Rating: {"★".repeat(selectedDelivery.customer_rating)} ({selectedDelivery.customer_rating}/5)
                    </span>
                    {selectedDelivery.customer_feedback && (
                      <span className="italic text-gray-700">&ldquo;{selectedDelivery.customer_feedback}&rdquo;</span>
                    )}
                    {selectedDelivery.customer_tip_pence ? (
                      <Badge className="bg-green-100 text-green-800">
                        +£{(selectedDelivery.customer_tip_pence / 100).toFixed(2)} Tip
                      </Badge>
                    ) : null}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="ledger" className="space-y-3">
                {selectedDelivery.ledger_entries && selectedDelivery.ledger_entries.length > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Entry Type</TableHead>
                        <TableHead>Amount (£)</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead>Recorded</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {selectedDelivery.ledger_entries.map((entry) => (
                        <TableRow key={entry.id}>
                          <TableCell className="capitalize font-medium">
                            <Receipt className="w-3.5 h-3.5 inline mr-1.5 text-gray-500" />
                            {entry.entry_type.replace(/_/g, " ")}
                          </TableCell>
                          <TableCell className="font-mono font-semibold">
                            £{(Number(entry.amount_pence) / 100).toFixed(2)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={entry.status === "failed" ? "destructive" : "outline"}>
                              {entry.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-gray-600">
                            {entry.description || "—"}
                          </TableCell>
                          <TableCell className="text-xs text-gray-500">
                            {formatDateTime(entry.created_at)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <p className="text-center py-8 text-sm text-gray-500">
                    No ledger transactions recorded for this order.
                  </p>
                )}
              </TabsContent>

              <TabsContent value="timeline" className="space-y-4">
                <div>
                  <h4 className="text-sm font-semibold mb-2">
                    State Transitions ({selectedDelivery.events?.length ?? 0})
                  </h4>
                  {selectedDelivery.events && selectedDelivery.events.length > 0 ? (
                    <div className="border rounded-lg divide-y bg-gray-50">
                      {selectedDelivery.events.map((ev) => (
                        <div key={ev.id} className="p-2.5 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <Clock className="w-3.5 h-3.5 text-gray-400" />
                            <span>
                              {ev.from_status ? `${ev.from_status} → ` : ""}
                              <strong>{ev.to_status}</strong>
                            </span>
                            {ev.actor_role && (
                              <Badge variant="outline" className="text-[10px]">
                                {ev.actor_role}
                              </Badge>
                            )}
                          </div>
                          <span className="text-gray-500">{formatDateTime(ev.created_at)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-gray-500">No events logged.</p>
                  )}
                </div>

                {selectedDelivery.support_cases && selectedDelivery.support_cases.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">
                      Linked Support / Safety Cases ({selectedDelivery.support_cases.length})
                    </h4>
                    <div className="space-y-2">
                      {selectedDelivery.support_cases.map((sc) => (
                        <div key={sc.id} className="border rounded-lg p-3 text-xs bg-red-50/40">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-gray-900">{sc.subject}</span>
                            <Badge variant={sc.severity === "critical" ? "destructive" : "outline"}>
                              {sc.severity} • {sc.status}
                            </Badge>
                          </div>
                          <p className="text-gray-600 mt-1">{sc.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </TabsContent>
            </Tabs>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Intervention Impact Preview & Confirmation Modal (AD-022) */}
      <ConfirmActionDialog
        open={Boolean(interventionModal)}
        onOpenChange={(open) => !open && setInterventionModal(null)}
        title={
          interventionModal?.action === "cancel"
            ? "Confirm Order Cancellation"
            : interventionModal?.action === "reassign"
            ? "Confirm Courier Reassignment"
            : "Confirm Return to Sender"
        }
        description="Review the calculated financial and operational impact before applying this intervention."
        confirmLabel={
          interventionModal?.action === "cancel"
            ? "Cancel Order & Process Policy"
            : interventionModal?.action === "reassign"
            ? "Reassign Courier"
            : "Mark Returned to Sender"
        }
        destructive={interventionModal?.action === "cancel"}
        loading={mutating || Boolean(interventionModal?.loadingImpact)}
        extraContent={
          interventionModal?.loadingImpact ? (
            <div className="text-sm text-gray-500 py-2">Calculating financial &amp; rider impact...</div>
          ) : interventionModal?.impact ? (
            <div className="space-y-3 rounded-lg border bg-gray-50 p-3 text-sm">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-gray-500">Status Transition: </span>
                  <span className="font-semibold">
                    {interventionModal.impact.current_status} → {interventionModal.impact.next_status}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500">Charged Fare: </span>
                  <span className="font-semibold">
                    £{interventionModal.impact.financial_impact.charged_gbp.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500">Estimated Customer Refund: </span>
                  <span className="font-semibold text-emerald-700">
                    £{interventionModal.impact.financial_impact.estimated_refund_gbp.toFixed(2)}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500">Cancellation Fee: </span>
                  <span className="font-semibold">
                    £{interventionModal.impact.financial_impact.cancellation_fee_gbp.toFixed(2)}
                  </span>
                </div>
              </div>
              <div className="text-xs text-gray-700 border-t pt-2">
                <span className="font-medium">Courier Payout Impact: </span>
                {interventionModal.impact.financial_impact.courier_payout_impact}
              </div>
              {interventionModal.impact.warnings.length > 0 && (
                <ul className="list-disc pl-4 space-y-1 text-xs text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
                  {interventionModal.impact.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : null
        }
        onConfirm={executeIntervention}
      />
    </div>
  );
}
