import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";
import { Badge } from "../ui/badge";
import { Alert, AlertDescription } from "../ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import {
  PoundSterling,
  Save,
  RefreshCw,
  Calculator,
  AlertTriangle,
  CheckCircle2,
  UserCheck,
  History,
} from "lucide-react";
import {
  formatApiError,
  getPricingHistory,
  getPricingList,
  updatePricing,
} from "../../lib/api";
import { hasPermission } from "../../lib/auth";
import type { Pricing, PricingHistoryEntry, User } from "../../lib/models";

type PricingFormState = {
  base_fare: string;
  per_km_rate: string;
  vehicle_multiplier: string;
  surge_active: boolean;
  surge_multiplier: string;
  min_fare: string;
  max_fare: string;
  effective_from: string;
  reason: string;
};

function formatDate(value?: string | null): string {
  if (!value) return "N/A";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "N/A";
  return parsed.toLocaleString("en-GB");
}

function toFormState(pricing: Pricing): PricingFormState {
  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
  return {
    base_fare: String(pricing.base_fare),
    per_km_rate: String(pricing.per_km_rate),
    vehicle_multiplier: String(pricing.vehicle_multiplier),
    surge_active: pricing.surge_active,
    surge_multiplier: String(pricing.surge_multiplier),
    min_fare: String(pricing.min_fare),
    max_fare: pricing.max_fare === null ? "" : String(pricing.max_fare),
    effective_from: nowLocal,
    reason: "",
  };
}

function parseNumber(value: string): number {
  return Number(value);
}

function isValidNumber(value: string): boolean {
  if (value.trim() === "") return false;
  return Number.isFinite(Number(value));
}

