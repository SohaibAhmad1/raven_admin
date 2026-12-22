import React, { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { Login } from "./components/Login";
import { AdminDashboard } from "./components/AdminDashboard";
import { Toaster } from "./components/ui/sonner";
import {
  clearStoredSession,
  purgeLegacyTokenStorage,
  useIdleTimeout,
} from "./lib/auth";
import { getMe, logoutAdmin, setUnauthorizedHandler } from "./lib/api";
import type { User } from "./lib/models";

const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes (AD-011)

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  const handleLogout = useCallback(async (reason?: string) => {
    await logoutAdmin().catch(() => {});
    clearStoredSession();
    setIsAuthenticated(false);
    setAdminUser(null);
    if (reason) {
      toast.info(reason);
    }
  }, []);

  // Global 401 session expiration handler (AD-005)
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setIsAuthenticated(false);
      setAdminUser(null);
      toast.error("Your admin session expired. Please sign in again.");
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // 15-minute idle auto-logout (AD-011)
  useIdleTimeout(isAuthenticated, IDLE_TIMEOUT_MS, () => {
    void handleLogout("Signed out automatically after 15 minutes of inactivity.");
  });

  // Restore HttpOnly cookie session via /api/auth/me (zero localStorage JWT — AD-006)
  useEffect(() => {
    purgeLegacyTokenStorage();

    const initializeSession = async () => {
      try {
        const user = await getMe();
        if (user.role !== "admin") {
          await logoutAdmin().catch(() => {});
          setIsAuthenticated(false);
          setAdminUser(null);
          return;
        }

        setAdminUser(user);
        setIsAuthenticated(true);
      } catch {
        clearStoredSession();
        setIsAuthenticated(false);
        setAdminUser(null);
      } finally {
        setIsCheckingAuth(false);
      }
    };

    void initializeSession();
  }, []);

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Verifying admin session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <Login
          onLogin={(user) => {
            setAdminUser(user);
            setIsAuthenticated(true);
          }}
        />
        <Toaster richColors />
      </>
    );
  }

  return (
    <>
      <AdminDashboard
        adminUser={adminUser}
        onUserUpdate={(updated) => setAdminUser(updated)}
        onLogout={() => void handleLogout("Signed out of DeliveryHub Admin Console.")}
      />
      <Toaster richColors />
    </>
  );
}
