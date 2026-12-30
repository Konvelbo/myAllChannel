import * as React from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { parseM3UPlaylist } from '@/lib/m3u'
import { fetchTextCrossOrigin } from '@/lib/tauri'
import type {
  CustomPlaylistRecord,
  FavoriteRecord,
  TvChannel,
  WatchHistoryRecord,
} from '@/types/tv'

const LS_LOCAL_PLAYLISTS = 'myallchannel:local-playlists:v1'

function readLocalPlaylists(): CustomPlaylistRecord[] {
  try {
    const raw = localStorage.getItem(LS_LOCAL_PLAYLISTS)
    if (!raw) return []
    return JSON.parse(raw) as CustomPlaylistRecord[]
  } catch {
    return []
  }
}

export function useUserLibrary(isAuthenticated: boolean) {
  const remoteFavorites = useQuery(
    api.tv.getFavorites,
    isAuthenticated ? {} : 'skip',
  )
  const remoteHistory = useQuery(
    api.tv.getWatchHistory,
    isAuthenticated ? {} : 'skip',
  )
  const remotePlaylistsMeta = useQuery(
    api.tv.getCustomPlaylists,
    isAuthenticated ? {} : 'skip',
  )

  const toggleFavoriteMut = useMutation(api.tv.toggleFavorite)
  const recordWatchMut = useMutation(api.tv.recordWatch)
  const addPlaylistMut = useMutation(api.tv.addCustomPlaylist)
  const removePlaylistMut = useMutation(api.tv.removeCustomPlaylist)

  const [localPlaylists, setLocalPlaylists] = React.useState<
    CustomPlaylistRecord[]
  >(() => readLocalPlaylists())
  const [hydratedRemotePlaylists, setHydratedRemotePlaylists] = React.useState<
    CustomPlaylistRecord[]
  >([])

  React.useEffect(() => {
    try {
      localStorage.setItem(LS_LOCAL_PLAYLISTS, JSON.stringify(localPlaylists))
    } catch {
      // Ignore quota errors
    }
  }, [localPlaylists])

  // Hydrate saved URL playlists from Convex when signed in
  React.useEffect(() => {
    if (!isAuthenticated || !remotePlaylistsMeta) {
      setHydratedRemotePlaylists([])
      return
    }

    let cancelled = false
    async function loadRemote() {
      if (!remotePlaylistsMeta) return
      const loaded: CustomPlaylistRecord[] = []
      for (const meta of remotePlaylistsMeta) {
        if (meta.url.startsWith('local://')) continue
        try {
          const text = await fetchTextCrossOrigin(meta.url)
          const channels = parseM3UPlaylist(text, meta.name)
          if (channels.length > 0) {
            loaded.push({
              id: meta._id,
              name: meta.name,
              url: meta.url,
              channels,
              createdAt: meta.createdAt,
            })
          }
        } catch {
          // Skip unreachable remote M3U
        }
      }
      if (!cancelled) {
        setHydratedRemotePlaylists(loaded)
      }
    }

    void loadRemote()
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, remotePlaylistsMeta])

  const favorites: FavoriteRecord[] = React.useMemo(() => {
    if (!isAuthenticated || !remoteFavorites) return []
    return remoteFavorites.map((f) => ({
      channelId: f.channelId,
      channelName: f.channelName,
      country: f.country,
      logo: f.logo,
      streamUrl: f.streamUrl,
      category: f.category,
      createdAt: f.createdAt,
    }))
  }, [isAuthenticated, remoteFavorites])

  const history: WatchHistoryRecord[] = React.useMemo(() => {
    if (!isAuthenticated || !remoteHistory) return []
    return remoteHistory.map((h) => ({
      channelId: h.channelId,
      channelName: h.channelName,
      country: h.country,
      logo: h.logo,
      streamUrl: h.streamUrl,
      watchedAt: h.watchedAt,
    }))
  }, [isAuthenticated, remoteHistory])

  const customPlaylists = React.useMemo(() => {
    const remoteUrls = new Set(hydratedRemotePlaylists.map((p) => p.url))
    const uniqueLocals = localPlaylists.filter((p) => !remoteUrls.has(p.url))
    return [...hydratedRemotePlaylists, ...uniqueLocals]
  }, [hydratedRemotePlaylists, localPlaylists])

  const favoriteIds = React.useMemo(
    () => new Set(favorites.map((f) => f.channelId)),
    [favorites],
  )

  const toggleFavorite = React.useCallback(
    async (channel: TvChannel) => {
      if (!isAuthenticated) return
      const firstStream = channel.streams[0]?.url ?? ''
      await toggleFavoriteMut({
        channelId: channel.id,
        channelName: channel.name,
        country: channel.countryCode,
        logo: channel.logo ?? undefined,
        streamUrl: firstStream,
        category: channel.categories[0],
      })
    },
    [isAuthenticated, toggleFavoriteMut],
  )

  const recordWatch = React.useCallback(
    async (channel: TvChannel) => {
      if (!isAuthenticated) return
      const firstStream = channel.streams[0]?.url ?? ''
      try {
        await recordWatchMut({
          channelId: channel.id,
          channelName: channel.name,
          country: channel.countryCode,
          logo: channel.logo ?? undefined,
          streamUrl: firstStream,
        })
      } catch {
        // Ignore transient watch-log errors
      }
    },
    [isAuthenticated, recordWatchMut],
  )

  const addCustomPlaylist = React.useCallback(
    async (playlist: CustomPlaylistRecord) => {
      if (isAuthenticated && !playlist.url.startsWith('local://')) {
        try {
          const id = await addPlaylistMut({
            name: playlist.name,
            url: playlist.url,
            channelCount: playlist.channels.length,
          })
          setHydratedRemotePlaylists((prev) => [
            { ...playlist, id },
            ...prev.filter((p) => p.id !== id),
          ])
          return
        } catch {
          // Fall back to local storage
        }
      }
      setLocalPlaylists((prev) => [playlist, ...prev])
    },
    [isAuthenticated, addPlaylistMut],
  )

  const removeCustomPlaylist = React.useCallback(
    async (id: string) => {
      setLocalPlaylists((prev) => prev.filter((p) => p.id !== id))
      setHydratedRemotePlaylists((prev) => prev.filter((p) => p.id !== id))
      if (isAuthenticated && !id.startsWith('pl-')) {
        try {
          await removePlaylistMut({ id: id as Id<'customPlaylists'> })
        } catch {
          // Ignore delete errors
        }
      }
    },
    [isAuthenticated, removePlaylistMut],
  )

  return {
    favorites,
    favoriteIds,
    history,
    customPlaylists,
    toggleFavorite,
    recordWatch,
    addCustomPlaylist,
    removeCustomPlaylist,
  }
}
