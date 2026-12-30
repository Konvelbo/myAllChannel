import * as React from 'react'
import type { MediaPlayerClass } from 'dashjs'
import Hls from 'hls.js'
import mpegts from 'mpegts.js'
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CountryFlag, getCountryNameFr } from '@/components/ui/country-flag'
import { Input } from '@/components/ui/input'
import { formatCategoryLabel } from '@/components/CategoryFilter'
import { getLanguageNameFr } from '@/components/LanguageFilter'
import { buildProxiedStreamUrl, type LocalProxyConfig } from '@/lib/tauri'
import { cn } from '@/lib/utils'
import type { TvChannel } from '@/types/tv'

type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error'

function QuickChannelThumb({
  name,
  logo,
  countryCode,
}: {
  name: string
  logo: string | null
  countryCode: string
}) {
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    setFailed(false)
  }, [logo])

  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#272b37] bg-[#161922] p-1.5">
      {logo && !failed ? (
        <img
          src={logo}
          alt={name}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain"
        />
      ) : (
        <span className="font-mono-tabular text-[11px] font-medium text-[#98a0ae]">
          {countryCode}
        </span>
      )}
    </div>
  )
}

interface VideoPlayerProps {
  channel: TvChannel | null
  quickChannels: TvChannel[]
  onSelectChannel: (channel: TvChannel) => void
  onNextChannel: () => void
  isFavorite: boolean
  onToggleFavorite: (channel: TvChannel) => void
  proxyConfig: LocalProxyConfig | null
  preferredLanguage?: string | null
}

const MAX_AUTO_FAILOVER_STREAMS = 5
const STREAM_STALL_TIMEOUT_MS = 12000

function isSafeHttpUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim())
}

function isDashUrl(url: string): boolean {
  const lower = url.toLowerCase()
  return (
    lower.endsWith('.mpd') ||
    lower.includes('.mpd?') ||
    lower.includes('.mpd#')
  )
}

function isDirectTsUrl(url: string): boolean {
  const lower = url.toLowerCase()
  return (
    (lower.endsWith('.ts') || lower.includes('.ts?')) &&
    !lower.includes('.m3u8')
  )
}

