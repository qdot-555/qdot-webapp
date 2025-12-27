"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Crown,
  Shield,
  User,
  Eye,
  MoreHorizontal,
  UserMinus,
  ChevronDown,
  Loader2,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { staggerContainer, staggerItem } from "@/lib/animations";
import {
  useOrganizationMembers,
  useUpdateMemberRole,
  useRemoveMember,
} from "@/lib/hooks/useWorkspaces";

// ============================================================================
// Types & Constants
// ============================================================================

type Role = "owner" | "admin" | "member" | "viewer";

interface Member {
  id: string;
  userId: string;
  email: string;
  displayName?: string;
  role: Role;
  joinedAt: string;
}

const roleConfig: Record<Role, { label: string; icon: React.ComponentType<{ className?: string }>; color: string }> = {
  owner: { label: "Owner", icon: Crown, color: "text-amber-500" },
  admin: { label: "Admin", icon: Shield, color: "text-blue-500" },
  member: { label: "Member", icon: User, color: "text-green-500" },
  viewer: { label: "Viewer", icon: Eye, color: "text-gray-500" },
};

// ============================================================================
// Sub-components
// ============================================================================

function getInitials(name: string, email: string): string {
  if (name) {
    return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
  }
  return email.slice(0, 2).toUpperCase();
}

interface MemberRowProps {
  member: Member;
  currentUserRole: Role;
  onRoleChange: (memberId: string, role: Role) => void;
  onRemove: (member: Member) => void;
  isUpdating: boolean;
}

function MemberRow({ member, currentUserRole, onRoleChange, onRemove, isUpdating }: MemberRowProps) {
  const config = roleConfig[member.role];
  const RoleIcon = config.icon;
  const canManage = currentUserRole === "owner" || (currentUserRole === "admin" && member.role !== "owner" && member.role !== "admin");
  const canChangeRole = currentUserRole === "owner" && member.role !== "owner";
  
  return (
    <motion.div
      variants={staggerItem}
      className="flex items-center justify-between gap-4 rounded-lg border p-4 bg-card hover:bg-accent/30 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0">
        <Avatar className="h-10 w-10 shrink-0">
          <AvatarFallback className="text-sm font-medium bg-primary/10 text-primary">
            {getInitials(member.displayName || "", member.email)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium truncate">
              {member.displayName || member.email.split("@")[0]}
            </span>
            <Badge variant="outline" className={cn("shrink-0 gap-1", config.color)}>
              <RoleIcon className="h-3 w-3" />
              {config.label}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground truncate">{member.email}</p>
        </div>
      </div>
      
      <div className="flex items-center gap-2 shrink-0">
        {canChangeRole && (
          <Select
            value={member.role}
            onValueChange={(value) => onRoleChange(member.id, value as Role)}
            disabled={isUpdating}
          >
            <SelectTrigger className="w-[120px] h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="admin">Admin</SelectItem>
              <SelectItem value="member">Member</SelectItem>
              <SelectItem value="viewer">Viewer</SelectItem>
            </SelectContent>
          </Select>
        )}
        
        {canManage && member.role !== "owner" && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => onRemove(member)}
                className="text-destructive focus:text-destructive"
              >
                <UserMinus className="mr-2 h-4 w-4" />
                Remove from team
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </motion.div>
  );
}

function MembersSkeleton() {
  return (
    <div className="space-y-3">
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex items-center justify-between gap-4 rounded-lg border p-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
          <Skeleton className="h-8 w-24" />
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// Main Component
// ============================================================================

interface MembersTabProps {
  orgId: string;
}

export default function MembersTab({ orgId }: MembersTabProps) {
  const [search, setSearch] = useState("");
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  
  const { data, isLoading } = useOrganizationMembers(orgId);
  const updateRole = useUpdateMemberRole(orgId);
  const removeMember = useRemoveMember(orgId);

  const members: Member[] = data?.members || [];
  const currentUserRole: Role = data?.currentUserRole || "member";

  const filteredMembers = members.filter((m) => {
    if (!search.trim()) return true;
    const query = search.toLowerCase();
    return (
      m.email.toLowerCase().includes(query) ||
      m.displayName?.toLowerCase().includes(query)
    );
  });

  const handleRoleChange = async (memberId: string, role: Role) => {
    await updateRole.mutateAsync({ memberId, role });
  };

  const handleRemove = async () => {
    if (!memberToRemove) return;
    await removeMember.mutateAsync(memberToRemove.id);
    setMemberToRemove(null);
  };

  if (isLoading) {
    return <MembersSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* Search & Stats */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search members..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <p className="text-sm text-muted-foreground">
          {members.length} member{members.length !== 1 ? "s" : ""}
        </p>
      </div>

      {/* Members List */}
      {filteredMembers.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          {search ? "No members match your search" : "No members found"}
        </div>
      ) : (
        <motion.div
          variants={staggerContainer}
          initial="hidden"
          animate="visible"
          className="space-y-3"
        >
          {filteredMembers.map((member) => (
            <MemberRow
              key={member.id}
              member={member}
              currentUserRole={currentUserRole}
              onRoleChange={handleRoleChange}
              onRemove={setMemberToRemove}
              isUpdating={updateRole.isPending}
            />
          ))}
        </motion.div>
      )}

      {/* Remove Confirmation Dialog */}
      <Dialog open={!!memberToRemove} onOpenChange={() => setMemberToRemove(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove team member?</DialogTitle>
            <DialogDescription>
              Are you sure you want to remove{" "}
              <span className="font-medium text-foreground">
                {memberToRemove?.displayName || memberToRemove?.email}
              </span>{" "}
              from the team? They will lose access to all organization workspaces.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMemberToRemove(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleRemove}
              disabled={removeMember.isPending}
            >
              {removeMember.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

