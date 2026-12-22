import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { Login } from "../components/Login";
import {
  clearStoredSession,
  setCsrfToken,
  setStepUpToken,
} from "../lib/auth";
import {
  setUnauthorizedHandler,
  updateCommissionRate,
} from "../lib/api";

describe("Admin API Client & Login MFA Component (AD-005, AD-006, AD-011, AD-041)", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearStoredSession();
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("sends credentials: include, X-CSRF-Token, and X-Step-Up-Token on mutations and triggers 401 handler", async () => {
    setCsrfToken("csrf-test-token");
    setStepUpToken("step-up-test-token", 600);

    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: false, message: "Session expired" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    await expect(updateCommissionRate(14, "Test")).rejects.toThrow("Session expired");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe("include");
    const headers = init.headers as Record<string, string>;
    expect(headers["X-CSRF-Token"]).toBe("csrf-test-token");
    expect(headers["X-Step-Up-Token"]).toBe("step-up-test-token");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("transitions Login component into 6-digit Email OTP MFA verification when mfa_required is true", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          message: "MFA required",
          data: {
            mfa_required: true,
            mfa_token: "pending_mfa_jwt",
            masked_email: "a***n@deliveryhub.uk",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const onLogin = vi.fn();
    render(<Login onLogin={onLogin} />);

    fireEvent.change(screen.getByLabelText(/Admin Email/i), {
      target: { value: "admin@deliveryhub.uk" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "StrongAdminPass123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByText(/Admin MFA Verification/i)).toBeInTheDocument();
      expect(screen.getByText(/a\*\*\*n@deliveryhub\.uk/i)).toBeInTheDocument();
    });
    expect(onLogin).not.toHaveBeenCalled();
  });
});
