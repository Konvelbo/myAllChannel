import * as React from 'react'
import QRCode from 'qrcode'
import { Check, Copy, ShieldCheck } from 'lucide-react'
import { CryptoIcon } from '@/components/CryptoIcons'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { CRYPTO_DONATION_WALLETS } from '@/config/donations'
import { cn } from '@/lib/utils'

interface SupportCryptoDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SupportCryptoDialog({
  open,
  onOpenChange,
}: SupportCryptoDialogProps) {
  const [selectedId, setSelectedId] = React.useState(
    CRYPTO_DONATION_WALLETS[0].id,
  )
  const [qrDataUrl, setQrDataUrl] = React.useState<string>('')
  const [copied, setCopied] = React.useState(false)

  const selected =
    CRYPTO_DONATION_WALLETS.find((w) => w.id === selectedId) ??
    CRYPTO_DONATION_WALLETS[0]

  React.useEffect(() => {
    if (!open) return
    let active = true
    QRCode.toDataURL(selected.address, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#0a0b0d',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrDataUrl('')
      })
    return () => {
      active = false
    }
  }, [open, selected.address])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(selected.address)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[560px] gap-5 p-6">
        <DialogHeader className="space-y-1">
          <DialogTitle className="text-[17px]">Soutenir myAllChannel</DialogTitle>
          <DialogDescription>
            myAllChannel est 100 % gratuit et sans publicité. Choisis une crypto pour
            soutenir le développement.
          </DialogDescription>
        </DialogHeader>

        {/* Crypto Asset Selector */}
        {CRYPTO_DONATION_WALLETS.length > 1 && (
          <div
            role="tablist"
            aria-label="Choisir une crypto-monnaie"
            className={cn(
              'grid gap-2',
              CRYPTO_DONATION_WALLETS.length === 2
                ? 'grid-cols-2'
                : 'grid-cols-3',
            )}
          >
            {CRYPTO_DONATION_WALLETS.map((wallet) => {
              const active = wallet.id === selected.id
              return (
                <button
                  key={wallet.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setSelectedId(wallet.id)
                    setCopied(false)
                  }}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors duration-150 cursor-pointer',
                    active
                      ? 'border-[#eef0f4]/75 bg-[#191c24] text-[#eef0f4]'
                      : 'border-[#22252e] bg-[#12141a] text-[#98a0ae] hover:border-[#343946] hover:bg-[#161921] hover:text-[#eef0f4]',
                  )}
                >
                  <CryptoIcon
                    id={wallet.id}
                    className="h-7 w-7 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-mono-tabular text-[13px] font-semibold leading-tight text-[#eef0f4]">
                      {wallet.symbol}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#8e95a3]">
                      {wallet.network}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {/* Horizontal 2-column QR + Wallet Details */}
        <div className="flex flex-col gap-5 rounded-xl border border-[#22252e] bg-[#0c0e12] p-5 sm:flex-row sm:items-center">
          {/* Crisp QR Code Plate with centered Crypto Brand Badge */}
          <div className="relative mx-auto flex h-[172px] w-[172px] shrink-0 items-center justify-center rounded-xl bg-white p-2.5 sm:mx-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR Code ${selected.symbol} (${selected.network})`}
                className="h-full w-full rounded-sm"
              />
            ) : (
              <div className="h-full w-full animate-pulse rounded-sm bg-[#e5e7eb]" />
            )}
            <div className="pointer-events-none absolute flex h-9 w-9 items-center justify-center rounded-full bg-white p-1 shadow-[0_2px_8px_rgba(0,0,0,0.22)]">
              <CryptoIcon id={selected.id} className="h-7 w-7" />
            </div>
          </div>

          {/* Right details & copy action */}
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-3.5">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <CryptoIcon id={selected.id} className="h-5 w-5 shrink-0" />
                <span className="text-sm font-semibold text-[#eef0f4]">
                  {selected.name}
                </span>
                <span className="rounded border border-[#2a2e39] bg-[#16181e] px-1.5 py-0.5 font-mono-tabular text-[10px] font-medium text-[#c5cbd6]">
                  {selected.network}
                </span>
              </div>
              <p className="text-xs text-[#8e95a3]">
                Scanne le QR code avec Trust Wallet ou copie l’adresse ci-dessous.
              </p>
            </div>

            <div className="rounded-lg border border-[#222630] bg-[#12141a] px-3 py-2.5">
              <p className="mb-1 text-[10px] font-medium uppercase tracking-wider text-[#788090]">
                Adresse publique ({selected.symbol})
              </p>
              <code className="font-mono-tabular block select-all break-all text-[12px] leading-relaxed text-[#eef0f4]">
                {selected.address}
              </code>
            </div>

            <Button
              type="button"
              variant="default"
              size="lg"
              onClick={handleCopy}
              className="w-full"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4" />
                  Adresse copiée
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copier l’adresse {selected.symbol}
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Network safety footer */}
        <div className="flex items-center gap-2 text-xs text-[#8e95a3]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#98a0ae]" />
          <span>{selected.note}</span>
        </div>
      </DialogContent>
    </Dialog>
  )
}
