'use client'
import { RegisterPage } from '../../../src/pages/Auth'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <RegisterPage params={params} /> }
