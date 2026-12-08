/**
 * TEMPORARY mock data for the homepage Bazaar Day sections.
 *
 * Bazaar Day events (bazaar_events / event_booths, PR #118), live status and store hours have no API yet.
 * Everything the homepage needs that the API cannot give today comes from getHomepageBazaarData().
 * To switch to the real API, replace the body of that one function; the shape (HomepageBazaarData) stays.
 * Shops are referenced by slug and joined with real /api/shops data on the page, so unknown slugs are skipped.
 * No prices here: prices only ever come from the backend.
 */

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

/** Next `count` Saturdays from `from` at 10:00–16:00 America/New_York (fixed -05:00 offset in the mock). */
function nextSaturdays(from: Date, count: number) {
  const days: Date[] = []
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()))
  while (days.length < count) {
    d.setUTCDate(d.getUTCDate() + 1)
    if (d.getUTCDay() === 6) days.push(new Date(d))
  }
  return days
}

const iso = (day: Date, hourEt: number) => new Date(day.getTime() + (hourEt + 5) * 3600_000).toISOString()

const EVENT_NAMES = ['Winter Makers Bazaar', 'Handmade Holiday Market', 'Last-Minute Gift Bazaar', 'New Year Studio Sale']

// MOCK: replace with GET /api/bazaar-days/home (or the endpoints listed in the PR checklist) once #118 merges.
export async function getHomepageBazaarData(now: Date = new Date()): Promise<HomepageBazaarData> {
  const monthEvents: BazaarEvent[] = nextSaturdays(now, 4).map((day, i) => ({
    id: 'mock-event-' + i,
    name: EVENT_NAMES[i],
    startsAt: iso(day, 10),
    endsAt: iso(day, 16),
    timeLabel: '10 am – 4 pm ET',
    boothCount: [48, 36, 52, 30][i],
    blurb: i === 0 ? 'Walk the booths, talk to the makers live and shop one-of-a-kind pieces straight from their studios.' : undefined,
    boothMapUrl: null,
    calendarUrl: null,
  }))
  return {
    nextEvent: monthEvents[0] ?? null,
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