export function VideoPlayer({
  channel,
  quickChannels,
  onSelectChannel,
  onNextChannel,
  isFavorite,
  onToggleFavorite,
  proxyConfig,
  preferredLanguage = null,
}: VideoPlayerProps) {
  const videoRef = React.useRef<HTMLVideoElement | null>(null)
  const stageRef = React.useRef<HTMLDivElement | null>(null)
  const hlsRef = React.useRef<Hls | null>(null)
  const mpegtsRef = React.useRef<mpegts.Player | null>(null)
  const dashRef = React.useRef<MediaPlayerClass | null>(null)
  const attemptedStreamsRef = React.useRef<Set<number>>(new Set())
  const triedDirectFallbackRef = React.useRef<Set<number>>(new Set())
  const autoFailoverEnabledRef = React.useRef<boolean>(true)

  const [streamIndex, setStreamIndex] = React.useState(0)
  const [bypassProxy, setBypassProxy] = React.useState(false)
  const [overrideStreamUrl, setOverrideStreamUrl] = React.useState<string | null>(
    null,
  )
  const [showCustomUrlBox, setShowCustomUrlBox] = React.useState(false)
  const [customUrlInput, setCustomUrlInput] = React.useState('')
  const [customUrlError, setCustomUrlError] = React.useState<string | null>(null)
  const [reloadNonce, setReloadNonce] = React.useState(0)
  const [status, setStatus] = React.useState<PlaybackStatus>('idle')
  const [loadingDetail, setLoadingDetail] = React.useState<string | null>(null)
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null)
  const [muted, setMuted] = React.useState(false)
  const [volume, setVolume] = React.useState(0.85)
  const [isFullscreen, setIsFullscreen] = React.useState(false)
  const [resolution, setResolution] = React.useState<string | null>(null)
  const [copiedUrl, setCopiedUrl] = React.useState(false)

  // Prioritize streams matching the user's selected spoken language
  const orderedStreams = React.useMemo(() => {
    if (!channel) return []
    if (!preferredLanguage) return channel.streams
    const matching = channel.streams.filter((s) =>
      (s.languages ?? []).includes(preferredLanguage),
    )
    if (matching.length === 0 || matching.length === channel.streams.length) {
      return channel.streams
    }
    const others = channel.streams.filter(
      (s) => !(s.languages ?? []).includes(preferredLanguage),
    )
    return [...matching, ...others]
  }, [channel, preferredLanguage])

  // Reset stream index, failover state, and custom override when changing channel or language filter
  React.useEffect(() => {
    attemptedStreamsRef.current = new Set([0])
    triedDirectFallbackRef.current = new Set()
    autoFailoverEnabledRef.current = true
    setStreamIndex(0)
    setBypassProxy(false)
    setOverrideStreamUrl(null)
    setShowCustomUrlBox(false)
    setCustomUrlInput('')
    setCustomUrlError(null)
    setLoadingDetail(null)
    setResolution(null)
    setErrorMessage(null)
    if (!channel) {
      setStatus('idle')
    }
  }, [channel?.id, preferredLanguage])

  const activeStream = React.useMemo(() => {
    if (overrideStreamUrl) {
      return {
        url: overrideStreamUrl,
        quality: null,
        userAgent: null,
        referrer: null,
        title: 'Flux personnalisé',
        labels: [],
        languages: [],
      }
    }
    return orderedStreams[streamIndex] ?? orderedStreams[0] ?? null
  }, [overrideStreamUrl, orderedStreams, streamIndex])

  const playableUrl = React.useMemo(() => {
    if (!activeStream) return null
    return buildProxiedStreamUrl(activeStream, proxyConfig, bypassProxy)
  }, [activeStream, proxyConfig, bypassProxy])

  // Attach HLS / MPEG-DASH / MPEG-TS / native video engine with automatic failover
  React.useEffect(() => {
    const video = videoRef.current
    if (!video || !channel || !activeStream || !playableUrl) return
    const currentChannel = channel
    const currentStream = activeStream

    let cancelled = false
    let failedOnce = false
    let stallTimer: number | null = null

    function clearStallTimer() {
      if (stallTimer !== null) {
        window.clearTimeout(stallTimer)
        stallTimer = null
      }
    }

    function cleanupPlayers() {
      clearStallTimer()
      if (hlsRef.current) {
        hlsRef.current.destroy()
        hlsRef.current = null
      }
      if (dashRef.current) {
        try {
          dashRef.current.destroy()
        } catch {
          // Ignore teardown errors
        }
        dashRef.current = null
      }
      if (mpegtsRef.current) {
        try {
          mpegtsRef.current.pause()
          mpegtsRef.current.unload()
          mpegtsRef.current.detachMediaElement()
          mpegtsRef.current.destroy()
        } catch {
          // Ignore teardown errors
        }
        mpegtsRef.current = null
      }
    }

    function handleStreamFailure(fallbackMessage: string) {
      if (cancelled || failedOnce) return
      failedOnce = true
      cleanupPlayers()

      const currentIdx = overrideStreamUrl ? -1 : streamIndex

      // Step 1: When Desktop local proxy is active, automatically test direct HTTPS fallback once
      if (
        proxyConfig &&
        !bypassProxy &&
        currentStream.url.toLowerCase().startsWith('https://') &&
        !triedDirectFallbackRef.current.has(currentIdx)
      ) {
        triedDirectFallbackRef.current.add(currentIdx)
        setLoadingDetail(
          `Bascule automatique en lecture directe pour ${currentChannel.name}…`,
        )
        setBypassProxy(true)
        return
      }

      // Step 2: Automatically fail over to the next alternative stream for this channel
      const totalStreams = orderedStreams.length
      const maxToTry = Math.min(totalStreams, MAX_AUTO_FAILOVER_STREAMS)
      if (
        autoFailoverEnabledRef.current &&
        !overrideStreamUrl &&
        totalStreams > 1 &&
        attemptedStreamsRef.current.size < maxToTry
      ) {
        let nextIdx = -1
        for (let offset = 1; offset < totalStreams; offset += 1) {
          const candidate = (streamIndex + offset) % totalStreams
          if (!attemptedStreamsRef.current.has(candidate)) {
            nextIdx = candidate
            break
          }
        }
        if (nextIdx !== -1) {
          attemptedStreamsRef.current.add(nextIdx)
          setLoadingDetail(
            `Flux ${streamIndex + 1} indisponible, test automatique du flux ${nextIdx + 1}/${totalStreams}…`,
          )
          setBypassProxy(false)
          setStreamIndex(nextIdx)
          return
        }
      }

      // All automatic fallbacks exhausted -> surface actionable unblock card
      setLoadingDetail(null)
      setStatus('error')
      if (
        autoFailoverEnabledRef.current &&
        !overrideStreamUrl &&
        attemptedStreamsRef.current.size > 1
      ) {
        setErrorMessage(
          `Les ${attemptedStreamsRef.current.size} flux testés automatiquement sont hors ligne, géo-bloqués ou injoignables.`,
        )
      } else {
        setErrorMessage(fallbackMessage)
      }
    }

    cleanupPlayers()
    setStatus('loading')
    setErrorMessage(null)
    setResolution(null)

    const isDash = isDashUrl(activeStream.url)
    const isDirectTs = isDirectTsUrl(activeStream.url)
    const hasAutoAlternatives =
      autoFailoverEnabledRef.current &&
      !overrideStreamUrl &&
      orderedStreams.length > 1 &&
      attemptedStreamsRef.current.size <
        Math.min(orderedStreams.length, MAX_AUTO_FAILOVER_STREAMS)

    const onPlaying = () => {
      if (cancelled) return
      clearStallTimer()
      setStatus('playing')
      setLoadingDetail(null)
      setErrorMessage(null)
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setResolution(`${video.videoWidth}×${video.videoHeight}`)
      }
    }
    const onCanPlay = () => {
      if (!cancelled) clearStallTimer()
    }
    const onPause = () => {
      if (!cancelled && !video.ended) setStatus('paused')
    }
    const onWaiting = () => {
      if (!cancelled) setStatus('loading')
    }
    const onResize = () => {
      if (!cancelled && video.videoWidth > 0 && video.videoHeight > 0) {
        setResolution(`${video.videoWidth}×${video.videoHeight}`)
      }
    }

    video.addEventListener('playing', onPlaying)
    video.addEventListener('canplay', onCanPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('resize', onResize)

    // Guard against hanging streams that never emit an error event
    stallTimer = window.setTimeout(() => {
      if (!cancelled && video.readyState < 2) {
        handleStreamFailure(
          'Délai de connexion dépassé : le flux est hors ligne ou géo-bloqué.',
        )
      }
    }, STREAM_STALL_TIMEOUT_MS)

    if (isDash) {
      void import('dashjs')
        .then((dashjs) => {
          if (cancelled) return
          const player = dashjs.MediaPlayer().create()
          dashRef.current = player
          player.updateSettings({
            debug: { logLevel: 0 },
            streaming: {
              retryAttempts: {
                MPD: hasAutoAlternatives ? 0 : 1,
                MediaSegment: 1,
                InitializationSegment: 1,
              },
              retryIntervals: {
                MPD: 1000,
                MediaSegment: 1000,
                InitializationSegment: 1000,
              },
            },
          })

          if (proxyConfig && !bypassProxy) {
            player.addRequestInterceptor(async (request) => {
              if (
                request.url &&
                /^https?:\/\//i.test(request.url) &&
                !request.url.startsWith(proxyConfig.baseUrl)
              ) {
                request.url = buildProxiedStreamUrl(
                  {
                    ...currentStream,
                    url: request.url,
                  },
                  proxyConfig,
                  false,
                )
              }
              return request
            })
          }

          player.on('error', () => {
            handleStreamFailure(
              'Le flux MPEG-DASH ne répond pas, est géo-bloqué ou protégé par DRM.',
            )
          })
          player.on('playbackError', () => {
            handleStreamFailure(
              'Erreur de décodage ou flux MPEG-DASH protégé.',
            )
          })

          player.initialize(video, currentStream.url, true)
        })
        .catch(() => {
          handleStreamFailure(
            'Impossible de charger le moteur MPEG-DASH pour ce flux.',
          )
        })
    } else if (isDirectTs && mpegts.isSupported()) {
      try {
        const player = mpegts.createPlayer(
          { type: 'mpegts', isLive: true, url: playableUrl },
          { enableWorker: true, liveBufferLatencyChasing: true },
        )
        mpegtsRef.current = player
        player.attachMediaElement(video)
        player.load()
        void video.play().catch(() => {
          // Autoplay restriction fallback
        })
        player.on(mpegts.Events.ERROR, () => {
          handleStreamFailure(
            'Le flux MPEG-TS ne répond pas ou est géo-bloqué pour votre région.',
          )
        })
      } catch {
        handleStreamFailure('Impossible d’initialiser le lecteur pour ce flux.')
      }
    } else if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
        manifestLoadingTimeOut: hasAutoAlternatives ? 8000 : 12000,
        manifestLoadingMaxRetry: hasAutoAlternatives ? 0 : 1,
        levelLoadingTimeOut: hasAutoAlternatives ? 8000 : 12000,
        levelLoadingMaxRetry: hasAutoAlternatives ? 0 : 1,
        fragLoadingTimeOut: 14000,
      })
      hlsRef.current = hls

      let mediaErrorRetries = 0
      hls.loadSource(playableUrl)
      hls.attachMedia(video)

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return
        void video.play().catch(() => {
          if (!cancelled) {
            clearStallTimer()
            setStatus('paused')
          }
        })
      })

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (cancelled || !data.fatal) return
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaErrorRetries < 2) {
          mediaErrorRetries += 1
          hls.recoverMediaError()
          return
        }

        if (!proxyConfig && activeStream.url.startsWith('http://')) {
          handleStreamFailure(
            'Flux HTTP non chiffré : lance myAllChannel en mode Desktop (Tauri) pour activer le proxy local automatique.',
          )
        } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          handleStreamFailure(
            'Flux hors ligne, géo-bloqué ou serveur source injoignable.',
          )
        } else {
          handleStreamFailure(
            'Format vidéo ou codec non pris en charge par ce flux.',
          )
        }
      })
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = playableUrl
      void video.play().catch(() => {
        if (!cancelled) {
          clearStallTimer()
          setStatus('paused')
        }
      })
    } else {
      handleStreamFailure(
        'Votre environnement ne supporte pas la lecture de ce flux.',
      )
    }

    return () => {
      cancelled = true
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('canplay', onCanPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('resize', onResize)
      cleanupPlayers()
    }
  }, [
    channel?.id,
    orderedStreams,
    activeStream,
    playableUrl,
    reloadNonce,
    proxyConfig,
    bypassProxy,
    streamIndex,
    overrideStreamUrl,
  ])

  // Sync volume & muted to video element
  React.useEffect(() => {
    if (!videoRef.current) return
    videoRef.current.volume = volume
    videoRef.current.muted = muted
  }, [volume, muted])

  // Track fullscreen changes
  React.useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  function togglePlay() {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      void video.play().catch(() => {})
    } else {
      video.pause()
    }
  }

  async function toggleFullscreen() {
    const stage = stageRef.current
    if (!stage) return
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await stage.requestFullscreen()
      }
    } catch {
      // Ignore fullscreen failure
    }
  }

  async function togglePiP() {
    const video = videoRef.current
    if (!video || !('requestPictureInPicture' in video)) return
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture()
      } else {
        await video.requestPictureInPicture()
      }
    } catch {
      // Ignore PiP failure
    }
  }

  async function handleCopyStreamUrl() {
    if (!activeStream) return
    try {
      await navigator.clipboard.writeText(activeStream.url)
      setCopiedUrl(true)
      window.setTimeout(() => setCopiedUrl(false), 1800)
    } catch {
      // Ignore clipboard failure
    }
  }

  // Keyboard shortcuts when not focused inside an input
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return
      }
      if (!channel) return

      if (e.key === ' ') {
        e.preventDefault()
        togglePlay()
      } else if (e.key.toLowerCase() === 'm') {
        setMuted((prev) => !prev)
      } else if (e.key.toLowerCase() === 'f') {
        void toggleFullscreen()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [channel])

  if (!channel) {
    return (
      <section className="flex flex-1 flex-col items-center justify-center bg-[#08090b] p-8">
        <div className="w-full max-w-xl space-y-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <img
                src="/favicon.svg"
                alt=""
                className="h-7 w-7 shrink-0 rounded-md"
                draggable={false}
              />
              <div className="flex items-center gap-1.5 text-[#8e95a3]">
                <Radio className="h-3.5 w-3.5" />
                <span className="font-mono-tabular text-xs">
                  {proxyConfig ? 'Proxy local Tauri actif' : 'Mode aperçu navigateur'}
                </span>
              </div>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-[#eef0f4]">
              Sélectionne une chaîne pour démarrer la lecture
            </h1>
            <p className="text-[13px] text-[#8e95a3] leading-relaxed">
              Recherche par nom avec{' '}
              <kbd className="rounded border border-[#2a2e39] bg-[#16181e] px-1.5 py-0.5 font-mono-tabular text-[11px] text-[#c5cbd6]">
                /
              </kbd>
              , filtre par pays ou importe ta propre playlist M3U.
            </p>
          </div>

          {quickChannels.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-medium text-[#788090]">
                Accès direct
              </p>
              <div className="grid grid-cols-2 gap-2">
                {quickChannels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => onSelectChannel(ch)}
                    className="flex items-center gap-3 rounded-md border border-[#1f222a] bg-[#101216] p-2.5 text-left transition-colors hover:border-[#343946] hover:bg-[#16181e] cursor-pointer"
                  >
                    <QuickChannelThumb
                      name={ch.name}
                      logo={ch.logo}
                      countryCode={ch.countryCode}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-[#eef0f4]">
                        {ch.name}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 truncate font-mono-tabular text-[11px] text-[#788090]">
                        <CountryFlag
                          code={ch.countryCode}
                          title={getCountryNameFr(ch.countryCode, ch.countryName)}
                          size="xs"
                        />
                        <span className="truncate">
                          {ch.countryCode}
                          {ch.streams[0]?.quality
                            ? ` · ${ch.streams[0].quality}`
                            : ` · ${getCountryNameFr(ch.countryCode, ch.countryName)}`}
                        </span>
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    )
  }

  return (
    <section className="flex flex-1 flex-col overflow-hidden bg-[#08090b]">
      {/* Video Frame */}
      <div
        ref={stageRef}
        className="group relative flex flex-1 items-center justify-center overflow-hidden bg-black"
      >
        <video
          ref={videoRef}
          playsInline
          onClick={togglePlay}
          className="h-full w-full object-contain cursor-pointer"
        />

        {/* Loading state */}
        {status === 'loading' && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-black/55 px-6 text-center">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-[#2a2e39] border-t-[#eef0f4]" />
            <p className="mt-3 text-xs text-[#c5cbd6]">
              {loadingDetail || `Connexion au flux ${channel.name}…`}
            </p>
          </div>
        )}

        {/* Error recovery & unblock solutions state */}
        {status === 'error' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center overflow-y-auto bg-[#08090b]/95 p-6">
            <div className="w-full max-w-lg rounded-xl border border-[#2a2e39] bg-[#101216] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#dc3848]/15 text-[#f06b78]">
                  <AlertCircle className="h-4 w-4" />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-[#eef0f4]">
                    Impossible de lire {channel.name}
                  </p>
                  <p className="text-xs text-[#98a0ae] leading-relaxed">
                    {errorMessage}
                  </p>
                </div>
              </div>

              {/* Primary quick actions */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {orderedStreams.length > 1 && (
                  <Button
                    size="sm"
                    onClick={() => {
                      const next = (streamIndex + 1) % orderedStreams.length
                      autoFailoverEnabledRef.current = false
                      triedDirectFallbackRef.current = new Set()
                      setOverrideStreamUrl(null)
                      setBypassProxy(false)
                      setStreamIndex(next)
                    }}
                  >
                    Essayer le flux {(streamIndex + 1) % orderedStreams.length + 1}/
                    {orderedStreams.length}
                  </Button>
                )}

                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    autoFailoverEnabledRef.current = false
                    triedDirectFallbackRef.current = new Set()
                    setReloadNonce((n) => n + 1)
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Réessayer
                </Button>

                {proxyConfig && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      autoFailoverEnabledRef.current = false
                      triedDirectFallbackRef.current.add(
                        overrideStreamUrl ? -1 : streamIndex,
                      )
                      setBypassProxy((b) => !b)
                    }}
                  >
                    {bypassProxy ? 'Utiliser le proxy local' : 'Essayer en direct'}
                  </Button>
                )}

                <Button size="sm" variant="ghost" onClick={onNextChannel}>
                  <SkipForward className="h-3.5 w-3.5" />
                  Chaîne suivante
                </Button>
              </div>

              {/* Unblock solutions guide */}
              <div className="mt-4 space-y-3 border-t border-[#1f222a] pt-4">
                <p className="text-xs font-medium text-[#c5cbd6]">
                  Comment débloquer cette chaîne ?
                </p>

                <ul className="space-y-2 text-xs text-[#8e95a3] leading-relaxed">
                  <li className="flex items-start gap-2">
                    <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#98a0ae]" />
                    <span>
                      <strong className="font-medium text-[#d4d8e0]">
                        Géo-blocage :
                      </strong>{' '}
                      si la chaîne est réservée à son pays (
                      {getCountryNameFr(channel.countryCode, channel.countryName)}
                      ), active un VPN localisé dans ce pays puis clique sur{' '}
                      <strong className="font-medium text-[#d4d8e0]">
                        Réessayer
                      </strong>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#98a0ae]" />
                    <span>
                      <strong className="font-medium text-[#d4d8e0]">
                        Flux alternatif ou site officiel :
                      </strong>{' '}
                      colle un autre lien vidéo (.m3u8, .mpd ou .ts) ci-dessous
                      ou ouvre la diffusion sur le site officiel de la chaîne.
                    </span>
                  </li>
                </ul>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setShowCustomUrlBox((prev) => !prev)
                      setCustomUrlError(null)
                    }}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Tester un autre lien (.m3u8 / .mpd)
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCopyStreamUrl}
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Lien copié
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copier le lien du flux
                      </>
                    )}
                  </Button>

                  {isSafeHttpUrl(channel.website) && (
                    <Button type="button" size="sm" variant="outline" asChild>
                      <a
                        href={channel.website}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Site officiel
                      </a>
                    </Button>
                  )}
                </div>

                {showCustomUrlBox && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault()
                      const candidate = customUrlInput.trim()
                      if (!isSafeHttpUrl(candidate)) {
                        setCustomUrlError(
                          'Entre une URL HTTP ou HTTPS valide (.m3u8, .mpd ou .ts).',
                        )
                        return
                      }
                      autoFailoverEnabledRef.current = false
                      triedDirectFallbackRef.current = new Set()
                      setCustomUrlError(null)
                      setBypassProxy(false)
                      setOverrideStreamUrl(candidate)
                      setReloadNonce((n) => n + 1)
                    }}
                    className="space-y-1.5 pt-1"
                  >
                    <div className="flex items-center gap-2">
                      <Input
                        type="url"
                        value={customUrlInput}
                        onChange={(e) => setCustomUrlInput(e.target.value)}
                        placeholder="https://exemple.com/flux/master.m3u8"
                        aria-label="URL de flux alternatif"
                        className="h-8 flex-1 bg-[#14161c] text-xs"
                      />
                      <Button type="submit" size="sm" className="h-8 px-3">
                        Lire
                      </Button>
                    </div>
                    {customUrlError && (
                      <p className="text-[11px] text-[#f28791]">
                        {customUrlError}
                      </p>
                    )}
                  </form>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Bottom overlay controls */}
        {status !== 'error' && (
        <div
          className={cn(
            'absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-4 pb-3 pt-10 transition-opacity duration-150',
            status === 'playing'
              ? 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
              : 'opacity-100',
          )}
        >
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={togglePlay}
              aria-label={status === 'playing' ? 'Mettre en pause' : 'Lire'}
              className="text-[#eef0f4] hover:bg-white/15"
            >
              {status === 'playing' ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Activer le son' : 'Couper le son'}
              className="text-[#eef0f4] hover:bg-white/15"
            >
              {muted || volume === 0 ? (
                <VolumeX className="h-4 w-4" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </Button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => {
                const v = Number(e.target.value)
                setVolume(v)
                if (v > 0 && muted) setMuted(false)
              }}
              aria-label="Volume"
              className="h-1 w-20 accent-[#eef0f4] cursor-pointer"
            />

            <div className="ml-2 flex items-center gap-2">
              {status === 'playing' && (
                <Badge variant="live" className="gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#dc3848]" />
                  DIRECT
                </Badge>
              )}
              {resolution && (
                <span className="font-mono-tabular text-[11px] text-[#c5cbd6]">
                  {resolution}
                </span>
              )}
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-1.5">
            {orderedStreams.length > 1 && (
              <div className="hidden items-center gap-1 overflow-x-auto rounded-md border border-white/15 bg-black/50 p-0.5 xl:flex">
                {orderedStreams.slice(0, 4).map((s, idx) => {
                  const langHint =
                    s.languages && s.languages.length > 0
                      ? getLanguageNameFr(s.languages[0])
                      : null
                  return (
                    <button
                      key={s.url + idx}
                      type="button"
                      onClick={() => {
                        autoFailoverEnabledRef.current = false
                        triedDirectFallbackRef.current = new Set()
                        setOverrideStreamUrl(null)
                        setBypassProxy(false)
                        setStreamIndex(idx)
                      }}
                      title={
                        s.title
                          ? `${s.title}${langHint ? ` · ${langHint}` : ''} (${s.quality ?? 'auto'})`
                          : `Flux ${idx + 1}${langHint ? ` · ${langHint}` : ''}${s.quality ? ` · ${s.quality}` : ''}`
                      }
                      className={cn(
                        'whitespace-nowrap rounded px-2 py-0.5 font-mono-tabular text-[11px] transition-colors cursor-pointer',
                        idx === streamIndex
                          ? 'bg-[#eef0f4] text-[#0a0b0d] font-medium'
                          : 'text-[#c5cbd6] hover:text-white',
                      )}
                    >
                      {s.quality ? `#${idx + 1} ${s.quality}` : `Flux ${idx + 1}`}
                    </button>
                  )
                })}
              </div>
            )}

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setReloadNonce((n) => n + 1)}
              aria-label="Recharger le flux"
              className="text-[#eef0f4] hover:bg-white/15"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={togglePiP}
              aria-label="Picture-in-Picture"
              className="text-[#eef0f4] hover:bg-white/15"
            >
              <PictureInPicture2 className="h-3.5 w-3.5" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
              className="text-[#eef0f4] hover:bg-white/15"
            >
              {isFullscreen ? (
                <Minimize className="h-4 w-4" />
              ) : (
                <Maximize className="h-4 w-4" />
              )}
            </Button>
          </div>
        </div>
        )}
      </div>

      {/* Compact Broadcast Metadata Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1f222a] bg-[#0e1014] px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <QuickChannelThumb
            name={channel.name}
            logo={channel.logo}
            countryCode={channel.countryCode}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[15px] font-semibold tracking-tight text-[#eef0f4]">
                {channel.name}
              </h1>
              <Badge variant="subtle" className="gap-1.5 font-mono-tabular">
                <CountryFlag
                  code={channel.countryCode}
                  title={getCountryNameFr(channel.countryCode, channel.countryName)}
                  size="xs"
                />
                {getCountryNameFr(channel.countryCode, channel.countryName)}
              </Badge>
              {(() => {
                const langCode =
                  activeStream?.languages?.[0] ??
                  (preferredLanguage &&
                  (channel.languages ?? []).includes(preferredLanguage)
                    ? preferredLanguage
                    : channel.languages?.[0])
                return langCode ? (
                  <Badge variant="subtle">{getLanguageNameFr(langCode)}</Badge>
                ) : null
              })()}
              {channel.categories.slice(0, 2).map((cat) => (
                <Badge key={cat} variant="subtle">
                  {formatCategoryLabel(cat)}
                </Badge>
              ))}
            </div>
            <p className="mt-0.5 text-[11px] text-[#788090]">
              {proxyConfig && !bypassProxy
                ? 'Lecture via proxy local sécurisé'
                : 'Lecture directe'}
              {activeStream?.quality ? ` · ${activeStream.quality}` : ''}
              {channel.playlistName ? ` · ${channel.playlistName}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant={isFavorite ? 'secondary' : 'outline'}
            size="sm"
            onClick={() => onToggleFavorite(channel)}
          >
            <Star
              className="h-3.5 w-3.5"
              fill={isFavorite ? 'currentColor' : 'none'}
            />
            {isFavorite ? 'Favori' : 'Ajouter aux favoris'}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCopyStreamUrl}
          >
            {copiedUrl ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Lien copié
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                URL
              </>
            )}
          </Button>

          {isSafeHttpUrl(channel.website) && (
            <Button type="button" variant="ghost" size="icon-sm" asChild>
              <a
                href={channel.website}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Site officiel de la chaîne"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}
