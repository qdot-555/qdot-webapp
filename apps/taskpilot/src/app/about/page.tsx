"use client";

import { useState } from "react";
import { StickyFormLayout, FormActions } from "@/components/ui/sticky-form-layout";
import { Button } from "@/components/ui/button";
import { useBusyState } from "@/lib/hooks";

export default function AboutPage() {
  const [form, setForm] = useState({
    pan: "",
    mobile: "",
    email: "",
    address: "",
    city: "",
    state: "",
    country: "",
    pincode: "",
  });

  const [agreed, setAgreed] = useState(false);
  const { busy, run } = useBusyState();

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = () => {
    if (!agreed || busy) {
      if (!agreed) alert("Please agree to the declaration before saving.");
      return;
    }

    void run(async () => {
      const res = await fetch("/api/about", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      if (res.ok) {
        alert("About details saved");
      } else {
        alert("Error saving details");
      }
    });
  };

  const handleCancel = () => {
    setForm({
      pan: "",
      mobile: "",
      email: "",
      address: "",
      city: "",
      state: "",
      country: "",
      pincode: "",
    });
    setAgreed(false);
  };

  return (
    <div className="max-w-xl mx-auto p-6 h-full bg-gradient-to-b from-primary/[0.04] to-background min-h-screen">
      <h1 className="text-2xl font-bold mb-4 text-primary">About</h1>

      <StickyFormLayout
        maxHeight="calc(100vh - 200px)"
        actions={
          <FormActions
            secondaryAction={
              <Button variant="outline" onClick={handleCancel}>
                Cancel
              </Button>
            }
            primaryAction={
              <Button
                onClick={handleSubmit}
                disabled={!agreed}
                loading={busy}
                loadingText="Saving..."
              >
                ✓ Save Changes
              </Button>
            }
          />
        }
      >
        <div className="space-y-3">
          <input
        className="w-full border p-2 mb-3"
        name="pan"
        placeholder="PAN (Primary)"
        value={form.pan}
        onChange={handleChange}
      />

      <input
        className="w-full border p-2 mb-3"
        name="mobile"
        placeholder="Mobile Number"
        value={form.mobile}
        onChange={handleChange}
      />

      <input
        className="w-full border p-2 mb-3"
        name="email"
        placeholder="Email ID"
        value={form.email}
        onChange={handleChange}
      />

      <textarea
        className="w-full border p-2 mb-3"
        name="address"
        placeholder="Address"
        value={form.address}
        onChange={handleChange}
      />

      <input
        className="w-full border p-2 mb-3"
        name="city"
        placeholder="City"
        value={form.city}
        onChange={handleChange}
      />

      <input
        className="w-full border p-2 mb-3"
        name="state"
        placeholder="State"
        value={form.state}
        onChange={handleChange}
      />

      <input
        className="w-full border p-2 mb-3"
        name="country"
        placeholder="Country"
        value={form.country}
        onChange={handleChange}
      />

      <input
        className="w-full border p-2 mb-4"
        name="pincode"
        placeholder="Pincode"
        value={form.pincode}
        onChange={handleChange}
      />

          {/* ✅ Agreement Section */}
          <div className="border border-primary/20 rounded-lg p-4 bg-primary/5 flex items-start gap-3 mt-4">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-1"
            />
            <p className="text-sm text-foreground">
              I solemnly agree that I&apos;m ready to sync my data ledger to vendor portal
              also agreeing for lean, cibil, and statutory compliances.
            </p>
          </div>
        </div>
      </StickyFormLayout>
    </div>
  );
}
