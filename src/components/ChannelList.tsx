import * as React from 'react'
import { FolderPlus, Lock, LogIn, RotateCcw, Star, Tv, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CountryFlag, getCountryNameFr } from '@/components/ui/country-flag'
import { Skeleton } from '@/components/ui/skeleton'
import { formatCategoryLabel } from '@/components/CategoryFilter'
import { cn } from '@/lib/utils'
import type { TvChannel } from '@/types/tv'

const ROW_HEIGHT = 60
const OVERSCAN = 8

interface ChannelLogoProps {
  name: string
  logo: string | null
  active?: boolean
}

function ChannelLogo({ name, logo, active }: ChannelLogoProps) {
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    setFailed(false)
  }, [logo])

  const initials = React.useMemo(() => {
    const words = name.trim().split(/\s+/).filter(Boolean)
    if (words.length >= 2) {
      return `${words[0][0]}${words[1][0]}`.toUpperCase()
    }
    return name.slice(0, 2).toUpperCase() || 'TV'
  }, [name])

  return (
    <div
      className={cn(
        'flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-[#0d0f13]',
        active ? 'border-[#3a404f]' : 'border-[#20232c]',
      )}
    >
      {logo && !failed ? (
        <img
          src={logo}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-6 w-6 object-contain"
        />
      ) : (
        <span className="font-mono-tabular text-[11px] font-medium text-[#8e95a3]">
          {initials}
        </span>
      )}
    </div>
  )
}

export type ActiveTab = 'all' | 'favorites' | 'history' | 'custom'

interface ChannelListProps {
  channels: TvChannel[]
  loading: boolean
  loadingMessage: string
  error: string | null
  onRetryCatalog: () => void
  selectedChannelId: string | null
  onSelectChannel: (channel: TvChannel) => void
  favoriteIds: Set<string>
  onToggleFavorite: (channel: TvChannel) => void
  activeTab: ActiveTab
  hasActiveFilters: boolean
  onResetFilters: () => void
  onOpenImport: () => void
  isSignedIn: boolean
  onRequireAuth: (mode: 'sign-in' | 'sign-up', reason?: string) => void
}

