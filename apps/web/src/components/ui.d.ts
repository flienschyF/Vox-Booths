import type { ComponentType, ReactNode } from 'react'
import type { Resource } from '../lib/useResource'

export function LoadingGrid(props: { count?: number }): ReactNode
export function LoadingBlock(props: { label?: string }): ReactNode
export function ErrorState(props: { error: any; onRetry?: () => void; title?: string }): ReactNode
export function EmptyState(props: { icon?: ComponentType<any>; title: ReactNode; body?: ReactNode; action?: ReactNode }): ReactNode
export function Async<T>(props: { resource: Resource<T>; loading?: ReactNode; errorTitle?: string; children: (data: T) => ReactNode }): ReactNode
export function Price(props: { cents: number; compareAtCents?: number | null; from?: boolean; className?: string }): ReactNode
export function FieldError(props: { message?: string; id?: string }): ReactNode
export function FormAlert(props: { error?: any; success?: ReactNode }): ReactNode
export function statusLabel(status: string): string
