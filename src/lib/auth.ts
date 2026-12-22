import { useEffect, useRef } from "react";
import type { AdminSubRole, User } from "./models";

// Legacy keys purged immediately so zero JWTs live in localStorage (AD-006)
export const LEGACY_ADMIN_TOKEN_KEY = "admin_token";
export const LEGACY_ADMIN_USER_KEY = "admin_user";

// Ephemeral in-memory security state (never written to localStorage)
let inMemoryCsrfToken: string | null = null;
let inMemoryStepUpToken: string | null = null;
let inMemoryStepUpExpiresAt = 0;

export const ROLE_PERMISSIONS: Record<AdminSubRole, string[]> = {
  super_admin: ["*"],
  ops_admin: [
    "dashboard:read",
    "deliveries:read",
    "deliveries:write",
    "riders:read",
    "riders:write",
    "users:read",
    "users:write",
    "pricing:read",
    "pricing:write",
    "settings:read",
    "settings:write",
    "notifications:read",
    "notifications:write",
    "analytics:read",
    "audit:read",
    "support:read",
  ],
  support_admin: [
    "dashboard:read",
    "deliveries:read",
    "deliveries:write",
    "riders:read",
    "users:read",
    "users:write",
    "support:read",
    "support:write",
    "notifications:read",
    "notifications:write",
    "audit:read",
  ],
  finance_admin: [
    "dashboard:read",
    "deliveries:read",
    "finance:read",
    "finance:write",
    "pricing:read",
    "pricing:write",
    "analytics:read",
    "audit:read",
    "audit:export",
  ],
};

export const ADMIN_SUB_ROLE_LABELS: Record<AdminSubRole, string> = {
  super_admin: "Super Admin",
  ops_admin: "Operations Admin",
  support_admin: "Support Admin",
  finance_admin: "Finance Admin",
};

export function purgeLegacyTokenStorage(): void {
  try {
    localStorage.removeItem(LEGACY_ADMIN_TOKEN_KEY);
    localStorage.removeItem(LEGACY_ADMIN_USER_KEY);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function getCsrfToken(): string | null {
  if (inMemoryCsrfToken) return inMemoryCsrfToken;
  try {
    const match = document.cookie.match(/(?:^|;\s*)dh_csrf_token=([^;]+)/);
    if (match?.[1]) {
      return decodeURIComponent(match[1]);
    }
  } catch {
    // Cross-origin cookie is unreadable via document.cookie; rely on inMemoryCsrfToken
  }
  return null;
}

export function setCsrfToken(token: string | null | undefined): void {
  inMemoryCsrfToken = token || null;
}

export function setStepUpToken(token: string | null, expiresInSeconds = 600): void {
  inMemoryStepUpToken = token;
  inMemoryStepUpExpiresAt = token ? Date.now() + expiresInSeconds * 1000 : 0;
}

export function getStepUpToken(): string | null {
  if (!inMemoryStepUpToken) return null;
  if (Date.now() >= inMemoryStepUpExpiresAt - 5000) {
    inMemoryStepUpToken = null;
    inMemoryStepUpExpiresAt = 0;
    return null;
  }
  return inMemoryStepUpToken;
}

export function hasValidStepUpToken(): boolean {
  return Boolean(getStepUpToken());
}

export function clearStoredSession(): void {
  inMemoryCsrfToken = null;
  inMemoryStepUpToken = null;
  inMemoryStepUpExpiresAt = 0;
  purgeLegacyTokenStorage();
}

export function getAdminSubRole(user: User | null | undefined): AdminSubRole {
  if (!user || user.role !== "admin") return "ops_admin";
  if (user.admin_sub_role && user.admin_sub_role in ROLE_PERMISSIONS) {
    return user.admin_sub_role;
  }
  return "super_admin";
}

export function hasPermission(user: User | null | undefined, permission: string): boolean {
  if (!user || user.role !== "admin") return false;
  if (Array.isArray(user.permissions)) {
    return user.permissions.includes("*") || user.permissions.includes(permission);
  }
  const subRole = getAdminSubRole(user);
  const perms = ROLE_PERMISSIONS[subRole] || [];
  return perms.includes("*") || perms.includes(permission);
}

/**
 * Automatic idle session lock after inactivity (default 15 minutes — AD-011).
 */
export function useIdleTimeout(
  enabled: boolean,
  timeoutMs: number,
  onTimeout: () => void,
): void {
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  useEffect(() => {
    if (!enabled) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const resetTimer = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        onTimeoutRef.current();
      }, timeoutMs);
    };

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
    ];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [enabled, timeoutMs]);
}