export function ChannelList({
  channels,
  loading,
  loadingMessage,
  error,
  onRetryCatalog,
  selectedChannelId,
  onSelectChannel,
  favoriteIds,
  onToggleFavorite,
  activeTab,
  hasActiveFilters,
  onResetFilters,
  onOpenImport,
  isSignedIn,
  onRequireAuth,
}: ChannelListProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = React.useState(0)
  const [viewportHeight, setViewportHeight] = React.useState(600)

  React.useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const updateSize = () => setViewportHeight(el.clientHeight || 600)
    updateSize()

    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Reset scroll to top when switching filter/tab
  React.useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0
      setScrollTop(0)
    }
  }, [activeTab, channels.length])

  // Require authentication for Favorites and Recent watch history tabs
  if (!isSignedIn && (activeTab === 'favorites' || activeTab === 'history')) {
    const isFavTab = activeTab === 'favorites'
    const reason = isFavTab
      ? 'Connecte-toi ou crée un compte pour enregistrer et retrouver tes chaînes favorites.'
      : 'Connecte-toi ou crée un compte pour accéder à l’historique de tes chaînes récentes.'

    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#2a2e39] bg-[#16181e] text-[#c5cbd6]">
          <Lock className="h-4 w-4" />
        </div>
        <p className="text-sm font-medium text-[#eef0f4]">
          Connexion requise
        </p>
        <p className="mt-1.5 max-w-[250px] text-xs text-[#8e95a3] leading-relaxed">
          {reason}
        </p>
        <div className="mt-4 flex w-full max-w-[230px] flex-col gap-2">
          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={() => onRequireAuth('sign-in', reason)}
            className="w-full"
          >
            <LogIn className="h-3.5 w-3.5" />
            Connexion
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onRequireAuth('sign-up', reason)}
            className="w-full"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Créer un compte
          </Button>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex flex-1 flex-col overflow-hidden p-3">
        <div className="mb-3 flex items-center justify-between px-1 text-xs text-[#8e95a3]">
          <span>{loadingMessage}</span>
        </div>
        <div className="space-y-1.5">
          {Array.from({ length: 11 }).map((_, idx) => (
            <div
              key={idx}
              className="flex h-[56px] items-center gap-3 rounded-md px-2"
            >
              <Skeleton className="h-9 w-9 shrink-0 rounded-md" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-36" />
                <Skeleton className="h-2.5 w-24" />
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#2a2e39] bg-[#16181e] text-[#98a0ae]">
          <Tv className="h-4 w-4" />
        </div>
        <p className="text-sm font-medium text-[#eef0f4]">
          Catalogue indisponible
        </p>
        <p className="mt-1 max-w-[240px] text-xs text-[#8e95a3] leading-relaxed">
          {error}
        </p>
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetryCatalog}
          className="mt-4"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Réessayer
        </Button>
      </div>
    )
  }

  if (channels.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-[#2a2e39] bg-[#16181e] text-[#8e95a3]">
          {activeTab === 'favorites' ? (
            <Star className="h-4 w-4" />
          ) : activeTab === 'custom' ? (
            <FolderPlus className="h-4 w-4" />
          ) : (
            <Tv className="h-4 w-4" />
          )}
        </div>

        <p className="text-sm font-medium text-[#eef0f4]">
          {activeTab === 'favorites'
            ? 'Aucun favori enregistré'
            : activeTab === 'history'
              ? 'Historique vide'
              : activeTab === 'custom'
                ? 'Aucune playlist importée'
                : 'Aucune chaîne trouvée'}
        </p>

        <p className="mt-1 max-w-[240px] text-xs text-[#8e95a3] leading-relaxed">
          {activeTab === 'favorites'
            ? 'Clique sur l’étoile d’une chaîne pour la retrouver rapidement ici.'
            : activeTab === 'history'
              ? 'Les chaînes que tu regardes apparaîtront automatiquement ici.'
              : activeTab === 'custom'
                ? 'Importe une URL .m3u ou un fichier local depuis ton ordinateur.'
                : 'Modifie ta recherche ou retire le filtre de pays pour élargir la liste.'}
        </p>

        {activeTab === 'custom' ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={onOpenImport}
            className="mt-4"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Importer une playlist M3U
          </Button>
        ) : hasActiveFilters ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={onResetFilters}
            className="mt-4"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Réinitialiser les filtres
          </Button>
        ) : null}
      </div>
    )
  }

  const totalHeight = channels.length * ROW_HEIGHT
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN)
  const endIndex = Math.min(
    channels.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN,
  )
  const visibleSlice = channels.slice(startIndex, endIndex)

  return (
    <div
      ref={containerRef}
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      className="flex-1 overflow-y-auto px-2 py-1.5"
      role="listbox"
      aria-label="Liste des chaînes"
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        {visibleSlice.map((channel, idx) => {
          const absoluteIndex = startIndex + idx
          const isSelected = channel.id === selectedChannelId
          const isFav = favoriteIds.has(channel.id)
          const topQuality = channel.streams[0]?.quality
          const primaryCat = channel.categories[0]

          return (
            <div
              key={channel.id}
              style={{
                position: 'absolute',
                top: absoluteIndex * ROW_HEIGHT,
                left: 0,
                right: 0,
                height: ROW_HEIGHT,
              }}
              className="py-0.5"
            >
              <div
                role="option"
                aria-selected={isSelected}
                tabIndex={0}
                onClick={() => onSelectChannel(channel)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onSelectChannel(channel)
                  }
                }}
                className={cn(
                  'group flex h-full w-full items-center gap-2.5 rounded-md px-2 text-left transition-colors duration-100 cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-[#c9d0dc]',
                  isSelected
                    ? 'bg-[#1d2028] text-[#eef0f4]'
                    : 'text-[#d4d8e0] hover:bg-[#15181f]',
                )}
              >
                <ChannelLogo
                  name={channel.name}
                  logo={channel.logo}
                  active={isSelected}
                />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {isSelected && (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#dc3848]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="truncate text-[13px] font-medium leading-tight">
                      {channel.name}
                    </span>
                  </div>

                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#7f8796]">
                    <CountryFlag
                      code={channel.countryCode}
                      title={getCountryNameFr(channel.countryCode, channel.countryName)}
                      size="xs"
                    />
                    <span className="font-mono-tabular text-[10px] font-medium text-[#98a0ae]">
                      {channel.countryCode}
                    </span>
                    {primaryCat && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[105px]">
                          {formatCategoryLabel(primaryCat)}
                        </span>
                      </>
                    )}
                    {topQuality && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular text-[10px] text-[#98a0ae]">
                          {topQuality}
                        </span>
                      </>
                    )}
                    {channel.streams.length > 1 && (
                      <span className="font-mono-tabular text-[10px] text-[#68707f]">
                        ({channel.streams.length})
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggleFavorite(channel)
                  }}
                  aria-label={
                    isFav ? `Retirer ${channel.name} des favoris` : `Ajouter ${channel.name} aux favoris`
                  }
                  className={cn(
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-opacity duration-100 cursor-pointer',
                    isFav
                      ? 'text-[#eef0f4] opacity-100 hover:bg-[#252933]'
                      : 'text-[#68707f] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[#252933] hover:text-[#eef0f4]',
                  )}
                >
                  <Star
                    className="h-3.5 w-3.5"
                    fill={isFav ? 'currentColor' : 'none'}
                  />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
