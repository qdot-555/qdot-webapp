"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Settings, User } from "lucide-react";
import ProfileModal from "@/components/ProfileModal";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface HeaderActionsProps {
  userName: string;
  userEmail: string;
}

export default function HeaderActions({ userName, userEmail }: HeaderActionsProps) {
  const [profileOpen, setProfileOpen] = useState(false);

  return (
    <TooltipProvider>
      <div className="flex items-center gap-3">
        <span className="text-sm text-muted-foreground hidden sm:inline">
          Welcome, {userName}
        </span>

        {/* Profile Icon */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setProfileOpen(true)}
              aria-label="Open profile"
            >
              <User className="h-5 w-5" />
              <span className="sr-only">Open profile</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            <p>Profile</p>
          </TooltipContent>
        </Tooltip>

        {/* Settings Icon */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Link href="/settings" aria-label="Open settings" className="inline-flex">
              <Button variant="ghost" size="icon">
                <Settings className="h-5 w-5" />
                <span className="sr-only">Open settings</span>
              </Button>
            </Link>
          </TooltipTrigger>
          <TooltipContent>
            <p>Settings</p>
          </TooltipContent>
        </Tooltip>

        {/* Logout Button */}
        <form action="/logout" method="post">
          <Button type="submit" variant="outline">
            Logout
          </Button>
        </form>

        {/* Profile Modal */}
        <ProfileModal open={profileOpen} onOpenChange={setProfileOpen} />
      </div>
    </TooltipProvider>
  );
}

