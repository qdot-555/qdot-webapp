"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Loader2, User } from "lucide-react";

const ProfileSchema = z.object({
  displayName: z.string().min(1, "Full name is required").max(100, "Name must be 100 characters or less"),
  jobTitle: z.string().max(100, "Job title must be 100 characters or less").optional().nullable(),
  department: z.string().max(100, "Department must be 100 characters or less").optional().nullable(),
  phoneNumber: z.string().max(20, "Phone number must be 20 characters or less").optional().nullable(),
  bio: z.string().max(500, "Bio must be 500 characters or less").optional().nullable(),
  avatarUrl: z.string().url("Please enter a valid URL").max(500).optional().nullable().or(z.literal("")),
});

type ProfileFormValues = z.infer<typeof ProfileSchema>;

type ProfileData = {
  email: string;
  displayName: string;
  jobTitle: string | null;
  department: string | null;
  phoneNumber: string | null;
  bio: string | null;
  avatarUrl: string | null;
};

interface ProfileModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function ProfileModal({ open, onOpenChange }: ProfileModalProps) {
  const [email, setEmail] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [avatarPreview, setAvatarPreview] = useState<string>("");

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(ProfileSchema),
    defaultValues: {
      displayName: "",
      jobTitle: "",
      department: "",
      phoneNumber: "",
      bio: "",
      avatarUrl: "",
    },
  });

  const watchedAvatarUrl = watch("avatarUrl");

  useEffect(() => {
    if (watchedAvatarUrl && /^https?:\/\/.+/.test(watchedAvatarUrl)) {
      setAvatarPreview(watchedAvatarUrl);
    } else {
      setAvatarPreview("");
    }
  }, [watchedAvatarUrl]);

  useEffect(() => {
    if (!open) return;

    let mounted = true;
    setLoading(true);

    (async () => {
      try {
        const res = await fetch("/api/profile", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Failed to load profile");
        const profile: ProfileData = data.profile;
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
        toast.error(e instanceof Error ? e.message : String(e));
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [open, reset]);

  const onSubmit = async (values: ProfileFormValues) => {
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw new Error(data.error || "Failed to update profile");
      toast.success("Profile updated successfully");
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const handleCancel = () => {
    onOpenChange(false);
  };

  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Profile</DialogTitle>
          <DialogDescription>Update your personal information and preferences.</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {/* Avatar Section */}
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16">
                {avatarPreview ? (
                  <AvatarImage src={avatarPreview} alt="Profile avatar" />
                ) : null}
                <AvatarFallback className="text-lg">
                  {watch("displayName") ? getInitials(watch("displayName")) : <User className="h-6 w-6" />}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 space-y-1">
                <Label htmlFor="avatarUrl">Avatar URL</Label>
                <Input
                  id="avatarUrl"
                  placeholder="https://example.com/avatar.jpg"
                  {...register("avatarUrl")}
                  disabled={isSubmitting}
                />
                {errors.avatarUrl && (
                  <p className="text-xs text-destructive">{errors.avatarUrl.message}</p>
                )}
              </div>
            </div>

            {/* Full Name */}
            <div className="space-y-1">
              <Label htmlFor="displayName">
                Full Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="displayName"
                placeholder="John Doe"
                {...register("displayName")}
                disabled={isSubmitting}
              />
              {errors.displayName && (
                <p className="text-xs text-destructive">{errors.displayName.message}</p>
              )}
            </div>

            {/* Email (Read-only) */}
            <div className="space-y-1">
              <Label htmlFor="email">Email Address</Label>
              <Input
                id="email"
                type="email"
                value={email}
                readOnly
                disabled
                className="bg-muted"
              />
              <p className="text-xs text-muted-foreground">Email cannot be changed</p>
            </div>

            {/* Job Title and Department Row */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="jobTitle">Job Title</Label>
                <Input
                  id="jobTitle"
                  placeholder="Software Engineer"
                  {...register("jobTitle")}
                  disabled={isSubmitting}
                />
                {errors.jobTitle && (
                  <p className="text-xs text-destructive">{errors.jobTitle.message}</p>
                )}
              </div>
              <div className="space-y-1">
                <Label htmlFor="department">Department</Label>
                <Input
                  id="department"
                  placeholder="Engineering"
                  {...register("department")}
                  disabled={isSubmitting}
                />
                {errors.department && (
                  <p className="text-xs text-destructive">{errors.department.message}</p>
                )}
              </div>
            </div>

            {/* Phone Number */}
            <div className="space-y-1">
              <Label htmlFor="phoneNumber">Phone Number</Label>
              <Input
                id="phoneNumber"
                type="tel"
                placeholder="+1 (555) 123-4567"
                {...register("phoneNumber")}
                disabled={isSubmitting}
              />
              {errors.phoneNumber && (
                <p className="text-xs text-destructive">{errors.phoneNumber.message}</p>
              )}
            </div>

            {/* Bio */}
            <div className="space-y-1">
              <Label htmlFor="bio">Bio</Label>
              <Textarea
                id="bio"
                placeholder="Tell us a little about yourself..."
                rows={3}
                {...register("bio")}
                disabled={isSubmitting}
              />
              {errors.bio && (
                <p className="text-xs text-destructive">{errors.bio.message}</p>
              )}
              <p className="text-xs text-muted-foreground">
                {watch("bio")?.length || 0}/500 characters
              </p>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={handleCancel} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  "Save Changes"
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

