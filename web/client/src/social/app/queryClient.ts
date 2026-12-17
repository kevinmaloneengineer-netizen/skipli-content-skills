import { QueryClient } from '@tanstack/react-query'

/** Skipli Social's server-state cache. Provided around the whole app (App.tsx) so the sidebar can read counts. */
export const socialQueryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } },
})
