import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { mutation, query } from './_generated/server'

const MAX_FAVORITES = 500
const MAX_HISTORY = 50
const MAX_CUSTOM_PLAYLISTS = 30

function assertSafeHttpUrl(url: string, label: string) {
  const trimmed = url.trim()
  if (trimmed.length === 0 || trimmed.length > 2048) {
    throw new Error(`${label} invalide.`)
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error(`${label} doit utiliser le protocole HTTP ou HTTPS.`)
  }
  return trimmed
}

function assertBoundedString(value: string, max: number, label: string) {
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > max) {
    throw new Error(`${label} invalide (1–${max} caractères).`)
  }
  return trimmed
}

export const getFavorites = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return []

    const items = await ctx.db
      .query('favorites')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    return items.sort((a, b) => b.createdAt - a.createdAt)
  },
})

export const toggleFavorite = mutation({
  args: {
    channelId: v.string(),
    channelName: v.string(),
    country: v.string(),
    logo: v.optional(v.string()),
    streamUrl: v.string(),
    category: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) {
      throw new Error('Connexion requise pour modifier les favoris.')
    }

    const channelId = assertBoundedString(args.channelId, 200, 'Identifiant')
    const existing = await ctx.db
      .query('favorites')
      .withIndex('by_user_channel', (q) =>
        q.eq('userId', userId).eq('channelId', channelId),
      )
      .first()

    if (existing) {
      await ctx.db.delete(existing._id)
      return { favorited: false }
    }

    const currentFavs = await ctx.db
      .query('favorites')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    if (currentFavs.length >= MAX_FAVORITES) {
      throw new Error(`Limite atteinte (${MAX_FAVORITES} favoris maximum).`)
    }

    const channelName = assertBoundedString(args.channelName, 200, 'Nom de chaîne')
    const country = assertBoundedString(args.country, 12, 'Pays')
    const streamUrl = assertSafeHttpUrl(args.streamUrl, 'URL du flux')
    const logo = args.logo ? assertSafeHttpUrl(args.logo, 'Logo') : undefined
    const category = args.category
      ? assertBoundedString(args.category, 80, 'Catégorie')
      : undefined

    await ctx.db.insert('favorites', {
      userId,
      channelId,
      channelName,
      country,
      logo,
      streamUrl,
      category,
      createdAt: Date.now(),
    })
    return { favorited: true }
  },
})

export const getWatchHistory = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return []

    const items = await ctx.db
      .query('watchHistory')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    return items.sort((a, b) => b.watchedAt - a.watchedAt).slice(0, MAX_HISTORY)
  },
})

export const recordWatch = mutation({
  args: {
    channelId: v.string(),
    channelName: v.string(),
    country: v.string(),
    logo: v.optional(v.string()),
    streamUrl: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null

    const channelId = assertBoundedString(args.channelId, 200, 'Identifiant')
    const channelName = assertBoundedString(args.channelName, 200, 'Nom de chaîne')
    const country = assertBoundedString(args.country, 12, 'Pays')
    const streamUrl = assertSafeHttpUrl(args.streamUrl, 'URL du flux')
    const logo = args.logo ? assertSafeHttpUrl(args.logo, 'Logo') : undefined

    const existing = await ctx.db
      .query('watchHistory')
      .withIndex('by_user_channel', (q) =>
        q.eq('userId', userId).eq('channelId', channelId),
      )
      .first()

    if (existing) {
      await ctx.db.patch(existing._id, {
        channelName,
        country,
        logo,
        streamUrl,
        watchedAt: Date.now(),
      })
      return existing._id
    }

    const insertedId = await ctx.db.insert('watchHistory', {
      userId,
      channelId,
      channelName,
      country,
      logo,
      streamUrl,
      watchedAt: Date.now(),
    })

    // Prune oldest history rows beyond MAX_HISTORY so storage stays bounded
    const allHistory = await ctx.db
      .query('watchHistory')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    if (allHistory.length > MAX_HISTORY) {
      const sorted = allHistory.sort((a, b) => b.watchedAt - a.watchedAt)
      for (const stale of sorted.slice(MAX_HISTORY)) {
        await ctx.db.delete(stale._id)
      }
    }

    return insertedId
  },
})

export const clearWatchHistory = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null

    const items = await ctx.db
      .query('watchHistory')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    for (const item of items) {
      await ctx.db.delete(item._id)
    }
    return null
  },
})

export const getCustomPlaylists = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return []

    const items = await ctx.db
      .query('customPlaylists')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    return items.sort((a, b) => b.createdAt - a.createdAt)
  },
})

export const addCustomPlaylist = mutation({
  args: {
    name: v.string(),
    url: v.string(),
    channelCount: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) {
      throw new Error('Connexion requise pour sauvegarder une playlist.')
    }

    const existing = await ctx.db
      .query('customPlaylists')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .collect()
    if (existing.length >= MAX_CUSTOM_PLAYLISTS) {
      throw new Error(`Limite atteinte (${MAX_CUSTOM_PLAYLISTS} playlists maximum).`)
    }

    const name = assertBoundedString(args.name, 120, 'Nom de playlist')
    const url = assertSafeHttpUrl(args.url, 'URL de playlist')
    const channelCount = Math.max(0, Math.min(Math.floor(args.channelCount), 50000))

    return await ctx.db.insert('customPlaylists', {
      userId,
      name,
      url,
      channelCount,
      createdAt: Date.now(),
    })
  },
})

export const removeCustomPlaylist = mutation({
  args: {
    id: v.id('customPlaylists'),
  },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null

    const item = await ctx.db.get(args.id)
    if (item && item.userId === userId) {
      await ctx.db.delete(args.id)
    }
    return null
  },
})
