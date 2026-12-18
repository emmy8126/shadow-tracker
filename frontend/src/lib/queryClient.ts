import { QueryClient } from "@tanstack/react-query";

// Exported so lib/session can wipe it at session boundaries — cached data outlives logout.
// Live sync between devices: every visible query re-polls every few seconds, and on tab focus.
export const LIVE_INTERVAL_MS = 4000;
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchInterval: LIVE_INTERVAL_MS, refetchIntervalInBackground: false, refetchOnWindowFocus: true },
  },
});
