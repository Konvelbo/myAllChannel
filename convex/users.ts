import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { vGoogleProfile } from '@convex-dev/auth/methods/google/server'
import { components } from './_generated/api'
import { internalMutation, mutation, query } from './_generated/server'

export const createUserPassword = internalMutation({
  args: {
    method: v.object({
      name: v.literal('usernamePassword'),
      profile: v.object({}),
    }),
  },
  returns: v.id('users'),
  handler: async (ctx) => {
    return await ctx.db.insert('users', {
      provider: 'usernamePassword',
      createdAt: Date.now(),
      lastSignInAt: Date.now(),
    })
  },
})

export const createUserGoogle = internalMutation({
  args: {
    method: v.object({
      name: v.literal('google'),
      profile: vGoogleProfile,
    }),
  },
  returns: v.id('users'),
  handler: async (ctx, args) => {
    const { profile } = args.method
    return await ctx.db.insert('users', {
      name: profile.name,
      email: profile.email,
      picture: profile.picture,
      provider: 'google',
      createdAt: Date.now(),
      lastSignInAt: Date.now(),
    })
  },
})

export const onGoogleSignIn = internalMutation({
  args: {
    method: v.object({
      name: v.literal('google'),
      profile: vGoogleProfile,
    }),
    userId: v.id('users'),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { profile } = args.method
    await ctx.db.patch(args.userId, {
      name: profile.name,
      email: profile.email,
      picture: profile.picture,
      lastSignInAt: Date.now(),
    })
    return null
  },
})

export const updateProfile = mutation({
  args: {
    name: v.string(),
    email: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) {
      throw new Error('Connexion requise.')
    }

    const cleanName = args.name.trim()
    if (cleanName.length < 2 || cleanName.length > 120) {
      throw new Error('Nom complet invalide (2 à 120 caractères).')
    }

    const existing = await ctx.db.get(userId)
    if (!existing) {
      throw new Error('Utilisateur introuvable.')
    }

    const patch: { name: string; email?: string } = { name: cleanName }
    if (args.email !== undefined && existing.provider === 'usernamePassword') {
      const cleanEmail = args.email.trim().toLowerCase()
      if (
        cleanEmail.length > 160 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
      ) {
        throw new Error('Adresse e-mail invalide.')
      }
      patch.email = cleanEmail
    }

    await ctx.db.patch(userId, patch)
    return null
  },
})

export const currentUser = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (userId === null) {
      return null
    }
    const [user, username] = await Promise.all([
      ctx.db.get(userId),
      ctx.runQuery(components.authUsername.public.getUsername, {
        userId,
      }),
    ])
    if (!user) return null
    return {
      id: user._id,
      displayName: user.name ?? username ?? user.email ?? 'Utilisateur',
      username: username ?? null,
      email: user.email ?? null,
      picture: user.picture ?? null,
      provider: user.provider,
    }
  },
})
