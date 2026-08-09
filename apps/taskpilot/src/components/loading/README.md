# Loading UX (four lanes)

Use these patterns for every new route and async action. Do not invent ad-hoc spinners.

## Lanes

1. **Route** — nearest `loading.tsx` + `NavigationProgress` (pathname change only; not `router.refresh()`).
2. **Query** — `AsyncBoundary` with shaped skeleton on first load; keep content + subtle busy on refetch.
3. **RQ mutation** — `MutationButton` + `useAppMutation` (or domain hooks in `lib/hooks`).
4. **Imperative async** — `useBusyState` + `Button loading` / `LoadingSpinner` (board, auth, notifications, uploads).

## Rules

- Empty ≠ loading ≠ filter-miss.
- One primary indicator (no overlay + button spinner for the same submit).
- Workspace/board switch: row spinner, not `AuthLoadingOverlay`.
- Auth success / org hop: fullscreen overlay allowed.
- Long ops / destructive: keep dialog open until settle; phased `loadingText`.
- Prefer `LoadingSpinner` over raw `Loader2`.
- `prefers-reduced-motion`: use `motion-reduce:animate-none` on skeletons/spinners where possible.

## Anti-double-indicator

| Moment | Primary |
|---|---|
| Soft nav | NavigationProgress |
| First route data | Segment skeleton |
| Filter refetch | Inline/header busy |
| Dialog submit | MutationButton / Button.loading |
| Workspace switch | Row spinner |
| Auth success | AuthLoadingOverlay |
