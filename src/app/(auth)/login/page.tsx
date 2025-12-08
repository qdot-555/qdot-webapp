"use client";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FcGoogle } from "react-icons/fc";
import { BsMicrosoft } from "react-icons/bs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { createSupabaseBrowser } from "@/lib/supabase/client";

type Tab = "email" | "mobile";

export default function LoginPage() {
  const [tab, setTab] = useState<Tab>("email");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [isOAuthLoading, setIsOAuthLoading] = useState<"google" | "microsoft" | null>(null);
  const router = useRouter();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Dummy authentication: accept any input and proceed
    try {
      // Mark a lightweight dev cookie so server-side routes can allow access
      document.cookie = `dev_auth=1; path=/; max-age=${60 * 60 * 24 * 7}`;
    } catch {}
    toast.success("Signed in");
    router.push("/dashboard");
  }

  /**
   * Initiates OAuth sign-in flow using Supabase Auth.
   * Supabase handles the redirect to the provider's consent screen
   * and manages the callback, tokens, and session automatically.
   */
  async function handleOAuthSignIn(provider: "google" | "azure") {
    setIsOAuthLoading(provider === "azure" ? "microsoft" : "google");
    try {
      const supabase = createSupabaseBrowser();
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/dashboard`,
        },
      });
      if (error) {
        toast.error(`OAuth error: ${error.message}`);
        setIsOAuthLoading(null);
      }
      // If successful, user will be redirected to the provider's login page
    } catch {
      toast.error("Failed to initiate OAuth sign-in");
      setIsOAuthLoading(null);
    }
  }

  return (
    <div className="min-h-screen grid grid-cols-1 md:grid-cols-2">
      {/* Branding Area */}
      <div className="relative hidden md:flex items-center justify-center bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 p-8 text-white">
        <div className="max-w-md space-y-4">
          <div className="flex items-center gap-3">
            <Image src="/globe.svg" alt="Company logo" width={32} height={32} className="invert" />
            <span className="text-2xl font-semibold">{process.env.APP_NAME || "TaskPilot"}</span>
          </div>
          <p className="text-white/90">
            TaskPilot helps teams manage work efficiently with a modern, JIRA-like Kanban experience.
            Organize tasks, collaborate in real time, and ship with confidence.
          </p>
          <p className="text-white/80">
            This is a development build showcasing the new login experience with company branding.
          </p>
        </div>
      </div>

      {/* Login Form Area */}
      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Sign in</CardTitle>
            <CardDescription>Welcome back to {process.env.APP_NAME || "TaskPilot"}</CardDescription>
          </CardHeader>
          <CardContent>
            {/* OAuth Buttons */}
            <div className="mb-6 flex gap-3 justify-center">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => handleOAuthSignIn("google")}
                disabled={isOAuthLoading !== null}
                aria-label="Sign in with Google"
                title="Sign in with Google"
                className="h-11 w-11 rounded-full hover:bg-gray-100 disabled:opacity-50"
              >
                {isOAuthLoading === "google" ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600" />
                ) : (
                  <FcGoogle className="h-5 w-5" />
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => handleOAuthSignIn("azure")}
                disabled={isOAuthLoading !== null}
                aria-label="Sign in with Microsoft"
                title="Sign in with Microsoft"
                className="h-11 w-11 rounded-full hover:bg-gray-100 disabled:opacity-50"
              >
                {isOAuthLoading === "microsoft" ? (
                  <span className="h-5 w-5 animate-spin rounded-full border-2 border-gray-300 border-t-blue-600" />
                ) : (
                  <BsMicrosoft className="h-5 w-5 text-[#00A4EF]" />
                )}
              </Button>
            </div>

            {/* Divider */}
            <div className="mb-6 flex items-center gap-3">
              <div className="flex-1 border-t border-gray-200" />
              <span className="text-xs text-muted-foreground font-medium">or continue with</span>
              <div className="flex-1 border-t border-gray-200" />
            </div>

            {/* Authentication Tabs */}
            <div role="tablist" aria-label="Authentication method" className="mb-4 grid grid-cols-2 gap-2 rounded-md bg-muted p-1">
              <button
                role="tab"
                aria-selected={tab === "mobile"}
                className={`text-sm rounded-md px-3 py-2 ${tab === "mobile" ? "bg-background shadow" : "opacity-70 hover:opacity-100"}`}
                onClick={() => setTab("mobile")}
                type="button"
              >
                Sign in with Mobile
              </button>
              <button
                role="tab"
                aria-selected={tab === "email"}
                className={`text-sm rounded-md px-3 py-2 ${tab === "email" ? "bg-background shadow" : "opacity-70 hover:opacity-100"}`}
                onClick={() => setTab("email")}
                type="button"
              >
                Sign in with Email
              </button>
            </div>

            <form onSubmit={onSubmit} className="space-y-4" aria-live="polite">
              {tab === "mobile" ? (
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone number</Label>
                  <Input
                    id="phone"
                    type="tel"
                    inputMode="tel"
                    placeholder="+91 98765 43210"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                    required
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="email">Email address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                  />
                </div>
              )}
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
              <Button type="submit" className="w-full">
                Sign in
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

