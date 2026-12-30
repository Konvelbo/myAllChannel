import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export default defineSchema({
  users: defineTable({
    name: v.optional(v.string()),
    email: v.optional(v.string()),
    picture: v.optional(v.string()),
    provider: v.string(),
    createdAt: v.number(),
    lastSignInAt: v.optional(v.number()),
  }),

  favorites: defineTable({
    userId: v.id('users'),
    channelId: v.string(),
    channelName: v.string(),
    country: v.string(),
    logo: v.optional(v.string()),
    streamUrl: v.string(),
    category: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_channel', ['userId', 'channelId']),

  watchHistory: defineTable({
    userId: v.id('users'),
    channelId: v.string(),
    channelName: v.string(),
    country: v.string(),
    logo: v.optional(v.string()),
    streamUrl: v.string(),
    watchedAt: v.number(),
  })
    .index('by_user', ['userId'])
    .index('by_user_channel', ['userId', 'channelId']),

  customPlaylists: defineTable({
    userId: v.id('users'),
    name: v.string(),
    url: v.string(),
    channelCount: v.number(),
    createdAt: v.number(),
  }).index('by_user', ['userId']),

  announcements: defineTable({
    title: v.string(),
    body: v.string(),
    kind: v.union(
      v.literal('update'),
      v.literal('feature'),
      v.literal('announcement'),
    ),
    actionLabel: v.optional(v.string()),
    actionUrl: v.optional(v.string()),
    publishedAt: v.number(),
    active: v.boolean(),
  }).index('by_active_published', ['active', 'publishedAt']),
})
