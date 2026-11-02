'use client'
import { ForgotPasswordPage } from '../../../src/pages/Auth'
import { useRoute } from '../../../src/lib/router'
export default function Page() { const { params } = useRoute(); return <ForgotPasswordPage params={params} /> }
