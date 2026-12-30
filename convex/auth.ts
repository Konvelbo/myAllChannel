import { setupConvexAuth } from '@convex-dev/auth/server'
import { setupUsernamePassword } from '@convex-dev/auth/methods/username-password/server'
import { setupGoogle } from '@convex-dev/auth/methods/google/server'
import { components, internal } from './_generated/api'
import { query } from './_generated/server'

const auth = setupConvexAuth({ component: components.auth })

export const { signOut, refreshSession, isAuthenticated } = auth

export const {
  signUpWithUsernamePassword,
  signInWithUsernamePassword,
  changePassword,
} = setupUsernamePassword(auth, {
  component: components.authPassword,
  usernameComponent: components.authUsername,
}).attachUserCallbacks({
  createUser: internal.users.createUserPassword,
})

export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(
  auth,
  {
    component: components.authGoogle,
    allowedRedirectOrigins: [
      'http://localhost:1420',
      'http://127.0.0.1:43123',
      'http://tauri.localhost',
    ],
  },
).attachUserCallbacks({
  createUser: internal.users.createUserGoogle,
  onSignIn: internal.users.onGoogleSignIn,
})

export const isGoogleConfigured = query({
  args: {},
  handler: async () => {
    const clientId = process.env.AUTH_GOOGLE_CLIENT_ID ?? ''
    const clientSecret = process.env.AUTH_GOOGLE_CLIENT_SECRET ?? ''
    return (
      clientId.length > 0 &&
      clientSecret.length > 0 &&
      clientId !== 'NOT_CONFIGURED' &&
      clientSecret !== 'NOT_CONFIGURED'
    )
  },
})
