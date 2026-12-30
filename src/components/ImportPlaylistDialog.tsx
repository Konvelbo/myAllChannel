import * as React from 'react'
import { FileUp, Link2, Loader2, Trash2 } from 'lucide-react'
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
import { parseM3UPlaylist } from '@/lib/m3u'
import { fetchTextCrossOrigin } from '@/lib/tauri'
import type { CustomPlaylistRecord } from '@/types/tv'

interface ImportPlaylistDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  playlists: CustomPlaylistRecord[]
  onAddPlaylist: (playlist: CustomPlaylistRecord) => Promise<void> | void
  onRemovePlaylist: (id: string) => Promise<void> | void
}

export function ImportPlaylistDialog({
  open,
  onOpenChange,
  playlists,
  onAddPlaylist,
  onRemovePlaylist,
}: ImportPlaylistDialogProps) {
  const [name, setName] = React.useState('')
  const [url, setUrl] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  async function handleUrlSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    const cleanUrl = url.trim()
    if (!cleanUrl) {
      setError('Indique une URL .m3u ou .m3u8 valide.')
      return
    }

    setLoading(true)
    try {
      const text = await fetchTextCrossOrigin(cleanUrl)
      const playlistName =
        name.trim() ||
        cleanUrl.split('/').pop()?.replace(/\.(m3u8?|txt)$/i, '') ||
        'Playlist personnalisée'

      const parsed = parseM3UPlaylist(text, playlistName)
      if (parsed.length === 0) {
        setError('Aucun flux HTTP/HTTPS valide trouvé dans ce fichier M3U.')
        return
      }

      await onAddPlaylist({
        id: `pl-${Date.now()}`,
        name: playlistName,
        url: cleanUrl,
        channels: parsed,
        createdAt: Date.now(),
      })

      setName('')
      setUrl('')
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de télécharger cette playlist.',
      )
    } finally {
      setLoading(false)
    }
  }

  async function handleLocalFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null)
    const file = e.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      const playlistName =
        name.trim() || file.name.replace(/\.(m3u8?|txt)$/i, '') || 'Fichier M3U'
      const parsed = parseM3UPlaylist(text, playlistName)

      if (parsed.length === 0) {
        setError('Aucun flux valide détecté dans ce fichier.')
        return
      }

      await onAddPlaylist({
        id: `pl-${Date.now()}`,
        name: playlistName,
        url: `local://${file.name}`,
        channels: parsed,
        createdAt: Date.now(),
      })
      setName('')
    } catch {
      setError('Impossible de lire le fichier sélectionné.')
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Importer une playlist M3U</DialogTitle>
          <DialogDescription>
            Ajoute ta propre liste de flux (.m3u / .m3u8) depuis une URL ou un fichier
            local sur ton ordinateur.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleUrlSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="playlist-name">Nom (optionnel)</Label>
            <Input
              id="playlist-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex. Chaînes francophones"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="playlist-url">URL de la playlist (.m3u)</Label>
            <Input
              id="playlist-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://exemple.com/playlist.m3u"
            />
          </div>

          {error && (
            <p className="rounded-md border border-[#dc3848]/40 bg-[#dc3848]/10 px-3 py-2 text-xs text-[#f28791]">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <Button type="submit" disabled={loading} className="flex-1">
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Link2 className="h-3.5 w-3.5" />
              )}
              Importer l’URL
            </Button>

            <Button
              type="button"
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp className="h-3.5 w-3.5" />
              Fichier local
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".m3u,.m3u8,.txt"
              onChange={handleLocalFile}
              className="hidden"
            />
          </div>
        </form>

        {playlists.length > 0 && (
          <div className="border-t border-[#1f222a] pt-4">
            <p className="mb-2 text-xs font-medium text-[#98a0ae]">
              Playlists enregistrées ({playlists.length})
            </p>
            <div className="max-h-40 space-y-1.5 overflow-y-auto">
              {playlists.map((pl) => (
                <div
                  key={pl.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-[#1f222a] bg-[#14161c] px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-[#eef0f4]">
                      {pl.name}
                    </p>
                    <p className="font-mono-tabular text-[11px] text-[#788090]">
                      {pl.channels.length} chaînes
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onRemovePlaylist(pl.id)}
                    aria-label={`Supprimer ${pl.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
