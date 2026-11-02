export function useRouterBridge(): unknown
export function useRoute(): { pathname: string; params: URLSearchParams; key: string }
export function href(path: string): string
export function navigate(path: string, options?: { replace?: boolean }): void
export function match(pattern: string, pathname: string): Record<string, string> | null
export function withQuery(path: string, query: Record<string, unknown>): string
