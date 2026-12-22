import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Checkbox } from "../ui/checkbox";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { Alert, AlertDescription } from "../ui/alert";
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
  Ban,
  CheckCircle,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  ExternalLink,
  FileText,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import {
  ApiError,
  formatApiError,
  getRiderById,
  getRiders,
  reviewRiderKyc,
  suspendRider,
} from "../../lib/api";
import { hasPermission, hasValidStepUpToken } from "../../lib/auth";
import type { RiderProfile, User } from "../../lib/models";
import { ConfirmActionDialog } from "../shared/ConfirmActionDialog";
import { StepUpModal } from "../shared/StepUpModal";

function formatDate(value?: string | null): string {
  if (!value) return "N/A";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "N/A";
  return parsed.toLocaleDateString("en-GB");
}

type VerificationFilter =
  | "all"
  | "pending"
  | "verified"
  | "resubmit_required"
  | "rejected"
  | "expiring";

const DOCUMENT_FIELDS: Array<{
  key: keyof Pick<
    RiderProfile,
    | "driver_license_front_url"
    | "driver_license_back_url"
    | "vehicle_registration_url"
    | "insurance_card_url"
    | "selfie_url"
  >;
  docId: string;
  label: string;
}> = [
  { key: "driver_license_front_url", docId: "driver_license_front", label: "Driver Licence (Front)" },
  { key: "driver_license_back_url", docId: "driver_license_back", label: "Driver Licence (Back)" },
  { key: "vehicle_registration_url", docId: "vehicle_registration", label: "Vehicle Registration (V5C)" },
  { key: "insurance_card_url", docId: "insurance_card", label: "Hire & Reward Insurance" },
  { key: "selfie_url", docId: "selfie", label: "Courier Selfie" },
];

