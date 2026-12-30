import type { TvChannel } from '@/types/tv'

const MAX_PLAYLIST_CHANNELS = 25000
const MAX_PLAYLIST_CHARS = 15 * 1024 * 1024

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function sanitizeHttpUrl(value: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > 2048) return null
  return /^https?:\/\//i.test(trimmed) ? trimmed : null
}

function extractAttr(line: string, attr: string): string | null {
  const regex = new RegExp(`${attr}="([^"]*)"`, 'i')
  const match = line.match(regex)
  return match?.[1]?.trim() || null
}

export function parseM3UPlaylist(
  content: string,
  playlistName: string,
): TvChannel[] {
  if (content.length > MAX_PLAYLIST_CHARS) {
    throw new Error('Fichier de playlist trop volumineux (limite : 15 Mo).')
  }

  const safePlaylistName = playlistName.trim().slice(0, 120) || 'Playlist'
  const lines = content.split(/\r?\n/)
  const channels: TvChannel[] = []

  let currentName = ''
  let currentId = ''
  let currentLogo: string | null = null
  let currentCountry = 'INT'
  let currentCategory = 'general'
  let currentLanguages: string[] = []
  let currentUa: string | null = null
  let currentRef: string | null = null

  let counter = 0

  for (const rawLine of lines) {
    if (channels.length >= MAX_PLAYLIST_CHANNELS) break

    const line = rawLine.trim()
    if (!line) continue

    if (line.startsWith('#EXTINF:')) {
      currentId = (extractAttr(line, 'tvg-id') ?? '').slice(0, 100)
      currentLogo = sanitizeHttpUrl(extractAttr(line, 'tvg-logo'))
      const countryAttr = extractAttr(line, 'tvg-country')
      currentCountry = countryAttr ? countryAttr.toUpperCase().slice(0, 3) : 'INT'
      const groupAttr = extractAttr(line, 'group-title')
      currentCategory = groupAttr
        ? groupAttr.toLowerCase().slice(0, 60)
        : 'general'
      const langAttr = extractAttr(line, 'tvg-language')
      currentLanguages = langAttr
        ? langAttr
            .split(/[,;/]+/)
            .map((l) => l.trim().toLowerCase().slice(0, 12))
            .filter(Boolean)
        : []

      const commaIndex = line.lastIndexOf(',')
      currentName =
        commaIndex !== -1
          ? line.slice(commaIndex + 1).trim().slice(0, 160)
          : 'Chaîne sans nom'
      currentUa = null
      currentRef = null
      continue
    }

    if (line.startsWith('#EXTVLCOPT:http-user-agent=')) {
      currentUa =
        line.slice('#EXTVLCOPT:http-user-agent='.length).trim().slice(0, 512) ||
        null
      continue
    }

    if (line.startsWith('#EXTVLCOPT:http-referrer=')) {
      currentRef = sanitizeHttpUrl(
        line.slice('#EXTVLCOPT:http-referrer='.length),
      )
      continue
    }

    if (line.startsWith('#')) {
      continue
    }

    const safeStreamUrl = sanitizeHttpUrl(line)
    if (safeStreamUrl) {
      counter += 1
      const name = currentName || `Flux ${counter}`
      const id = currentId
        ? `custom:${safePlaylistName}:${currentId}:${counter}`
        : `custom:${safePlaylistName}:${counter}`

      channels.push({
        id,
        name,
        altNames: [],
        countryCode: currentCountry,
        countryName: currentCountry === 'INT' ? 'Playlist perso' : currentCountry,
        categories: [currentCategory],
        languages: currentLanguages,
        logo: currentLogo,
        website: null,
        streams: [
          {
            url: safeStreamUrl,
            quality: null,
            userAgent: currentUa,
            referrer: currentRef,
            title: safePlaylistName,
            labels: [],
            languages: currentLanguages,
          },
        ],
        source: 'custom',
        playlistName: safePlaylistName,
        searchIndex: normalize(
          `${name} ${currentCountry} ${currentCategory} ${safePlaylistName}`,
        ),
      })

      currentName = ''
      currentId = ''
      currentLogo = null
      currentLanguages = []
      currentUa = null
      currentRef = null
    }
  }

  return channels
}
