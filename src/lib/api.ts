import {
  clearStoredSession,
  getCsrfToken,
  getStepUpToken,
  setCsrfToken,
  setStepUpToken,
} from "./auth";
import type {
  AdminAuditLog,
  AdminDashboardStats,
  AdminDelivery,
  AdminSubRole,
  AnalyticsReport,
  CourierFinanceRow,
  DeliveryImpactPreview,
  FinanceApproval,
  FinanceSummary,
  FinanceTransaction,
  NotificationLog,
  NotificationTemplate,
  OrderEventsResponse,
  PaginationMeta,
  Pricing,
  PricingHistoryEntry,
  RiderProfile,
  SupportCase,
  SystemSettings,
  User,
} from "./models";

type ValidationError = {
  field: string;
  message: string;
};

type ApiErrorPayload = {
  success?: boolean;
  code?: string;
  message?: string;
  error?: string;
  errors?: ValidationError[];
};

type RequestConfig = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  auth?: boolean;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  cacheTtlMs?: number;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  errors: ValidationError[];

  constructor(
    message: string,
    status: number,
    errors: ValidationError[] = [],
    code?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const useSameOriginProxy =
  typeof window !== "undefined" &&
  window.location.hostname.endsWith(".vercel.app") &&
  import.meta.env.VITE_DISABLE_SAME_ORIGIN_PROXY !== "true";
const baseUrl = useSameOriginProxy ? "" : configuredBaseUrl;
const DEFAULT_TIMEOUT_MS = 45000;

let unauthorizedHandler: (() => void) | null = null;
const responseCache = new Map<string, { expiresAt: number; data: unknown }>();

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function invalidateApiCache(prefix?: string): void {
  if (!prefix) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.startsWith(prefix)) {
      responseCache.delete(key);
    }
  }
}

function resolveUrl(path: string): string {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }

  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return baseUrl ? `${baseUrl}${normalizedPath}` : normalizedPath;
}

