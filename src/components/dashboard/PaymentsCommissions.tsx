import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  CreditCard,
  Download,
  PoundSterling,
  TrendingUp,
  Percent,
  RefreshCw,
  RotateCcw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Search,
  ShieldCheck,
  XCircle,
  Users,
} from "lucide-react";
import {
  ApiError,
  approveFinanceApproval,
  formatApiError,
  getCourierFinanceOverview,
  getFinanceApprovals,
  getFinanceDisputes,
  getFinanceSummary,
  getFinanceTransactions,
  processAdminRefund,
  rejectFinanceApproval,
  updateCommissionRate,
} from "../../lib/api";
import { getAdminSubRole, hasPermission, hasValidStepUpToken } from "../../lib/auth";
import type {
  CourierFinanceRow,
  FinanceApproval,
  FinanceSummary,
  FinanceTransaction,
  PaginationMeta,
  SupportCase,
  User,
} from "../../lib/models";
import { PaginationBar } from "../shared/PaginationBar";
import { StepUpModal } from "../shared/StepUpModal";
import { ConfirmActionDialog } from "../shared/ConfirmActionDialog";

export function PaymentsCommissions({ adminUser }: { adminUser?: User | null }) {
  const canWrite = hasPermission(adminUser, "finance:write");
  const isSuperAdmin = getAdminSubRole(adminUser) === "super_admin";

  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });
  const [approvals, setApprovals] = useState<FinanceApproval[]>([]);
  const [couriers, setCouriers] = useState<CourierFinanceRow[]>([]);
  const [chargebacks, setChargebacks] = useState<FinanceTransaction[]>([]);
  const [refundCases, setRefundCases] = useState<SupportCase[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [entryTypeFilter, setEntryTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [orderSearch, setOrderSearch] = useState("");

  // Commission Settings
  const [commissionRate, setCommissionRate] = useState<string>("15");
  const [commissionReason, setCommissionReason] = useState<string>("");
  const [isUpdatingCommission, setIsUpdatingCommission] = useState(false);

  // Refund Dialog
  const [isRefundDialogOpen, setIsRefundDialogOpen] = useState(false);
  const [refundOrderId, setRefundOrderId] = useState("");
  const [refundOrderType, setRefundOrderType] = useState<"courier" | "freight">("courier");
  const [refundAmountGbp, setRefundAmountGbp] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [isProcessingRefund, setIsProcessingRefund] = useState(false);

  // Dual Approval reject dialog & Step-Up modal
  const [rejectTarget, setRejectTarget] = useState<FinanceApproval | null>(null);
  const [processingApprovalId, setProcessingApprovalId] = useState<string | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);
  const [pendingStepUpAction, setPendingStepUpAction] = useState<(() => Promise<void>) | null>(null);

  const loadData = async (page = pagination.page) => {
    try {
      setLoading(true);
      const [summaryData, txData, approvalsData, couriersData, disputesData] = await Promise.all([
        getFinanceSummary(),
        getFinanceTransactions({
          page,
          limit: 15,
          entry_type: entryTypeFilter !== "all" ? entryTypeFilter : undefined,
          status: statusFilter !== "all" ? statusFilter : undefined,
          order_id: orderSearch.trim() || undefined,
        }),
        getFinanceApprovals().catch(() => []),
        getCourierFinanceOverview().catch(() => []),
        getFinanceDisputes().catch(() => ({ chargebacks: [], refund_cases: [] })),
      ]);

      setSummary(summaryData);
      setCommissionRate(String(summaryData.commission_rate_percent ?? 15));
      setTransactions(txData.entries);
      setPagination(txData.pagination);
      setApprovals(approvalsData);
      setCouriers(couriersData);
      setChargebacks(disputesData.chargebacks);
      setRefundCases(disputesData.refund_cases);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadData(1);
  }, [entryTypeFilter, statusFilter]);

  const runWithStepUp = async (fn: () => Promise<void>) => {
    if (!hasValidStepUpToken()) {
      setPendingStepUpAction(() => fn);
      setStepUpOpen(true);
      return;
    }
    try {
      await fn();
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === "STEP_UP_REQUIRED") {
        setPendingStepUpAction(() => fn);
        setStepUpOpen(true);
      } else {
        toast.error(formatApiError(err));
      }
    }
  };

  const handleSaveCommission = async () => {
    const rateNum = parseFloat(commissionRate);
    if (Number.isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
      toast.error("Enter a valid commission percentage between 0 and 100.");
      return;
    }

    await runWithStepUp(async () => {
      setIsUpdatingCommission(true);
      try {
        const res = await updateCommissionRate(rateNum, commissionReason.trim() || undefined);
        if (res.pending_approval) {
          toast.info(res.message);
        } else {
          toast.success(res.message);
        }
        setCommissionReason("");
        await loadData(pagination.page);
      } finally {
        setIsUpdatingCommission(false);
      }
    });
  };

  const openRefundDialog = (
    orderId: string,
    currentAmountPence?: number,
    orderType?: string | null,
  ) => {
    setRefundOrderId(orderId);
    setRefundOrderType(orderType === "freight" ? "freight" : "courier");
    setRefundAmountGbp(currentAmountPence ? (currentAmountPence / 100).toFixed(2) : "");
    setRefundReason("");
    setIsRefundDialogOpen(true);
  };

  const handleSubmitRefund = async () => {
    if (!refundOrderId.trim()) {
      toast.error("Order ID is required.");
      return;
    }
    if (refundReason.trim().length < 3) {
      toast.error("Enter an audit reason (min 3 characters).");
      return;
    }

    const payload = {
      order_id: refundOrderId.trim(),
      order_type: refundOrderType,
      amount_gbp: refundAmountGbp ? parseFloat(refundAmountGbp) : undefined,
      reason: refundReason.trim(),
    };

    await runWithStepUp(async () => {
      setIsProcessingRefund(true);
      try {
        const res = await processAdminRefund(payload);
        if (res.pending_approval) {
          toast.info(res.message);
        } else {
          toast.success(res.message);
        }
        setIsRefundDialogOpen(false);
        await loadData(pagination.page);
      } finally {
        setIsProcessingRefund(false);
      }
    });
  };

  const handleApproveRequest = async (approval: FinanceApproval) => {
    await runWithStepUp(async () => {
      setProcessingApprovalId(approval.id);
      try {
        const msg = await approveFinanceApproval(approval.id, "Approved via Finance Dual-Control Console");
        toast.success(msg);
        await loadData(pagination.page);
      } finally {
        setProcessingApprovalId(null);
      }
    });
  };

  const handleRejectRequest = async (reason: string) => {
    if (!rejectTarget) return;
    setProcessingApprovalId(rejectTarget.id);
    try {
      const msg = await rejectFinanceApproval(rejectTarget.id, reason);
      toast.success(msg);
      setRejectTarget(null);
      await loadData(pagination.page);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setProcessingApprovalId(null);
    }
  };

  const exportLedgerCsv = () => {
    if (!transactions.length) {
      toast.info("No transactions to export.");
      return;
    }
    const headers = ["Entry ID", "Order ID", "Type", "Amount (GBP)", "Status", "Description", "Date"];
    const rows = transactions.map((tx) => [
      tx.id,
      tx.order_id || "N/A",
      tx.entry_type,
      (tx.amount_pence / 100).toFixed(2),
      tx.status,
      `"${(tx.description || "").replace(/"/g, '""')}"`,
      new Date(tx.created_at).toISOString(),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `deliveryhub-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Ledger CSV exported.");
  };

  const pendingApprovals = approvals.filter((a) => a.status === "pending");

  const getEntryBadge = (type: string) => {
    switch (type) {
      case "charge":
        return <Badge className="bg-blue-600 text-white">Charge</Badge>;
      case "platform_fee":
        return <Badge className="bg-emerald-600 text-white">Platform Fee</Badge>;
      case "courier_earning":
        return <Badge className="bg-purple-600 text-white">Courier Earning</Badge>;
      case "payout":
        return <Badge className="bg-amber-600 text-white">Payout</Badge>;
      case "refund":
        return <Badge variant="destructive">Refund</Badge>;
      case "dispute":
        return <Badge variant="destructive">Dispute</Badge>;
      case "tip":
        return <Badge className="bg-teal-600 text-white">Tip (100%)</Badge>;
      default:
        return <Badge variant="secondary">{type}</Badge>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "succeeded":
      case "executed":
        return (
          <Badge variant="outline" className="text-emerald-700 border-emerald-300 bg-emerald-50">
            <CheckCircle2 className="w-3 h-3 mr-1" /> {status}
          </Badge>
        );
      case "pending":
        return (
          <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50">
            <Clock className="w-3 h-3 mr-1" /> pending
          </Badge>
        );
      case "failed":
      case "rejected":
        return (
          <Badge variant="outline" className="text-red-700 border-red-300 bg-red-50">
            <AlertTriangle className="w-3 h-3 mr-1" /> {status}
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
            Finance, Dual Approvals &amp; Courier Payouts
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Double-entry GBP ledger, Stripe Connect courier balances, chargebacks &amp; dual-control approvals (≥ £{summary?.dual_approval_refund_threshold_gbp ?? 50}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setRefreshing(true);
              void loadData(pagination.page);
            }}
            disabled={refreshing}
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={exportLedgerCsv}>
            <Download className="w-4 h-4 mr-2" />
            Export CSV
          </Button>
          {canWrite && (
            <Button
              size="sm"
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
              onClick={() => openRefundDialog("")}
            >
              <RotateCcw className="w-4 h-4 mr-2" />
              Issue Refund
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">Gross Volume</p>
              <div className="text-2xl font-bold text-gray-900 mt-1">
                £{(summary?.gross_volume_gbp ?? 0).toFixed(2)}
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Refunded: £{(summary?.refunded_gbp ?? 0).toFixed(2)}
              </p>
            </div>
            <div className="bg-blue-100 p-3 rounded-xl">
              <PoundSterling className="w-5 h-5 text-blue-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">Platform Fees</p>
              <div className="text-2xl font-bold text-emerald-700 mt-1">
                £{(summary?.platform_fee_revenue_gbp ?? 0).toFixed(2)}
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Rate: <strong>{summary?.commission_rate_percent ?? 15}%</strong>
              </p>
            </div>
            <div className="bg-emerald-100 p-3 rounded-xl">
              <Percent className="w-5 h-5 text-emerald-600" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">Pending Payouts</p>
              <div className="text-2xl font-bold text-amber-700 mt-1">
                £{(summary?.pending_payouts_gbp ?? 0).toFixed(2)}
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Settled: £{(summary?.payouts_completed_gbp ?? 0).toFixed(2)}
              </p>
            </div>
            <div className="bg-amber-100 p-3 rounded-xl">
              <TrendingUp className="w-5 h-5 text-amber-600" />
            </div>
          </CardContent>
        </Card>

        <Card className={pendingApprovals.length > 0 ? "border-indigo-300 bg-indigo-50/40" : ""}>
          <CardContent className="p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium uppercase text-gray-500">Dual Approvals</p>
              <div className="text-2xl font-bold text-indigo-700 mt-1">
                {pendingApprovals.length}
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {isSuperAdmin ? "Super Admin override active" : "Queued ≥ £50 / commission"}
              </p>
            </div>
            <div className="bg-indigo-100 p-3 rounded-xl">
              <ShieldCheck className="w-5 h-5 text-indigo-600" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Finance Tabs */}
      <Tabs defaultValue="ledger" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1 bg-gray-100 p-1">
          <TabsTrigger value="ledger">Ledger ({pagination.total})</TabsTrigger>
          <TabsTrigger value="approvals">
            Dual Approvals ({pendingApprovals.length} pending)
          </TabsTrigger>
          <TabsTrigger value="couriers">Courier Payouts ({couriers.length})</TabsTrigger>
          <TabsTrigger value="disputes">
            Chargebacks &amp; Disputes ({chargebacks.length + refundCases.length})
          </TabsTrigger>
          <TabsTrigger value="commission">Commission Rate</TabsTrigger>
        </TabsList>

        {/* Tab 1: Ledger */}
        <TabsContent value="ledger">
          <Card>
            <CardHeader className="border-b pb-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Immutable Payment Ledger</CardTitle>
                  <CardDescription className="text-xs">
                    Every customer charge, platform fee, courier earning, 100% tip, payout, and refund.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void loadData(1);
                    }}
                    className="relative"
                  >
                    <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                    <Input
                      placeholder="Order UUID..."
                      className="pl-9 h-9 w-full sm:w-44 text-xs"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                    />
                  </form>
                  <select
                    className="h-9 px-3 rounded-md border border-input bg-background text-xs"
                    value={entryTypeFilter}
                    onChange={(e) => setEntryTypeFilter(e.target.value)}
                  >
                    <option value="all">All Types</option>
                    <option value="charge">Charges</option>
                    <option value="platform_fee">Platform Fees</option>
                    <option value="courier_earning">Courier Earnings</option>
                    <option value="payout">Payouts</option>
                    <option value="refund">Refunds</option>
                    <option value="tip">Tips</option>
                    <option value="dispute">Disputes</option>
                  </select>
                  <select
                    className="h-9 px-3 rounded-md border border-input bg-background text-xs"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                  >
                    <option value="all">All Statuses</option>
                    <option value="succeeded">Succeeded</option>
                    <option value="pending">Pending</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-4">
              {loading ? (
                <div className="text-center py-12 text-gray-500 text-sm">Loading ledger...</div>
              ) : transactions.length === 0 ? (
                <div className="text-center py-12 text-gray-500 text-sm">No ledger entries found.</div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Entry</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Order</TableHead>
                        <TableHead>Details</TableHead>
                        <TableHead className="text-right">Amount (£)</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Date</TableHead>
                        {canWrite && <TableHead className="text-right">Action</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {transactions.map((tx) => (
                        <TableRow key={tx.id}>
                          <TableCell className="font-mono text-xs text-gray-600">
                            #{tx.id.slice(0, 8)}
                          </TableCell>
                          <TableCell>{getEntryBadge(tx.entry_type)}</TableCell>
                          <TableCell className="font-mono text-xs text-indigo-700">
                            {tx.order_id ? `#${tx.order_id.slice(0, 8)}` : "System"}
                          </TableCell>
                          <TableCell className="text-xs max-w-xs truncate">
                            {tx.profiles?.name || tx.description || "Ledger record"}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-xs">
                            <span
                              className={
                                tx.entry_type === "refund" || tx.entry_type === "dispute"
                                  ? "text-red-600"
                                  : "text-gray-900"
                              }
                            >
                              {tx.entry_type === "refund" || tx.entry_type === "dispute" ? "-" : "+"}£
                              {(tx.amount_pence / 100).toFixed(2)}
                            </span>
                          </TableCell>
                          <TableCell>{getStatusBadge(tx.status)}</TableCell>
                          <TableCell className="text-xs text-gray-500 whitespace-nowrap">
                            {new Date(tx.created_at).toLocaleString("en-GB")}
                          </TableCell>
                          {canWrite && (
                            <TableCell className="text-right">
                              {tx.entry_type === "charge" && tx.status === "succeeded" && tx.order_id && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-xs text-red-600 hover:bg-red-50 h-7 px-2"
                                  onClick={() => openRefundDialog(tx.order_id!, tx.amount_pence, tx.order_type)}
                                >
                                  Refund
                                </Button>
                              )}
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              <PaginationBar
                pagination={pagination}
                onPageChange={(nextPage) => void loadData(nextPage)}
                itemLabel="ledger entries"
              />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Finance Dual-Approval Queue (BE-035) */}
        <TabsContent value="approvals">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-600" />
                Finance Dual-Control Approval Queue (BE-035)
              </CardTitle>
              <CardDescription className="text-xs">
                Refunds ≥ £50.00 and commission rate edits initiated by Finance Admins require review by a second Finance Admin or Super Admin. Self-approval is strictly blocked.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {approvals.length === 0 ? (
                <p className="text-center py-10 text-sm text-gray-500">
                  No dual-approval requests queued.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Created</TableHead>
                        <TableHead>Action</TableHead>
                        <TableHead>Requester</TableHead>
                        <TableHead>Amount / Value</TableHead>
                        <TableHead>Audit Reason</TableHead>
                        <TableHead>Status</TableHead>
                        {canWrite && <TableHead className="text-right">Review</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {approvals.map((reqItem) => {
                        const isOwnRequest = reqItem.requested_by === adminUser?.id;
                        return (
                          <TableRow key={reqItem.id}>
                            <TableCell className="text-xs text-gray-500 whitespace-nowrap">
                              {new Date(reqItem.created_at).toLocaleString("en-GB")}
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline" className="capitalize">
                                {reqItem.action_type.replace(/_/g, " ")}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs">
                              <div className="font-medium">
                                {reqItem.requester?.name || reqItem.requester?.email || reqItem.requested_by.slice(0, 8)}
                              </div>
                              <div className="text-gray-500">{reqItem.requested_by_role || "finance_admin"}</div>
                            </TableCell>
                            <TableCell className="font-semibold text-sm">
                              {reqItem.action_type === "refund"
                                ? `£${(reqItem.amount_pence / 100).toFixed(2)}`
                                : `${String(reqItem.payload.commission_rate ?? "—")}%`}
                            </TableCell>
                            <TableCell className="text-xs max-w-xs">{reqItem.reason}</TableCell>
                            <TableCell>{getStatusBadge(reqItem.status)}</TableCell>
                            {canWrite && (
                              <TableCell className="text-right">
                                {reqItem.status === "pending" ? (
                                  isOwnRequest ? (
                                    <span className="text-xs text-amber-700 font-medium">
                                      Awaiting second admin
                                    </span>
                                  ) : (
                                    <div className="flex justify-end gap-2">
                                      <Button
                                        size="sm"
                                        className="bg-emerald-600 hover:bg-emerald-700 text-white h-7 text-xs"
                                        disabled={processingApprovalId === reqItem.id}
                                        onClick={() => void handleApproveRequest(reqItem)}
                                      >
                                        Approve
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="destructive"
                                        className="h-7 text-xs"
                                        disabled={processingApprovalId === reqItem.id}
                                        onClick={() => setRejectTarget(reqItem)}
                                      >
                                        Reject
                                      </Button>
                                    </div>
                                  )
                                ) : (
                                  <span className="text-xs text-gray-500">
                                    {reqItem.reviewer?.name || reqItem.reviewer?.email || "Reviewed"}
                                  </span>
                                )}
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Per-Courier Earnings & Stripe Connect Payouts (AD-031) */}
        <TabsContent value="couriers">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Users className="w-5 h-5 text-indigo-600" />
                Courier Earnings, Tips &amp; Stripe Connect Status (AD-031)
              </CardTitle>
              <CardDescription className="text-xs">
                Real-time payable balances across all UK couriers with Stripe Express onboarding and failed payout monitoring.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {couriers.length === 0 ? (
                <p className="text-center py-8 text-sm text-gray-500">No couriers found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Courier</TableHead>
                        <TableHead>Stripe Connect</TableHead>
                        <TableHead className="text-right">Delivery Earnings</TableHead>
                        <TableHead className="text-right">100% Tips</TableHead>
                        <TableHead className="text-right">Pending</TableHead>
                        <TableHead className="text-right">Paid Out</TableHead>
                        <TableHead className="text-right">Available Balance</TableHead>
                        <TableHead className="text-right">Failed Payouts</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {couriers.map((c) => (
                        <TableRow key={c.rider_profile_id}>
                          <TableCell>
                            <div className="font-medium text-sm">{c.name}</div>
                            <div className="text-xs text-gray-500">{c.email}</div>
                          </TableCell>
                          <TableCell>
                            {c.stripe_onboarding_complete ? (
                              <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
                                Ready ({c.stripe_account_id?.slice(0, 10) || "Connected"})
                              </Badge>
                            ) : c.stripe_account_id ? (
                              <Badge variant="secondary" className="bg-amber-100 text-amber-800">
                                Onboarding Incomplete
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-gray-500">
                                Not Linked
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-sm">
                            £{c.delivery_earnings_gbp.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right text-sm text-teal-700">
                            £{c.tips_gbp.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right text-sm text-amber-700">
                            £{c.pending_earnings_gbp.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right text-sm text-gray-600">
                            £{c.total_paid_gbp.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-sm text-indigo-700">
                            £{c.available_balance_gbp.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-right">
                            {c.failed_payouts_count > 0 ? (
                              <Badge variant="destructive">{c.failed_payouts_count} failed</Badge>
                            ) : (
                              <span className="text-xs text-gray-400">0</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Chargebacks & Payment Disputes (AD-031) */}
        <TabsContent value="disputes" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <XCircle className="w-5 h-5 text-red-600" />
                  Stripe Chargebacks ({chargebacks.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Ledger dispute entries synced from Stripe `charge.dispute.*` webhooks.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {chargebacks.length === 0 ? (
                  <p className="text-sm text-gray-500 py-6 text-center">No Stripe chargebacks recorded.</p>
                ) : (
                  <div className="space-y-2">
                    {chargebacks.map((cb) => (
                      <div key={cb.id} className="border rounded-lg p-3 text-xs bg-red-50/40">
                        <div className="flex justify-between font-semibold">
                          <span>Order #{cb.order_id?.slice(0, 8) || "N/A"}</span>
                          <span className="text-red-700">-£{(cb.amount_pence / 100).toFixed(2)}</span>
                        </div>
                        <p className="text-gray-700 mt-1">{cb.description}</p>
                        <div className="text-gray-500 mt-1">
                          {new Date(cb.created_at).toLocaleString("en-GB")}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-amber-600" />
                  Customer Payment / Refund Cases ({refundCases.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Support cases filed under category `payment_refund`.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {refundCases.length === 0 ? (
                  <p className="text-sm text-gray-500 py-6 text-center">No payment refund support cases.</p>
                ) : (
                  <div className="space-y-2">
                    {refundCases.map((rc) => (
                      <div key={rc.id} className="border rounded-lg p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-gray-900">{rc.subject}</span>
                          <Badge variant={rc.status === "open" ? "destructive" : "outline"}>
                            {rc.status}
                          </Badge>
                        </div>
                        <p className="text-gray-600">{rc.description}</p>
                        {rc.order_id && canWrite && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 text-[11px] mt-1"
                            onClick={() => openRefundDialog(rc.order_id!, undefined, rc.order_type)}
                          >
                            Open Refund Modal for #{rc.order_id.slice(0, 8)}
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 5: Commission Rate Settings */}
        <TabsContent value="commission">
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle className="text-base">Platform Commission Percentage (Step-Up Required)</CardTitle>
              <CardDescription className="text-xs">
                {isSuperAdmin
                  ? "As Super Admin, changes execute immediately after password step-up confirmation and are logged to admin_audit_logs."
                  : "As Finance Admin, commission changes are queued for second-admin dual approval after step-up confirmation."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="commRate">Commission Rate (%)</Label>
                  <Input
                    id="commRate"
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    disabled={!canWrite}
                    value={commissionRate}
                    onChange={(e) => setCommissionRate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="commReason">Audit Justification</Label>
                  <Input
                    id="commReason"
                    disabled={!canWrite}
                    placeholder="e.g. Q1 UK promotional commission tier"
                    value={commissionReason}
                    onChange={(e) => setCommissionReason(e.target.value)}
                  />
                </div>
              </div>
              {canWrite && (
                <Button onClick={() => void handleSaveCommission()} disabled={isUpdatingCommission}>
                  {isUpdatingCommission
                    ? "Submitting..."
                    : isSuperAdmin
                    ? "Update Commission Rate"
                    : "Submit for Dual Approval"}
                </Button>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Refund Dialog */}
      <Dialog open={isRefundDialogOpen} onOpenChange={setIsRefundDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Issue Audited Refund</DialogTitle>
            <DialogDescription className="text-xs">
              Requires password step-up verification. Refunds ≥ £50.00 by Finance Admins enter the dual-approval queue.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label htmlFor="refOrderId">Order UUID *</Label>
              <Input
                id="refOrderId"
                placeholder="Order UUID"
                value={refundOrderId}
                onChange={(e) => setRefundOrderId(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="refType">Order Type</Label>
              <select
                id="refType"
                className="w-full h-9 px-3 rounded-md border border-input bg-background text-xs"
                value={refundOrderType}
                onChange={(e) => setRefundOrderType(e.target.value as "courier" | "freight")}
              >
                <option value="courier">Courier</option>
                <option value="freight">Freight</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="refAmount">Amount (£) — leave blank for remaining refundable balance</Label>
              <Input
                id="refAmount"
                type="number"
                step="0.01"
                placeholder="Full refundable balance"
                value={refundAmountGbp}
                onChange={(e) => setRefundAmountGbp(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="refReason">Mandatory Audit Reason *</Label>
              <Input
                id="refReason"
                placeholder="Explain why this refund is being issued..."
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsRefundDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={isProcessingRefund}
              onClick={() => void handleSubmitRefund()}
            >
              {isProcessingRefund ? "Processing..." : "Continue with Step-Up"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Approval Dialog */}
      <ConfirmActionDialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => !open && setRejectTarget(null)}
        title="Reject Finance Approval Request"
        description="Provide a clear audit reason explaining why this queued financial request was rejected."
        confirmLabel="Reject Request"
        destructive
        loading={Boolean(processingApprovalId)}
        onConfirm={handleRejectRequest}
      />

      {/* Step-Up Reauth Modal */}
      <StepUpModal
        open={stepUpOpen}
        onOpenChange={(open) => {
          setStepUpOpen(open);
          if (!open) setPendingStepUpAction(null);
        }}
        actionDescription="authorize this financial transaction or commission change"
        onVerified={async () => {
          if (pendingStepUpAction) {
            const fn = pendingStepUpAction;
            setPendingStepUpAction(null);
            await fn();
          }
        }}
      />
    </div>
  );
}
