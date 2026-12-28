import React from "react";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import type { AdminView } from "./AdminDashboard";
import type { User } from "../lib/models";
import { ADMIN_SUB_ROLE_LABELS, getAdminSubRole, hasPermission } from "../lib/auth";
import {
  LayoutDashboard,
  Users,
  Bike,
  Package,
  PoundSterling,
  CreditCard,
  BarChart3,
  AlertCircle,
  Bell,
  ShieldAlert,
  Settings,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Truck,
  X,
} from "lucide-react";

interface SidebarProps {
  currentView: AdminView;
  onViewChange: (view: AdminView) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  adminUser: User | null;
  onLogout: () => void;
}

export const ADMIN_MENU_ITEMS: Array<{
  id: AdminView;
  label: string;
  permission: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview", permission: "dashboard:read", icon: LayoutDashboard },
  { id: "deliveries", label: "Deliveries", permission: "deliveries:read", icon: Package },
  { id: "riders", label: "Riders KYC", permission: "riders:read", icon: Bike },
  { id: "users", label: "Users & Roles", permission: "users:read", icon: Users },
  { id: "pricing", label: "Pricing", permission: "pricing:read", icon: PoundSterling },
  { id: "payments", label: "Finance & Payouts", permission: "finance:read", icon: CreditCard },
  { id: "disputes", label: "Support & Safety", permission: "support:read", icon: AlertCircle },
  { id: "notifications", label: "Notifications", permission: "notifications:read", icon: Bell },
  { id: "reports", label: "Analytics", permission: "analytics:read", icon: BarChart3 },
  { id: "audit", label: "Audit Logs", permission: "audit:read", icon: ShieldAlert },
  { id: "settings", label: "Settings", permission: "settings:read", icon: Settings },
];

export function Sidebar({
  currentView,
  onViewChange,
  collapsed,
  onToggleCollapse,
  mobileOpen = false,
  onCloseMobile,
  adminUser,
  onLogout,
}: SidebarProps) {
  const subRole = getAdminSubRole(adminUser);
  const visibleItems = ADMIN_MENU_ITEMS.filter((item) => hasPermission(adminUser, item.permission));

  // On mobile/tablet drawer, always render full labels even if desktop is collapsed
  const isCompact = collapsed && !mobileOpen;

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-[1px] z-30 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed left-0 top-0 h-screen bg-white border-r border-gray-200 transition-all duration-300 z-40 lg:z-20 ${
          mobileOpen ? "translate-x-0 w-64 shadow-xl" : "-translate-x-full lg:translate-x-0"
        } ${collapsed ? "lg:w-16" : "lg:w-64"}`}
      >
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="p-4 border-b border-gray-200">
            <div className="flex items-center justify-between gap-2">
              {!isCompact && (
                <div className="flex items-center gap-2 min-w-0">
                  <div className="bg-indigo-600 p-2 rounded-lg shrink-0">
                    <Truck className="w-5 h-5 text-white" />
                  </div>
                  <span className="font-semibold text-gray-900 truncate">DeliveryHub</span>
                </div>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={onToggleCollapse}
                className={`hidden lg:inline-flex ${isCompact ? "w-full" : ""}`}
                aria-label="Toggle sidebar"
              >
                {isCompact ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              </Button>
              {onCloseMobile && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onCloseMobile}
                  className="lg:hidden"
                  aria-label="Close navigation menu"
                >
                  <X className="w-4 h-4" />
                </Button>
              )}
            </div>
          </div>

          {/* Navigation (RBAC-filtered) */}
          <nav className="flex-1 overflow-y-auto p-2">
            <div className="space-y-1">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const isActive = currentView === item.id;

                return (
                  <Button
                    key={item.id}
                    variant={isActive ? "secondary" : "ghost"}
                    className={`w-full justify-start ${isCompact ? "px-2" : "px-3"} ${
                      isActive ? "bg-indigo-50 text-indigo-700 font-medium" : "text-gray-700"
                    }`}
                    onClick={() => {
                      onViewChange(item.id);
                      onCloseMobile?.();
                    }}
                    title={isCompact ? item.label : ""}
                  >
                    <Icon className={`w-5 h-5 shrink-0 ${isCompact ? "" : "mr-3"}`} />
                    {!isCompact && <span className="truncate">{item.label}</span>}
                  </Button>
                );
              })}
            </div>
          </nav>

          {/* Footer */}
          <div className="p-2 border-t border-gray-200">
            {!isCompact && adminUser && (
              <div className="px-3 py-2 mb-2 text-sm space-y-1">
                <div className="font-medium text-gray-900 truncate" title={adminUser.email}>
                  {adminUser.name || adminUser.email}
                </div>
                <div className="text-xs text-gray-500 truncate">{adminUser.email}</div>
                <Badge variant="outline" className="text-[11px] bg-indigo-50 text-indigo-700 border-indigo-200">
                  {ADMIN_SUB_ROLE_LABELS[subRole]}
                </Badge>
              </div>
            )}
            <Button
              variant="ghost"
              className={`w-full justify-start text-red-600 hover:text-red-700 hover:bg-red-50 ${
                isCompact ? "px-2" : "px-3"
              }`}
              onClick={() => {
                onCloseMobile?.();
                onLogout();
              }}
              title={isCompact ? "Logout" : ""}
            >
              <LogOut className={`w-5 h-5 shrink-0 ${isCompact ? "" : "mr-3"}`} />
              {!isCompact && <span>Logout</span>}
            </Button>
          </div>
        </div>
      </aside>
    </>
  );
}
