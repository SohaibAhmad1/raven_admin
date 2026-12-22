import { describe, it, expect, beforeEach } from "vitest";
import {
  clearStoredSession,
  getAdminSubRole,
  getCsrfToken,
  getStepUpToken,
  hasPermission,
  hasValidStepUpToken,
  LEGACY_ADMIN_TOKEN_KEY,
  purgeLegacyTokenStorage,
  setCsrfToken,
  setStepUpToken,
} from "../lib/auth";
import type { User } from "../lib/models";

function makeAdmin(subRole: User["admin_sub_role"]): User {
  return {
    id: "admin-1",
    email: `${subRole || "super"}@deliveryhub.uk`,
    name: "Admin User",
    phone: null,
    address: null,
    role: "admin",
    admin_sub_role: subRole,
    is_active: true,
    email_verified: true,
  };
}

describe("Admin Auth, CSRF, Step-Up & RBAC Matrix (AD-006, AD-010, AD-011)", () => {
  beforeEach(() => {
    clearStoredSession();
    localStorage.clear();
  });

  it("purges legacy localStorage JWT keys and stores CSRF/Step-Up only in memory", () => {
    localStorage.setItem(LEGACY_ADMIN_TOKEN_KEY, "leaked.jwt.token");
    purgeLegacyTokenStorage();
    expect(localStorage.getItem(LEGACY_ADMIN_TOKEN_KEY)).toBeNull();

    setCsrfToken("csrf_abc123");
    setStepUpToken("step_up_xyz", 600);

    expect(getCsrfToken()).toBe("csrf_abc123");
    expect(getStepUpToken()).toBe("step_up_xyz");
    expect(hasValidStepUpToken()).toBe(true);
    expect(localStorage.length).toBe(0);

    clearStoredSession();
    expect(getCsrfToken()).toBeNull();
    expect(hasValidStepUpToken()).toBe(false);
  });

  it("enforces granular permissions across all 4 admin sub-roles", () => {
    const superAdmin = makeAdmin("super_admin");
    const opsAdmin = makeAdmin("ops_admin");
    const supportAdmin = makeAdmin("support_admin");
    const financeAdmin = makeAdmin("finance_admin");

    expect(getAdminSubRole(superAdmin)).toBe("super_admin");
    expect(hasPermission(superAdmin, "finance:write")).toBe(true);
    expect(hasPermission(superAdmin, "settings:write")).toBe(true);

    expect(hasPermission(opsAdmin, "deliveries:write")).toBe(true);
    expect(hasPermission(opsAdmin, "finance:write")).toBe(false);

    expect(hasPermission(supportAdmin, "support:write")).toBe(true);
    expect(hasPermission(supportAdmin, "pricing:write")).toBe(false);

    expect(hasPermission(financeAdmin, "finance:write")).toBe(true);
    expect(hasPermission(financeAdmin, "audit:export")).toBe(true);
    expect(hasPermission(financeAdmin, "riders:write")).toBe(false);
  });
});
