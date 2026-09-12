"use client";

import { useEffect, useState } from "react";
import { UserCircle, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SettingsPageLayout } from "@/components/settings";

export function EmployeeProfileClient() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [employeeCode, setEmployeeCode] = useState("");
  const [designation, setDesignation] = useState("");
  const [department, setDepartment] = useState("");
  const [dateOfJoining, setDateOfJoining] = useState("");
  const [employmentType, setEmploymentType] = useState("full_time");
  const [emergencyContactName, setEmergencyContactName] = useState("");
  const [emergencyContactPhone, setEmergencyContactPhone] = useState("");
  const [bloodGroup, setBloodGroup] = useState("");

  useEffect(() => {
    fetch("/api/profile/employee")
      .then((r) => r.json())
      .then((data) => {
        if (data.ok && data.employeeProfile) {
          const p = data.employeeProfile;
          setEmployeeCode(p.employeeCode || "");
          setDesignation(p.designation || "");
          setDepartment(p.department || "");
          setDateOfJoining(p.dateOfJoining ? p.dateOfJoining.split("T")[0] : "");
          setEmploymentType(p.employmentType || "full_time");
          setEmergencyContactName(p.emergencyContactName || "");
          setEmergencyContactPhone(p.emergencyContactPhone || "");
          setBloodGroup(p.bloodGroup || "");
        }
      })
      .catch(() => toast.error("Failed to load employee profile"))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      const res = await fetch("/api/profile/employee", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeCode,
          designation,
          department,
          dateOfJoining: dateOfJoining || null,
          employmentType,
          emergencyContactName,
          emergencyContactPhone,
          bloodGroup,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        toast.success("Employee profile updated successfully");
      } else {
        toast.error(data.error || "Failed to update profile");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsPageLayout
      icon={UserCircle}
      title="Employee Profile"
      description="Manage your organizational role, staff ID, department, and emergency contacts"
      maxWidth="3xl"
      variant="plain"
    >
      <form onSubmit={handleSave} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Employment Information</CardTitle>
            <CardDescription>
              Official role and organization metadata.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="employeeCode">Employee Code / Staff ID</Label>
                <Input
                  id="employeeCode"
                  placeholder="e.g. EMP-1042"
                  className="mt-1.5"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="designation">Official Designation / Title</Label>
                <Input
                  id="designation"
                  placeholder="e.g. Senior Chartered Accountant"
                  className="mt-1.5"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="department">Department</Label>
                <Input
                  id="department"
                  placeholder="e.g. Taxation & Audit"
                  className="mt-1.5"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="dateOfJoining">Date of Joining</Label>
                <Input
                  id="dateOfJoining"
                  type="date"
                  className="mt-1.5"
                  value={dateOfJoining}
                  onChange={(e) => setDateOfJoining(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="employmentType">Employment Type</Label>
              <select
                id="employmentType"
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="w-full mt-1.5 rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="full_time">Full Time</option>
                <option value="part_time">Part Time</option>
                <option value="contract">Contract / Consultant</option>
                <option value="intern">Article / Intern</option>
              </select>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Medical & Emergency Contacts</CardTitle>
            <CardDescription>
              In case of emergency or workplace medical needs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="emergencyContactName">Emergency Contact Person</Label>
                <Input
                  id="emergencyContactName"
                  placeholder="e.g. Priya Sharma (Spouse)"
                  className="mt-1.5"
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="emergencyContactPhone">Emergency Phone Number</Label>
                <Input
                  id="emergencyContactPhone"
                  placeholder="e.g. +91 98765 43210"
                  className="mt-1.5"
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="bloodGroup">Blood Group</Label>
              <Input
                id="bloodGroup"
                placeholder="e.g. O+, B+, A-"
                className="mt-1.5 max-w-[200px]"
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" disabled={loading || saving} className="gap-2">
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Employee Details"}
          </Button>
        </div>
      </form>
    </SettingsPageLayout>
  );
}