async function request<T>(path: string, config: RequestConfig = {}): Promise<T> {
  const {
    method = "GET",
    auth = true,
    body,
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    cacheTtlMs = 0,
  } = config;

  const cacheKey = `${method}:${path}`;
  if (method === "GET" && cacheTtlMs > 0) {
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data as T;
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (method !== "GET") {
    const csrfToken = getCsrfToken();
    if (csrfToken) {
      headers["X-CSRF-Token"] = csrfToken;
    }
    const stepUpToken = getStepUpToken();
    if (stepUpToken) {
      headers["X-Step-Up-Token"] = stepUpToken;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      throw new ApiError("Request cancelled", 0, [], "ABORTED");
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  let response: Response;
  try {
    response = await fetch(resolveUrl(path), {
      method,
      headers,
      credentials: "include",
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new ApiError("Request timed out or was cancelled. Please retry.", 408, [], "TIMEOUT");
    }
    throw new ApiError("Network error while reaching DeliveryHub server.", 0, [], "NETWORK_ERROR");
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener("abort", onExternalAbort);
    }
  }

  const text = await response.text();
  let json: ApiErrorPayload | T | null = null;

  if (text) {
    try {
      json = JSON.parse(text) as ApiErrorPayload | T;
    } catch {
      json = null;
    }
  }

  if (!response.ok) {
    const payload = (json || {}) as ApiErrorPayload;
    if (response.status === 401 && auth && path !== "/api/auth/me" && unauthorizedHandler) {
      clearStoredSession();
      unauthorizedHandler();
    }
    throw new ApiError(
      payload.message || payload.error || `Request failed with status ${response.status}`,
      response.status,
      payload.errors || [],
      payload.code,
    );
  }

  if (method !== "GET") {
    invalidateApiCache();
  } else if (cacheTtlMs > 0) {
    responseCache.set(cacheKey, { expiresAt: Date.now() + cacheTtlMs, data: json });
  }

  return json as T;
}

// ── Admin Cookie & MFA Auth (AD-006, AD-011) ────────────────────────────────

export type AdminLoginResult =
  | {
      mfa_required: true;
      mfa_token: string;
      masked_email: string;
      expires_in_seconds?: number;
      message: string;
    }
  | {
      mfa_required: false;
      user: User;
      csrf_token: string;
      message: string;
    };

export async function adminLogin(email: string, password: string): Promise<AdminLoginResult> {
  const response = await request<{
    success: true;
    message: string;
    data: {
      mfa_required?: boolean;
      mfa_token?: string;
      masked_email?: string;
      expires_in_seconds?: number;
      csrf_token?: string;
      user?: User;
    };
  }>("/api/auth/admin/login", {
    method: "POST",
    auth: false,
    body: { email, password },
  });

  if (response.data.mfa_required && response.data.mfa_token) {
    return {
      mfa_required: true,
      mfa_token: response.data.mfa_token,
      masked_email: response.data.masked_email || email,
      expires_in_seconds: response.data.expires_in_seconds,
      message: response.message,
    };
  }

  if (response.data.csrf_token) {
    setCsrfToken(response.data.csrf_token);
  }

  return {
    mfa_required: false,
    user: response.data.user as User,
    csrf_token: response.data.csrf_token || "",
    message: response.message,
  };
}

export async function verifyAdminMfa(
  mfaToken: string,
  code: string,
): Promise<{ user: User; csrf_token: string; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { user: User; csrf_token?: string };
  }>("/api/auth/admin/mfa/verify", {
    method: "POST",
    auth: false,
    body: { mfa_token: mfaToken, code },
  });

  if (response.data.csrf_token) {
    setCsrfToken(response.data.csrf_token);
  }

  return {
    user: response.data.user,
    csrf_token: response.data.csrf_token || "",
    message: response.message,
  };
}

export async function logoutAdmin(): Promise<void> {
  try {
    await request<{ success: true }>("/api/auth/logout", { method: "POST", auth: false });
  } finally {
    clearStoredSession();
    invalidateApiCache();
  }
}

export async function verifyAdminStepUp(password: string): Promise<{ expires_in_seconds: number }> {
  const response = await request<{
    success: true;
    message: string;
    data: { step_up_token: string; expires_in_seconds: number };
  }>("/api/auth/admin/step-up", {
    method: "POST",
    body: { password },
  });

  setStepUpToken(response.data.step_up_token, response.data.expires_in_seconds);
  return { expires_in_seconds: response.data.expires_in_seconds };
}

export async function toggleAdminMfa(enabled: boolean): Promise<{ mfa_enabled: boolean; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { mfa_enabled: boolean };
  }>("/api/auth/admin/mfa/toggle", {
    method: "POST",
    body: { enabled },
  });

  return { mfa_enabled: response.data.mfa_enabled, message: response.message };
}

export async function getMe(): Promise<User> {
  const response = await request<{
    success: true;
    data: { user: User; csrf_token?: string };
  }>("/api/auth/me");
  if (response.data.csrf_token) {
    setCsrfToken(response.data.csrf_token);
  }
  return response.data.user;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<string> {
  const response = await request<{ success: true; message: string }>("/api/auth/change-password", {
    method: "PUT",
    body: { currentPassword, newPassword },
  });
  return response.message;
}

// ── Dashboard Stats ──────────────────────────────────────────────────────────

export async function getAdminStats(signal?: AbortSignal): Promise<AdminDashboardStats> {
  const response = await request<{ success: true; data: { stats: AdminDashboardStats } }>(
    "/api/admin/stats",
    { signal, cacheTtlMs: 10000 },
  );
  return response.data.stats;
}

// ── Users & RBAC (AD-024, AD-010) ───────────────────────────────────────────

export async function getUsers(params?: {
  page?: number;
  limit?: number;
  role?: string;
  status?: string;
  search?: string;
}): Promise<{ users: User[]; count: number; pagination?: PaginationMeta }> {
  const sp = new URLSearchParams();
  if (params?.page) sp.set("page", String(params.page));
  if (params?.limit) sp.set("limit", String(params.limit));
  if (params?.role && params.role !== "all") sp.set("role", params.role);
  if (params?.status && params.status !== "all") sp.set("status", params.status);
  if (params?.search?.trim()) sp.set("search", params.search.trim());
  const q = sp.toString() ? `?${sp.toString()}` : "";
  const response = await request<{
    success: true;
    data: { users: User[]; count: number; pagination?: PaginationMeta };
  }>(`/api/admin/users${q}`);
  return response.data;
}

export async function getUserById(id: string): Promise<User> {
  const response = await request<{ success: true; data: { user: User } }>(`/api/admin/users/${id}`);
  return response.data.user;
}

export async function updateUserStatus(
  id: string,
  is_active: boolean,
  reason?: string,
): Promise<Pick<User, "id" | "email" | "name" | "role" | "is_active">> {
  const response = await request<{
    success: true;
    message: string;
    data: { user: Pick<User, "id" | "email" | "name" | "role" | "is_active"> };
  }>(`/api/admin/users/${id}/status`, {
    method: "PUT",
    body: { is_active, ...(reason ? { reason } : {}) },
  });
  return response.data.user;
}

export async function archiveUser(
  id: string,
  reason?: string,
): Promise<{ message: string; deactivated?: boolean; archived?: boolean }> {
  const response = await request<{
    success: true;
    message: string;
    data?: { deactivated?: boolean; archived?: boolean };
  }>(`/api/admin/users/${id}`, {
    method: "DELETE",
    body: reason ? { reason } : undefined,
  });
  return {
    message: response.message,
    deactivated: response.data?.deactivated,
    archived: response.data?.archived,
  };
}

export async function updateUserRiskFlags(
  id: string,
  payload: { risk_flags: string[]; risk_notes?: string | null; reason?: string },
): Promise<{ user: Partial<User>; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { user: Partial<User> };
  }>(`/api/admin/users/${id}/risk-flags`, {
    method: "PUT",
    body: payload,
  });
  return { user: response.data.user, message: response.message };
}

export async function updateAdminSubRole(
  id: string,
  admin_sub_role: AdminSubRole,
  reason?: string,
): Promise<{ user: Partial<User>; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { user: Partial<User> };
  }>(`/api/admin/users/${id}/role`, {
    method: "PUT",
    body: { admin_sub_role, ...(reason ? { reason } : {}) },
  });
  return { user: response.data.user, message: response.message };
}

