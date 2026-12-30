import * as React from 'react'
import { ConvexReactClient } from 'convex/react'
import { ConvexAuthProvider } from '@convex-dev/auth/react'
import { api } from '../../convex/_generated/api'

const CONVEX_URL = import.meta.env.VITE_CONVEX_URL as string | undefined

const convexClient = CONVEX_URL ? new ConvexReactClient(CONVEX_URL) : null

export const hasConvexConfig = Boolean(convexClient)

export function AppProviders({ children }: { children: React.ReactNode }) {
  if (!convexClient) {
    return <>{children}</>
  }

  return (
    <ConvexAuthProvider
      client={convexClient}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}
    >
      {children}
    </ConvexAuthProvider>
  )
}
