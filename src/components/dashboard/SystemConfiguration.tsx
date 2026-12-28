import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { Badge } from "../ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Alert, AlertDescription } from "../ui/alert";
import { Settings, ShieldCheck, Save, Globe, Clock, Truck, Plus } from "lucide-react";
import {
  changePassword,
  formatApiError,
  getMe,
  getSystemSettings,
  toggleAdminMfa,
  updateSystemSettings,
} from "../../lib/api";
import { ADMIN_SUB_ROLE_LABELS, getAdminSubRole, hasPermission } from "../../lib/auth";
import type { SystemSettings, User } from "../../lib/models";

const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export function SystemConfiguration({
  adminUser: propAdminUser,
  onUserUpdate,
}: {
  adminUser?: User | null;
  onUserUpdate?: (user: User) => void;
}) {
  const [adminUser, setAdminUser] = useState<User | null>(propAdminUser || null);
  const canWriteSettings = hasPermission(adminUser, "settings:write");

  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [settingsReason, setSettingsReason] = useState("");
  const [newAreaName, setNewAreaName] = useState("");
  const [newAreaCode, setNewAreaCode] = useState("");
  const [newAreaPostcodes, setNewAreaPostcodes] = useState("");

  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [togglingMfa, setTogglingMfa] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [error, setError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError("");
        const [me, sys] = await Promise.all([
          getMe(),
          getSystemSettings().catch(() => null),
        ]);
        setAdminUser(me);
        if (onUserUpdate) onUserUpdate(me);
        if (sys) setSettings(sys);
      } catch (err: unknown) {
        setError(formatApiError(err));
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const handleToggleMfa = async (enabled: boolean) => {
    setTogglingMfa(true);
    try {
      const res = await toggleAdminMfa(enabled);
      toast.success(res.message);
      if (adminUser) {
        const updated = { ...adminUser, mfa_enabled: res.mfa_enabled };
        setAdminUser(updated);
        if (onUserUpdate) onUserUpdate(updated);
      }
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setTogglingMfa(false);
    }
  };

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error("All password fields are required.");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("New password and confirm password do not match.");
      return;
    }

    try {
      setSavingPassword(true);
      const message = await changePassword(currentPassword, newPassword);
      toast.success(message);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSaveSettings = async (section?: keyof SystemSettings) => {
    if (!settings) return;
    setSavingSettings(true);
    try {
      const payload = section
        ? { [section]: settings[section], reason: settingsReason.trim() || `Updated ${section}` }
        : { ...settings, reason: settingsReason.trim() || "Updated system configuration" };
      const res = await updateSystemSettings(payload);
      setSettings(res.settings);
      setSettingsReason("");
      toast.success(res.message);
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddServiceArea = () => {
    if (!settings || !newAreaName.trim() || !newAreaCode.trim()) return;
    const postcodes = newAreaPostcodes
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    setSettings({
      ...settings,
      service_areas: [
        ...settings.service_areas,
        {
          code: newAreaCode.trim().toUpperCase(),
          name: newAreaName.trim(),
          active: true,
          postcodes,
        },
      ],
    });
    setNewAreaName("");
    setNewAreaCode("");
    setNewAreaPostcodes("");
  };

  if (loading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-56"></div>
          <div className="h-64 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  const subRole = getAdminSubRole(adminUser);

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">System &amp; Security Configuration</h1>
        <p className="text-sm text-gray-600 mt-1">
          Configure UK service areas, operating hours, vehicle limits, feature flags, and administrator MFA security.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Tabs defaultValue="security" className="space-y-4">
        <TabsList>
          <TabsTrigger value="security">Admin Security &amp; MFA</TabsTrigger>
          {settings && <TabsTrigger value="areas">UK Service Areas</TabsTrigger>}
          {settings && <TabsTrigger value="hours">Operating Hours</TabsTrigger>}
          {settings && <TabsTrigger value="limits">Vehicle Limits &amp; Flags</TabsTrigger>}
        </TabsList>

        {/* Tab 1: Admin Profile, Email OTP MFA & Password */}
        <TabsContent value="security">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings className="w-5 h-5 text-indigo-600" />
                  Administrator Profile &amp; MFA
                </CardTitle>
                <CardDescription>
                  Cookie session authenticated • Automatic 15-minute idle lock enabled
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <Label className="text-xs text-gray-500">Email</Label>
                    <div className="font-medium mt-0.5 break-all">{adminUser?.email || "N/A"}</div>
                  </div>
                  <div>
                    <Label className="text-xs text-gray-500">Name</Label>
                    <div className="font-medium mt-0.5">{adminUser?.name || "N/A"}</div>
                  </div>
                  <div>
                    <Label className="text-xs text-gray-500">RBAC Sub-Role</Label>
                    <div className="mt-0.5">
                      <Badge className="bg-indigo-100 text-indigo-800">
                        {ADMIN_SUB_ROLE_LABELS[subRole]}
                      </Badge>
                    </div>
                  </div>
                  <div>
                    <Label className="text-xs text-gray-500">Session Storage</Label>
                    <div className="font-medium mt-0.5 text-green-700">HttpOnly Cookie + CSRF</div>
                  </div>
                </div>

                <div className="p-4 rounded-lg border bg-indigo-50/40 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-semibold text-gray-900">Email 6-Digit OTP MFA (AD-011)</div>
                    <div className="text-xs text-gray-600 mt-0.5">
                      Require a single-use 6-digit email verification code every time you sign in to the Admin Console.
                    </div>
                  </div>
                  <Switch
                    checked={Boolean(adminUser?.mfa_enabled)}
                    disabled={togglingMfa}
                    onCheckedChange={(checked) => void handleToggleMfa(checked)}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-600" />
                  Rotate Admin Password
                </CardTitle>
                <CardDescription>
                  Changing your password immediately invalidates all prior sessions.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="currentPassword">Current Password</Label>
                  <Input
                    id="currentPassword"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="newPassword">New Password</Label>
                  <Input
                    id="newPassword"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">Confirm New Password</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                <div className="flex justify-end">
                  <Button onClick={() => void handleChangePassword()} disabled={savingPassword}>
                    <Save className="w-4 h-4 mr-2" />
                    {savingPassword ? "Updating..." : "Update Password"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 2: UK Service Areas (AD-025) */}
        {settings && (
          <TabsContent value="areas">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Globe className="w-5 h-5 text-indigo-600" />
                  UK Service Areas &amp; Postcode Prefixes
                </CardTitle>
                <CardDescription>
                  Control which UK metropolitan regions are open for dispatch.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="divide-y border rounded-lg">
                  {settings.service_areas.map((area, idx) => (
                    <div key={area.code} className="p-3.5 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-medium text-sm text-gray-900">
                          {area.name}{" "}
                          <span className="font-mono text-xs text-gray-500">({area.code})</span>
                        </div>
                        <div className="text-xs text-gray-500 mt-0.5">
                          Postcodes: {area.postcodes.join(", ") || "All"}
                        </div>
                      </div>
                      <Switch
                        disabled={!canWriteSettings}
                        checked={area.active}
                        onCheckedChange={(checked) => {
                          const updated = [...settings.service_areas];
                          updated[idx] = { ...area, active: checked };
                          setSettings({ ...settings, service_areas: updated });
                        }}
                      />
                    </div>
                  ))}
                </div>

                {canWriteSettings && (
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2 pt-2">
                    <Input
                      placeholder="Code (e.g. UK-LDS)"
                      value={newAreaCode}
                      onChange={(e) => setNewAreaCode(e.target.value)}
                    />
                    <Input
                      placeholder="Region name (e.g. Leeds)"
                      value={newAreaName}
                      onChange={(e) => setNewAreaName(e.target.value)}
                    />
                    <Input
                      placeholder="Postcodes (e.g. LS, WF)"
                      value={newAreaPostcodes}
                      onChange={(e) => setNewAreaPostcodes(e.target.value)}
                    />
                    <Button variant="outline" onClick={handleAddServiceArea}>
                      <Plus className="w-4 h-4 mr-1.5" />
                      Add Region
                    </Button>
                  </div>
                )}

                {canWriteSettings && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t">
                    <Input
                      className="w-full sm:max-w-md"
                      placeholder="Audit reason for service area change..."
                      value={settingsReason}
                      onChange={(e) => setSettingsReason(e.target.value)}
                    />
                    <Button
                      onClick={() => void handleSaveSettings("service_areas")}
                      disabled={savingSettings}
                    >
                      <Save className="w-4 h-4 mr-2" />
                      {savingSettings ? "Saving..." : "Save Service Areas"}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Tab 3: UK Operating Hours (AD-025) */}
        {settings && (
          <TabsContent value="hours">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-indigo-600" />
                  Operating Hours ({settings.operating_hours.timezone || "Europe/London"})
                </CardTitle>
                <CardDescription>
                  Dispatch windows across UK local time.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="divide-y border rounded-lg">
                  {WEEKDAYS.map((day) => {
                    const slot = settings.operating_hours[day] as
                      | { open: string; close: string; enabled: boolean }
                      | undefined;
                    if (!slot || typeof slot === "string") return null;
                    return (
                      <div key={day} className="p-3 flex flex-wrap items-center justify-between gap-4">
                        <div className="w-28 capitalize font-medium text-sm">{day}</div>
                        <div className="flex items-center gap-2">
                          <Input
                            type="time"
                            className="w-32"
                            disabled={!canWriteSettings || !slot.enabled}
                            value={slot.open}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                operating_hours: {
                                  ...settings.operating_hours,
                                  [day]: { ...slot, open: e.target.value },
                                },
                              })
                            }
                          />
                          <span className="text-xs text-gray-500">to</span>
                          <Input
                            type="time"
                            className="w-32"
                            disabled={!canWriteSettings || !slot.enabled}
                            value={slot.close}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                operating_hours: {
                                  ...settings.operating_hours,
                                  [day]: { ...slot, close: e.target.value },
                                },
                              })
                            }
                          />
                        </div>
                        <Switch
                          disabled={!canWriteSettings}
                          checked={slot.enabled}
                          onCheckedChange={(checked) =>
                            setSettings({
                              ...settings,
                              operating_hours: {
                                ...settings.operating_hours,
                                [day]: { ...slot, enabled: checked },
                              },
                            })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
                {canWriteSettings && (
                  <div className="flex justify-end">
                    <Button
                      onClick={() => void handleSaveSettings("operating_hours")}
                      disabled={savingSettings}
                    >
                      <Save className="w-4 h-4 mr-2" />
                      {savingSettings ? "Saving..." : "Save Operating Hours"}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* Tab 4: Vehicle Limits & Feature Flags (AD-025) */}
        {settings && (
          <TabsContent value="limits">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Truck className="w-5 h-5 text-indigo-600" />
                    Vehicle Weight &amp; Dispatch Limits
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(
                    [
                      ["bicycle_max_weight_kg", "Bicycle Max Weight (kg)"],
                      ["motorcycle_max_weight_kg", "Motorcycle Max Weight (kg)"],
                      ["car_max_weight_kg", "Car Max Weight (kg)"],
                      ["van_max_weight_kg", "Van Max Weight (kg)"],
                      ["truck_max_weight_kg", "Truck / Freight Max Weight (kg)"],
                      ["max_active_orders_per_rider", "Max Active Orders per Courier"],
                      ["offer_expiry_minutes", "Offer Expiry Timeout (minutes)"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between gap-4">
                      <Label className="text-sm">{label}</Label>
                      <Input
                        type="number"
                        className="w-28 text-right"
                        disabled={!canWriteSettings}
                        value={settings.vehicle_limits[key]}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            vehicle_limits: {
                              ...settings.vehicle_limits,
                              [key]: Number(e.target.value) || 0,
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Platform Feature Flags</CardTitle>
                  <CardDescription>
                    Live toggles persisted to Express `platform_settings` with full audit trail.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {(
                    [
                      ["freight_enabled", "Freight & Heavy Cargo Orders"],
                      ["pharmacy_delivery_enabled", "Pharmacy Delivery Workflow"],
                      ["recipient_pays_enabled", "Recipient-Pays Checkout Option"],
                      ["instant_payouts_enabled", "Courier Instant Payouts"],
                      ["auto_surge_enabled", "Automatic Peak Surge Engine"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between py-1">
                      <Label className="text-sm">{label}</Label>
                      <Switch
                        disabled={!canWriteSettings}
                        checked={Boolean(settings.feature_flags[key])}
                        onCheckedChange={(checked) =>
                          setSettings({
                            ...settings,
                            feature_flags: {
                              ...settings.feature_flags,
                              [key]: checked,
                            },
                          })
                        }
                      />
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-2 border-t">
                    <Label className="text-sm">Signature Required Above (£)</Label>
                    <Input
                      type="number"
                      className="w-28 text-right"
                      disabled={!canWriteSettings}
                      value={settings.feature_flags.require_delivery_signature_over_gbp}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          feature_flags: {
                            ...settings.feature_flags,
                            require_delivery_signature_over_gbp: Number(e.target.value) || 0,
                          },
                        })
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            {canWriteSettings && (
              <div className="flex justify-end mt-4">
                <Button onClick={() => void handleSaveSettings()} disabled={savingSettings}>
                  <Save className="w-4 h-4 mr-2" />
                  {savingSettings ? "Saving..." : "Save Limits & Feature Flags"}
                </Button>
              </div>
            )}
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
