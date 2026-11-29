"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { onSwitchInAnotherTab } from "@/lib/workspace-events";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ThemeProvider } from "next-themes";
import { ProductTourProvider } from "@/components/tour/ProductTourProvider";
import { NavigationProgress } from "@/components/loading";
import { NavigationTracker } from "@/components/layout/NavigationTracker";
import { ThemeSync } from "@/components/theme/ThemeSync";
import { ThemedToaster } from "@/components/theme/ThemedToaster";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // With SSR, we usually want to set some default staleTime
        // above 0 to avoid refetching immediately on the client
        staleTime: 60 * 1000,
        refetchOnWindowFocus: false,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined = undefined;

function getQueryClient() {
  if (typeof window === "undefined") {
    // Server: always make a new query client
    return makeQueryClient();
  } else {
    // Browser: make a new query client if we don't already have one
    // This is very important so we don't re-make a new client if React
    // suspends during the initial render. This may not be needed if we
    // have a suspense boundary BELOW the creation of the query client
    if (!browserQueryClient) browserQueryClient = makeQueryClient();
    return browserQueryClient;
  }
}

/**
 * A workspace switched in another tab is this tab's switch too — the active
 * workspace is the account's. Everything cached for the old one is dropped and
 * the page's server data read again, so no screen keeps showing it beside
 * stores (the catalogue, the Ask assistant) that have already moved.
 */
function WorkspaceSwitchSync({ queryClient }: { readonly queryClient: QueryClient }) {
  const router = useRouter();
  useEffect(
    () =>
      onSwitchInAnotherTab(() => {
        void queryClient.resetQueries();
        router.refresh();
      }),
    [queryClient, router]
  );
  return null;
}

export default function Providers({ children }: { readonly children: React.ReactNode }) {
  const queryClient = getQueryClient();

  return (
    <QueryClientProvider client={queryClient}>
      <WorkspaceSwitchSync queryClient={queryClient} />
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
        <ThemeSync />
        <NavigationProgress />
        <NavigationTracker />
        <ProductTourProvider>{children}</ProductTourProvider>
        <ThemedToaster />
        <ReactQueryDevtools initialIsOpen={false} />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

