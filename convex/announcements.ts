import { v } from 'convex/values'
import { internalMutation, query } from './_generated/server'

const MAX_ACTIVE_ANNOUNCEMENTS = 5

function assertSafeHttpsUrl(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length === 0 || trimmed.length > 1000) {
    throw new Error('URL invalide.')
  }
  if (!/^https:\/\//i.test(trimmed)) {
    throw new Error('Seuls les liens HTTPS sont autorisés dans un communiqué.')
  }
  return trimmed
}

export const listActive = query({
  args: {},
  handler: async (ctx) => {
    const docs = await ctx.db
      .query('announcements')
      .withIndex('by_active_published', (q) => q.eq('active', true))
      .order('desc')
      .take(MAX_ACTIVE_ANNOUNCEMENTS)

    return docs.map((doc) => ({
      id: doc._id,
      title: doc.title,
      body: doc.body,
      kind: doc.kind,
      actionLabel: doc.actionLabel ?? null,
      actionUrl: doc.actionUrl ?? null,
      publishedAt: doc.publishedAt,
    }))
  },
})

/**
 * Publie un communiqué visible en temps réel par tous les utilisateurs.
 * Mutation interne uniquement (appelable par le mainteneur depuis Convex Dashboard ou CLI).
 */
export const publish = internalMutation({
  args: {
    title: v.string(),
    body: v.string(),
    kind: v.union(
      v.literal('update'),
      v.literal('feature'),
      v.literal('announcement'),
    ),
    actionLabel: v.optional(v.string()),
    actionUrl: v.optional(v.string()),
  },
  returns: v.id('announcements'),
  handler: async (ctx, args) => {
    const title = args.title.trim()
    const body = args.body.trim()
    if (title.length < 2 || title.length > 140) {
      throw new Error('Titre invalide (2 à 140 caractères).')
    }
    if (body.length < 2 || body.length > 600) {
      throw new Error('Message invalide (2 à 600 caractères).')
    }

    const actionUrl = args.actionUrl
      ? assertSafeHttpsUrl(args.actionUrl)
      : undefined
    const actionLabel = args.actionLabel?.trim().slice(0, 60) || undefined

    return await ctx.db.insert('announcements', {
      title,
      body,
      kind: args.kind,
      actionLabel,
      actionUrl,
      publishedAt: Date.now(),
      active: true,
    })
  },
})

export const archive = internalMutation({
  args: {
    id: v.id('announcements'),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.id)
    if (existing) {
      await ctx.db.patch(args.id, { active: false })
    }
    return null
  },
})
