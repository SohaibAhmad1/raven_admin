import React, { useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Alert, AlertDescription } from "./ui/alert";
import { KeyRound, ShieldCheck, Truck } from "lucide-react";
import { adminLogin, formatApiError, verifyAdminMfa } from "../lib/api";
import type { User } from "../lib/models";

export function Login({ onLogin }: { onLogin: (user: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaStep, setMfaStep] = useState<{
    mfaToken: string;
    maskedEmail: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const result = await adminLogin(email, password);

      if (result.mfa_required) {
        setMfaStep({
          mfaToken: result.mfa_token,
          maskedEmail: result.masked_email,
        });
        setMfaCode("");
        return;
      }

      if (result.user.role !== "admin") {
        throw new Error("Only admin accounts can access this panel.");
      }

      onLogin(result.user);
    } catch (err: unknown) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaStep) return;
    setLoading(true);
    setError("");

    try {
      const result = await verifyAdminMfa(mfaStep.mfaToken, mfaCode.trim());
      if (result.user.role !== "admin") {
        throw new Error("Only admin accounts can access this panel.");
      }
      onLogin(result.user);
    } catch (err: unknown) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-indigo-100 p-4">
      <Card className="w-full max-w-md shadow-lg">
        <CardHeader className="space-y-1">
          <div className="flex items-center justify-center mb-4">
            <div className="bg-indigo-600 p-3 rounded-full">
              {mfaStep ? (
                <ShieldCheck className="w-8 h-8 text-white" />
              ) : (
                <Truck className="w-8 h-8 text-white" />
              )}
            </div>
          </div>
          <CardTitle className="text-center">
            {mfaStep ? "Admin MFA Verification" : "DeliveryHub Admin Console"}
          </CardTitle>
          <CardDescription className="text-center">
            {mfaStep
              ? `Enter the 6-digit security code sent to ${mfaStep.maskedEmail}`
              : "Sign in with your administrator credentials (HttpOnly cookie session)"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {mfaStep ? (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="mfa-code" className="flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4 text-indigo-600" />
                  6-Digit Verification Code
                </Label>
                <Input
                  id="mfa-code"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  placeholder="123456"
                  className="text-center text-xl tracking-[0.4em] font-mono"
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  autoFocus
                  required
                />
              </div>

              <Button type="submit" className="w-full" disabled={loading || mfaCode.length !== 6}>
                {loading ? "Verifying code..." : "Verify & Sign In"}
              </Button>

              <Button
                type="button"
                variant="ghost"
                className="w-full"
                disabled={loading}
                onClick={() => {
                  setMfaStep(null);
                  setMfaCode("");
                  setError("");
                }}
              >
                Back to Password Sign-In
              </Button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">Admin Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="admin@deliveryhub.app"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>

              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? "Signing in..." : "Sign In"}
              </Button>

              <p className="text-xs text-center text-gray-500">
                Protected by HttpOnly cookies, CSRF tokens, RBAC &amp; 15-min idle lock.
              </p>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
