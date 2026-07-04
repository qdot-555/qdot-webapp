"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Building2, ShieldX, AlertCircle, Home } from "lucide-react";
import Link from "next/link";

interface OrgAccessDeniedProps {
  reason: "not_found" | "no_access";
  organizationName?: string;
}

/**
 * Component displayed when a user tries to access an organization they don't have access to
 */
export default function OrgAccessDenied({ reason, organizationName }: OrgAccessDeniedProps) {
  return (
    <div className="flex min-h-full flex-1 items-center justify-center bg-gradient-to-br from-primary/5 via-background to-muted/20 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-4">
          <div className="mx-auto w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center">
            {reason === "not_found" ? (
              <AlertCircle className="w-8 h-8 text-destructive" />
            ) : (
              <ShieldX className="w-8 h-8 text-destructive" />
            )}
          </div>
          <div>
            <CardTitle className="text-xl">
              {reason === "not_found" 
                ? "Organization Not Found" 
                : "Access Denied"
              }
            </CardTitle>
            <CardDescription className="mt-2">
              {reason === "not_found" ? (
                "The organization you're looking for doesn't exist or the link may be invalid."
              ) : (
                <>
                  You are not part of{" "}
                  {organizationName ? (
                    <span className="font-medium text-foreground">{organizationName}</span>
                  ) : (
                    "this organization"
                  )}
                  .
                </>
              )}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {reason === "no_access" && (
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50 text-sm">
              <Building2 className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
              <p className="text-muted-foreground">
                To join this organization, please contact the organization owner or admin 
                to send you an invitation.
              </p>
            </div>
          )}
          
          <div className="flex flex-col gap-2">
            <Button asChild className="w-full">
              <Link href="/dashboard">
                <Home className="w-4 h-4 mr-2" />
                Go to Dashboard
              </Link>
            </Button>
            
            {reason === "not_found" && (
              <p className="text-xs text-center text-muted-foreground">
                If you believe this is an error, please check the link and try again.
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