// ── Riders KYC & Compliance (AD-023) ────────────────────────────────────────

export async function getRiders(params?: {
  status?: "verified" | "pending" | "rejected" | "resubmit_required" | "expiring" | "all";
  search?: string;
}): Promise<{ riders: RiderProfile[]; count: number }> {
  const sp = new URLSearchParams();
  if (params?.status && params.status !== "all") sp.set("status", params.status);
  if (params?.search?.trim()) sp.set("search", params.search.trim());
  const query = sp.toString() ? `?${sp.toString()}` : "";
  const response = await request<{ success: true; data: { riders: RiderProfile[]; count: number } }>(
    `/api/admin/riders${query}`,
  );
  return response.data;
}

export async function getRiderById(id: string): Promise<RiderProfile> {
  const response = await request<{ success: true; data: { rider: RiderProfile } }>(
    `/api/admin/riders/${id}`,
  );
  return response.data.rider;
}

export async function reviewRiderKyc(
  id: string,
  payload: {
    action: "approve" | "reject" | "resubmit_required";
    notes?: string;
    rejection_reason?: string;
    rejected_documents?: string[];
  },
): Promise<{ rider: RiderProfile; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { rider: RiderProfile };
  }>(`/api/admin/riders/${id}/verify`, {
    method: "PUT",
    body: payload,
  });
  return { rider: response.data.rider, message: response.message };
}

export async function suspendRider(
  id: string,
  suspend: boolean,
  reason: string,
): Promise<{ message: string }> {
  const response = await request<{ success: true; message: string }>(`/api/admin/riders/${id}/suspend`, {
    method: "PUT",
    body: { suspend, reason },
  });
  return { message: response.message };
}

// ── Deliveries & Interventions (AD-020, AD-021, AD-022) ─────────────────────

