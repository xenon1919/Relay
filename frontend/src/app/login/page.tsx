"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

const DEMO_ACCOUNTS = [
  { label: "Admin", email: "admin@relay.demo", role: "Full RBAC, DB metrics, user management", dest: "/admin" },
  { label: "Coordinator", email: "coordinator@relay.demo", role: "Verify incidents, resolve conflicts, approve dispatches", dest: "/" },
  { label: "Volunteer", email: "volunteer@relay.demo", role: "Register resources, update field status", dest: "/volunteer" },
  { label: "Citizen", email: "citizen@relay.demo", role: "Submit reports and track status", dest: "/report" },
];

export default function LoginPage() {
  const router = useRouter();
  const { login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("admin@relay.demo");
  const [password, setPassword] = useState("RelayDemo2027!");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const u =
        mode === "login"
          ? await login(email, password)
          : await register(name, email, password);
      if (u.role === "admin") router.push("/admin");
      else if (u.role === "volunteer") router.push("/volunteer");
      else if (u.role === "citizen") router.push("/report");
      else router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <header className="h-12 border-b bg-card px-4 flex items-center justify-between">
        <Link href="/" className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to RELAY
        </Link>
        <Badge variant="secondary">RBAC Authentication</Badge>
      </header>

      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2 mb-1">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span className="font-semibold text-sm tracking-tight">RELAY</span>
              </div>
              <CardTitle className="text-base">
                {mode === "login" ? "Sign in to your account" : "Create a citizen account"}
              </CardTitle>
              <CardDescription>
                {mode === "login"
                  ? "Role-based access controls protect incident verification, conflict resolution, dispatch approval, and admin tools."
                  : "Self-registered accounts start with the citizen role. An admin can promote roles."}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 rounded-md border bg-background p-0.5">
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className={`py-1.5 text-xs rounded font-medium transition-colors ${
                    mode === "login" ? "bg-secondary text-foreground" : "text-muted-foreground"
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => setMode("register")}
                  className={`py-1.5 text-xs rounded font-medium transition-colors ${
                    mode === "register" ? "bg-secondary text-foreground" : "text-muted-foreground"
                  }`}
                >
                  Register
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                {mode === "register" && (
                  <div className="space-y-1">
                    <label className="text-xs font-medium">Full name</label>
                    <Input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your name"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-xs font-medium">Email</label>
                  <Input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Password</label>
                  <Input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                  />
                </div>

                {error && (
                  <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                    {error}
                  </div>
                )}

                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}
                </Button>
              </form>

              {mode === "login" && (
                <>
                  <Separator />
                  <div className="space-y-2">
                    <div className="text-[11px] font-medium text-muted-foreground">
                      Demo accounts (password: <span className="font-mono text-foreground">RelayDemo2027!</span>)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {DEMO_ACCOUNTS.map((acct) => (
                        <button
                          key={acct.email}
                          type="button"
                          onClick={() => {
                            setEmail(acct.email);
                            setPassword("RelayDemo2027!");
                          }}
                          className="rounded-md border bg-background p-2 text-left hover:bg-muted/40 transition-colors"
                        >
                          <div className="text-xs font-medium">{acct.label}</div>
                          <div className="font-mono text-[10px] text-muted-foreground truncate">
                            {acct.email}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
