import React, { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { Badge } from "../ui/badge";
import { Switch } from "../ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";
import { Bell, Edit, RefreshCw, RotateCcw } from "lucide-react";
import {
  formatApiError,
  getNotificationLogs,
  getNotificationTemplates,
  retryNotificationLog,
  updateNotificationTemplate,
} from "../../lib/api";
import { hasPermission } from "../../lib/auth";
import type { NotificationLog, NotificationTemplate, PaginationMeta, User } from "../../lib/models";
import { PaginationBar } from "../shared/PaginationBar";

export function NotificationCenter({ adminUser }: { adminUser?: User | null }) {
  const canWrite = hasPermission(adminUser, "notifications:write");

  const [templates, setTemplates] = useState<NotificationTemplate[]>([]);
  const [logs, setLogs] = useState<NotificationLog[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState("all");
  const [channelFilter, setChannelFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [editingTemplate, setEditingTemplate] = useState<NotificationTemplate | null>(null);
  const [saving, setSaving] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadTemplates = async () => {
    try {
      const list = await getNotificationTemplates();
      setTemplates(list);
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const loadLogs = async (page = pagination.page) => {
    try {
      const res = await getNotificationLogs({
        page,
        limit: 25,
        status: statusFilter,
        channel: channelFilter,
      });
      setLogs(res.logs);
      setPagination(res.pagination);
    } catch (err) {
      toast.error(formatApiError(err));
    }
  };

  const loadAll = async () => {
    setLoading(true);
    await Promise.all([loadTemplates(), loadLogs(1)]);
    setLoading(false);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    void loadLogs(1);
  }, [statusFilter, channelFilter]);

  const handleSaveTemplate = async () => {
    if (!editingTemplate) return;
    setSaving(true);
    try {
      const res = await updateNotificationTemplate(editingTemplate.key, {
        name: editingTemplate.name,
        channel: editingTemplate.channel,
        title_template: editingTemplate.title_template,
        body_template: editingTemplate.body_template,
        is_active: editingTemplate.is_active,
      });
      toast.success(res.message);
      setEditingTemplate(null);
      await loadTemplates();
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRetry = async (id: string) => {
    setRetryingId(id);
    try {
      const msg = await retryNotificationLog(id);
      toast.success(msg);
      await loadLogs(pagination.page);
    } catch (err) {
      toast.error(formatApiError(err));
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Bell className="w-6 h-6 text-indigo-600" />
            Notification Templates &amp; Delivery Logs
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            Manage automated UK delivery push/email templates and inspect or retry notification deliveries.
          </p>
        </div>
        <Button variant="outline" onClick={() => void loadAll()} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <Tabs defaultValue="templates" className="space-y-4">
        <TabsList>
          <TabsTrigger value="templates">Templates ({templates.length})</TabsTrigger>
          <TabsTrigger value="logs">Delivery Logs ({pagination.total})</TabsTrigger>
        </TabsList>

        <TabsContent value="templates" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {templates.map((tpl) => (
              <Card key={tpl.key}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{tpl.name}</CardTitle>
                      <CardDescription className="font-mono text-xs mt-0.5">
                        {tpl.key}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="uppercase text-[11px]">
                        {tpl.channel}
                      </Badge>
                      <Badge variant={tpl.is_active ? "default" : "secondary"}>
                        {tpl.is_active ? "Active" : "Paused"}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="rounded-md bg-gray-50 p-3 text-sm space-y-1 border border-gray-100">
                    <div className="font-medium text-gray-900">{tpl.title_template}</div>
                    <div className="text-gray-600 text-xs">{tpl.body_template}</div>
                  </div>
                  <div className="flex items-center justify-between text-xs text-gray-500">
                    <span>
                      Updated:{" "}
                      {tpl.updated_at ? new Date(tpl.updated_at).toLocaleString("en-GB") : "Default"}
                    </span>
                    {canWrite && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditingTemplate({ ...tpl })}
                      >
                        <Edit className="w-3.5 h-3.5 mr-1.5" />
                        Edit Template
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="logs" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle>Notification Dispatch History</CardTitle>
                  <CardDescription>
                    Push, in-app, and email alerts dispatched across customers, couriers, and admins.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Select value={channelFilter} onValueChange={setChannelFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue placeholder="Channel" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Channels</SelectItem>
                      <SelectItem value="push">Push</SelectItem>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="in_app">In-App</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={statusFilter} onValueChange={setStatusFilter}>
                    <SelectTrigger className="w-32">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Statuses</SelectItem>
                      <SelectItem value="sent">Sent</SelectItem>
                      <SelectItem value="failed">Failed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {logs.length === 0 ? (
                <p className="text-center py-8 text-sm text-gray-500">
                  No notification logs match the selected filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Time</TableHead>
                        <TableHead>Recipient</TableHead>
                        <TableHead>Channel</TableHead>
                        <TableHead>Message</TableHead>
                        <TableHead>Status</TableHead>
                        {canWrite && <TableHead className="text-right">Action</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {logs.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="text-xs text-gray-500 whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString("en-GB")}
                          </TableCell>
                          <TableCell className="text-sm">
                            <div className="font-medium text-gray-900">
                              {log.recipient?.name || log.user_id.slice(0, 8)}
                            </div>
                            <div className="text-xs text-gray-500">{log.recipient?.email || "—"}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="uppercase text-[11px]">
                              {log.channel}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-md">
                            <div className="font-medium text-sm text-gray-900">{log.title}</div>
                            <div className="text-xs text-gray-600 line-clamp-2">{log.body}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={log.status === "failed" ? "destructive" : "default"}>
                              {log.status}
                            </Badge>
                          </TableCell>
                          {canWrite && (
                            <TableCell className="text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={retryingId === log.id}
                                onClick={() => void handleRetry(log.id)}
                              >
                                <RotateCcw className="w-3.5 h-3.5 mr-1" />
                                {retryingId === log.id ? "Sending..." : "Retry"}
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
              <PaginationBar
                pagination={pagination}
                onPageChange={(nextPage) => void loadLogs(nextPage)}
                itemLabel="notifications"
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Edit Template Modal */}
      <Dialog open={Boolean(editingTemplate)} onOpenChange={(open) => !open && setEditingTemplate(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Notification Template</DialogTitle>
            <DialogDescription>
              Customize the channel, activation status, title, and body placeholders for this alert.
            </DialogDescription>
          </DialogHeader>
          {editingTemplate && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Template Name</Label>
                <Input
                  value={editingTemplate.name}
                  onChange={(e) => setEditingTemplate({ ...editingTemplate, name: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                <div className="space-y-1.5">
                  <Label>Channel</Label>
                  <Select
                    value={editingTemplate.channel}
                    onValueChange={(v) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        channel: v as "push" | "email" | "in_app",
                      })
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="push">Push</SelectItem>
                      <SelectItem value="email">Email</SelectItem>
                      <SelectItem value="in_app">In-App</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center justify-between pt-5">
                  <Label htmlFor="tpl-active">Template Active</Label>
                  <Switch
                    id="tpl-active"
                    checked={editingTemplate.is_active}
                    onCheckedChange={(checked) =>
                      setEditingTemplate({ ...editingTemplate, is_active: checked })
                    }
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Title Template</Label>
                <Input
                  value={editingTemplate.title_template}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, title_template: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Body Template</Label>
                <Textarea
                  rows={4}
                  value={editingTemplate.body_template}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, body_template: e.target.value })
                  }
                />
                <p className="text-xs text-gray-500">
                  Available placeholders: {"{{order_short_id}}"}, {"{{rider_name}}"}, {"{{dropoff_location}}"}, {"{{reason}}"}.
                </p>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingTemplate(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void handleSaveTemplate()} disabled={saving}>
              {saving ? "Saving..." : "Save Template"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
