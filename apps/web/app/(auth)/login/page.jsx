'use client'
import { LoginPage } from '../../../src/pages/Auth'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <LoginPage params={params} /> }
