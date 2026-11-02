'use client'
import { LoginPage } from '../../../src/views/Auth'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <LoginPage params={params} /> }
