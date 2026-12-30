import { getLanguageNameFr } from '@/components/LanguageFilter'
import type {
  CategoryOption,
  ChannelStream,
  CountryOption,
  LanguageOption,
  RawCategory,
  RawChannel,
  RawCountry,
  RawFeed,
  RawLanguage,
  RawLogo,
  RawStream,
  TvChannel,
} from '@/types/tv'

const API_BASE = 'https://iptv-org.github.io/api'
const CACHE_DB = 'tvweb-catalog-db'
const CACHE_STORE = 'catalog'
const CACHE_KEY = 'iptv-org-v4'
const CACHE_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

export interface CatalogSnapshot {
  channels: TvChannel[]
  countries: CountryOption[]
  categories: CategoryOption[]
  languages: LanguageOption[]
  updatedAt: number
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function logoScore(l: RawLogo): number {
  let score = 0
  if (!l.feed) score += 100
  if (l.in_use) score += 40

  const tags = (l.tags ?? []).map((t) => t.toLowerCase())
  if (
    tags.includes('white') ||
    tags.includes('darkbackground') ||
    tags.includes('dark-background') ||
    tags.includes('official')
  ) {
    score += 35
  }
  if (tags.includes('color') || tags.includes('colored')) score += 15
  if (tags.includes('black') || tags.includes('dark')) score -= 45

  const url = l.url.toLowerCase()
  if (url.includes('upload.wikimedia.org')) score += 25
  if (l.format?.toUpperCase() === 'SVG' || url.endsWith('.svg')) score += 15
  if (url.includes('i.imgur.com')) score += 10
  if (url.includes('wikia.nocookie.net')) score -= 25

  return score
}

function qualityScore(stream: ChannelStream): number {
  let score = 0
  const urlLower = stream.url.toLowerCase()
  if (urlLower.startsWith('https://')) score += 40
  if (urlLower.includes('.m3u8')) score += 20
  else if (urlLower.includes('.mpd')) score += 10

  const metaText = `${stream.title ?? ''} ${(stream.labels ?? []).join(' ')}`.toLowerCase()
  if (metaText.includes('geo-blocked') || metaText.includes('geoblocked')) {
    score -= 80
  }
  if (metaText.includes('not 24/7')) {
    score -= 30
  }

  if (!stream.quality) return score
  const match = stream.quality.match(/(\d{3,4})p/i)
  if (match) {
    score += Math.min(Number(match[1]), 2160) / 10
  }
  return score
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(CACHE_DB, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(CACHE_STORE)) {
          db.createObjectStore(CACHE_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function readCachedCatalog(): Promise<CatalogSnapshot | null> {
  const db = await openCacheDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE, 'readonly')
      const req = tx.objectStore(CACHE_STORE).get(CACHE_KEY)
      req.onsuccess = () => {
        const data = req.result as CatalogSnapshot | undefined
        if (data && Date.now() - data.updatedAt < CACHE_TTL_MS && data.channels.length > 0) {
          resolve(data)
        } else {
          resolve(null)
        }
      }
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function writeCachedCatalog(snapshot: CatalogSnapshot): Promise<void> {
  const db = await openCacheDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CACHE_STORE, 'readwrite')
      tx.objectStore(CACHE_STORE).put(snapshot, CACHE_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    } catch {
      resolve()
    }
  })
}

async function fetchJson<T>(endpoint: string): Promise<T> {
  const res = await fetch(`${API_BASE}/${endpoint}`)
  if (!res.ok) {
    throw new Error(`Impossible de charger ${endpoint} (HTTP ${res.status})`)
  }
  return (await res.json()) as T
}

export async function loadIptvCatalog(options?: {
  forceRefresh?: boolean
  onProgress?: (label: string) => void
}): Promise<CatalogSnapshot> {
  if (!options?.forceRefresh) {
    options?.onProgress?.('Vérification du cache local…')
    const cached = await readCachedCatalog()
    if (cached) {
      return cached
    }
  }

  options?.onProgress?.('Téléchargement du catalogue iptv-org…')

  const [
    rawChannels,
    rawStreams,
    rawCountries,
    rawLogos,
    rawCategories,
    rawFeeds,
    rawLanguages,
  ] = await Promise.all([
    fetchJson<RawChannel[]>('channels.json'),
    fetchJson<RawStream[]>('streams.json'),
    fetchJson<RawCountry[]>('countries.json'),
    fetchJson<RawLogo[]>('logos.json'),
    fetchJson<RawCategory[]>('categories.json'),
    fetchJson<RawFeed[]>('feeds.json').catch(() => [] as RawFeed[]),
    fetchJson<RawLanguage[]>('languages.json').catch(() => [] as RawLanguage[]),
  ])

  options?.onProgress?.('Indexation des chaînes, pays et langues…')

  const countryNameByCode = new Map<string, string>()
  const countryLangsByCode = new Map<string, string[]>()
  for (const c of rawCountries) {
    const code = c.code.toUpperCase()
    countryNameByCode.set(code, c.name)
    if (Array.isArray(c.languages) && c.languages.length > 0) {
      countryLangsByCode.set(
        code,
        c.languages.map((l) => l.toLowerCase()),
      )
    }
  }

  const categoryNameById = new Map<string, string>()
  for (const cat of rawCategories) {
    categoryNameById.set(cat.id.toLowerCase(), cat.name)
  }

  const languageNameByCode = new Map<string, string>()
  for (const lang of rawLanguages) {
    if (lang.code && lang.name) {
      languageNameByCode.set(lang.code.toLowerCase(), lang.name)
    }
  }

  // Index spoken languages per feed (`channel::feedId`) and per channel
  const feedLangsByKey = new Map<string, string[]>()
  const channelFeedLangs = new Map<string, Set<string>>()
  for (const f of rawFeeds) {
    if (!f.channel || !Array.isArray(f.languages) || f.languages.length === 0) {
      continue
    }
    const cleanLangs = f.languages
      .map((l) => l.trim().toLowerCase())
      .filter((l) => l.length >= 2)
    if (cleanLangs.length === 0) continue

    if (f.id) {
      feedLangsByKey.set(`${f.channel}::${f.id}`, cleanLangs)
    }
    let chSet = channelFeedLangs.get(f.channel)
    if (!chSet) {
      chSet = new Set<string>()
      channelFeedLangs.set(f.channel, chSet)
    }
    for (const l of cleanLangs) chSet.add(l)
  }

  const bestLogoByChannel = new Map<string, { url: string; score: number }>()
  for (const l of rawLogos) {
    if (!l.channel || !l.url) continue
    const score = logoScore(l)
    const prev = bestLogoByChannel.get(l.channel)
    if (!prev || score > prev.score) {
      bestLogoByChannel.set(l.channel, { url: l.url, score })
    }
  }
  const logoByChannel = new Map<string, string>()
  for (const [chId, entry] of bestLogoByChannel) {
    logoByChannel.set(chId, entry.url)
  }

  const streamsByChannel = new Map<string, ChannelStream[]>()
  for (const s of rawStreams) {
    if (!s.url || !/^https?:\/\//i.test(s.url)) continue
    const key = s.channel || ''
    if (!key) continue
    const streamLangs = s.feed
      ? (feedLangsByKey.get(`${key}::${s.feed}`) ?? [])
      : []
    const list = streamsByChannel.get(key) ?? []
    list.push({
      url: s.url,
      quality: s.quality ?? null,
      userAgent: s.user_agent ?? null,
      referrer: s.referrer ?? null,
      title: s.title ?? null,
      labels: s.labels ?? [],
      languages: streamLangs,
    })
    streamsByChannel.set(key, list)
  }

  const channels: TvChannel[] = []
  const countryCounts = new Map<string, number>()
  const categoryCounts = new Map<string, number>()
  const languageCounts = new Map<string, number>()

  for (const ch of rawChannels) {
    if (ch.is_nsfw) continue
    const streams = streamsByChannel.get(ch.id)
    if (!streams || streams.length === 0) continue

    streams.sort((a, b) => qualityScore(b) - qualityScore(a))

    const countryCode = (ch.country || 'INT').toUpperCase()
    const countryName = countryNameByCode.get(countryCode) ?? countryCode
    const cats = (ch.categories ?? []).filter((c) => c !== 'xxx')
    const altNames = ch.alt_names ?? []

    // Resolve spoken languages from playable streams -> channel feeds -> country fallback
    const langSet = new Set<string>()
    for (const st of streams) {
      for (const l of st.languages) langSet.add(l)
    }
    if (langSet.size === 0) {
      const fromFeeds = channelFeedLangs.get(ch.id)
      if (fromFeeds) {
        for (const l of fromFeeds) langSet.add(l)
      }
    }
    if (langSet.size === 0) {
      const fromCountry = countryLangsByCode.get(countryCode)
      if (fromCountry) {
        for (const l of fromCountry) langSet.add(l)
      }
    }
    const chLanguages = Array.from(langSet)

    countryCounts.set(countryCode, (countryCounts.get(countryCode) ?? 0) + 1)
    for (const cat of cats) {
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1)
    }
    for (const langCode of chLanguages) {
      languageCounts.set(langCode, (languageCounts.get(langCode) ?? 0) + 1)
    }

    const langSearchTokens = chLanguages
      .map((code) => {
        const en = languageNameByCode.get(code) ?? ''
        const fr = getLanguageNameFr(code, en)
        return `${code} ${en} ${fr}`
      })
      .join(' ')

    channels.push({
      id: ch.id,
      name: ch.name,
      altNames,
      countryCode,
      countryName,
      categories: cats,
      languages: chLanguages,
      logo: logoByChannel.get(ch.id) ?? null,
      website: ch.website ?? null,
      streams,
      source: 'iptv-org',
      searchIndex: normalizeText(
        `${ch.name} ${altNames.join(' ')} ${countryName} ${countryCode} ${cats.join(' ')} ${langSearchTokens}`,
      ),
    })
  }

  channels.sort((a, b) => a.name.localeCompare(b.name, 'fr'))

  const countries: CountryOption[] = Array.from(countryCounts.entries())
    .map(([code, count]) => ({
      code,
      name: countryNameByCode.get(code) ?? code,
      count,
    }))
    .sort((a, b) => b.count - a.count)

  const categories: CategoryOption[] = Array.from(categoryCounts.entries())
    .map(([id, count]) => ({
      id,
      name: categoryNameById.get(id) ?? id,
      count,
    }))
    .sort((a, b) => b.count - a.count)

  const languages: LanguageOption[] = Array.from(languageCounts.entries())
    .map(([code, count]) => ({
      code,
      name: languageNameByCode.get(code) ?? code,
      count,
    }))
    .sort((a, b) => b.count - a.count)

  const snapshot: CatalogSnapshot = {
    channels,
    countries,
    categories,
    languages,
    updatedAt: Date.now(),
  }

  await writeCachedCatalog(snapshot)
  return snapshot
}

export function normalizeSearchQuery(q: string): string {
  return normalizeText(q.trim())
}
