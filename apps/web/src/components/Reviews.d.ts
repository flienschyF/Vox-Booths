import type { ReactNode } from 'react'

export function Stars(props: { value: number | null | undefined; size?: number; label?: boolean; count?: number }): ReactNode
export function StarInput(props: { value: number; onChange: (value: number) => void }): ReactNode
export function VerifiedBadge(props: { compact?: boolean }): ReactNode
export function ReviewList(props: { reviews: any[]; showProduct?: boolean; empty?: ReactNode }): ReactNode
