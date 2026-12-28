import React, { Suspense, lazy, useEffect, useState } from "react";
import { Menu, ShieldAlert, Truck } from "lucide-react";
import { Sidebar, ADMIN_MENU_ITEMS } from "./Sidebar";
import { Card, CardContent } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { hasPermission, ADMIN_SUB_ROLE_LABELS, getAdminSubRole } from "../lib/auth";
import type { User } from "../lib/models";

// Route-level code splitting (AD-043)
const OverviewDashboard = lazy(() =>
  import("./dashboard/OverviewDashboard").then((m) => ({ default: m.OverviewDashboard })),
);
const UserManagement = lazy(() =>
  import("./dashboard/UserManagement").then((m) => ({ default: m.UserManagement })),
);
const RiderManagement = lazy(() =>
  import("./dashboard/RiderManagement").then((m) => ({ default: m.RiderManagement })),
);
const DeliveryManagement = lazy(() =>
  import("./dashboard/DeliveryManagement").then((m) => ({ default: m.DeliveryManagement })),
);
const PricingControl = lazy(() =>
  import("./dashboard/PricingControl").then((m) => ({ default: m.PricingControl })),
);
const PaymentsCommissions = lazy(() =>
  import("./dashboard/PaymentsCommissions").then((m) => ({ default: m.PaymentsCommissions })),
);
const ReportsAnalytics = lazy(() =>
  import("./dashboard/ReportsAnalytics").then((m) => ({ default: m.ReportsAnalytics })),
);
const DisputeManagement = lazy(() =>
  import("./dashboard/DisputeManagement").then((m) => ({ default: m.DisputeManagement })),
);
const NotificationCenter = lazy(() =>
  import("./dashboard/NotificationCenter").then((m) => ({ default: m.NotificationCenter })),
);
const SystemConfiguration = lazy(() =>
  import("./dashboard/SystemConfiguration").then((m) => ({ default: m.SystemConfiguration })),
);
const AuditLogViewer = lazy(() =>
  import("./dashboard/AuditLogViewer").then((m) => ({ default: m.AuditLogViewer })),
);

export type AdminView =
  | "overview"
  | "users"
  | "riders"
  | "deliveries"
  | "pricing"
  | "payments"
  | "reports"
  | "disputes"
  | "notifications"
  | "settings"
  | "audit";

const VALID_VIEWS: AdminView[] = [
  "overview",
  "users",
  "riders",
  "deliveries",
  "pricing",
  "payments",
  "reports",
  "disputes",
  "notifications",
  "settings",
  "audit",
];

function resolveViewFromPath(pathname: string): AdminView {
  const segment = pathname.replace(/^\/+|\/+$/g, "").split("/")[0]?.toLowerCase() || "";
  if (VALID_VIEWS.includes(segment as AdminView)) {
    return segment as AdminView;
  }
  return "overview";
}

function getPermissionForView(view: AdminView): string {
  const match = ADMIN_MENU_ITEMS.find((item) => item.id === view);
  return match?.permission || "dashboard:read";
}

function ViewLoadingFallback() {
  return (
    <div className="p-8 flex items-center justify-center min-h-[300px]">
      <div className="text-center">
        <div className="animate-spin rounded-full h-9 w-9 border-b-2 border-indigo-600 mx-auto" />
        <p className="mt-3 text-sm text-gray-500">Loading module...</p>
      </div>
    </div>
  );
}

export function AdminDashboard({
  adminUser,
  onUserUpdate,
  onLogout,
}: {
  adminUser: User | null;
  onUserUpdate?: (user: User) => void;
  onLogout: () => void;
}) {
  const [currentView, setCurrentView] = useState<AdminView>(() =>
    resolveViewFromPath(window.location.pathname),
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeItemLabel =
    ADMIN_MENU_ITEMS.find((item) => item.id === currentView)?.label ?? "Overview";
  const subRoleLabel = ADMIN_SUB_ROLE_LABELS[getAdminSubRole(adminUser)];

  useEffect(() => {
    const handlePopState = () => {
      setCurrentView(resolveViewFromPath(window.location.pathname));
    };
    window.addEventListener("popstate", handlePopState);

    if (window.location.pathname === "/" || window.location.pathname === "") {
      window.history.replaceState({ view: "overview" }, "", "/overview");
    }

    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigateTo = (view: AdminView) => {
    setCurrentView(view);
    const targetPath = `/${view}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ view }, "", targetPath);
    }
  };

  const requiredPerm = getPermissionForView(currentView);
  const isAllowed = hasPermission(adminUser, requiredPerm);

  const renderView = () => {
    if (!isAllowed) {
      const roleLabel = ADMIN_SUB_ROLE_LABELS[getAdminSubRole(adminUser)];
      return (
        <div className="p-8 max-w-2xl mx-auto mt-10">
          <Card>
            <CardContent className="p-8 text-center space-y-4">
              <div className="mx-auto w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center">
                <ShieldAlert className="w-6 h-6 text-amber-700" />
              </div>
              <h2 className="text-xl font-semibold text-gray-900">Access Restricted</h2>
              <p className="text-sm text-gray-600">
                Your current administrator role (<span className="font-medium">{roleLabel}</span>) does not include the{" "}
                <code className="bg-gray-100 px-1.5 py-0.5 rounded text-xs">{requiredPerm}</code> permission required for this section.
              </p>
              <Button onClick={() => navigateTo("overview")}>Return to Overview</Button>
            </CardContent>
          </Card>
        </div>
      );
    }

    switch (currentView) {
      case "overview":
        return <OverviewDashboard />;
      case "users":
        return <UserManagement adminUser={adminUser} />;
      case "riders":
        return <RiderManagement adminUser={adminUser} />;
      case "deliveries":
        return <DeliveryManagement adminUser={adminUser} />;
      case "pricing":
        return <PricingControl adminUser={adminUser} />;
      case "payments":
        return <PaymentsCommissions adminUser={adminUser} />;
      case "reports":
        return <ReportsAnalytics />;
      case "disputes":
        return <DisputeManagement adminUser={adminUser} />;
      case "notifications":
        return <NotificationCenter adminUser={adminUser} />;
      case "settings":
        return <SystemConfiguration adminUser={adminUser} onUserUpdate={onUserUpdate} />;
      case "audit":
        return <AuditLogViewer adminUser={adminUser} />;
      default:
        return <OverviewDashboard />;
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar
        currentView={currentView}
        onViewChange={navigateTo}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        adminUser={adminUser}
        onLogout={onLogout}
      />
      <main
        className={`flex-1 min-w-0 flex flex-col h-screen overflow-y-auto overflow-x-hidden transition-all duration-300 ${
          sidebarCollapsed ? "lg:ml-16" : "lg:ml-64"
        }`}
      >
        {/* Mobile & Tablet Header Bar */}
        <header className="lg:hidden sticky top-0 z-20 flex items-center justify-between gap-3 bg-white border-b border-gray-200 px-4 py-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              variant="ghost"
              size="sm"
              className="px-2 shrink-0"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </Button>
            <div className="bg-indigo-600 p-1.5 rounded-md shrink-0">
              <Truck className="w-4 h-4 text-white" />
            </div>
            <span className="font-semibold text-gray-900 truncate">{activeItemLabel}</span>
          </div>
          <Badge variant="outline" className="text-[11px] bg-indigo-50 text-indigo-700 border-indigo-200 shrink-0">
            {subRoleLabel}
          </Badge>
        </header>

        <div className="flex-1 min-w-0">
          <Suspense fallback={<ViewLoadingFallback />}>{renderView()}</Suspense>
        </div>
      </main>
    </div>
  );
}
