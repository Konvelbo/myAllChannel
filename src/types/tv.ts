export interface RawChannel {
  id: string
  name: string
  alt_names?: string[]
  network?: string | null
  country: string
  categories?: string[]
  is_nsfw?: boolean
  website?: string | null
}

export interface RawStream {
  channel: string | null
  feed?: string | null
  title?: string | null
  url: string
  quality?: string | null
  labels?: string[]
  user_agent?: string | null
  referrer?: string | null
}

export interface RawCountry {
  name: string
  code: string
  languages?: string[]
  flag?: string
}

export interface RawLogo {
  channel: string
  feed?: string | null
  in_use?: boolean
  tags?: string[]
  format?: string
  url: string
}

export interface RawCategory {
  id: string
  name: string
  description?: string
}

export interface RawFeed {
  channel: string
  id: string
  name?: string | null
  is_main?: boolean
  languages?: string[]
}

export interface RawLanguage {
  code: string
  name: string
}

export interface ChannelStream {
  url: string
  quality: string | null
  userAgent: string | null
  referrer: string | null
  title: string | null
  labels: string[]
  languages: string[]
}

export interface TvChannel {
  id: string
  name: string
  altNames: string[]
  countryCode: string
  countryName: string
  categories: string[]
  languages: string[]
  logo: string | null
  website: string | null
  streams: ChannelStream[]
  source: 'iptv-org' | 'custom'
  playlistName?: string
  /** Pre-computed normalized haystack for instant search */
  searchIndex: string
}

export interface CountryOption {
  code: string
  name: string
  count: number
}

export interface CategoryOption {
  id: string
  name: string
  count: number
}

export interface LanguageOption {
  code: string
  name: string
  count: number
}

export interface CustomPlaylistRecord {
  id: string
  name: string
  url: string
  channels: TvChannel[]
  createdAt: number
}

export interface FavoriteRecord {
  channelId: string
  channelName: string
  country: string
  logo?: string
  streamUrl: string
  category?: string
  createdAt: number
}

export interface WatchHistoryRecord {
  channelId: string
  channelName: string
  country: string
  logo?: string
  streamUrl: string
  watchedAt: number
}
