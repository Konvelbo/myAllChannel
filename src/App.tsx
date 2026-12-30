import * as React from 'react'
import { useConvexAuth, useQuery } from 'convex/react'
import { useAuthActions } from '@convex-dev/auth/react'
import {
  ChevronDown,
  Clock,
  Cloud,
  FolderPlus,
  Heart,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  Star,
  Tv,
  UserPlus,
  X,
} from 'lucide-react'
import { api } from '../convex/_generated/api'
import { AuthDialog, type AuthMode } from '@/components/AuthDialog'
import { CategoryFilter } from '@/components/CategoryFilter'
import { ChannelList, type ActiveTab } from '@/components/ChannelList'
import { CountryFilter } from '@/components/CountryFilter'
import { ImportPlaylistDialog } from '@/components/ImportPlaylistDialog'
import { LanguageFilter } from '@/components/LanguageFilter'
import { NotificationsCenter } from '@/components/NotificationsCenter'
import { SupportCryptoDialog } from '@/components/SupportCryptoDialog'
import { VideoPlayer } from '@/components/VideoPlayer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useUserLibrary } from '@/hooks/useUserLibrary'
import { loadIptvCatalog, normalizeSearchQuery } from '@/lib/iptvCatalog'
import { getLocalProxyConfig, type LocalProxyConfig } from '@/lib/tauri'
import { cn } from '@/lib/utils'
import type {
  CategoryOption,
  CountryOption,
  LanguageOption,
  TvChannel,
} from '@/types/tv'

