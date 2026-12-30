import * as React from 'react'
import { Check, ChevronDown, Languages, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { LanguageOption } from '@/types/tv'

const PRIORITY_LANGUAGE_CODES = [
  'fra',
  'eng',
  'ara',
  'spa',
  'por',
  'deu',
  'ita',
  'rus',
  'zho',
  'tur',
  'hin',
  'jpn',
  'kor',
  'nld',
]

const LANGUAGE_LABELS_FR: Record<string, string> = {
  fra: 'Français',
  fre: 'Français',
  eng: 'Anglais',
  spa: 'Espagnol',
  por: 'Portugais',
  ara: 'Arabe',
  deu: 'Allemand',
  ger: 'Allemand',
  ita: 'Italien',
  rus: 'Russe',
  zho: 'Chinois',
  chi: 'Chinois',
  cmn: 'Chinois mandarin',
  yue: 'Cantonais',
  hin: 'Hindi',
  tur: 'Turc',
  jpn: 'Japonais',
  kor: 'Coréen',
  nld: 'Néerlandais',
  dut: 'Néerlandais',
  pol: 'Polonais',
  ron: 'Roumain',
  rum: 'Roumain',
  ukr: 'Ukrainien',
  ell: 'Grec',
  gre: 'Grec',
  swe: 'Suédois',
  nor: 'Norvégien',
  nob: 'Norvégien',
  dan: 'Danois',
  fin: 'Finnois',
  ces: 'Tchèque',
  hun: 'Hongrois',
  bul: 'Bulgare',
  hrv: 'Croate',
  srp: 'Serbe',
  slk: 'Slovaque',
  slv: 'Slovène',
  heb: 'Hébreu',
  fas: 'Persan',
  per: 'Persan',
  urd: 'Ourdou',
  ben: 'Bengali',
  tam: 'Tamoul',
  tel: 'Télougou',
  mal: 'Malayalam',
  kan: 'Kannada',
  mar: 'Marathi',
  guj: 'Gujarati',
  pan: 'Pendjabi',
  ind: 'Indonésien',
  msa: 'Malais',
  vie: 'Vietnamien',
  tha: 'Thaï',
  tgl: 'Tagalog',
  fil: 'Filipino',
  swa: 'Swahili',
  amh: 'Amharique',
  hau: 'Haoussa',
  yor: 'Yoruba',
  ibo: 'Igbo',
  wol: 'Wolof',
  bam: 'Bambara',
  ful: 'Peul',
  lin: 'Lingala',
  kin: 'Kinyarwanda',
  som: 'Somali',
  mlg: 'Malgache',
  afr: 'Afrikaans',
  cat: 'Catalan',
  eus: 'Basque',
  glg: 'Galicien',
  sqi: 'Albanais',
  bos: 'Bosniaque',
  mkd: 'Macédonien',
  est: 'Estonien',
  lav: 'Letton',
  lit: 'Lituanien',
  isl: 'Islandais',
  kat: 'Géorgien',
  hye: 'Arménien',
  aze: 'Azéri',
  kaz: 'Kazakh',
  uzb: 'Ouzbek',
  mon: 'Mongol',
  khm: 'Khmer',
  lao: 'Lao',
  mya: 'Birman',
  nep: 'Népalais',
  sin: 'Cinghalais',
  kur: 'Kurde',
  pus: 'Pachto',
  prs: 'Dari',
  mos: 'Mooré',
  dyu: 'Dioula',
}

let frLangDisplayNames: Intl.DisplayNames | null = null
try {
  if (typeof Intl !== 'undefined' && 'DisplayNames' in Intl) {
    frLangDisplayNames = new Intl.DisplayNames(['fr'], { type: 'language' })
  }
} catch {
  frLangDisplayNames = null
}

function capitalizeFirst(value: string): string {
  if (!value) return value
  return value.charAt(0).toUpperCase() + value.slice(1)
}

export function getLanguageNameFr(code: string, fallbackName?: string): string {
  const key = code.trim().toLowerCase()
  if (LANGUAGE_LABELS_FR[key]) {
    return LANGUAGE_LABELS_FR[key]
  }
  if (frLangDisplayNames && key.length >= 2 && key.length <= 3) {
    try {
      const resolved = frLangDisplayNames.of(key)
      if (resolved && resolved.toLowerCase() !== key) {
        return capitalizeFirst(resolved)
      }
    } catch {
      // Fall through
    }
  }
  return fallbackName ? capitalizeFirst(fallbackName) : key.toUpperCase()
}

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

interface LanguageFilterProps {
  languages: LanguageOption[]
  selectedLanguage: string | null
  onSelectLanguage: (code: string | null) => void
  totalChannels: number
}

export function LanguageFilter({
  languages,
  selectedLanguage,
  onSelectLanguage,
  totalChannels,
}: LanguageFilterProps) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState('')

  const localizedLanguages = React.useMemo(
    () =>
      languages.map((lang) => ({
        ...lang,
        frName: getLanguageNameFr(lang.code, lang.name),
      })),
    [languages],
  )

  const selectedOption = React.useMemo(
    () => localizedLanguages.find((l) => l.code === selectedLanguage) ?? null,
    [localizedLanguages, selectedLanguage],
  )

  const filteredLanguages = React.useMemo(() => {
    const q = normalizeSearch(search)

    if (!q) {
      const priority = PRIORITY_LANGUAGE_CODES.map((code) =>
        localizedLanguages.find((l) => l.code === code),
      ).filter((l): l is (typeof localizedLanguages)[number] => Boolean(l))

      const prioritySet = new Set(priority.map((l) => l.code))
      const rest = localizedLanguages.filter((l) => !prioritySet.has(l.code))
      return [...priority, ...rest]
    }

    return localizedLanguages.filter((l) => {
      return (
        normalizeSearch(l.frName).includes(q) ||
        normalizeSearch(l.name).includes(q) ||
        l.code.toLowerCase().includes(q)
      )
    })
  }, [localizedLanguages, search])

  return (
    <div className="flex min-w-0 flex-1 items-center">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next) setSearch('')
        }}
      >
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="default"
            role="combobox"
            aria-expanded={open}
            aria-label="Filtrer par langue parlée"
            className={cn(
              'h-8 w-full justify-between gap-1.5 bg-[#14161c] px-2.5 font-normal',
              selectedOption
                ? 'border-[#3a404f] text-[#eef0f4]'
                : 'border-[#262a34] text-[#c5cbd6]',
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <Languages className="h-3.5 w-3.5 shrink-0 text-[#8e95a3]" />
              <span className="truncate">
                {selectedOption ? selectedOption.frName : 'Langue'}
              </span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#68707f]" />
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-72 p-0" align="start">
          <div className="border-b border-[#1f222a] p-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#68707f]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher une langue…"
                className="h-8 pl-8 pr-7 text-xs bg-[#0f1115]"
                autoFocus
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Effacer la recherche de langue"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#68707f] hover:text-[#eef0f4] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto p-1">
            <button
              type="button"
              onClick={() => {
                onSelectLanguage(null)
                setOpen(false)
              }}
              className={cn(
                'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[13px] transition-colors cursor-pointer',
                selectedLanguage === null
                  ? 'bg-[#222630] text-[#eef0f4]'
                  : 'text-[#c5cbd6] hover:bg-[#191c24]',
              )}
            >
              <span className="flex items-center gap-2">
                <Check
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    selectedLanguage === null ? 'opacity-100' : 'opacity-0',
                  )}
                />
                <span>Toutes les langues</span>
              </span>
              <span className="font-mono-tabular text-[11px] text-[#788090]">
                {totalChannels.toLocaleString('fr-FR')}
              </span>
            </button>

            <div className="my-1 h-px bg-[#1f222a]" />

            {filteredLanguages.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-[#788090]">
                Aucune langue trouvée pour « {search} »
              </div>
            ) : (
              filteredLanguages.map((lang) => {
                const active = selectedLanguage === lang.code
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => {
                      onSelectLanguage(lang.code)
                      setOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors cursor-pointer',
                      active
                        ? 'bg-[#222630] text-[#eef0f4]'
                        : 'text-[#c5cbd6] hover:bg-[#191c24]',
                    )}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Check
                        className={cn(
                          'h-3.5 w-3.5 shrink-0',
                          active ? 'opacity-100' : 'opacity-0',
                        )}
                      />
                      <span className="inline-flex h-[17px] min-w-[30px] shrink-0 items-center justify-center rounded border border-[#2a2e39] bg-[#0e1014] px-1 font-mono-tabular text-[9px] font-medium uppercase text-[#8e95a3]">
                        {lang.code}
                      </span>
                      <span className="truncate">{lang.frName}</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#788090] shrink-0">
                      {lang.count}
                    </span>
                  </button>
                )
              })
            )}
          </div>
        </PopoverContent>
      </Popover>

      {selectedOption && (
        <button
          type="button"
          onClick={() => onSelectLanguage(null)}
          aria-label="Retirer le filtre langue"
          className="ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8e95a3] transition-colors hover:bg-[#1d2028] hover:text-[#eef0f4] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