export async function getDeliveries(params?: {
  status?: string;
  type?: string;
  search?: string;
  stale_only?: boolean;
  page?: number;
  limit?: number;
}): Promise<{
  deliveries: AdminDelivery[];
  count: number;
  stale_count?: number;
  pagination?: PaginationMeta;
}> {
  const sp = new URLSearchParams();
  if (params?.status && params.status !== "all") sp.set("status", params.status);
  if (params?.type && params.type !== "all") sp.set("type", params.type);
  if (params?.search?.trim()) sp.set("search", params.search.trim());
  if (params?.stale_only) sp.set("stale_only", "true");
  if (params?.page) sp.set("page", String(params.page));
  if (params?.limit) sp.set("limit", String(params.limit));
  const query = sp.toString() ? `?${sp.toString()}` : "";
  const response = await request<{
    success: true;
    data: {
      deliveries: AdminDelivery[];
      count: number;
      stale_count?: number;
      pagination?: PaginationMeta;
    };
  }>(`/api/admin/deliveries${query}`);
  return response.data;
}

export async function getDeliveryById(
  id: string,
  orderType?: "courier" | "freight",
): Promise<AdminDelivery> {
  const query = orderType ? `?type=${encodeURIComponent(orderType)}` : "";
  const response = await request<{ success: true; data: { delivery: AdminDelivery } }>(
    `/api/admin/deliveries/${id}${query}`,
  );
  return response.data.delivery;
}

export async function getDeliveryImpactPreview(
  id: string,
  action: "cancel" | "reassign" | "return",
  orderType?: "courier" | "freight",
): Promise<DeliveryImpactPreview> {
  const sp = new URLSearchParams({ action });
  if (orderType) sp.set("type", orderType);
  const response = await request<{ success: true; data: { impact: DeliveryImpactPreview } }>(
    `/api/admin/deliveries/${id}/impact-preview?${sp.toString()}`,
  );
  return response.data.impact;
}

export async function cancelAdminDelivery(
  id: string,
  orderType: "courier" | "freight",
  reason: string,
  expectedVersion?: number,
): Promise<{ delivery: AdminDelivery; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { delivery: AdminDelivery };
  }>(`/api/admin/deliveries/${id}/cancel`, {
    method: "PUT",
    body: {
      order_type: orderType,
      reason: reason.trim(),
      ...(expectedVersion ? { expected_version: expectedVersion } : {}),
    },
  });
  return { delivery: response.data.delivery, message: response.message };
}

export async function reassignAdminDelivery(
  id: string,
  orderType: "courier" | "freight",
  riderId: string,
  reason: string,
  expectedVersion?: number,
): Promise<{ delivery: AdminDelivery; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { delivery: AdminDelivery };
  }>(`/api/admin/deliveries/${id}/reassign`, {
    method: "PUT",
    body: {
      rider_id: riderId,
      order_type: orderType,
      reason: reason.trim(),
      ...(expectedVersion ? { expected_version: expectedVersion } : {}),
    },
  });
  return { delivery: response.data.delivery, message: response.message };
}

export async function returnAdminDelivery(
  id: string,
  orderType: "courier" | "freight",
  reason: string,
  expectedVersion?: number,
): Promise<{ delivery: AdminDelivery; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { delivery: AdminDelivery };
  }>(`/api/admin/deliveries/${id}/return`, {
    method: "PUT",
    body: {
      order_type: orderType,
      reason: reason.trim(),
      ...(expectedVersion ? { expected_version: expectedVersion } : {}),
    },
  });
  return { delivery: response.data.delivery, message: response.message };
}

// ── Audit Logs & Order Events (AD-034) ──────────────────────────────────────

