'use client'
import { AccountSaved } from '../../../../src/pages/Account'
import { useRoute } from '../../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <AccountSaved /> }