export function PricingControl({ adminUser }: { adminUser?: User | null }) {
  const canWrite = hasPermission(adminUser, "pricing:write");

  const [pricingList, setPricingList] = useState<Pricing[]>([]);
  const [selectedPricing, setSelectedPricing] = useState<Pricing | null>(null);
  const [formState, setFormState] = useState<PricingFormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [simulatedDistance, setSimulatedDistance] = useState<number>(5);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyEntries, setHistoryEntries] = useState<PricingHistoryEntry[]>([]);

  useEffect(() => {
    void fetchPricingList();
  }, []);

  const fetchPricingList = async () => {
    try {
      setLoading(true);
      setError("");
      const list = await getPricingList();
      setPricingList(list);

      if (list.length === 0) {
        setSelectedPricing(null);
        setFormState(null);
      } else {
        const current = list.find((p) => p.id === selectedPricing?.id) || list[0];
        setSelectedPricing(current);
        setFormState(toFormState(current));
      }
    } catch (err: unknown) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const openHistoryModal = async (pricing: Pricing) => {
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      const entries = await getPricingHistory(pricing.id);
      setHistoryEntries(entries);
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setHistoryLoading(false);
    }
  };

  const hasChanges = useMemo(() => {
    if (!selectedPricing || !formState) return false;
    return (
      selectedPricing.base_fare !== parseNumber(formState.base_fare) ||
      selectedPricing.per_km_rate !== parseNumber(formState.per_km_rate) ||
      selectedPricing.vehicle_multiplier !== parseNumber(formState.vehicle_multiplier) ||
      selectedPricing.surge_active !== formState.surge_active ||
      selectedPricing.surge_multiplier !== parseNumber(formState.surge_multiplier) ||
      selectedPricing.min_fare !== parseNumber(formState.min_fare) ||
      selectedPricing.max_fare !==
        (formState.max_fare.trim() === "" ? null : parseNumber(formState.max_fare))
    );
  }, [selectedPricing, formState]);

  const validationErrors = useMemo(() => {
    if (!formState) return [];
    const errs: string[] = [];
    if (parseNumber(formState.base_fare) < 0) errs.push("Base fare must be ≥ £0.00");
    if (parseNumber(formState.per_km_rate) < 0) errs.push("Per KM rate must be ≥ £0.00");
    if (parseNumber(formState.vehicle_multiplier) <= 0) errs.push("Vehicle multiplier must be > 0");
    if (parseNumber(formState.surge_multiplier) < 1) errs.push("Surge multiplier must be ≥ 1.0");
    if (parseNumber(formState.min_fare) < 0) errs.push("Minimum fare must be ≥ £0.00");
    if (formState.max_fare.trim() !== "") {
      if (parseNumber(formState.max_fare) < parseNumber(formState.min_fare)) {
        errs.push("Maximum fare cannot be less than minimum fare");
      }
    }
    return errs;
  }, [formState]);

  const previewCalculation = useMemo(() => {
    if (!formState) return null;
    const base = parseNumber(formState.base_fare) || 0;
    const perKm = parseNumber(formState.per_km_rate) || 0;
    const vMult = parseNumber(formState.vehicle_multiplier) || 1;
    const surgeOn = formState.surge_active;
    const sMult = parseNumber(formState.surge_multiplier) || 1;
    const minF = parseNumber(formState.min_fare) || 0;
    const maxF = formState.max_fare.trim() !== "" ? parseNumber(formState.max_fare) : null;

    const dist = Math.max(0, simulatedDistance);
    const distCost = dist * perKm;
    const raw = (base + distCost) * vMult;
    const surged = surgeOn ? raw * sMult : raw;
    const clampedMin = Math.max(surged, minF);
    const final = maxF !== null ? Math.min(clampedMin, maxF) : clampedMin;

    let clampReason: "none" | "min_enforced" | "max_capped" = "none";
    if (surged < minF) clampReason = "min_enforced";
    else if (maxF !== null && surged > maxF) clampReason = "max_capped";

    return {
      baseCost: base,
      distCost: +distCost.toFixed(2),
      surgedTotal: +surged.toFixed(2),
      finalTotal: +final.toFixed(2),
      clampReason,
      minAllowedOffer: +minF.toFixed(2),
    };
  }, [formState, simulatedDistance]);

  const handleSavePricing = async () => {
    if (!selectedPricing || !formState) return;
    if (
      !isValidNumber(formState.base_fare) ||
      !isValidNumber(formState.per_km_rate) ||
      !isValidNumber(formState.vehicle_multiplier) ||
      !isValidNumber(formState.surge_multiplier) ||
      !isValidNumber(formState.min_fare)
    ) {
      toast.error("Please provide valid numeric values for all required fields.");
      return;
    }
    if (validationErrors.length > 0) {
      toast.error(validationErrors[0]);
      return;
    }

    try {
      setSaving(true);
      setError("");

      const parsedMaxFare =
        formState.max_fare.trim() === "" ? null : parseNumber(formState.max_fare);

      const payload: Parameters<typeof updatePricing>[1] = {};
      if (selectedPricing.base_fare !== parseNumber(formState.base_fare))
        payload.base_fare = parseNumber(formState.base_fare);
      if (selectedPricing.per_km_rate !== parseNumber(formState.per_km_rate))
        payload.per_km_rate = parseNumber(formState.per_km_rate);
      if (selectedPricing.vehicle_multiplier !== parseNumber(formState.vehicle_multiplier))
        payload.vehicle_multiplier = parseNumber(formState.vehicle_multiplier);
      if (selectedPricing.surge_active !== formState.surge_active)
        payload.surge_active = formState.surge_active;
      if (selectedPricing.surge_multiplier !== parseNumber(formState.surge_multiplier))
        payload.surge_multiplier = parseNumber(formState.surge_multiplier);
      if (selectedPricing.min_fare !== parseNumber(formState.min_fare))
        payload.min_fare = parseNumber(formState.min_fare);
      if (selectedPricing.max_fare !== parsedMaxFare) payload.max_fare = parsedMaxFare;

      if (formState.effective_from) {
        payload.effective_from = new Date(formState.effective_from).toISOString();
      }
      if (formState.reason.trim()) {
        payload.reason = formState.reason.trim();
      }

      const updated = await updatePricing(selectedPricing.id, payload);
      setSelectedPricing(updated);
      setFormState(toFormState(updated));
      setPricingList((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      toast.success(`Pricing updated and version snapshot recorded for ${updated.vehicle_type || "tier"}.`);
    } catch (err: unknown) {
      toast.error(formatApiError(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-48"></div>
          <div className="h-64 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Pricing Control &amp; Version History</h1>
        <p className="text-sm text-gray-600 mt-1">
          Configure GBP vehicle fares, surge multipliers, effective timestamps, and inspect versioned pricing diffs.
        </p>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle>Vehicle Pricing Tiers</CardTitle>
                <CardDescription>Select a vehicle class to edit or view history</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => void fetchPricingList()}>
                <RefreshCw className="w-4 h-4 mr-2" />
                Refresh
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Base (£)</TableHead>
                  <TableHead>Per KM (£)</TableHead>
                  <TableHead>Surge</TableHead>
                  <TableHead className="text-right">History</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pricingList.length > 0 ? (
                  pricingList.map((entry) => (
                    <TableRow
                      key={entry.id}
                      className={`cursor-pointer ${
                        selectedPricing?.id === entry.id ? "bg-indigo-50" : ""
                      }`}
                      onClick={() => {
                        setSelectedPricing(entry);
                        setFormState(toFormState(entry));
                      }}
                    >
                      <TableCell className="font-medium">{entry.vehicle_type || "Default"}</TableCell>
                      <TableCell>£{entry.base_fare}</TableCell>
                      <TableCell>£{entry.per_km_rate}</TableCell>
                      <TableCell>
                        <Badge variant={entry.surge_active ? "default" : "outline"}>
                          {entry.surge_active ? `×${entry.surge_multiplier}` : "Off"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={(e: React.MouseEvent) => {
                            e.stopPropagation();
                            setSelectedPricing(entry);
                            setFormState(toFormState(entry));
                            void openHistoryModal(entry);
                          }}
                        >
                          <History className="w-4 h-4 mr-1" />
                          Diffs
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-8 text-gray-500">
                      No pricing entries found
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <PoundSterling className="w-5 h-5 text-indigo-600" />
                  Edit Pricing Tier
                </CardTitle>
                <CardDescription className="mt-1">
                  {selectedPricing ? (
                    <span>
                      Updated {formatDate(selectedPricing.updated_at)}
                      {selectedPricing.updater && (
                        <span className="ml-2 inline-flex items-center text-xs text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded font-medium">
                          <UserCheck className="w-3 h-3 mr-1" />
                          {selectedPricing.updater.name || selectedPricing.updater.email}
                        </span>
                      )}
                    </span>
                  ) : (
                    "Select a pricing entry"
                  )}
                </CardDescription>
              </div>
              {selectedPricing && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void openHistoryModal(selectedPricing)}
                >
                  <History className="w-4 h-4 mr-1.5" />
                  Version History
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            {selectedPricing && formState ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label>Vehicle Type</Label>
                    <Input value={selectedPricing.vehicle_type || "Default"} disabled />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="baseFare">Base Fare (£)</Label>
                    <Input
                      id="baseFare"
                      type="number"
                      step="0.01"
                      disabled={!canWrite}
                      value={formState.base_fare}
                      onChange={(e) => setFormState({ ...formState, base_fare: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="perKmRate">Per KM Rate (£)</Label>
                    <Input
                      id="perKmRate"
                      type="number"
                      step="0.01"
                      disabled={!canWrite}
                      value={formState.per_km_rate}
                      onChange={(e) => setFormState({ ...formState, per_km_rate: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="vehicleMultiplier">Vehicle Multiplier</Label>
                    <Input
                      id="vehicleMultiplier"
                      type="number"
                      step="0.01"
                      disabled={!canWrite}
                      value={formState.vehicle_multiplier}
                      onChange={(e) =>
                        setFormState({ ...formState, vehicle_multiplier: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="surgeMultiplier">Surge Multiplier</Label>
                    <Input
                      id="surgeMultiplier"
                      type="number"
                      step="0.01"
                      disabled={!canWrite}
                      value={formState.surge_multiplier}
                      onChange={(e) =>
                        setFormState({ ...formState, surge_multiplier: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="minFare">Min Fare (£)</Label>
                    <Input
                      id="minFare"
                      type="number"
                      step="0.01"
                      disabled={!canWrite}
                      value={formState.min_fare}
                      onChange={(e) => setFormState({ ...formState, min_fare: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="maxFare">Max Fare (£)</Label>
                    <Input
                      id="maxFare"
                      type="number"
                      step="0.01"
                      disabled={!canWrite}
                      value={formState.max_fare}
                      onChange={(e) => setFormState({ ...formState, max_fare: e.target.value })}
                      placeholder="Optional cap"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="effectiveFrom">Effective From (AD-032)</Label>
                    <Input
                      id="effectiveFrom"
                      type="datetime-local"
                      disabled={!canWrite}
                      value={formState.effective_from}
                      onChange={(e) =>
                        setFormState({ ...formState, effective_from: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between p-3.5 bg-gray-50 rounded-lg border">
                  <div>
                    <div className="font-medium text-sm">Enable Surge Multiplier</div>
                    <div className="text-xs text-gray-600">Apply peak demand multiplier to quotes</div>
                  </div>
                  <Switch
                    disabled={!canWrite}
                    checked={formState.surge_active}
                    onCheckedChange={(checked) =>
                      setFormState({ ...formState, surge_active: checked })
                    }
                  />
                </div>

                {canWrite && (
                  <div className="space-y-1.5">
                    <Label htmlFor="pricingReason">Change Reason (Logged to Version History)</Label>
                    <Input
                      id="pricingReason"
                      placeholder="e.g. UK fuel adjustment for van fleet"
                      value={formState.reason}
                      onChange={(e) => setFormState({ ...formState, reason: e.target.value })}
                    />
                  </div>
                )}

                {validationErrors.length > 0 && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 space-y-1">
                    {validationErrors.map((msg, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {msg}
                      </div>
                    ))}
                  </div>
                )}

                {previewCalculation && (
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Calculator className="w-4 h-4 text-indigo-600" />
                        <span className="font-semibold text-sm text-gray-900">
                          Quote Simulator ({simulatedDistance} km)
                        </span>
                      </div>
                      <span className="text-xl font-bold text-indigo-700">
                        £{previewCalculation.finalTotal.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="60"
                      step="0.5"
                      value={simulatedDistance}
                      onChange={(e) => setSimulatedDistance(parseFloat(e.target.value) || 1)}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                    <div className="flex flex-wrap justify-between gap-2 text-xs text-gray-600">
                      <span>Base: £{previewCalculation.baseCost.toFixed(2)}</span>
                      <span>Distance: £{previewCalculation.distCost.toFixed(2)}</span>
                      <span>
                        Range: £{previewCalculation.minAllowedOffer.toFixed(2)} – £
                        {previewCalculation.finalTotal.toFixed(2)}
                      </span>
                    </div>
                    {previewCalculation.clampReason === "min_enforced" && (
                      <div className="text-xs text-amber-700 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Minimum fare floor applied.
                      </div>
                    )}
                    {previewCalculation.clampReason === "max_capped" && (
                      <div className="text-xs text-blue-700 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Maximum fare cap applied.
                      </div>
                    )}
                  </div>
                )}

                {canWrite && (
                  <div className="flex justify-end">
                    <Button
                      onClick={() => void handleSavePricing()}
                      disabled={saving || !hasChanges || validationErrors.length > 0}
                    >
                      <Save className="w-4 h-4 mr-2" />
                      {saving ? "Saving..." : "Publish New Pricing Version"}
                    </Button>
                  </div>
                )}
              </>
            ) : (
              <div className="text-gray-500">Select a vehicle tier to edit.</div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Pricing Version History & Diff Modal (AD-032) */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-w-2xl p-0 flex flex-col max-h-[85vh] overflow-hidden gap-0">
          <DialogHeader className="shrink-0 border-b border-gray-200 bg-white px-5 sm:px-6 py-4 pr-12 text-left">
            <DialogTitle className="flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600 shrink-0" />
              Pricing Version History — {selectedPricing?.vehicle_type || "Tier"}
            </DialogTitle>
            <DialogDescription>
              Immutable snapshots of all pricing changes with before/after diffs and audit reasons.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4">
          {historyLoading ? (
            <p className="py-8 text-center text-sm text-gray-500">Loading history...</p>
          ) : historyEntries.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-500">
              No version changes recorded for this vehicle tier yet. Save a pricing update to create v1.
            </p>
          ) : (
            <div className="space-y-3">
              {historyEntries.map((entry) => (
                <div key={entry.id} className="border rounded-lg p-3.5 bg-gray-50 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <Badge className="bg-indigo-600 text-white">v{entry.version}</Badge>
                      <span className="font-medium text-gray-900">
                        {entry.changer?.name || entry.changer?.email || "Administrator"}
                      </span>
                    </div>
                    <span className="text-gray-500">
                      Effective: {formatDate(entry.effective_from)}
                    </span>
                  </div>
                  {entry.reason && (
                    <div className="text-xs text-gray-700 italic">&ldquo;{entry.reason}&rdquo;</div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    {Object.entries(entry.diff || {}).map(([field, delta]) => (
                      <div
                        key={field}
                        className="bg-white border rounded px-2.5 py-1.5 text-xs flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-gray-600 truncate">{field}</span>
                        <span className="shrink-0">
                          <span className="line-through text-red-600 mr-1.5">
                            {String(delta.before ?? "—")}
                          </span>
                          →{" "}
                          <span className="font-semibold text-green-700 ml-1">
                            {String(delta.after ?? "—")}
                          </span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