function renderVerificationBadge(rider: RiderProfile) {
  const status = rider.verification_status || (rider.is_verified ? "verified" : "pending");
  if (status === "verified" || rider.is_verified) {
    return (
      <Badge className="bg-green-600 text-white">
        <ShieldCheck className="w-3 h-3 mr-1" />
        Verified
      </Badge>
    );
  }
  if (status === "resubmit_required") {
    return (
      <Badge variant="secondary" className="bg-orange-100 text-orange-800">
        <RotateCcw className="w-3 h-3 mr-1" />
        Resubmit Needed
      </Badge>
    );
  }
  if (status === "rejected") {
    return (
      <Badge variant="destructive">
        <Ban className="w-3 h-3 mr-1" />
        Rejected
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="bg-amber-100 text-amber-800">
      <ShieldAlert className="w-3 h-3 mr-1" />
      Pending KYC
    </Badge>
  );
}

function renderExpiryBadge(rider: RiderProfile) {
  if (rider.expiry_status === "expired") {
    return (
      <Badge variant="destructive" className="text-[11px]">
        <AlertTriangle className="w-3 h-3 mr-1" />
        Docs Expired
      </Badge>
    );
  }
  if (rider.expiry_status === "expiring_soon") {
    const minDays = Math.min(
      rider.driver_license_days_left ?? 999,
      rider.insurance_days_left ?? 999,
    );
    return (
      <Badge variant="secondary" className="bg-amber-100 text-amber-800 text-[11px]">
        <AlertTriangle className="w-3 h-3 mr-1" />
        Expiring ({minDays}d)
      </Badge>
    );
  }
  if (rider.expiry_status === "valid") {
    return (
      <Badge variant="outline" className="text-green-700 border-green-300 text-[11px]">
        Valid
      </Badge>
    );
  }
  return <span className="text-xs text-gray-400">No dates</span>;
}

export function RiderManagement({ adminUser }: { adminUser?: User | null }) {
  const canWrite = hasPermission(adminUser, "riders:write");

  const [riders, setRiders] = useState<RiderProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>("all");
  const [selectedRider, setSelectedRider] = useState<RiderProfile | null>(null);
  const [adminNotes, setAdminNotes] = useState("");
  const [flaggedDocs, setFlaggedDocs] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  // Suspension modal + step-up state (AD-023, AD-011)
  const [suspendTarget, setSuspendTarget] = useState<{
    rider: RiderProfile;
    suspend: boolean;
  } | null>(null);
  const [pendingSuspendExecution, setPendingSuspendExecution] = useState<{
    rider: RiderProfile;
    suspend: boolean;
    reason: string;
  } | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const fetchRiders = async () => {
    try {
      setLoading(true);
      setError("");
      const data = await getRiders();
      setRiders(data.riders);
    } catch (err: unknown) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchRiders();
  }, []);

  const counts = useMemo(
    () => ({
      all: riders.length,
      pending: riders.filter((r) => !r.is_verified && (r.verification_status || "pending") === "pending").length,
      verified: riders.filter((r) => r.is_verified).length,
      resubmit: riders.filter((r) => r.verification_status === "resubmit_required").length,
      rejected: riders.filter((r) => r.verification_status === "rejected").length,
      expiring: riders.filter((r) => ["expired", "expiring_soon"].includes(r.expiry_status || "")).length,
    }),
    [riders],
  );

  const filteredRiders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return riders.filter((rider) => {
      const vStatus = rider.verification_status || (rider.is_verified ? "verified" : "pending");
      if (verificationFilter === "pending" && (rider.is_verified || vStatus !== "pending")) return false;
      if (verificationFilter === "verified" && !rider.is_verified) return false;
      if (verificationFilter === "resubmit_required" && vStatus !== "resubmit_required") return false;
      if (verificationFilter === "rejected" && vStatus !== "rejected") return false;
      if (
        verificationFilter === "expiring" &&
        !["expired", "expiring_soon"].includes(rider.expiry_status || "")
      ) {
        return false;
      }

      if (!query) return true;
      return (
        (rider.user?.name || "").toLowerCase().includes(query) ||
        (rider.user?.email || "").toLowerCase().includes(query) ||
        (rider.user?.phone || "").toLowerCase().includes(query) ||
        (rider.vehicle_type || "").toLowerCase().includes(query) ||
        (rider.city || "").toLowerCase().includes(query)
      );
    });
  }, [riders, verificationFilter, searchQuery]);

  const viewRiderDetails = async (riderId: string) => {
    try {
      setDetailLoading(true);
      const rider = await getRiderById(riderId);
      setSelectedRider(rider);
      setAdminNotes(rider.rejection_reason || rider.admin_notes || "");
      setFlaggedDocs(rider.rejected_documents || []);
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const toggleFlaggedDoc = (docId: string) => {
    setFlaggedDocs((prev) =>
      prev.includes(docId) ? prev.filter((d) => d !== docId) : [...prev, docId],
    );
  };

  const handleKycDecision = async (action: "approve" | "reject" | "resubmit_required") => {
    if (!selectedRider) return;
    if (action !== "approve" && adminNotes.trim().length < 3) {
      toast.error("Please provide a clear reason before rejecting or requesting resubmission.");
      return;
    }
    if (action === "resubmit_required" && flaggedDocs.length === 0) {
      toast.error("Select at least one document that the courier must re-upload.");
      return;
    }

    setProcessingId(selectedRider.id);
    try {
      const { message } = await reviewRiderKyc(selectedRider.id, {
        action,
        notes: adminNotes.trim() || undefined,
        rejection_reason: action === "approve" ? undefined : adminNotes.trim(),
        rejected_documents: action === "resubmit_required" ? flaggedDocs : [],
      });
      toast.success(message);

      const [listData, refreshed] = await Promise.all([
        getRiders(),
        getRiderById(selectedRider.id),
      ]);
      setRiders(listData.riders);
      setSelectedRider(refreshed);
      setFlaggedDocs(refreshed.rejected_documents || []);
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setProcessingId(null);
    }
  };

  const executeSuspension = async (rider: RiderProfile, suspend: boolean, reason: string) => {
    setProcessingId(rider.id);
    try {
      const { message } = await suspendRider(rider.id, suspend, reason);
      toast.success(message);
      setSuspendTarget(null);
      setPendingSuspendExecution(null);
      await fetchRiders();
      if (selectedRider?.id === rider.id) {
        const refreshed = await getRiderById(rider.id);
        setSelectedRider(refreshed);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.code === "STEP_UP_REQUIRED") {
        setPendingSuspendExecution({ rider, suspend, reason });
        setStepUpOpen(true);
      } else {
        toast.error(formatApiError(err));
      }
    } finally {
      setProcessingId(null);
    }
  };

  const handleSuspendConfirm = async (reason: string) => {
    if (!suspendTarget) return;
    if (!hasValidStepUpToken()) {
      setPendingSuspendExecution({
        rider: suspendTarget.rider,
        suspend: suspendTarget.suspend,
        reason,
      });
      setSuspendTarget(null);
      setStepUpOpen(true);
      return;
    }
    await executeSuspension(suspendTarget.rider, suspendTarget.suspend, reason);
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Courier KYC &amp; Compliance Queue</h1>
          <p className="text-sm text-gray-600 mt-1">
            Inspect private signed UK documents, monitor licence/insurance expiries, request resubmissions, and manage suspensions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={verificationFilter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setVerificationFilter("all")}
          >
            All ({counts.all})
          </Button>
          <Button
            variant={verificationFilter === "pending" ? "default" : "outline"}
            size="sm"
            onClick={() => setVerificationFilter("pending")}
          >
            Pending ({counts.pending})
          </Button>
          <Button
            variant={verificationFilter === "resubmit_required" ? "default" : "outline"}
            size="sm"
            onClick={() => setVerificationFilter("resubmit_required")}
          >
            Resubmit ({counts.resubmit})
          </Button>
          <Button
            variant={verificationFilter === "verified" ? "default" : "outline"}
            size="sm"
            onClick={() => setVerificationFilter("verified")}
          >
            Verified ({counts.verified})
          </Button>
          <Button
            variant={verificationFilter === "expiring" ? "destructive" : "outline"}
            size="sm"
            onClick={() => setVerificationFilter("expiring")}
          >
            <AlertTriangle className="w-3.5 h-3.5 mr-1" />
            Expiring Docs ({counts.expiring})
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <CardTitle>Couriers ({filteredRiders.length})</CardTitle>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void fetchRiders()} disabled={loading}>
                <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              <div className="relative w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Search name, email, vehicle..."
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
            <div className="text-center py-8 text-gray-500">Loading couriers...</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Courier</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Vehicle</TableHead>
                    <TableHead>KYC Status</TableHead>
                    <TableHead>Doc Expiry</TableHead>
                    <TableHead>Availability</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRiders.length > 0 ? (
                    filteredRiders.map((rider) => {
                      const isActive = rider.user?.is_active ?? true;
                      return (
                        <TableRow key={rider.id}>
                          <TableCell className="font-medium">
                            <div>{rider.user?.name || "Unnamed"}</div>
                            {rider.city && (
                              <div className="text-xs text-gray-500">
                                {rider.city}
                                {rider.zip ? `, ${rider.zip}` : ""}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="text-sm">{rider.user?.email || "N/A"}</div>
                            <div className="text-xs text-gray-500">{rider.user?.phone || "N/A"}</div>
                          </TableCell>
                          <TableCell>{rider.vehicle_type || "Unassigned"}</TableCell>
                          <TableCell>{renderVerificationBadge(rider)}</TableCell>
                          <TableCell>{renderExpiryBadge(rider)}</TableCell>
                          <TableCell>
                            <Badge variant={rider.is_online ? "default" : "outline"}>
                              {rider.is_online ? "Online" : "Offline"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant={isActive ? "default" : "destructive"}>
                              {isActive ? "Active" : "Suspended"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={detailLoading}
                                onClick={() => void viewRiderDetails(rider.id)}
                              >
                                <Eye className="w-4 h-4 mr-1" />
                                Review
                              </Button>
                              {canWrite && rider.user && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title={isActive ? "Suspend Courier (Step-Up)" : "Reinstate Courier"}
                                  disabled={processingId === rider.id}
                                  onClick={() =>
                                    setSuspendTarget({ rider, suspend: isActive })
                                  }
                                >
                                  {isActive ? (
                                    <Ban className="w-4 h-4 text-red-600" />
                                  ) : (
                                    <CheckCircle className="w-4 h-4 text-green-600" />
                                  )}
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-gray-500">
                        No couriers match the selected filter.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* KYC Review Modal */}
      <Dialog open={Boolean(selectedRider)} onOpenChange={() => setSelectedRider(null)}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Courier KYC &amp; Compliance Review</DialogTitle>
            <DialogDescription>
              Inspect signed UK private documents, check expiry dates, flag documents for resubmission, or approve verification.
            </DialogDescription>
          </DialogHeader>
          {selectedRider && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-gray-50 border">
                <div>
                  <div className="text-lg font-semibold">
                    {selectedRider.user?.name || "Unnamed Courier"}
                  </div>
                  <div className="text-sm text-gray-600">
                    {selectedRider.user?.email} • {selectedRider.user?.phone || "No phone"}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {renderVerificationBadge(selectedRider)}
                  {renderExpiryBadge(selectedRider)}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm p-3 rounded-lg border bg-white">
                <div>
                  <span className="text-xs text-gray-500 uppercase block">Vehicle</span>
                  <span className="font-medium">{selectedRider.vehicle_type || "N/A"}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 uppercase block">Licence Expiry</span>
                  <span
                    className={`font-medium ${
                      (selectedRider.driver_license_days_left ?? 99) < 0
                        ? "text-red-600"
                        : (selectedRider.driver_license_days_left ?? 99) <= 30
                        ? "text-amber-700"
                        : ""
                    }`}
                  >
                    {formatDate(selectedRider.driver_license_expires_at)}
                    {selectedRider.driver_license_days_left != null
                      ? ` (${selectedRider.driver_license_days_left}d)`
                      : ""}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 uppercase block">Insurance Expiry</span>
                  <span
                    className={`font-medium ${
                      (selectedRider.insurance_days_left ?? 99) < 0
                        ? "text-red-600"
                        : (selectedRider.insurance_days_left ?? 99) <= 30
                        ? "text-amber-700"
                        : ""
                    }`}
                  >
                    {formatDate(selectedRider.insurance_expires_at)}
                    {selectedRider.insurance_days_left != null
                      ? ` (${selectedRider.insurance_days_left}d)`
                      : ""}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 uppercase block">Deliveries / Rating</span>
                  <span className="font-medium">
                    {selectedRider.total_deliveries ?? 0} • {selectedRider.rating ?? "0.0"}/5
                  </span>
                </div>
              </div>

              {/* Documents Grid with Resubmission Checkboxes */}
              <div>
                <h3 className="text-sm font-semibold text-gray-900 mb-2">
                  KYC Documents (Check any document requiring re-upload)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {DOCUMENT_FIELDS.map(({ key, docId, label }) => {
                    const signedUrl = selectedRider[key];
                    const isFlagged = flaggedDocs.includes(docId);
                    return (
                      <div
                        key={key}
                        className={`border rounded-lg p-3 space-y-2.5 ${
                          isFlagged ? "border-orange-400 bg-orange-50/40" : "bg-white"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {canWrite && (
                              <Checkbox
                                id={`doc-${docId}`}
                                checked={isFlagged}
                                onCheckedChange={() => toggleFlaggedDoc(docId)}
                              />
                            )}
                            <Label htmlFor={`doc-${docId}`} className="text-sm font-medium cursor-pointer">
                              {label}
                            </Label>
                          </div>
                          {signedUrl ? (
                            <Badge variant="outline" className="text-green-700 border-green-300">
                              Uploaded
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-gray-400">
                              Missing
                            </Badge>
                          )}
                        </div>

                        {signedUrl ? (
                          <div className="space-y-1.5">
                            <a
                              href={signedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block overflow-hidden rounded border bg-gray-100 h-32 flex items-center justify-center"
                            >
                              <img
                                src={signedUrl}
                                alt={label}
                                className="max-h-32 w-full object-contain"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = "none";
                                }}
                              />
                            </a>
                            <a
                              href={signedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center text-xs font-medium text-indigo-600 hover:underline"
                            >
                              <FileText className="w-3.5 h-3.5 mr-1" />
                              Open signed file
                              <ExternalLink className="w-3 h-3 ml-1" />
                            </a>
                          </div>
                        ) : (
                          <div className="h-20 rounded border border-dashed flex items-center justify-center text-xs text-gray-400">
                            Not uploaded yet
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {canWrite && (
                <div className="space-y-3 pt-4 border-t">
                  <div className="space-y-1.5">
                    <Label htmlFor="kyc-notes">
                      Review Notes / Rejection or Resubmission Reason
                    </Label>
                    <Textarea
                      id="kyc-notes"
                      rows={3}
                      placeholder="Specify why documents are rejected or what the courier needs to re-upload (sent directly to courier)..."
                      value={adminNotes}
                      onChange={(e) => setAdminNotes(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      variant="outline"
                      className="text-red-600 border-red-200 hover:bg-red-50"
                      disabled={processingId === selectedRider.id}
                      onClick={() =>
                        setSuspendTarget({
                          rider: selectedRider,
                          suspend: selectedRider.user?.is_active ?? true,
                        })
                      }
                    >
                      <Ban className="w-4 h-4 mr-1.5" />
                      {selectedRider.user?.is_active === false ? "Reinstate Account" : "Suspend Courier"}
                    </Button>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        className="border-orange-300 text-orange-800 hover:bg-orange-50"
                        disabled={processingId === selectedRider.id}
                        onClick={() => void handleKycDecision("resubmit_required")}
                      >
                        <RotateCcw className="w-4 h-4 mr-1.5" />
                        Request Resubmission ({flaggedDocs.length})
                      </Button>
                      <Button
                        variant="destructive"
                        disabled={processingId === selectedRider.id}
                        onClick={() => void handleKycDecision("reject")}
                      >
                        <Ban className="w-4 h-4 mr-1.5" />
                        Reject / Revoke
                      </Button>
                      <Button
                        className="bg-green-600 hover:bg-green-700 text-white"
                        disabled={processingId === selectedRider.id}
                        onClick={() => void handleKycDecision("approve")}
                      >
                        <CheckCircle className="w-4 h-4 mr-1.5" />
                        Approve &amp; Verify
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Audited Suspension Dialog */}
      <ConfirmActionDialog
        open={Boolean(suspendTarget)}
        onOpenChange={(open) => !open && setSuspendTarget(null)}
        title={suspendTarget?.suspend ? "Suspend Courier Account" : "Reinstate Courier Account"}
        description={
          suspendTarget?.suspend
            ? `Suspending ${suspendTarget.rider.user?.name || "this courier"} forces them offline immediately and locks sign-in. Step-up password confirmation is required.`
            : `Reinstate ${suspendTarget?.rider.user?.name || "this courier"} so they can sign back in.`
        }
        confirmLabel={suspendTarget?.suspend ? "Suspend Courier" : "Reinstate Courier"}
        destructive={Boolean(suspendTarget?.suspend)}
        loading={Boolean(processingId)}
        onConfirm={handleSuspendConfirm}
      />

      {/* Step-Up Password Modal */}
      <StepUpModal
        open={stepUpOpen}
        onOpenChange={(open) => {
          setStepUpOpen(open);
          if (!open) setPendingSuspendExecution(null);
        }}
        actionDescription="authorize courier suspension / reinstatement"
        onVerified={async () => {
          if (pendingSuspendExecution) {
            await executeSuspension(
              pendingSuspendExecution.rider,
              pendingSuspendExecution.suspend,
              pendingSuspendExecution.reason,
            );
          }
        }}
      />
    </div>
  );
}
