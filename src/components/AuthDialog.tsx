import * as React from 'react'
import { useConvex, useConvexAuth, useMutation, useQuery } from 'convex/react'
import { useAuthActions } from '@convex-dev/auth/react'
import {
  useSignInWithUsernamePassword,
  useSignUpWithUsernamePassword,
} from '@convex-dev/auth/methods/username-password/react'
import {
  useOauth,
  useSignInWithGoogle,
} from '@convex-dev/auth/methods/google/react'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { api } from '../../convex/_generated/api'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  getTauriOAuthRedirectUrl,
  isTauriRuntime,
  runTauriGoogleOAuthLoopback,
} from '@/lib/tauri'
import { cn } from '@/lib/utils'

export type AuthMode = 'sign-in' | 'sign-up'

interface AuthDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: AuthMode
  onModeChange: (mode: AuthMode) => void
  reason?: string | null
}

function GoogleLogo({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

function mapAuthErrorToFrench(
  userError: {
    error: string
    minimumLength?: number
    maximumLength?: number
    retryAfterMs?: number
  },
): string {
  switch (userError.error) {
    case 'USERNAME_TAKEN':
      return 'Un compte existe déjà avec cette adresse e-mail. Connecte-toi plutôt.'
    case 'USERNAME_TOO_SHORT':
      return 'Adresse e-mail trop courte.'
    case 'USERNAME_TOO_LONG':
      return 'Adresse e-mail trop longue.'
    case 'USERNAME_HAS_INVALID_CHARACTERS':
      return 'Adresse e-mail invalide.'
    case 'USERNAME_HAS_SURROUNDING_WHITESPACE':
      return 'Retire les espaces autour de ton adresse e-mail.'
    case 'PASSWORD_TOO_SHORT':
      return `Mot de passe trop court (minimum ${userError.minimumLength ?? 8} caractères).`
    case 'PASSWORD_TOO_LONG':
      return `Mot de passe trop long (maximum ${userError.maximumLength ?? 128} caractères).`
    case 'PASSWORD_TOO_COMMON':
      return 'Ce mot de passe est trop courant. Choisis-en un plus sécurisé.'
    case 'PASSWORD_HAS_SURROUNDING_WHITESPACE':
      return 'Le mot de passe ne doit pas commencer ni finir par un espace.'
    case 'USER_NOT_FOUND':
      return 'Aucun compte trouvé avec cette adresse e-mail.'
    case 'INVALID_CREDENTIALS':
      return 'Adresse e-mail ou mot de passe incorrect.'
    case 'RATE_LIMITED':
      return 'Trop de tentatives. Patiente quelques instants avant de réessayer.'
    case 'ACCESS_DENIED':
      return 'Connexion Google annulée.'
    case 'EXPIRED':
      return 'La session de connexion Google a expiré. Réessaie.'
    case 'INVALID_FLOW':
      return 'Le lien de retour Google est invalide ou déjà utilisé.'
    default:
      return 'Une erreur est survenue pendant la connexion. Réessaie.'
  }
}

export function AuthDialog({
  open,
  onOpenChange,
  mode,
  onModeChange,
  reason,
}: AuthDialogProps) {
  const { isAuthenticated } = useConvexAuth()
  const convex = useConvex()
  const { setSession } = useAuthActions()
  const isGoogleConfigured = useQuery(api.auth.isGoogleConfigured)
  const updateProfile = useMutation(api.users.updateProfile)

  const { signIn: signInPassword, pending: signInPending } =
    useSignInWithUsernamePassword(api.auth)
  const { signUp: signUpPassword, pending: signUpPending } =
    useSignUpWithUsernamePassword(api.auth)
  const { signIn: signInGoogleWeb } = useSignInWithGoogle(api.auth)
  const { flowError } = useOauth()

  const [fullName, setFullName] = React.useState('')
  const [email, setEmail] = React.useState('')
  const [password, setPassword] = React.useState('')
  const [confirmPassword, setConfirmPassword] = React.useState('')
  const [showPassword, setShowPassword] = React.useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false)
  const [googlePending, setGooglePending] = React.useState(false)
  const [profileSaving, setProfileSaving] = React.useState(false)
  const [pendingProfile, setPendingProfile] = React.useState<{
    name: string
    email: string
  } | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [googleSetupNote, setGoogleSetupNote] = React.useState(false)

  const isBusy = signInPending || signUpPending || googlePending || profileSaving

  // Persist full name & email on the user document once Convex Auth session is active
  React.useEffect(() => {
    if (!isAuthenticated || !pendingProfile) return
    let cancelled = false
    setProfileSaving(true)
    void updateProfile(pendingProfile)
      .catch(() => {
        // Non-blocking fallback
      })
      .finally(() => {
        if (!cancelled) {
          setPendingProfile(null)
          setProfileSaving(false)
          if (open) onOpenChange(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [isAuthenticated, pendingProfile, updateProfile, open, onOpenChange])

  React.useEffect(() => {
    if (isAuthenticated && !pendingProfile && open) {
      onOpenChange(false)
    }
  }, [isAuthenticated, pendingProfile, open, onOpenChange])

  React.useEffect(() => {
    if (flowError) {
      setError(mapAuthErrorToFrench(flowError))
    }
  }, [flowError])

  React.useEffect(() => {
    setError(null)
    setGoogleSetupNote(false)
  }, [mode, open])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setGoogleSetupNote(false)

    const cleanEmail = email.trim().toLowerCase()
    const cleanFullName = fullName.trim()

    if (mode === 'sign-up') {
      if (cleanFullName.length < 2) {
        setError('Indique ton nom complet (au moins 2 caractères).')
        return
      }
      if (!isValidEmail(cleanEmail)) {
        setError('Indique une adresse e-mail valide.')
        return
      }
      if (password.length < 8) {
        setError('Le mot de passe doit contenir au moins 8 caractères.')
        return
      }
      if (password !== confirmPassword) {
        setError('Les deux mots de passe ne correspondent pas.')
        return
      }

      setPendingProfile({ name: cleanFullName, email: cleanEmail })
      try {
        const result = await signUpPassword({
          username: cleanEmail,
          password,
        })

        if (result.status === 'error') {
          setPendingProfile(null)
          setError(mapAuthErrorToFrench(result.userError))
          return
        }

        setFullName('')
        setEmail('')
        setPassword('')
        setConfirmPassword('')
      } catch {
        setPendingProfile(null)
        setError('Impossible de créer le compte pour le moment. Réessaie.')
      }
      return
    }

    if (!cleanEmail || !password) {
      setError('Remplis ton adresse e-mail et ton mot de passe.')
      return
    }

    try {
      const result = await signInPassword({
        username: cleanEmail,
        password,
      })

      if (result.status === 'error') {
        setError(mapAuthErrorToFrench(result.userError))
        return
      }

      setEmail('')
      setPassword('')
    } catch {
      setError('Impossible de te connecter pour le moment. Réessaie.')
    }
  }

  async function handleGoogleClick() {
    setError(null)
    setGoogleSetupNote(false)

    if (isGoogleConfigured === false) {
      setGoogleSetupNote(true)
      return
    }

    setGooglePending(true)
    try {
      if (isTauriRuntime()) {
        const redirectTo = await getTauriOAuthRedirectUrl()
        const { redirect, state } = await convex.mutation(
          api.auth.startSignInWithGoogle,
          { redirectTo },
        )
        const code = await runTauriGoogleOAuthLoopback(redirect)
        const completion = await convex.mutation(
          api.auth.completeSignInWithGoogle,
          { code, state },
        )
        if (completion.status === 'error') {
          setError('La connexion Google a expiré. Réessaie.')
          return
        }
        await setSession(completion.tokens)
      } else {
        const res = await signInGoogleWeb()
        if (res.status === 'error') {
          setError(mapAuthErrorToFrench(res.userError))
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de lancer la connexion Google.',
      )
    } finally {
      setGooglePending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[430px] gap-4 p-6">
        <DialogHeader className="space-y-2">
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt=""
              className="h-7 w-7 shrink-0 rounded-md"
              draggable={false}
            />
            <DialogTitle className="text-[17px]">
              {mode === 'sign-in'
                ? 'Connexion à myAllChannel'
                : 'Créer un compte myAllChannel'}
            </DialogTitle>
          </div>
          <DialogDescription>
            {reason ||
              'Connecte-toi pour sauvegarder tes chaînes favorites, ton historique récent et tes playlists.'}
          </DialogDescription>
        </DialogHeader>

        {/* Mode switcher */}
        <div className="grid grid-cols-2 rounded-md border border-[#23262f] bg-[#0c0d10] p-0.5">
          <button
            type="button"
            onClick={() => onModeChange('sign-in')}
            className={cn(
              'rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              mode === 'sign-in'
                ? 'bg-[#1d2028] text-[#eef0f4]'
                : 'text-[#8e95a3] hover:text-[#eef0f4]',
            )}
          >
            Connexion
          </button>
          <button
            type="button"
            onClick={() => onModeChange('sign-up')}
            className={cn(
              'rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              mode === 'sign-up'
                ? 'bg-[#1d2028] text-[#eef0f4]'
                : 'text-[#8e95a3] hover:text-[#eef0f4]',
            )}
          >
            Créer un compte
          </button>
        </div>

        {/* Google OAuth Button */}
        <div className="space-y-2">
          <Button
            type="button"
            variant="secondary"
            size="lg"
            disabled={isBusy}
            onClick={() => void handleGoogleClick()}
            className="w-full bg-[#16181e] hover:bg-[#1d2028]"
          >
            {googlePending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <GoogleLogo className="h-4 w-4" />
            )}
            <span>
              {googlePending
                ? 'En attente de Google dans le navigateur…'
                : 'Continuer avec Google'}
            </span>
          </Button>

          {googleSetupNote && (
            <div className="rounded-md border border-[#2a2e39] bg-[#14161c] p-3 text-[11px] leading-relaxed text-[#98a0ae]">
              <p className="font-medium text-[#eef0f4]">
                Connexion Google momentanément indisponible
              </p>
              <p className="mt-1">
                Utilise ton adresse e-mail et ton mot de passe ci-dessous pour
                accéder à ton compte.
              </p>
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="relative flex items-center justify-center">
          <div className="h-px w-full bg-[#1f222a]" />
          <span className="absolute bg-[#101216] px-2.5 text-[11px] text-[#788090]">
            ou par e-mail
          </span>
        </div>

        {/* Full Name + Email + Password (+ Confirm Password) Form */}
        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'sign-up' && (
            <div className="space-y-1.5">
              <Label htmlFor="auth-fullname">Nom complet</Label>
              <Input
                id="auth-fullname"
                name="name"
                type="text"
                autoComplete="name"
                required
                disabled={isBusy}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="ex. Alex Martin"
                className="h-9"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="auth-email">Adresse e-mail</Label>
            <Input
              id="auth-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={isBusy}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ex. nom@exemple.com"
              className="h-9"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="auth-password">Mot de passe</Label>
            <div className="relative">
              <Input
                id="auth-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={
                  mode === 'sign-in' ? 'current-password' : 'new-password'
                }
                required
                disabled={isBusy}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'sign-up'
                    ? 'Minimum 8 caractères'
                    : 'Ton mot de passe'
                }
                className="h-9 pr-9"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#788090] hover:text-[#eef0f4] cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {mode === 'sign-up' && (
            <div className="space-y-1.5">
              <Label htmlFor="auth-confirm-password">
                Confirmer le mot de passe
              </Label>
              <div className="relative">
                <Input
                  id="auth-confirm-password"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  disabled={isBusy}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Répète ton mot de passe"
                  className="h-9 pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={
                    showConfirmPassword
                      ? 'Masquer la confirmation'
                      : 'Afficher la confirmation'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#788090] hover:text-[#eef0f4] cursor-pointer"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-md border border-[#dc3848]/40 bg-[#dc3848]/10 px-3 py-2 text-xs text-[#f28791] leading-relaxed"
            >
              {error}
            </p>
          )}

          <Button type="submit" size="lg" disabled={isBusy} className="w-full">
            {(signInPending || signUpPending || profileSaving) && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            {mode === 'sign-in' ? 'Se connecter' : 'Créer mon compte'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
