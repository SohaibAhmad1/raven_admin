import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { Switch } from "../ui/switch";
import { Alert, AlertDescription } from "../ui/alert";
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
  Ban,
  CheckCircle,
  Archive,
  RefreshCw,
  Shield,
  Flag,
  EyeOff,
} from "lucide-react";
import {
  ApiError,
  archiveUser,
  formatApiError,
  getUserById,
  getUsers,
  updateAdminSubRole,
  updateUserRiskFlags,
  updateUserStatus,
} from "../../lib/api";
import {
  ADMIN_SUB_ROLE_LABELS,
  getAdminSubRole,
  hasPermission,
  hasValidStepUpToken,
} from "../../lib/auth";
import type { AdminSubRole, PaginationMeta, User } from "../../lib/models";
import { PaginationBar } from "../shared/PaginationBar";
import { ConfirmActionDialog } from "../shared/ConfirmActionDialog";
import { StepUpModal } from "../shared/StepUpModal";

const RISK_FLAG_PRESETS = [
  "chargeback_risk",
  "high_cancellation",
  "fraud_review",
  "safety_escalation",
  "address_dispute",
  "vip_priority",
];

function formatDate(value?: string): string {
  if (!value) return "N/A";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "N/A";
  return parsed.toLocaleDateString("en-GB");
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

function maskPhone(phone?: string | null): string {
  if (!phone) return "N/A";
  const clean = phone.trim();
  if (clean.length <= 4) return "****";
  return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
}

export function UserManagement({ adminUser }: { adminUser?: User | null }) {
  const canWrite = hasPermission(adminUser, "users:write");
  const isSuperAdmin = getAdminSubRole(adminUser) === "super_admin";

  const [users, setUsers] = useState<User[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [maskPii, setMaskPii] = useState(true);

  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [editRiskFlags, setEditRiskFlags] = useState<string[]>([]);
  const [editRiskNotes, setEditRiskNotes] = useState("");
  const [editSubRole, setEditSubRole] = useState<AdminSubRole>("ops_admin");
  const [savingDetail, setSavingDetail] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<User | null>(null);
  const [pendingStepUpAction, setPendingStepUpAction] = useState<(() => Promise<void>) | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [processingId, setProcessingId] = useState<string | null>(null);

  const fetchUsers = async (page = pagination.page) => {
    try {
      setLoading(true);
      setError("");
      const data = await getUsers({
        page,
        limit: 20,
        role: roleFilter,
        status: statusFilter,
        search: searchQuery,
      });
      setUsers(data.users);
      if (data.pagination) {
        setPagination(data.pagination);
      } else {
        setPagination({ page: 1, limit: 20, total: data.count, totalPages: 1 });
      }
    } catch (err: unknown) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchUsers(1);
    }, 200);
    return () => clearTimeout(timer);
  }, [roleFilter, statusFilter, searchQuery]);

  const viewUserDetails = async (userId: string) => {
    try {
      const user = await getUserById(userId);
      setSelectedUser(user);
      setEditRiskFlags(user.risk_flags || []);
      setEditRiskNotes(user.risk_notes || "");
      setEditSubRole(user.admin_sub_role || "ops_admin");
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    }
  };

  const handleToggleStatus = async (user: User) => {
    try {
      setProcessingId(user.id);
      const updated = await updateUserStatus(
        user.id,
        !user.is_active,
        user.is_active ? "Deactivated by administrator" : "Reactivated by administrator",
      );
      toast.success(
        updated.is_active ? "Account reactivated." : "Account deactivated.",
      );
      await fetchUsers(pagination.page);
      if (selectedUser?.id === user.id) {
        setSelectedUser((prev) => (prev ? { ...prev, is_active: updated.is_active } : null));
      }
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setProcessingId(null);
    }
  };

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

  const handleConfirmArchive = async (reason: string) => {
    if (!archiveTarget) return;
    const target = archiveTarget;
    setArchiveTarget(null);

    await runWithStepUp(async () => {
      setProcessingId(target.id);
      try {
        const res = await archiveUser(target.id, reason);
        toast.success(res.message);
        await fetchUsers(pagination.page);
        if (selectedUser?.id === target.id) {
          setSelectedUser((prev) => (prev ? { ...prev, is_active: false } : null));
        }
      } finally {
        setProcessingId(null);
      }
    });
  };

  const handleSaveRiskFlags = async () => {
    if (!selectedUser) return;
    setSavingDetail(true);
    try {
      const res = await updateUserRiskFlags(selectedUser.id, {
        risk_flags: editRiskFlags,
        risk_notes: editRiskNotes.trim() || null,
        reason: "Updated user risk flags from Admin Console",
      });
      toast.success(res.message);
      setSelectedUser({
        ...selectedUser,
        risk_flags: editRiskFlags,
        risk_notes: editRiskNotes.trim() || null,
      });
      await fetchUsers(pagination.page);
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setSavingDetail(false);
    }
  };

  const handleUpdateSubRole = async () => {
    if (!selectedUser) return;
    const userId = selectedUser.id;
    const newRole = editSubRole;

    await runWithStepUp(async () => {
      setSavingDetail(true);
      try {
        const res = await updateAdminSubRole(
          userId,
          newRole,
          `Assigned ${newRole} sub-role`,
        );
        toast.success(res.message);
        setSelectedUser((prev) =>
          prev ? { ...prev, role: "admin", admin_sub_role: newRole } : null,
        );
        await fetchUsers(pagination.page);
      } finally {
        setSavingDetail(false);
      }
    });
  };

  const toggleFlag = (flag: string) => {
    setEditRiskFlags((prev) =>
      prev.includes(flag) ? prev.filter((f) => f !== flag) : [...prev, flag],
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Users, Risk Flags &amp; Admin Roles</h1>
          <p className="text-sm text-gray-600 mt-1">
            Audit-safe account management with PII masking, risk flags, soft archival only, and granular admin RBAC.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-sm text-gray-700 bg-white border rounded-md px-3 py-1.5">
            <EyeOff className="w-4 h-4 text-gray-500" />
            <Label htmlFor="mask-pii" className="cursor-pointer text-xs">
              Mask PII
            </Label>
            <Switch id="mask-pii" checked={maskPii} onCheckedChange={setMaskPii} />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void fetchUsers(pagination.page)}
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

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Accounts ({pagination.total})</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="w-32">
                  <SelectValue placeholder="Role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="user">Customers</SelectItem>
                  <SelectItem value="rider">Couriers</SelectItem>
                  <SelectItem value="admin">Admins</SelectItem>
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-36">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Archived / Inactive</SelectItem>
                  <SelectItem value="flagged">Risk Flagged</SelectItem>
                </SelectContent>
              </Select>

              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  placeholder="Search name, email, phone..."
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
            <div className="text-center py-8 text-gray-500">Loading accounts...</div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>Phone</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Risk Flags</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Joined</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.length > 0 ? (
                      users.map((user) => (
                        <TableRow key={user.id}>
                          <TableCell className="font-medium">{user.name || "N/A"}</TableCell>
                          <TableCell className="text-sm font-mono">
                            {maskPii ? maskEmail(user.email) : user.email}
                          </TableCell>
                          <TableCell className="text-sm">
                            {maskPii ? maskPhone(user.phone) : user.phone || "N/A"}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <span className="capitalize text-sm font-medium">{user.role}</span>
                              {user.role === "admin" && user.admin_sub_role && (
                                <Badge variant="outline" className="w-fit text-[10px] bg-indigo-50 text-indigo-700">
                                  {ADMIN_SUB_ROLE_LABELS[user.admin_sub_role] || user.admin_sub_role}
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            {(user.risk_flags || []).length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {(user.risk_flags || []).map((f) => (
                                  <Badge key={f} variant="destructive" className="text-[10px]">
                                    {f.replace(/_/g, " ")}
                                  </Badge>
                                ))}
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400">Clear</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant={user.is_active ? "default" : "destructive"}>
                              {user.is_active ? "Active" : "Archived"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-gray-600">
                            {formatDate(user.created_at || user.updated_at)}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => void viewUserDetails(user.id)}
                              >
                                <Eye className="w-3.5 h-3.5 mr-1" />
                                Inspect
                              </Button>
                              {canWrite && user.id !== adminUser?.id && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    title={user.is_active ? "Deactivate" : "Reactivate"}
                                    disabled={processingId === user.id}
                                    onClick={() => void handleToggleStatus(user)}
                                  >
                                    {user.is_active ? (
                                      <Ban className="w-4 h-4 text-amber-600" />
                                    ) : (
                                      <CheckCircle className="w-4 h-4 text-green-600" />
                                    )}
                                  </Button>
                                  {user.is_active && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      title="Soft-Archive Account (Step-Up)"
                                      disabled={processingId === user.id}
                                      onClick={() => setArchiveTarget(user)}
                                    >
                                      <Archive className="w-4 h-4 text-red-600" />
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-8 text-gray-500">
                          No accounts found matching your filter.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <PaginationBar
                pagination={pagination}
                onPageChange={(nextPage) => void fetchUsers(nextPage)}
                itemLabel="accounts"
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* User Detail, Risk Flags & RBAC Role Dialog */}
      <Dialog
        open={Boolean(selectedUser)}
        onOpenChange={(open) => {
          if (!open) setSelectedUser(null);
        }}
      >
        <DialogContent className="max-w-2xl p-0 flex flex-col max-h-[90vh] overflow-hidden gap-0">
          <DialogHeader className="shrink-0 border-b border-gray-200 bg-white px-5 sm:px-6 py-4 pr-12 text-left">
            <DialogTitle>Account Inspection &amp; Compliance</DialogTitle>
            <DialogDescription>
              Full account metadata, risk flags, and administrator sub-role controls. Hard deletion is permanently disabled to protect financial &amp; audit logs.
            </DialogDescription>
          </DialogHeader>
          {selectedUser && (
            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm p-4 rounded-lg bg-gray-50 border">
                <div>
                  <span className="text-xs text-gray-500 block">Name</span>
                  <span className="font-medium">{selectedUser.name || "N/A"}</span>
                </div>
                <div className="min-w-0">
                  <span className="text-xs text-gray-500 block">Email</span>
                  <span className="font-medium font-mono text-xs break-all">{selectedUser.email}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Phone</span>
                  <span className="font-medium">{selectedUser.phone || "N/A"}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Address</span>
                  <span className="font-medium">{selectedUser.address || "N/A"}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Email Verified</span>
                  <span className="font-medium">{selectedUser.email_verified ? "Verified" : "Unverified"}</span>
                </div>
                <div>
                  <span className="text-xs text-gray-500 block">Status</span>
                  <Badge variant={selectedUser.is_active ? "default" : "destructive"}>
                    {selectedUser.is_active ? "Active" : "Archived"}
                  </Badge>
                </div>
              </div>

              {/* Risk Flags Editor (AD-024) */}
              <div className="space-y-3 p-4 rounded-lg border">
                <div className="flex items-center gap-2 font-semibold text-sm text-gray-900">
                  <Flag className="w-4 h-4 text-red-600" />
                  Account Risk Flags &amp; Compliance Notes
                </div>
                <div className="flex flex-wrap gap-2">
                  {RISK_FLAG_PRESETS.map((flag) => {
                    const active = editRiskFlags.includes(flag);
                    return (
                      <Button
                        key={flag}
                        type="button"
                        size="sm"
                        variant={active ? "destructive" : "outline"}
                        disabled={!canWrite}
                        onClick={() => toggleFlag(flag)}
                      >
                        {flag.replace(/_/g, " ")}
                      </Button>
                    );
                  })}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="risk-notes">Compliance / Support Notes</Label>
                  <Textarea
                    id="risk-notes"
                    rows={3}
                    disabled={!canWrite}
                    value={editRiskNotes}
                    onChange={(e) => setEditRiskNotes(e.target.value)}
                    placeholder="Internal compliance context visible only to authorized admins..."
                  />
                </div>
                {canWrite && (
                  <div className="flex justify-end">
                    <Button size="sm" onClick={() => void handleSaveRiskFlags()} disabled={savingDetail}>
                      {savingDetail ? "Saving..." : "Save Risk Flags"}
                    </Button>
                  </div>
                )}
              </div>

              {/* Granular Admin Sub-Role Control (Super Admin only — AD-010) */}
              {isSuperAdmin && selectedUser.id !== adminUser?.id && (
                <div className="space-y-3 p-4 rounded-lg border border-indigo-200 bg-indigo-50/40">
                  <div className="flex items-center gap-2 font-semibold text-sm text-indigo-950">
                    <Shield className="w-4 h-4 text-indigo-600" />
                    Admin RBAC Sub-Role Assignment (Super Admin Only • Step-Up Required)
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <Select
                      value={editSubRole}
                      onValueChange={(v) => setEditSubRole(v as AdminSubRole)}
                    >
                      <SelectTrigger className="w-full sm:w-64 bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="super_admin">Super Admin (Full Access)</SelectItem>
                        <SelectItem value="ops_admin">Operations Admin (Dispatch &amp; KYC)</SelectItem>
                        <SelectItem value="support_admin">Support Admin (Cases &amp; Users)</SelectItem>
                        <SelectItem value="finance_admin">Finance Admin (Ledger &amp; Dual-Control)</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      disabled={savingDetail}
                      onClick={() => void handleUpdateSubRole()}
                    >
                      Assign Admin Sub-Role
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Audited Soft-Archival Confirmation (AD-024) */}
      <ConfirmActionDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => !open && setArchiveTarget(null)}
        title="Archive User Account"
        description={`Archiving ${archiveTarget?.email || "this user"} permanently disables login and forces any courier profile offline while preserving all historical order, payment, and audit records. Step-up password confirmation is required.`}
        confirmLabel="Archive Account"
        destructive
        loading={Boolean(processingId)}
        onConfirm={handleConfirmArchive}
      />

      {/* Step-Up Password Confirmation Modal (AD-011) */}
      <StepUpModal
        open={stepUpOpen}
        onOpenChange={(open) => {
          setStepUpOpen(open);
          if (!open) setPendingStepUpAction(null);
        }}
        actionDescription="authorize this privileged account security change"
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
