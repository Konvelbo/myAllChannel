import * as React from 'react'
import { useQuery } from 'convex/react'
import {
  Bell,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Megaphone,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { api } from '../../convex/_generated/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { isTauriRuntime } from '@/lib/tauri'
import { cn } from '@/lib/utils'

const SEEN_STORAGE_KEY = 'myallchannel-seen-announcements-v1'
const FALLBACK_VERSION = '0.1.1'
const MAX_VISIBLE_NOTIFICATIONS = 5

interface AvailableUpdateInfo {
  version: string
  body: string | null
  date: string | null
  downloadAndInstall: (
    onEvent?: (event: {
      event: string
      data?: { contentLength?: number; chunkLength?: number }
    }) => void,
  ) => Promise<void>
}

function loadSeenIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(SEEN_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'))
    }
  } catch {
    // Ignore storage errors
  }
  return new Set()
}

function saveSeenIds(ids: Set<string>) {
  try {
    window.localStorage.setItem(
      SEEN_STORAGE_KEY,
      JSON.stringify(Array.from(ids).slice(-100)),
    )
  } catch {
    // Ignore storage errors
  }
}

function formatAnnouncementDate(ts: number): string {
  const diffMs = Date.now() - ts
  if (diffMs < 60 * 60 * 1000) return "À l'instant"
  if (diffMs < 24 * 60 * 60 * 1000) return "Aujourd'hui"
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: 'numeric',
      month: 'short',
    }).format(new Date(ts))
  } catch {
    return ''
  }
}

function isSafeHttpsUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^https:\/\//i.test(url.trim())
}

function kindMeta(kind: 'update' | 'feature' | 'announcement') {
  switch (kind) {
    case 'update':
      return { label: 'Mise à jour', Icon: Download }
    case 'feature':
      return { label: 'Nouveauté', Icon: Sparkles }
    default:
      return { label: 'Communiqué', Icon: Megaphone }
  }
}

