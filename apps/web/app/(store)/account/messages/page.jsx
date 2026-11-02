'use client'
import { AccountMessages } from '../../../../src/views/Account'
import { RequireRole } from '../../../../src/components/Guards'
import { useRoute } from '../../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <RequireRole><AccountMessages /></RequireRole> }
