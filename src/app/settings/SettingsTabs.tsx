"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { User, Building2, Settings2 } from "lucide-react";
import ProfileForm from "./ProfileForm";
import CompanyProfileForm from "./CompanyProfileForm";

export default function SettingsTabs() {
  return (
    <Tabs defaultValue="profile" className="w-full">
      <TabsList className="grid w-full grid-cols-3 lg:w-[400px]">
        <TabsTrigger value="profile" className="gap-2">
          <User className="h-4 w-4" />
          <span className="hidden sm:inline">Profile</span>
        </TabsTrigger>
        <TabsTrigger value="organization" className="gap-2">
          <Building2 className="h-4 w-4" />
          <span className="hidden sm:inline">Organization</span>
        </TabsTrigger>
        <TabsTrigger value="preferences" className="gap-2">
          <Settings2 className="h-4 w-4" />
          <span className="hidden sm:inline">Preferences</span>
        </TabsTrigger>
      </TabsList>

      {/* Profile Tab */}
      <TabsContent value="profile" className="mt-6">
        <Card>
          <CardHeader>
            <CardTitle>Personal Profile</CardTitle>
            <CardDescription>
              Manage your personal information, avatar, and contact details
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm />
          </CardContent>
        </Card>
      </TabsContent>

      {/* Organization Tab */}
      <TabsContent value="organization" className="mt-6">
        <Card>
          <CardHeader>
            <CardTitle>Company / Organization Profile</CardTitle>
            <CardDescription>
              Manage your company or organization details including registration numbers, addresses, and branch information
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CompanyProfileForm />
          </CardContent>
        </Card>
      </TabsContent>

      {/* Preferences Tab */}
      <TabsContent value="preferences" className="mt-6 space-y-6">
        {/* Appearance Card */}
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Theme and display preferences</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label htmlFor="theme">Dark mode</Label>
                <p className="text-xs text-muted-foreground">Toggle theme (placeholder)</p>
              </div>
              <input id="theme" type="checkbox" aria-label="Dark mode toggle" />
            </div>
          </CardContent>
        </Card>

        {/* Notifications Card */}
        <Card>
          <CardHeader>
            <CardTitle>Notifications</CardTitle>
            <CardDescription>Email and push notifications</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="notif-email">Email notifications</Label>
              <input id="notif-email" type="checkbox" defaultChecked />
            </div>
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="notif-push">Push notifications</Label>
              <input id="notif-push" type="checkbox" />
            </div>
            <p className="text-sm text-muted-foreground">These are non-functional demo toggles.</p>
          </CardContent>
        </Card>

        {/* Account Card */}
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Manage account actions</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Placeholder actions such as password change or account deletion will appear here.
            </p>
            <Button variant="outline" disabled>Manage account (placeholder)</Button>
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}