export function NotificationsCenter() {
  const rawAnnouncements = useQuery(api.announcements.listActive)
  const announcements = React.useMemo(
    () => (rawAnnouncements ?? []).slice(0, MAX_VISIBLE_NOTIFICATIONS),
    [rawAnnouncements],
  )
  const [open, setOpen] = React.useState(false)
  const [seenIds, setSeenIds] = React.useState<Set<string>>(() => loadSeenIds())
  const [appVersion, setAppVersion] = React.useState<string>(FALLBACK_VERSION)

  const [checkingUpdate, setCheckingUpdate] = React.useState(false)
  const [updateCheckDone, setUpdateCheckDone] = React.useState(false)
  const [updateError, setUpdateError] = React.useState<string | null>(null)
  const [availableUpdate, setAvailableUpdate] =
    React.useState<AvailableUpdateInfo | null>(null)
  const [installing, setInstalling] = React.useState(false)
  const [downloadProgress, setDownloadProgress] = React.useState<number | null>(
    null,
  )

  const inDesktop = isTauriRuntime()

  // Resolve real Tauri app version when running desktop binary
  React.useEffect(() => {
    if (!inDesktop) return
    void import('@tauri-apps/api/app')
      .then(({ getVersion }) => getVersion())
      .then((ver) => {
        if (ver) setAppVersion(ver)
      })
      .catch(() => {
        // Keep fallback version
      })
  }, [inDesktop])

  const checkForUpdates = React.useCallback(
    async (silent = false) => {
      if (!inDesktop) return
      setCheckingUpdate(true)
      if (!silent) setUpdateError(null)
      try {
        const { check } = await import('@tauri-apps/plugin-updater')
        const update = await check()
        if (update) {
          setAvailableUpdate({
            version: update.version,
            body: update.body ?? null,
            date: update.date ?? null,
            downloadAndInstall: (onEvent) =>
              update.downloadAndInstall(
                onEvent as Parameters<typeof update.downloadAndInstall>[0],
              ),
          })
        } else {
          setAvailableUpdate(null)
        }
        setUpdateCheckDone(true)
      } catch {
        if (!silent) {
          setUpdateError(
            'Impossible de vérifier les mises à jour pour le moment.',
          )
        }
      } finally {
        setCheckingUpdate(false)
      }
    },
    [inDesktop],
  )

  // Silent startup update check (3s after launch so initial render stays instant)
  React.useEffect(() => {
    if (!inDesktop) return
    const timer = window.setTimeout(() => {
      void checkForUpdates(true)
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [inDesktop, checkForUpdates])

  async function handleInstallUpdate() {
    if (!availableUpdate || installing) return
    setInstalling(true)
    setUpdateError(null)
    setDownloadProgress(0)

    let totalBytes = 0
    let downloadedBytes = 0

    try {
      await availableUpdate.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          totalBytes = event.data?.contentLength ?? 0
          downloadedBytes = 0
          setDownloadProgress(0)
        } else if (event.event === 'Progress') {
          downloadedBytes += event.data?.chunkLength ?? 0
          if (totalBytes > 0) {
            setDownloadProgress(
              Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)),
            )
          }
        } else if (event.event === 'Finished') {
          setDownloadProgress(100)
        }
      })

      const { relaunch } = await import('@tauri-apps/plugin-process')
      await relaunch()
    } catch {
      setInstalling(false)
      setDownloadProgress(null)
      setUpdateError(
        "L'installation de la mise à jour a échoué. Réessaie ou télécharge-la depuis GitHub.",
      )
    }
  }

  const unreadAnnouncements = React.useMemo(
    () => announcements.filter((a) => !seenIds.has(a.id)),
    [announcements, seenIds],
  )

  const unreadCount = unreadAnnouncements.length + (availableUpdate ? 1 : 0)

  const markAllSeen = React.useCallback(() => {
    if (announcements.length === 0) return
    setSeenIds((prev) => {
      const next = new Set(prev)
      for (const item of announcements) {
        next.add(item.id)
      }
      saveSeenIds(next)
      return next
    })
  }, [announcements])

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && open && unreadAnnouncements.length > 0) {
      markAllSeen()
    }
    setOpen(nextOpen)
  }

  const buttonLabel = availableUpdate
    ? `Notifications — Nouvelle version v${availableUpdate.version} disponible`
    : unreadCount > 0
      ? `Notifications (${unreadCount} non ${unreadCount > 1 ? 'lues' : 'lue'})`
      : 'Notifications et mises à jour'

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={buttonLabel}
          title={buttonLabel}
          className={cn(
            'relative h-8 w-8 text-[#c5cbd6] hover:text-[#eef0f4]',
            open && 'bg-[#16181e] text-[#eef0f4]',
          )}
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#dc3848] ring-2 ring-[#0e1014]"
            />
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent align="end" className="w-[372px] overflow-hidden p-0">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#1f222a] px-4 py-3">
          <div className="flex items-center gap-2">
            <p className="text-[13px] font-semibold text-[#eef0f4]">
              Notifications
            </p>
            <span className="rounded border border-[#23262f] bg-[#14161c] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#8e95a3]">
              v{appVersion}
            </span>
          </div>

          <div className="flex items-center gap-1">
            {unreadAnnouncements.length > 0 && (
              <button
                type="button"
                onClick={markAllSeen}
                className="rounded px-2 py-1 text-[11px] text-[#8e95a3] transition-colors hover:bg-[#1a1d24] hover:text-[#eef0f4] cursor-pointer"
              >
                Tout lire
              </button>
            )}
            {inDesktop && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={checkingUpdate || installing}
                onClick={() => void checkForUpdates(false)}
                aria-label="Vérifier les mises à jour"
                title="Vérifier les mises à jour"
                className="h-7 w-7 text-[#8e95a3] hover:text-[#eef0f4]"
              >
                <RefreshCw
                  className={cn(
                    'h-3.5 w-3.5',
                    checkingUpdate && 'animate-spin',
                  )}
                />
              </Button>
            )}
          </div>
        </div>

        {/* App Update Section */}
        <div className="border-b border-[#1f222a] bg-[#0c0d10]/70 px-4 py-3">
          {availableUpdate ? (
            <div className="space-y-2.5 rounded-lg border border-[#343946] bg-[#14171f] p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#dc3848]" />
                  <p className="text-xs font-semibold text-[#eef0f4]">
                    Mise à jour v{availableUpdate.version} disponible
                  </p>
                </div>
                <Badge variant="subtle" className="text-[10px]">
                  Nouvelle version
                </Badge>
              </div>

              {availableUpdate.body && (
                <p className="line-clamp-3 text-xs leading-relaxed text-[#98a0ae]">
                  {availableUpdate.body}
                </p>
              )}

              {installing && (
                <div className="space-y-1">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#23262f]">
                    <div
                      className="h-full rounded-full bg-[#eef0f4] transition-all duration-200"
                      style={{ width: `${downloadProgress ?? 15}%` }}
                    />
                  </div>
                  <p className="font-mono-tabular text-[11px] text-[#98a0ae]">
                    {downloadProgress !== null && downloadProgress >= 100
                      ? 'Installation et redémarrage…'
                      : `Téléchargement… ${downloadProgress ?? 0}%`}
                  </p>
                </div>
              )}

              {updateError && (
                <p className="text-[11px] text-[#f28791]">{updateError}</p>
              )}

              <Button
                type="button"
                size="sm"
                disabled={installing}
                onClick={() => void handleInstallUpdate()}
                className="w-full"
              >
                {installing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Mise à jour en cours…
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" />
                    Télécharger et installer
                  </>
                )}
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#98a0ae]">
                {checkingUpdate ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#eef0f4]" />
                    <span>Vérification des mises à jour…</span>
                  </>
                ) : updateError ? (
                  <span className="text-[#f28791]">{updateError}</span>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#8e95a3]" />
                    <span>
                      {inDesktop
                        ? updateCheckDone
                          ? 'Application à jour'
                          : 'Mises à jour automatiques actives'
                        : 'Mises à jour automatiques sur Windows'}
                    </span>
                  </>
                )}
              </div>
              {inDesktop && !checkingUpdate && (
                <button
                  type="button"
                  onClick={() => void checkForUpdates(false)}
                  className="text-[11px] text-[#c5cbd6] underline-offset-2 hover:text-[#eef0f4] hover:underline cursor-pointer"
                >
                  Vérifier
                </button>
              )}
            </div>
          )}
        </div>

        {/* Announcements & Changelog Feed */}
        <div className="max-h-[320px] overflow-y-auto">
          {announcements.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-8 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-[#23262f] bg-[#14161c] text-[#788090]">
                <Bell className="h-4 w-4" />
              </div>
              <p className="mt-3 text-xs font-medium text-[#d4d8e0]">
                Aucun communiqué pour le moment
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#788090]">
                Les nouvelles versions, ajouts et annonces importantes
                apparaîtront ici automatiquement.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[#1a1d24]">
              {announcements.map((item) => {
                const isUnread = !seenIds.has(item.id)
                const { label, Icon } = kindMeta(item.kind)
                return (
                  <li
                    key={item.id}
                    className={cn(
                      'px-4 py-3 transition-colors',
                      isUnread && 'bg-[#14171f]/65',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#98a0ae]">
                        <Icon className="h-3 w-3" />
                        {label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono-tabular text-[10px] text-[#788090]">
                          {formatAnnouncementDate(item.publishedAt)}
                        </span>
                        {isUnread && (
                          <span
                            aria-label="Non lu"
                            className="h-1.5 w-1.5 rounded-full bg-[#dc3848]"
                          />
                        )}
                      </div>
                    </div>

                    <p className="mt-1 text-[13px] font-medium text-[#eef0f4]">
                      {item.title}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#98a0ae]">
                      {item.body}
                    </p>

                    {isSafeHttpsUrl(item.actionUrl) && (
                      <a
                        href={item.actionUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#d4d8e0] underline-offset-2 hover:text-white hover:underline"
                      >
                        {item.actionLabel || 'En savoir plus'}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
