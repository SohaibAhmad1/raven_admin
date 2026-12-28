import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table';
import {
  Users,
  PoundSterling,
  Bike,
  Package,
  RefreshCw,
} from 'lucide-react';
import { formatApiError, getAdminStats } from '../../lib/api';
import type { AdminDashboardStats } from '../../lib/models';

const INITIAL_STATS: AdminDashboardStats = {
  totalUsers: 0,
  activeUsers: 0,
  totalRiders: 0,
  verifiedRiders: 0,
  pendingRiders: 0,
  onlineRiders: 0,
  totalDeliveries: 0,
  pendingDeliveries: 0,
  activeDeliveries: 0,
  completedDeliveries: 0,
  cancelledDeliveries: 0,
  totalRevenue: 0,
  pricingEntries: 0,
  activeSurgeEntries: 0,
  recentDeliveries: [],
};

export function OverviewDashboard() {
  const [stats, setStats] = useState<AdminDashboardStats>(INITIAL_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchStats = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await getAdminStats();
      setStats(data);
    } catch (err: unknown) {
      setError(formatApiError(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchStats();
    const interval = setInterval(() => {
      void fetchStats();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  if (loading && stats.totalUsers === 0 && stats.totalDeliveries === 0) {
    return (
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-gray-200 rounded w-48"></div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-32 bg-gray-200 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const statCards = [
    {
      title: 'Total Deliveries',
      value: stats.totalDeliveries,
      icon: Package,
      color: 'bg-indigo-600',
      subtitle: `${stats.activeDeliveries} active • ${stats.pendingDeliveries} pending • ${stats.completedDeliveries} delivered`,
    },
    {
      title: 'Completed Revenue',
      value: `£${stats.totalRevenue.toFixed(2)}`,
      icon: PoundSterling,
      color: 'bg-emerald-600',
      subtitle: `${stats.pricingEntries} vehicle pricing tiers (${stats.activeSurgeEntries} surge active)`,
    },
    {
      title: 'Courier Fleet',
      value: `${stats.verifiedRiders} / ${stats.totalRiders}`,
      icon: Bike,
      color: 'bg-amber-500',
      subtitle: `${stats.onlineRiders} online now • ${stats.pendingRiders} pending KYC review`,
    },
    {
      title: 'Registered Accounts',
      value: stats.totalUsers,
      icon: Users,
      color: 'bg-blue-600',
      subtitle: `${stats.activeUsers} active accounts`,
    },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard Overview</h1>
          <p className="text-sm text-gray-600 mt-1">
            Real-time operational snapshot from the Express backend
          </p>
          {error && <p className="text-red-600 mt-2 text-sm">{error}</p>}
        </div>
        <Button variant="outline" size="sm" onClick={fetchStats} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        {statCards.map((stat, index) => {
          const Icon = stat.icon;
          return (
            <Card key={index}>
              <CardContent className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className={`${stat.color} p-3 rounded-lg`}>
                    <Icon className="w-6 h-6 text-white" />
                  </div>
                </div>
                <div className="text-2xl font-semibold text-gray-900 mb-1">{stat.value}</div>
                <div className="text-sm text-gray-600">{stat.title}</div>
                <div className="text-xs text-gray-500 mt-2">{stat.subtitle}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent Deliveries</CardTitle>
        </CardHeader>
        <CardContent>
          {stats.recentDeliveries.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Rider</TableHead>
                  <TableHead>Route</TableHead>
                  <TableHead>Fare (£)</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stats.recentDeliveries.map((d) => (
                  <TableRow key={`${d.order_type}-${d.id}`}>
                    <TableCell className="font-mono text-xs">#{d.id.slice(0, 8)}</TableCell>
                    <TableCell className="capitalize">
                      <Badge variant="outline">{d.order_type}</Badge>
                    </TableCell>
                    <TableCell>{d.customer?.name || d.sender_phone}</TableCell>
                    <TableCell>{d.rider?.name || 'Unassigned'}</TableCell>
                    <TableCell className="max-w-xs truncate">
                      {d.pickup_location} → {d.dropoff_location}
                    </TableCell>
                    <TableCell>£{Number(d.total_fare).toFixed(2)}</TableCell>
                    <TableCell>
                      <Badge variant={d.status === 'delivered' ? 'default' : 'secondary'}>
                        {d.status.replace(/_/g, ' ')}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-sm text-gray-500 py-4 text-center">
              No deliveries recorded yet.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
