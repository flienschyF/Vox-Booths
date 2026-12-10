/**
 * Homepage Bazaar Day data. Bazaar Days come from the API; live status, store hours and the hero maker are still
 * TEMPORARY mock data (no API yet). The shape (HomepageBazaarData) stays when those get an API.
 * Shops are referenced by slug and joined with real /api/shops data on the page, so unknown slugs are skipped.
 * No prices here: prices only ever come from the backend.
 */
import { dayWhen, getBazaarDays, getNextBazaarDay, monthKey, type BazaarDay } from '../bazaarDays'

export interface BazaarEvent {
  id: string
  name: string
  /** ISO timestamps. */
  startsAt: string
  endsAt: string
  /** Display label from the backend, e.g. "10 am – 4 pm ET". */
  timeLabel: string
  boothCount: number
  blurb?: string
  /** Links that will exist once the Bazaar Day pages ship; null hides the button. */
  boothMapUrl?: string | null
  calendarUrl?: string | null
}

export interface LiveBooth {
  shopSlug: string
  /** What the maker is doing right now, e.g. "Throwing mugs". */
  activity: string
}

export interface StoreHours {
  shopSlug: string
  /** Display label, e.g. "10 am – 2 pm ET". */
  hoursLabel: string
  /** Display label for when the booth goes live next, e.g. "2 pm ET". */
  opensLabel: string
  liveNow: boolean
}

export interface HeroMaker {
  shopSlug: string
  photo: string
  alt: string
}

export interface HomepageBazaarData {
  nextEvent: BazaarEvent | null
  heroMaker: HeroMaker | null
  /** Up to 3 booths that are live right now. */
  liveBooths: LiveBooth[]
  /** This month's Bazaar Days, in date order. */
  monthEvents: BazaarEvent[]
  storeHoursToday: StoreHours[]
}

/** "10 AM – 4 PM ET" from dayWhen's "Sat, Dec 12 · 10 AM – 4 PM ET". */
const timeOnly = (day: BazaarDay) => { const w = dayWhen(day); const i = w.indexOf(' · '); return i < 0 ? w : w.slice(i + 3) }

/** A published Bazaar Day from the API in the shape the homepage sections render. */
export function toHomepageEvent(day: BazaarDay): BazaarEvent {
  return {
    id: day.id,
    name: day.name,
    startsAt: day.startsAt,
    endsAt: day.endsAt,
    timeLabel: timeOnly(day),
    boothCount: day.claimedCount,
    blurb: day.theme ?? undefined,
    boothMapUrl: null,
    calendarUrl: null,
  }
}

// Bazaar Days come from the API (GET /api/bazaar-days/next and ?month=). Live status, store hours and the hero photo
// have no API yet and stay mocked below.
export async function getHomepageBazaarData(now: Date = new Date()): Promise<HomepageBazaarData> {
  const [next, month] = await Promise.all([
    getNextBazaarDay().catch((e: any) => { if (e?.status === 404) return null; throw e }),
    getBazaarDays(monthKey(now)),
  ])
  const monthEvents = [...month].filter((d) => d.status === 'published')
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).map(toHomepageEvent)
  return {
    nextEvent: next ? toHomepageEvent(next) : null,
    heroMaker: { shopSlug: 'blue-ridge-clayworks', photo: '/images/hero/winter-makers-bazaar.webp', alt: 'A lantern-lit indoor winter makers market: booths of spices, textiles, ceramics and prints under a glass roof, with shoppers browsing' },
    liveBooths: [
      { shopSlug: 'blue-ridge-clayworks', activity: 'Throwing mugs' },
      { shopSlug: 'indigo-and-oak', activity: 'Dyeing linen' },
      { shopSlug: 'loom-and-thread', activity: 'Weaving a throw' },
    ],
    monthEvents,
    storeHoursToday: [
      { shopSlug: 'blue-ridge-clayworks', hoursLabel: '9 am – 1 pm ET', opensLabel: '9 am ET', liveNow: true },
      { shopSlug: 'indigo-and-oak', hoursLabel: '10 am – 3 pm ET', opensLabel: '10 am ET', liveNow: true },
      { shopSlug: 'loom-and-thread', hoursLabel: '11 am – 4 pm ET', opensLabel: '11 am ET', liveNow: true },
      { shopSlug: 'green-mountain-woodshop', hoursLabel: '2 – 6 pm ET', opensLabel: '2 pm ET', liveNow: false },
      { shopSlug: 'shenandoah-basket-co', hoursLabel: '5 – 8 pm ET', opensLabel: '5 pm ET', liveNow: false },
    ],
  }
}
