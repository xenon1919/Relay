"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Database,
  RefreshCw,
  RotateCcw,
  Shield,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import {
  fetchAdminOverview,
  fetchAdminUsers,
  loadDemoScenario,
  resetDemo,
  updateUserRole,
  updateUserStatus,
  type AdminOverview,
  type AuthUser,
} from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default function AdminDashboardPage() {
  const { user, loading, logout } = useAuth();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user || user.role !== "admin") return;
    try {
      const [ov, us] = await Promise.all([fetchAdminOverview(), fetchAdminUsers()]);
      setOverview(ov);
      setUsers(us);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin metrics");
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleRoleChange = async (target: AuthUser, role: AuthUser["role"]) => {
    setBusyId(target.id);
    setNotice(null);
    setError(null);
    try {
      await updateUserRole(target.id, role);
      setNotice(`Updated ${target.email} role to ${role}.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update role");
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = async (target: AuthUser) => {
    setBusyId(target.id);
    setNotice(null);
    setError(null);
    try {
      await updateUserStatus(target.id, !target.is_active);
      setNotice(`${target.email} is now ${!target.is_active ? "active" : "deactivated"}.`);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setBusyId(null);
    }
  };

  const handleReset = async () => {
    setBusyId("reset");
    setNotice(null);
    try {
      await resetDemo();
      setNotice("Operational tables reset (user accounts preserved).");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleLoadDemo = async () => {
    setBusyId("demo");
    setNotice(null);
    try {
      await loadDemoScenario();
      setNotice("Loaded simulated urban flood scenario.");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load demo");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center text-xs text-muted-foreground">
        Checking session...
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col">
        <header className="h-12 border-b bg-card px-4 flex items-center justify-between">
          <Link href="/console" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" /> Command Center
          </Link>
        </header>
        <main className="flex-1 flex items-center justify-center p-4">
          <Card className="max-w-md w-full">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-amber-400" /> Admin access required
              </CardTitle>
              <CardDescription>
                {user
                  ? `Signed in as ${user.email} (${user.role}). Only administrators can access user management and system controls.`
                  : "Sign in with an administrator account to view the Admin Dashboard."}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex gap-2">
              <Link href="/login" className="flex-1">
                <Button className="w-full">Sign in as admin</Button>
              </Link>
              <Link href="/console">
                <Button variant="outline">Command Center</Button>
              </Link>
            </CardContent>
          </Card>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="h-12 border-b bg-card px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/console" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5">
            <ArrowLeft className="w-3.5 h-3.5" /> Command Center
          </Link>
          <span className="font-semibold text-sm tracking-tight">RELAY Admin</span>
          <Badge variant="secondary">Team Access</Badge>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-xs text-muted-foreground font-mono">
            {user.email}
          </span>
          <Button variant="outline" size="sm" onClick={logout}>
            Sign out
          </Button>
          <Button variant="ghost" size="icon" onClick={refresh} title="Refresh">
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 md:p-6 space-y-6">
        {notice && (
          <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
            {error}
          </div>
        )}

        {/* System & DB Health */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5" /> Database
              </CardDescription>
              <CardTitle className="text-sm">{overview?.database_engine || "SQLite"}</CardTitle>
            </CardHeader>
            <CardContent className="text-[11px] text-muted-foreground font-mono">
              File: {overview?.database_path || "relay.db"}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription>AI Engine</CardDescription>
              <CardTitle className="text-sm font-mono">
                {overview?.ai_engine.model || "—"}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-[11px] text-muted-foreground">
              Mode: {overview?.ai_engine.mode || "—"} · Auth: {overview?.ai_engine.auth_source || "none"}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" /> Users & Live Sockets
              </CardDescription>
              <CardTitle className="text-sm">
                {users.length} account(s) · {overview?.active_ws_connections ?? 0} live WS
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-1.5">
              {Object.entries(overview?.user_role_counts || {}).map(([role, cnt]) => (
                <Badge key={role} variant="outline" className="text-[10px]">
                  {role}: {cnt}
                </Badge>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Table Row Counts */}
        {overview && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Database table metrics</CardTitle>
              <CardDescription>Live row counts across the persistent Situation Graph store.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-9 gap-2">
                {Object.entries(overview.table_counts).map(([tbl, count]) => (
                  <div key={tbl} className="rounded-md border bg-background p-2.5">
                    <div className="text-[10px] text-muted-foreground truncate">{tbl}</div>
                    <div className="text-lg font-semibold font-mono mt-0.5">{count}</div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* User Management & RBAC Table */}
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>User management & RBAC</CardTitle>
              <CardDescription>
                Assign roles and activate or deactivate accounts. Every change is recorded in the audit log.
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={busyId !== null} onClick={handleLoadDemo}>
                <Database className="w-3.5 h-3.5" /> Load demo
              </Button>
              <Button size="sm" variant="destructive" disabled={busyId !== null} onClick={handleReset}>
                <RotateCcw className="w-3.5 h-3.5" /> Reset DB
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-medium">
                      {u.name}
                      {u.is_demo && (
                        <Badge variant="secondary" className="ml-2 text-[10px]">
                          Demo
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-muted-foreground">
                      {u.email}
                    </TableCell>
                    <TableCell>
                      <select
                        disabled={busyId === u.id}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as AuthUser["role"])}
                        className="h-7 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        <option value="citizen">citizen</option>
                        <option value="volunteer">volunteer</option>
                        <option value="coordinator">coordinator</option>
                        <option value="admin">admin</option>
                      </select>
                    </TableCell>
                    <TableCell>
                      <Badge variant={u.is_active ? "success" : "destructive"}>
                        {u.is_active ? "active" : "disabled"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === u.id || u.id === user.id}
                        onClick={() => handleToggleStatus(u)}
                      >
                        {u.is_active ? "Deactivate" : "Activate"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
