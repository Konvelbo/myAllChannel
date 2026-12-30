import { invoke } from '@tauri-apps/api/core'
import type { ChannelStream } from '@/types/tv'

export interface LocalProxyConfig {
  baseUrl: string
  token: string
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window)
  )
}

let cachedProxyConfig: LocalProxyConfig | null | undefined

export async function getLocalProxyConfig(): Promise<LocalProxyConfig | null> {
  if (cachedProxyConfig !== undefined) return cachedProxyConfig
  if (!isTauriRuntime()) {
    cachedProxyConfig = null
    return null
  }
  try {
    const config = await invoke<LocalProxyConfig | null>('get_proxy_config')
    cachedProxyConfig = config ?? null
    return cachedProxyConfig
  } catch {
    cachedProxyConfig = null
    return null
  }
}

export function buildProxiedStreamUrl(
  stream: ChannelStream,
  proxyConfig: LocalProxyConfig | null,
  bypassProxy = false,
): string {
  if (!proxyConfig || bypassProxy) {
    return stream.url
  }

  const params = new URLSearchParams()
  params.set('token', proxyConfig.token)
  params.set('url', stream.url)
  if (stream.userAgent) params.set('ua', stream.userAgent)
  if (stream.referrer) params.set('ref', stream.referrer)

  return `${proxyConfig.baseUrl}/proxy?${params.toString()}`
}

export async function fetchTextCrossOrigin(url: string): Promise<string> {
  if (isTauriRuntime()) {
    return await invoke<string>('fetch_text_url', { url })
  }
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Erreur HTTP ${res.status}`)
  }
  return await res.text()
}

export async function getTauriOAuthRedirectUrl(): Promise<string> {
  return await invoke<string>('get_oauth_redirect_url')
}

export async function runTauriGoogleOAuthLoopback(
  authUrl: string,
): Promise<string> {
  return await invoke<string>('start_google_oauth_loopback', { authUrl })
}
