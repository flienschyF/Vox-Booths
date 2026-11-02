'use client'
import { ResetPasswordPage } from '../../../src/pages/Auth'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <ResetPasswordPage params={params} /> }
