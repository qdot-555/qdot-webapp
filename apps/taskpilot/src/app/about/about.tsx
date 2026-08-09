"use client";

import { useState } from "react";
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

  const { busy, run } = useBusyState();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = () => {
    if (busy) return;
    void run(async () => {
      const res = await fetch("/api/about", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      if (res.ok) {
        alert("About details saved successfully");
      } else {
        alert("Failed to save details");
      }
    });
  };

  return (
    <div className="max-w-xl mx-auto p-6 space-y-4">
      <h1 className="text-2xl font-Times New Roman">About</h1>

      <input
        name="pan"
        placeholder="PAN"
        value={form.pan}
        onChange={handleChange}
        className="w-full border p-2 rounded"
      />

      <input
        name="mobile"
        placeholder="Mobile Number"
        value={form.mobile}
        onChange={handleChange}
        className="w-full border p-2 rounded"
      />

      <input
        name="email"
        placeholder="Email ID"
        value={form.email}
        onChange={handleChange}
        className="w-full border p-2 rounded"
      />

      <textarea
        name="address"
        placeholder="Address"
        value={form.address}
        onChange={handleChange}
        className="w-full border p-2 rounded"
      />

      <input
        name="city"
        placeholder="City"
        value={form.city}
        onChange={handleChange}
        className="w-full border p-2 rounded"
      />

      <input
        name="state"
        placeholder="State"
        value={form.state}
        onChange={handleChange}
        className="w-full border p-2 rounded"
      />

      <input
        name="country"
        placeholder="Country"
        value={form.country}
        onChange={handleChange}
        className="w-full border p-2 rounded"
      />

      <input
        name="pincode"
        placeholder="Pincode"
        value={form.pincode}
        onChange={handleChange}
        className="w-full border p-2 rounded"
      />

      <Button
        onClick={handleSave}
        loading={busy}
        loadingText="Saving..."
        className="w-full"
      >
        Save
      </Button>
    </div>
  );
}
