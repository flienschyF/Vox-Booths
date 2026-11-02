import { Suspense } from 'react'
import { StoreChrome } from '../src/components/Chrome'
import { NotFound } from '../src/views/Help'
export default function Missing() { return <Suspense fallback={null}><StoreChrome><NotFound /></StoreChrome></Suspense> }
