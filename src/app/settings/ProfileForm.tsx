"use client";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { toast } from "sonner";
import { Loader2, User } from "lucide-react";

const Schema = z.object({
  displayName: z.string().min(1, "Name is required").max(100),
  jobTitle: z.string().max(100).optional().nullable(),
  department: z.string().max(100).optional().nullable(),
  phoneNumber: z.string().max(20).optional().nullable(),
  bio: z.string().max(500).optional().nullable(),
  avatarUrl: z.string().url().max(500).optional().nullable().or(z.literal("")),
});

type FormValues = z.infer<typeof Schema>;

type Profile = {
  email: string;
  displayName: string;
  jobTitle: string | null;
  department: string | null;
  phoneNumber: string | null;
  bio: string | null;
  avatarUrl: string | null;
};

export default function ProfileForm() {
  const [email, setEmail] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [avatarPreview, setAvatarPreview] = useState<string>("");

  const { register, handleSubmit, reset, watch, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(Schema),
    defaultValues: { displayName: "", jobTitle: "", department: "", phoneNumber: "", bio: "", avatarUrl: "" },
  });

  const watchedAvatarUrl = watch("avatarUrl");
  const watchedName = watch("displayName");

  useEffect(() => {
    if (watchedAvatarUrl && /^https?:\/\/.+/.test(watchedAvatarUrl)) {
      setAvatarPreview(watchedAvatarUrl);
    } else {
      setAvatarPreview("");
    }
  }, [watchedAvatarUrl]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch("/api/profile", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load profile");
        const profile: Profile = data.profile;
        if (mounted) {
          setEmail(profile.email);
          setAvatarPreview(profile.avatarUrl || "");
          reset({
            displayName: profile.displayName || "",
            jobTitle: profile.jobTitle || "",
            department: profile.department || "",
            phoneNumber: profile.phoneNumber || "",
            bio: profile.bio || "",
            avatarUrl: profile.avatarUrl || "",
          });
        }
      } catch (e) {
        toast.error(String(e));
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [reset]);

  const onSubmit = async (values: FormValues) => {
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update profile");
      toast.success("Profile updated successfully");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const getInitials = (name: string) => {
    return name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {/* Avatar */}
      <div className="flex items-center gap-4">
        <Avatar className="h-14 w-14">
          {avatarPreview ? <AvatarImage src={avatarPreview} alt="Avatar" /> : null}
          <AvatarFallback>{watchedName ? getInitials(watchedName) : <User className="h-5 w-5" />}</AvatarFallback>
        </Avatar>
        <div className="flex-1 space-y-1">
          <Label htmlFor="avatarUrl">Avatar URL</Label>
          <Input id="avatarUrl" placeholder="https://example.com/avatar.jpg" {...register("avatarUrl")} disabled={isSubmitting} />
          {errors.avatarUrl && <p className="text-xs text-destructive">{errors.avatarUrl.message}</p>}
        </div>
      </div>

      {/* Name */}
      <div className="space-y-1">
        <Label htmlFor="name">Full Name <span className="text-destructive">*</span></Label>
        <Input id="name" placeholder="Your name" {...register("displayName")} disabled={isSubmitting} />
        {errors.displayName && <p className="text-xs text-destructive">{errors.displayName.message}</p>}
      </div>

      {/* Email */}
      <div className="space-y-1">
        <Label htmlFor="email">Email</Label>
        <Input id="email" type="email" value={email} readOnly disabled className="bg-muted" />
      </div>

      {/* Job Title & Department */}
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1">
          <Label htmlFor="jobTitle">Job Title</Label>
          <Input id="jobTitle" placeholder="Software Engineer" {...register("jobTitle")} disabled={isSubmitting} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="department">Department</Label>
          <Input id="department" placeholder="Engineering" {...register("department")} disabled={isSubmitting} />
        </div>
      </div>

      {/* Phone */}
      <div className="space-y-1">
        <Label htmlFor="phoneNumber">Phone Number</Label>
        <Input id="phoneNumber" type="tel" placeholder="+1 (555) 123-4567" {...register("phoneNumber")} disabled={isSubmitting} />
      </div>

      {/* Bio */}
      <div className="space-y-1">
        <Label htmlFor="bio">Bio</Label>
        <Textarea id="bio" placeholder="Tell us about yourself..." rows={3} {...register("bio")} disabled={isSubmitting} />
        <p className="text-xs text-muted-foreground">{watch("bio")?.length || 0}/500 characters</p>
      </div>

      <Button type="submit" disabled={isSubmitting} className="w-fit">
        {isSubmitting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving...</> : "Update Profile"}
      </Button>
    </form>
  );
}