export async function getOrderEvents(params?: {
  page?: number;
  limit?: number;
  order_id?: string;
  order_type?: string;
  actor_role?: string;
  to_status?: string;
}): Promise<OrderEventsResponse> {
  const sp = new URLSearchParams();
  if (params?.page) sp.set("page", String(params.page));
  if (params?.limit) sp.set("limit", String(params.limit));
  if (params?.order_id) sp.set("order_id", params.order_id);
  if (params?.order_type && params.order_type !== "all") sp.set("order_type", params.order_type);
  if (params?.actor_role && params.actor_role !== "all") sp.set("actor_role", params.actor_role);
  if (params?.to_status && params.to_status !== "all") sp.set("to_status", params.to_status);
  const query = sp.toString() ? `?${sp.toString()}` : "";
  const response = await request<{ success: true; data: OrderEventsResponse }>(
    `/api/admin/events${query}`,
  );
  return response.data;
}

export async function getAdminAuditLogs(params?: {
  page?: number;
  limit?: number;
  action?: string;
  resource_type?: string;
  severity?: string;
  search?: string;
}): Promise<{ logs: AdminAuditLog[]; pagination: PaginationMeta }> {
  const sp = new URLSearchParams();
  if (params?.page) sp.set("page", String(params.page));
  if (params?.limit) sp.set("limit", String(params.limit));
  if (params?.action && params.action !== "all") sp.set("action", params.action);
  if (params?.resource_type && params.resource_type !== "all") sp.set("resource_type", params.resource_type);
  if (params?.severity && params.severity !== "all") sp.set("severity", params.severity);
  if (params?.search?.trim()) sp.set("search", params.search.trim());
  const query = sp.toString() ? `?${sp.toString()}` : "";
  const response = await request<{
    success: true;
    data: { logs: AdminAuditLog[]; pagination: PaginationMeta };
  }>(`/api/admin/audit-logs${query}`);
  return response.data;
}

export async function exportAdminAuditLogsCsv(params?: {
  action?: string;
  resource_type?: string;
  severity?: string;
  search?: string;
}): Promise<{ blob: Blob; filename: string }> {
  const sp = new URLSearchParams();
  if (params?.action && params.action !== "all") sp.set("action", params.action);
  if (params?.resource_type && params.resource_type !== "all") sp.set("resource_type", params.resource_type);
  if (params?.severity && params.severity !== "all") sp.set("severity", params.severity);
  if (params?.search?.trim()) sp.set("search", params.search.trim());
  const query = sp.toString() ? `?${sp.toString()}` : "";

  const res = await fetch(resolveUrl(`/api/admin/audit-logs/export${query}`), {
    method: "GET",
    credentials: "include",
    headers: { Accept: "text/csv" },
  });

  if (!res.ok) {
    let errMsg = `Export failed (${res.status})`;
    try {
      const json = (await res.json()) as ApiErrorPayload;
      if (json.message) errMsg = json.message;
    } catch {
      // ignore non-JSON
    }
    throw new ApiError(errMsg, res.status);
  }

  const disposition = res.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || `deliveryhub-audit-${Date.now()}.csv`;
  const blob = await res.blob();
  return { blob, filename };
}

// ── Pricing Control & History (AD-032) ──────────────────────────────────────

export async function getPricingList(): Promise<Pricing[]> {
  const response = await request<{ success: true; data: { pricing: Pricing[] } }>(
    "/api/admin/pricing",
  );
  return response.data.pricing;
}

export async function getPricingHistory(id: string): Promise<PricingHistoryEntry[]> {
  const response = await request<{ success: true; data: { history: PricingHistoryEntry[] } }>(
    `/api/admin/pricing/${id}/history`,
  );
  return response.data.history;
}

export async function updatePricing(
  id: string,
  payload: Partial<
    Pick<
      Pricing,
      | "base_fare"
      | "per_km_rate"
      | "vehicle_multiplier"
      | "surge_active"
      | "surge_multiplier"
      | "min_fare"
      | "max_fare"
    >
  > & { effective_from?: string; reason?: string },
): Promise<Pricing> {
  const response = await request<{ success: true; message: string; data: { pricing: Pricing } }>(
    `/api/admin/pricing/${id}`,
    { method: "PUT", body: payload },
  );
  return response.data.pricing;
}

// ── Finance, Payouts, Disputes & Dual Approvals (AD-030, AD-031, BE-035) ────

export async function getFinanceSummary(): Promise<FinanceSummary> {
  const response = await request<{ success: true; data: { summary: FinanceSummary } }>(
    "/api/admin/finance/summary",
  );
  return response.data.summary;
}