function AccountHeaderControls({
  onOpenAuth,
  favoritesCount,
  historyCount,
}: {
  onOpenAuth: (mode: AuthMode) => void
  favoritesCount: number
  historyCount: number
}) {
  const { isLoading, isAuthenticated } = useConvexAuth()
  const { signOut } = useAuthActions()
  const currentUser = useQuery(
    api.users.currentUser,
    isAuthenticated ? {} : 'skip',
  )
  const [menuOpen, setMenuOpen] = React.useState(false)

  if (isLoading || (isAuthenticated && currentUser === undefined)) {
    return <div className="h-8 w-24 animate-pulse rounded-md bg-[#16181e]" />
  }

  if (isAuthenticated) {
    const label = currentUser?.displayName ?? 'Mon compte'
    const initials = label.slice(0, 2).toUpperCase()

    return (
      <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="h-8 gap-2 px-2.5 bg-[#16181e] border-[#262a34]"
          >
            {currentUser?.picture ? (
              <img
                src={currentUser.picture}
                alt=""
                referrerPolicy="no-referrer"
                className="h-5 w-5 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#252933] font-mono-tabular text-[10px] font-semibold text-[#eef0f4]">
                {initials}
              </span>
            )}
            <span className="max-w-[110px] truncate text-xs text-[#eef0f4]">
              {label}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-[#788090]" />
          </Button>
        </PopoverTrigger>

        <PopoverContent align="end" className="w-60 p-2">
          <div className="border-b border-[#1f222a] px-2 pb-2.5 pt-1">
            <p className="truncate text-sm font-medium text-[#eef0f4]">
              {label}
            </p>
            {currentUser?.email && currentUser.email !== label && (
              <p className="mt-0.5 truncate text-[11px] text-[#788090]">
                {currentUser.email}
              </p>
            )}
            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#8e95a3]">
              <Cloud className="h-3 w-3 shrink-0" />
              <span>
                {currentUser?.provider === 'google'
                  ? 'Compte Google · Synchronisé'
                  : 'Compte synchronisé'}
              </span>
            </p>
            <p className="mt-2 font-mono-tabular text-[11px] text-[#788090]">
              {favoritesCount} favori{favoritesCount > 1 ? 's' : ''} ·{' '}
              {historyCount} récent{historyCount > 1 ? 's' : ''}
            </p>
          </div>

          <div className="pt-1.5">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                void signOut()
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[#c5cbd6] transition-colors hover:bg-[#1d2028] hover:text-[#eef0f4] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Se déconnecter
            </button>
          </div>
        </PopoverContent>
      </Popover>
    )
  }

  return (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => onOpenAuth('sign-in')}
        className="h-8 px-2.5 text-[#c5cbd6]"
      >
        <LogIn className="h-3.5 w-3.5" />
        Connexion
      </Button>
      <Button
        type="button"
        variant="default"
        size="sm"
        onClick={() => onOpenAuth('sign-up')}
        className="h-8 px-3"
      >
        <UserPlus className="h-3.5 w-3.5" />
        Créer un compte
      </Button>
    </div>
  )
}

export default function App() {
  const { isAuthenticated } = useConvexAuth()

  const [channels, setChannels] = React.useState<TvChannel[]>([])
  const [countries, setCountries] = React.useState<CountryOption[]>([])
  const [categories, setCategories] = React.useState<CategoryOption[]>([])
  const [languages, setLanguages] = React.useState<LanguageOption[]>([])
  const [catalogLoading, setCatalogLoading] = React.useState(true)
  const [loadingMessage, setLoadingMessage] = React.useState(
    'Chargement du catalogue…',
  )
  const [catalogError, setCatalogError] = React.useState<string | null>(null)

  const [searchQuery, setSearchQuery] = React.useState('')
  const deferredSearch = React.useDeferredValue(searchQuery)
  const [selectedCountry, setSelectedCountry] = React.useState<string | null>(
    null,
  )
  const [selectedLanguage, setSelectedLanguage] = React.useState<string | null>(
    null,
  )
  const [selectedCategory, setSelectedCategory] = React.useState<string | null>(
    null,
  )
  const [activeTab, setActiveTab] = React.useState<ActiveTab>('all')
  const [selectedChannel, setSelectedChannel] =
    React.useState<TvChannel | null>(null)
  const [proxyConfig, setProxyConfig] = React.useState<LocalProxyConfig | null>(
    null,
  )

  const [authDialogOpen, setAuthDialogOpen] = React.useState(false)
  const [authMode, setAuthMode] = React.useState<AuthMode>('sign-in')
  const [authReason, setAuthReason] = React.useState<string | null>(null)
  const [pendingFavoriteChannel, setPendingFavoriteChannel] =
    React.useState<TvChannel | null>(null)
  const [importOpen, setImportOpen] = React.useState(false)
  const [supportOpen, setSupportOpen] = React.useState(false)

  const searchInputRef = React.useRef<HTMLInputElement | null>(null)

  const openAuthPrompt = React.useCallback(
    (mode: AuthMode, reason?: string) => {
      setAuthMode(mode)
      setAuthReason(reason ?? null)
      setAuthDialogOpen(true)
    },
    [],
  )

  const {
    favorites,
    favoriteIds,
    history,
    customPlaylists,
    toggleFavorite,
    recordWatch,
    addCustomPlaylist,
    removeCustomPlaylist,
  } = useUserLibrary(isAuthenticated)

  // Resolve authenticated local Rust proxy config when running in Tauri
  React.useEffect(() => {
    void getLocalProxyConfig().then(setProxyConfig)
  }, [])

  const fetchCatalog = React.useCallback(async (forceRefresh = false) => {
    setCatalogLoading(true)
    setCatalogError(null)
    try {
      const snapshot = await loadIptvCatalog({
        forceRefresh,
        onProgress: setLoadingMessage,
      })
      setChannels(snapshot.channels)
      setCountries(snapshot.countries)
      setCategories(snapshot.categories)
      setLanguages(snapshot.languages ?? [])
    } catch (err) {
      setCatalogError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les chaînes.',
      )
    } finally {
      setCatalogLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void fetchCatalog(false)
  }, [fetchCatalog])

  // Keyboard shortcuts: `/` or `Ctrl+K` focuses search
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
        return
      }
      const target = e.target as HTMLElement | null
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)

      if (e.key === '/' && !inInput) {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const customChannels = React.useMemo(
    () => customPlaylists.flatMap((pl) => pl.channels),
    [customPlaylists],
  )

  const allAvailableChannels = React.useMemo(
    () => [...customChannels, ...channels],
    [customChannels, channels],
  )

  const channelById = React.useMemo(() => {
    const map = new Map<string, TvChannel>()
    for (const ch of allAvailableChannels) {
      map.set(ch.id, ch)
    }
    return map
  }, [allAvailableChannels])

  const filteredChannels = React.useMemo(() => {
    let baseList: TvChannel[]

    if (activeTab === 'favorites') {
      baseList = favorites
        .map((fav) => channelById.get(fav.channelId))
        .filter((ch): ch is TvChannel => Boolean(ch))
    } else if (activeTab === 'history') {
      baseList = history
        .map((h) => channelById.get(h.channelId))
        .filter((ch): ch is TvChannel => Boolean(ch))
    } else if (activeTab === 'custom') {
      baseList = customChannels
    } else {
      baseList = allAvailableChannels
    }

    const q = normalizeSearchQuery(deferredSearch)

    if (!q && !selectedCountry && !selectedLanguage && !selectedCategory) {
      return baseList
    }

    return baseList.filter((ch) => {
      if (selectedCountry && ch.countryCode !== selectedCountry) return false
      if (
        selectedLanguage &&
        !(ch.languages ?? []).includes(selectedLanguage)
      ) {
        return false
      }
      if (selectedCategory && !ch.categories.includes(selectedCategory)) {
        return false
      }
      if (q && !ch.searchIndex.includes(q)) return false
      return true
    })
  }, [
    activeTab,
    favorites,
    history,
    customChannels,
    allAvailableChannels,
    channelById,
    deferredSearch,
    selectedCountry,
    selectedLanguage,
    selectedCategory,
  ])

  const quickChannels = React.useMemo(() => {
    if (channels.length === 0) return []
    const preferredPatterns = [
      'france 24',
      'euronews',
      'arte',
      'tv5monde',
      'bfm',
      'dw english',
      'al jazeera',
      'bbc news',
    ]
    const picks: TvChannel[] = []
    const seen = new Set<string>()

    for (const pattern of preferredPatterns) {
      const match = channels.find(
        (c) =>
          !seen.has(c.id) &&
          Boolean(c.logo) &&
          c.streams[0]?.url.startsWith('https://') &&
          c.name.toLowerCase().includes(pattern),
      )
      if (match) {
        picks.push(match)
        seen.add(match.id)
      }
      if (picks.length >= 6) break
    }

    if (picks.length < 6) {
      for (const ch of channels) {
        if (
          !seen.has(ch.id) &&
          Boolean(ch.logo) &&
          ch.streams[0]?.url.startsWith('https://')
        ) {
          picks.push(ch)
          seen.add(ch.id)
        }
        if (picks.length >= 6) break
      }
    }
    return picks
  }, [channels])

  // Complete a pending favorite right after the user signs in
  React.useEffect(() => {
    if (isAuthenticated && pendingFavoriteChannel) {
      if (!favoriteIds.has(pendingFavoriteChannel.id)) {
        void toggleFavorite(pendingFavoriteChannel)
      }
      setPendingFavoriteChannel(null)
      setAuthReason(null)
    }
  }, [isAuthenticated, pendingFavoriteChannel, favoriteIds, toggleFavorite])

  const handleToggleFavorite = React.useCallback(
    (channel: TvChannel) => {
      if (!isAuthenticated) {
        setPendingFavoriteChannel(channel)
        openAuthPrompt(
          'sign-in',
          `Connecte-toi ou crée un compte pour ajouter « ${channel.name} » à tes favoris.`,
        )
        return
      }
      void toggleFavorite(channel)
    },
    [isAuthenticated, openAuthPrompt, toggleFavorite],
  )

  const handleSelectChannel = React.useCallback(
    (channel: TvChannel) => {
      setSelectedChannel(channel)
      if (isAuthenticated) {
        void recordWatch(channel)
      }
    },
    [isAuthenticated, recordWatch],
  )

  const handleNextChannel = React.useCallback(() => {
    if (filteredChannels.length === 0) return
    if (!selectedChannel) {
      handleSelectChannel(filteredChannels[0])
      return
    }
    const idx = filteredChannels.findIndex((c) => c.id === selectedChannel.id)
    const next = filteredChannels[(idx + 1) % filteredChannels.length]
    if (next) handleSelectChannel(next)
  }, [filteredChannels, selectedChannel, handleSelectChannel])

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      selectedCountry ||
      selectedLanguage ||
      selectedCategory,
  )

  function resetFilters() {
    setSearchQuery('')
    setSelectedCountry(null)
    setSelectedLanguage(null)
    setSelectedCategory(null)
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0a0b0d] text-[#eef0f4]">
      {/* Slim Desktop Top Command Bar */}
      <header className="flex h-[52px] shrink-0 items-center justify-between gap-4 border-b border-[#1f222a] bg-[#0e1014] px-4">
        <div className="flex min-w-0 items-center gap-3">
          {/* myAllChannel Official Logo */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('all')
              resetFilters()
            }}
            aria-label="myAllChannel — Accueil"
            className="flex shrink-0 items-center rounded-md px-1.5 py-1 transition-colors hover:bg-[#16181e] cursor-pointer"
          >
            <img
              src="/logo-fond-sombre.svg"
              alt="myAllChannel"
              className="h-[26px] w-auto select-none"
              draggable={false}
            />
          </button>

          <div className="h-4 w-px bg-[#22252e]" aria-hidden="true" />

          <div className="min-w-0 truncate text-xs text-[#8e95a3]">
            {selectedChannel ? (
              <span className="flex items-center gap-2 truncate">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#dc3848]" />
                <span className="truncate font-medium text-[#d4d8e0]">
                  {selectedChannel.name}
                </span>
                <span className="font-mono-tabular text-[11px] text-[#788090]">
                  {selectedChannel.countryCode}
                </span>
              </span>
            ) : (
              <span className="font-mono-tabular text-[11px]">
                {catalogLoading
                  ? 'Chargement du catalogue…'
                  : `${allAvailableChannels.length.toLocaleString('fr-FR')} chaînes · ${countries.length} pays`}
              </span>
            )}
          </div>
        </div>

        {/* Right Controls: Import M3U, Crypto Support, Convex Auth */}
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setImportOpen(true)}
            aria-label="Importer une playlist M3U"
            title="Importer une playlist M3U"
            className="h-8 px-2.5 text-[#c5cbd6]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Importer M3U</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSupportOpen(true)}
            aria-label="Soutenir myAllChannel en crypto"
            title="Soutenir myAllChannel en crypto"
            className="h-8 px-2.5 text-[#c5cbd6]"
          >
            <Heart className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Soutenir</span>
          </Button>

          <NotificationsCenter />

          <div className="mx-1 h-4 w-px bg-[#22252e]" aria-hidden="true" />

          <AccountHeaderControls
            onOpenAuth={(mode) => openAuthPrompt(mode)}
            favoritesCount={favorites.length}
            historyCount={history.length}
          />
        </div>
      </header>

      {/* Main Split Desktop Workbench */}
      <main className="flex flex-1 overflow-hidden">
        {/* Left Channel Rail */}
        <aside className="flex w-[340px] shrink-0 flex-col border-r border-[#1f222a] bg-[#101216] lg:w-[360px]">
          {/* Search + Country + Category Filter Controls */}
          <div className="space-y-2 border-b border-[#1f222a] p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#788090]" />
              <Input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher une chaîne…"
                aria-label="Rechercher une chaîne"
                className="h-8 pl-8 pr-10 bg-[#14161c]"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#788090] hover:text-[#eef0f4] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-[#262a34] bg-[#0e1014] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#788090]">
                  /
                </kbd>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <CountryFilter
                countries={countries}
                selectedCountry={selectedCountry}
                onSelectCountry={setSelectedCountry}
                totalChannels={allAvailableChannels.length}
              />
              <LanguageFilter
                languages={languages}
                selectedLanguage={selectedLanguage}
                onSelectLanguage={setSelectedLanguage}
                totalChannels={allAvailableChannels.length}
              />
            </div>

            <div className="flex items-center gap-1.5">
              <CategoryFilter
                categories={categories}
                selectedCategory={selectedCategory}
                onSelectCategory={setSelectedCategory}
              />
            </div>
          </div>

          {/* Segmented View Tabs */}
          <div className="grid grid-cols-4 gap-1 border-b border-[#1f222a] p-2">
            {(
              [
                {
                  id: 'all',
                  label: 'Toutes',
                  icon: Tv,
                },
                {
                  id: 'favorites',
                  label: 'Favoris',
                  icon: Star,
                },
                {
                  id: 'history',
                  label: 'Récents',
                  icon: Clock,
                },
                {
                  id: 'custom',
                  label: 'M3U',
                  icon: FolderPlus,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[11px] font-medium transition-colors cursor-pointer',
                    active
                      ? 'bg-[#1d2028] text-[#eef0f4]'
                      : 'text-[#8e95a3] hover:bg-[#16181e] hover:text-[#d4d8e0]',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>

          {/* Rail Count & Refresh Sub-header */}
          <div className="flex items-center justify-between border-b border-[#1b1e25] px-3 py-2 text-[11px] text-[#8e95a3]">
            <span className="font-mono-tabular">
              {!isAuthenticated &&
              (activeTab === 'favorites' || activeTab === 'history')
                ? 'Connexion requise'
                : catalogLoading
                  ? 'Indexation…'
                  : `${filteredChannels.length.toLocaleString('fr-FR')} chaîne${
                      filteredChannels.length > 1 ? 's' : ''
                    }`}
            </span>

            <div className="flex items-center gap-1">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="rounded px-1.5 py-0.5 text-[11px] text-[#c5cbd6] hover:bg-[#1d2028] cursor-pointer"
                >
                  Tout voir
                </button>
              )}
              <button
                type="button"
                onClick={() => void fetchCatalog(true)}
                disabled={catalogLoading}
                aria-label="Actualiser le catalogue iptv-org"
                title="Actualiser le catalogue"
                className="inline-flex h-6 w-6 items-center justify-center rounded text-[#788090] transition-colors hover:bg-[#1d2028] hover:text-[#eef0f4] disabled:opacity-40 cursor-pointer"
              >
                <RefreshCw
                  className={cn('h-3 w-3', catalogLoading && 'animate-spin')}
                />
              </button>
            </div>
          </div>

          {/* Virtualized Channel List */}
          <ChannelList
            channels={filteredChannels}
            loading={catalogLoading}
            loadingMessage={loadingMessage}
            error={catalogError}
            onRetryCatalog={() => void fetchCatalog(true)}
            selectedChannelId={selectedChannel?.id ?? null}
            onSelectChannel={handleSelectChannel}
            favoriteIds={favoriteIds}
            onToggleFavorite={handleToggleFavorite}
            activeTab={activeTab}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={resetFilters}
            onOpenImport={() => setImportOpen(true)}
            isSignedIn={isAuthenticated}
            onRequireAuth={openAuthPrompt}
          />
        </aside>

        {/* Right Video Stage */}
        <VideoPlayer
          channel={selectedChannel}
          quickChannels={quickChannels}
          onSelectChannel={handleSelectChannel}
          onNextChannel={handleNextChannel}
          isFavorite={
            selectedChannel ? favoriteIds.has(selectedChannel.id) : false
          }
          onToggleFavorite={handleToggleFavorite}
          proxyConfig={proxyConfig}
          preferredLanguage={selectedLanguage}
        />
      </main>

      {/* Modals */}
      <AuthDialog
        open={authDialogOpen}
        onOpenChange={(open) => {
          setAuthDialogOpen(open)
          if (!open && !isAuthenticated) {
            setAuthReason(null)
            setPendingFavoriteChannel(null)
          }
        }}
        mode={authMode}
        onModeChange={setAuthMode}
        reason={authReason}
      />

      <ImportPlaylistDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        playlists={customPlaylists}
        onAddPlaylist={async (pl) => {
          await addCustomPlaylist(pl)
          setActiveTab('custom')
          if (pl.channels[0]) handleSelectChannel(pl.channels[0])
          setImportOpen(false)
        }}
        onRemovePlaylist={removeCustomPlaylist}
      />

      <SupportCryptoDialog open={supportOpen} onOpenChange={setSupportOpen} />
    </div>
  )
}
