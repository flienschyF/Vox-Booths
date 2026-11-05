// API response shapes are documented in docs/API_CONTRACT.md; typed loosely until shared Zod schemas land.
export const api: any
export class ApiError extends Error {
  status: number
  code: string
  details?: { field?: string; message: string }[]
}