export async function getFinanceTransactions(params?: {
  page?: number;
  limit?: number;
  entry_type?: string;
  status?: string;
  order_id?: string;
}): Promise<{ entries: FinanceTransaction[]; pagination: PaginationMeta }> {
  const sp = new URLSearchParams();
  if (params?.page) sp.set("page", String(params.page));
  if (params?.limit) sp.set("limit", String(params.limit));
  if (params?.entry_type && params.entry_type !== "all") sp.set("entry_type", params.entry_type);
  if (params?.status && params.status !== "all") sp.set("status", params.status);
  if (params?.order_id) sp.set("order_id", params.order_id);
  const query = sp.toString() ? `?${sp.toString()}` : "";
  const response = await request<{
    success: true;
    data: { entries: FinanceTransaction[]; pagination: PaginationMeta };
  }>(`/api/admin/finance/transactions${query}`);
  return response.data;
}

export async function getCourierFinanceOverview(): Promise<CourierFinanceRow[]> {
  const response = await request<{ success: true; data: { couriers: CourierFinanceRow[] } }>(
    "/api/admin/finance/couriers",
  );
  return response.data.couriers;
}

export async function getFinanceDisputes(): Promise<{
  chargebacks: FinanceTransaction[];
  refund_cases: SupportCase[];
}> {
  const response = await request<{
    success: true;
    data: { chargebacks: FinanceTransaction[]; refund_cases: SupportCase[] };
  }>("/api/admin/finance/disputes");
  return response.data;
}

export async function processAdminRefund(payload: {
  order_id: string;
  order_type?: string;
  amount_gbp?: number;
  reason: string;
}): Promise<{
  pending_approval?: boolean;
  approval?: FinanceApproval;
  refund_id?: string;
  amount_gbp?: number;
  status?: string;
  message: string;
}> {
  const response = await request<{
    success: true;
    message: string;
    data: {
      pending_approval?: boolean;
      approval?: FinanceApproval;
      refund_id?: string;
      amount_gbp?: number;
      status?: string;
    };
  }>("/api/admin/finance/refund", {
    method: "POST",
    body: payload,
  });
  return { ...response.data, message: response.message };
}

export async function updateCommissionRate(
  commissionRate: number,
  reason?: string,
): Promise<{
  pending_approval?: boolean;
  approval?: FinanceApproval;
  commission_rate_percent?: number;
  message: string;
}> {
  const response = await request<{
    success: true;
    message: string;
    data: {
      pending_approval?: boolean;
      approval?: FinanceApproval;
      commission_rate_percent?: number;
    };
  }>("/api/admin/finance/commission-rate", {
    method: "PUT",
    body: { commission_rate: commissionRate, ...(reason ? { reason } : {}) },
  });
  return { ...response.data, message: response.message };
}

export async function getFinanceApprovals(status?: string): Promise<FinanceApproval[]> {
  const query = status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
  const response = await request<{ success: true; data: { approvals: FinanceApproval[] } }>(
    `/api/admin/finance/approvals${query}`,
  );
  return response.data.approvals;
}

export async function approveFinanceApproval(id: string, notes?: string): Promise<string> {
  const response = await request<{ success: true; message: string }>(
    `/api/admin/finance/approvals/${id}/approve`,
    { method: "POST", body: { ...(notes ? { notes } : {}) } },
  );
  return response.message;
}

export async function rejectFinanceApproval(id: string, notes: string): Promise<string> {
  const response = await request<{ success: true; message: string }>(
    `/api/admin/finance/approvals/${id}/reject`,
    { method: "POST", body: { notes } },
  );
  return response.message;
}

// ── Support & Safety Cases (AD-033) ─────────────────────────────────────────

