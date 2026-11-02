import { Suspense } from 'react'
import { StoreChrome } from '../../src/components/Chrome'
export default function StoreLayout({ children }) { return <Suspense fallback={null}><StoreChrome>{children}</StoreChrome></Suspense> }
