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
  ZoomIn,
  Mail,
  Phone,
  MapPin,
  Loader2,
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
  const [kycFormError, setKycFormError] = useState("");
  const [previewDoc, setPreviewDoc] = useState<{ label: string; url: string } | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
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
      setKycFormError("");
      setFailedImages({});
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setDetailLoading(false);
    }
  };

  const toggleFlaggedDoc = (docId: string) => {
    setKycFormError("");
    setFlaggedDocs((prev) =>
      prev.includes(docId) ? prev.filter((d) => d !== docId) : [...prev, docId],
    );
  };

  const handleKycDecision = async (action: "approve" | "reject" | "resubmit_required") => {
    if (!selectedRider) return;
    setKycFormError("");
    if (action !== "approve" && adminNotes.trim().length < 3) {
      const msg = "Please provide a clear reason in Review Notes before rejecting or requesting resubmission.";
      setKycFormError(msg);
      toast.error(msg);
      return;
    }
    if (action === "resubmit_required" && flaggedDocs.length === 0) {
      const msg = "Check at least one document card above that the courier must re-upload.";
      setKycFormError(msg);
      toast.error(msg);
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
      setKycFormError("");
    } catch (err: unknown) {
      const msg = formatApiError(err);
      setKycFormError(msg);
      toast.error(msg);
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

  const uploadedDocCount = selectedRider
    ? DOCUMENT_FIELDS.filter(({ key }) => Boolean(selectedRider[key])).length
    : 0;

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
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
          {counts.rejected > 0 && (
            <Button
              variant={verificationFilter === "rejected" ? "destructive" : "outline"}
              size="sm"
              onClick={() => setVerificationFilter("rejected")}
            >
              Rejected ({counts.rejected})
            </Button>
          )}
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
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle>Couriers ({filteredRiders.length})</CardTitle>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              <Button variant="outline" size="sm" onClick={() => void fetchRiders()} disabled={loading}>
                <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              <div className="relative w-full sm:w-64">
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

      {/* KYC Review Modal — 3-Zone Responsive Layout (Sticky Header / Scrollable Body / Sticky Footer) */}
      <Dialog
        open={Boolean(selectedRider)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedRider(null);
            setKycFormError("");
            setPreviewDoc(null);
          }
        }}
      >
        <DialogContent className="max-w-4xl p-0 flex flex-col max-h-[90vh] overflow-hidden gap-0">
          {/* Sticky Header */}
          <DialogHeader className="shrink-0 border-b border-gray-200 bg-white px-5 sm:px-6 py-4 pr-12 text-left">
            <DialogTitle className="text-lg sm:text-xl font-semibold text-gray-900">
              Courier KYC &amp; Compliance Review
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-gray-600">
              Inspect signed UK private documents, verify expiry dates, flag items for re-upload, or approve courier access.
            </DialogDescription>
          </DialogHeader>

          {/* Scrollable Content Body */}
          {selectedRider && (
            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 bg-gray-50/70">
              {/* Courier Identity & Compliance Card */}
              <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-4 shadow-2xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-semibold flex items-center justify-center shrink-0 text-sm uppercase">
                      {(selectedRider.user?.name || selectedRider.user?.email || "C").slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-base sm:text-lg font-semibold text-gray-900 truncate">
                        {selectedRider.user?.name || "Unnamed Courier"}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-gray-600 mt-0.5">
                        <span className="inline-flex items-center gap-1 min-w-0 break-all">
                          <Mail className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                          {selectedRider.user?.email || "No email"}
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0">
                          <Phone className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                          {selectedRider.user?.phone || "No phone"}
                        </span>
                        {selectedRider.city && (
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                            {selectedRider.city}
                            {selectedRider.zip ? `, ${selectedRider.zip}` : ""}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {renderVerificationBadge(selectedRider)}
                    {renderExpiryBadge(selectedRider)}
                    <Badge variant={selectedRider.user?.is_active === false ? "destructive" : "outline"}>
                      {selectedRider.user?.is_active === false ? "Suspended" : "Account Active"}
                    </Badge>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-gray-100 text-sm">
                  <div className="rounded-lg bg-gray-50 px-3 py-2">
                    <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wide block">
                      Vehicle
                    </span>
                    <span className="font-semibold text-gray-900 mt-0.5 block truncate">
                      {selectedRider.vehicle_type || "Unassigned"}
                    </span>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-3 py-2">
                    <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wide block">
                      Licence Expiry
                    </span>
                    <span
                      className={`font-semibold mt-0.5 block ${
                        (selectedRider.driver_license_days_left ?? 99) < 0
                          ? "text-red-600"
                          : (selectedRider.driver_license_days_left ?? 99) <= 30
                          ? "text-amber-700"
                          : "text-gray-900"
                      }`}
                    >
                      {formatDate(selectedRider.driver_license_expires_at)}
                      {selectedRider.driver_license_days_left != null
                        ? ` (${selectedRider.driver_license_days_left}d)`
                        : ""}
                    </span>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-3 py-2">
                    <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wide block">
                      Insurance Expiry
                    </span>
                    <span
                      className={`font-semibold mt-0.5 block ${
                        (selectedRider.insurance_days_left ?? 99) < 0
                          ? "text-red-600"
                          : (selectedRider.insurance_days_left ?? 99) <= 30
                          ? "text-amber-700"
                          : "text-gray-900"
                      }`}
                    >
                      {formatDate(selectedRider.insurance_expires_at)}
                      {selectedRider.insurance_days_left != null
                        ? ` (${selectedRider.insurance_days_left}d)`
                        : ""}
                    </span>
                  </div>
                  <div className="rounded-lg bg-gray-50 px-3 py-2">
                    <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wide block">
                      Deliveries / Rating
                    </span>
                    <span className="font-semibold text-gray-900 mt-0.5 block">
                      {selectedRider.total_deliveries ?? 0} • {selectedRider.rating ?? "0.0"}/5
                    </span>
                  </div>
                </div>
              </div>

              {/* KYC Documents Grid */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900">
                      KYC Documents
                    </h3>
                    <p className="text-xs text-gray-500">
                      Click any preview to zoom full-screen. Check any document requiring re-upload.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="bg-white text-gray-700">
                      {uploadedDocCount} / {DOCUMENT_FIELDS.length} Uploaded
                    </Badge>
                    {flaggedDocs.length > 0 && (
                      <Badge variant="secondary" className="bg-orange-100 text-orange-800 border border-orange-200">
                        {flaggedDocs.length} Flagged
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {DOCUMENT_FIELDS.map(({ key, docId, label }) => {
                    const signedUrl = selectedRider[key];
                    const isFlagged = flaggedDocs.includes(docId);
                    const imgFailed = Boolean(failedImages[docId]);

                    return (
                      <div
                        key={key}
                        className={`min-w-0 rounded-xl border p-3.5 transition-all flex flex-col gap-3 ${
                          isFlagged
                            ? "border-orange-400 bg-orange-50/50 ring-1 ring-orange-200"
                            : "border-gray-200 bg-white shadow-2xs"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold text-gray-900 leading-snug">
                            {label}
                          </span>
                          {signedUrl ? (
                            <Badge variant="outline" className="text-green-700 border-green-300 bg-green-50/60 shrink-0 text-[11px]">
                              Uploaded
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-gray-500 bg-gray-50 shrink-0 text-[11px]">
                              Missing
                            </Badge>
                          )}
                        </div>

                        {signedUrl ? (
                          <div className="relative group rounded-lg border border-gray-200 bg-slate-900/5 h-44 overflow-hidden flex items-center justify-center">
                            {!imgFailed ? (
                              <button
                                type="button"
                                onClick={() => setPreviewDoc({ label, url: signedUrl })}
                                className="w-full h-full flex items-center justify-center cursor-zoom-in focus:outline-none"
                                title={`Zoom ${label}`}
                              >
                                <img
                                  src={signedUrl}
                                  alt={label}
                                  className="max-h-full max-w-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                                  onError={() =>
                                    setFailedImages((prev) => ({ ...prev, [docId]: true }))
                                  }
                                />
                                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-gray-900/75 px-2 py-1 text-[11px] font-medium text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                                  <ZoomIn className="w-3 h-3" />
                                  Zoom
                                </span>
                              </button>
                            ) : (
                              <div className="flex flex-col items-center justify-center gap-2 p-4 text-center">
                                <FileText className="w-8 h-8 text-indigo-500" />
                                <p className="text-xs text-gray-600">
                                  Document file (PDF or non-image)
                                </p>
                                <a
                                  href={signedUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center text-xs font-medium text-indigo-600 hover:underline"
                                >
                                  Open signed file
                                  <ExternalLink className="w-3 h-3 ml-1" />
                                </a>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="h-32 rounded-lg border border-dashed border-gray-300 bg-gray-50 flex flex-col items-center justify-center gap-1 text-xs text-gray-400">
                            <FileText className="w-5 h-5 text-gray-300" />
                            <span>Not uploaded yet</span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100">
                          {canWrite ? (
                            <label
                              htmlFor={`doc-${docId}`}
                              className="inline-flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer select-none"
                            >
                              <Checkbox
                                id={`doc-${docId}`}
                                checked={isFlagged}
                                onCheckedChange={() => toggleFlaggedDoc(docId)}
                              />
                              <span className={isFlagged ? "text-orange-800" : ""}>
                                Flag for re-upload
                              </span>
                            </label>
                          ) : (
                            <span />
                          )}

                          {signedUrl && (
                            <div className="flex items-center gap-3">
                              {!imgFailed && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewDoc({ label, url: signedUrl })}
                                  className="inline-flex items-center text-xs font-medium text-gray-700 hover:text-indigo-600 cursor-pointer"
                                >
                                  <ZoomIn className="w-3.5 h-3.5 mr-1" />
                                  Inspect
                                </button>
                              )}
                              <a
                                href={signedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center text-xs font-medium text-indigo-600 hover:underline"
                              >
                                Open file
                                <ExternalLink className="w-3 h-3 ml-1" />
                              </a>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Review Notes Card */}
              {canWrite && (
                <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-2 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="kyc-notes" className="text-sm font-semibold text-gray-900">
                      Review Notes / Rejection or Resubmission Reason
                    </Label>
                    <span className="text-xs text-gray-500">
                      Required for Reject or Resubmit; optional for Approval
                    </span>
                  </div>
                  <Textarea
                    id="kyc-notes"
                    rows={3}
                    placeholder="Specify why documents are rejected or what the courier needs to re-upload (sent directly to the courier)..."
                    value={adminNotes}
                    onChange={(e) => {
                      setAdminNotes(e.target.value);
                      if (kycFormError) setKycFormError("");
                    }}
                    className="bg-white"
                  />
                  {kycFormError && (
                    <p className="text-xs font-medium text-red-600 flex items-center gap-1.5 pt-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {kycFormError}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Sticky Action Footer */}
          {selectedRider && canWrite && (
            <div className="shrink-0 border-t border-gray-200 bg-white px-5 sm:px-6 py-3.5 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <Button
                variant="outline"
                size="sm"
                className="text-red-600 border-red-200 hover:bg-red-50 w-full sm:w-auto"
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

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="border-orange-300 text-orange-800 hover:bg-orange-50"
                  disabled={processingId === selectedRider.id}
                  onClick={() => void handleKycDecision("resubmit_required")}
                >
                  <RotateCcw className="w-4 h-4 mr-1.5" />
                  Request Resubmission ({flaggedDocs.length})
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={processingId === selectedRider.id}
                  onClick={() => void handleKycDecision("reject")}
                >
                  <Ban className="w-4 h-4 mr-1.5" />
                  Reject / Revoke
                </Button>
                <Button
                  size="sm"
                  className="bg-green-600 hover:bg-green-700 text-white"
                  disabled={processingId === selectedRider.id}
                  onClick={() => void handleKycDecision("approve")}
                >
                  {processingId === selectedRider.id ? (
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  ) : (
                    <CheckCircle className="w-4 h-4 mr-1.5" />
                  )}
                  Approve &amp; Verify
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Full-Screen Document Lightbox Preview */}
      <Dialog
        open={Boolean(previewDoc)}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null);
        }}
      >
        <DialogContent className="max-w-5xl p-0 flex flex-col max-h-[92vh] overflow-hidden gap-0">
          <DialogHeader className="shrink-0 border-b border-gray-200 bg-white px-5 py-3.5 pr-12 text-left">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <DialogTitle className="text-base font-semibold text-gray-900">
                  {previewDoc?.label || "Document Preview"}
                </DialogTitle>
                <DialogDescription className="text-xs text-gray-500">
                  Full-resolution signed document inspection
                </DialogDescription>
              </div>
              {previewDoc && (
                <a
                  href={previewDoc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                >
                  Open original in new tab
                  <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
                </a>
              )}
            </div>
          </DialogHeader>
          {previewDoc && (
            <div className="flex-1 min-h-0 overflow-auto bg-slate-950 p-4 flex items-center justify-center">
              <img
                src={previewDoc.url}
                alt={previewDoc.label}
                className="max-w-full max-h-[76vh] object-contain rounded shadow-lg"
              />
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