export async function getSupportCases(params?: {
  page?: number;
  limit?: number;
  status?: string;
  severity?: string;
  category?: string;
  search?: string;
}): Promise<{ cases: SupportCase[]; pagination: PaginationMeta }> {
  const sp = new URLSearchParams();
  if (params?.page) sp.set("page", String(params.page));
  if (params?.limit) sp.set("limit", String(params.limit));
  if (params?.status && params.status !== "all") sp.set("status", params.status);
  if (params?.severity && params.severity !== "all") sp.set("severity", params.severity);
  if (params?.category && params.category !== "all") sp.set("category", params.category);
  if (params?.search?.trim()) sp.set("search", params.search.trim());
  const query = sp.toString() ? `?${sp.toString()}` : "";
  const response = await request<{
    success: true;
    data: { cases: SupportCase[]; pagination: PaginationMeta };
  }>(`/api/admin/support/cases${query}`);
  return response.data;
}

export async function updateSupportCase(
  id: string,
  payload: {
    status?: "open" | "in_progress" | "resolved" | "closed";
    severity?: "low" | "normal" | "high" | "critical";
    assigned_to?: string | null;
    resolution_notes?: string | null;
  },
): Promise<{ support_case: SupportCase; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { support_case: SupportCase };
  }>(`/api/admin/support/cases/${id}`, {
    method: "PUT",
    body: payload,
  });
  return { support_case: response.data.support_case, message: response.message };
}

// ── System Settings (AD-025) ────────────────────────────────────────────────

export async function getSystemSettings(): Promise<SystemSettings> {
  const response = await request<{ success: true; data: { settings: SystemSettings } }>(
    "/api/admin/settings",
  );
  return response.data.settings;
}

export async function updateSystemSettings(
  payload: Partial<SystemSettings> & { reason?: string },
): Promise<{ settings: SystemSettings; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { settings: SystemSettings };
  }>("/api/admin/settings", {
    method: "PUT",
    body: payload,
  });
  return { settings: response.data.settings, message: response.message };
}

// ── Notifications Center (AD-035) ───────────────────────────────────────────

export async function getNotificationTemplates(): Promise<NotificationTemplate[]> {
  const response = await request<{ success: true; data: { templates: NotificationTemplate[] } }>(
    "/api/admin/notifications/templates",
  );
  return response.data.templates;
}

export async function updateNotificationTemplate(
  key: string,
  payload: Pick<NotificationTemplate, "name" | "channel" | "title_template" | "body_template" | "is_active">,
): Promise<{ template: NotificationTemplate; message: string }> {
  const response = await request<{
    success: true;
    message: string;
    data: { template: NotificationTemplate };
  }>(`/api/admin/notifications/templates/${encodeURIComponent(key)}`, {
    method: "PUT",
    body: payload,
  });
  return { template: response.data.template, message: response.message };
}

export async function getNotificationLogs(params?: {
  page?: number;
  limit?: number;
  status?: string;
  channel?: string;
}): Promise<{ logs: NotificationLog[]; pagination: PaginationMeta }> {
  const sp = new URLSearchParams();
  if (params?.page) sp.set("page", String(params.page));
  if (params?.limit) sp.set("limit", String(params.limit));
  if (params?.status && params.status !== "all") sp.set("status", params.status);
  if (params?.channel && params.channel !== "all") sp.set("channel", params.channel);
  const query = sp.toString() ? `?${sp.toString()}` : "";
  const response = await request<{
    success: true;
    data: { logs: NotificationLog[]; pagination: PaginationMeta };
  }>(`/api/admin/notifications/logs${query}`);
  return response.data;
}

export async function retryNotificationLog(id: string): Promise<string> {
  const response = await request<{ success: true; message: string }>(
    `/api/admin/notifications/logs/${id}/retry`,
    { method: "POST" },
  );
  return response.message;
}

// ── Server-Side Analytics (AD-036) ──────────────────────────────────────────

export async function getAnalyticsReport(range: "7d" | "30d" | "90d" = "30d"): Promise<AnalyticsReport> {
  const response = await request<{ success: true; data: AnalyticsReport }>(
    `/api/admin/analytics?range=${range}`,
    { cacheTtlMs: 15000 },
  );
  return response.data;
}

export function formatApiError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.errors.length > 0) {
      return error.errors.map((e) => `${e.field}: ${e.message}`).join(", ");
    }
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}
