import * as React from 'react'
import { Check, ChevronDown, Globe, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CountryFlag, getCountryNameFr } from '@/components/ui/country-flag'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { CountryOption } from '@/types/tv'

const PRIORITY_COUNTRY_CODES = [
  'BF',
  'FR',
  'CI',
  'SN',
  'MA',
  'BE',
  'CH',
  'CA',
  'US',
  'GB',
  'DE',
  'ES',
  'IT',
]

function normalizeSearch(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

interface CountryFilterProps {
  countries: CountryOption[]
  selectedCountry: string | null
  onSelectCountry: (code: string | null) => void
  totalChannels: number
}

export function CountryFilter({
  countries,
  selectedCountry,
  onSelectCountry,
  totalChannels,
}: CountryFilterProps) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState('')

  const localizedCountries = React.useMemo(
    () =>
      countries.map((c) => ({
        ...c,
        frName: getCountryNameFr(c.code, c.name),
      })),
    [countries],
  )

  const selectedOption = React.useMemo(
    () => localizedCountries.find((c) => c.code === selectedCountry) ?? null,
    [localizedCountries, selectedCountry],
  )

  const filteredCountries = React.useMemo(() => {
    const q = normalizeSearch(search)

    if (!q) {
      const priority = PRIORITY_COUNTRY_CODES.map((code) =>
        localizedCountries.find((c) => c.code === code),
      ).filter((c): c is (typeof localizedCountries)[number] => Boolean(c))

      const prioritySet = new Set(priority.map((c) => c.code))
      const rest = localizedCountries.filter((c) => !prioritySet.has(c.code))
      return [...priority, ...rest]
    }

    return localizedCountries.filter((c) => {
      return (
        normalizeSearch(c.frName).includes(q) ||
        normalizeSearch(c.name).includes(q) ||
        c.code.toLowerCase().includes(q)
      )
    })
  }, [localizedCountries, search])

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
            aria-label="Filtrer par pays"
            className={cn(
              'h-8 w-full justify-between gap-1.5 bg-[#14161c] px-2.5 font-normal',
              selectedOption
                ? 'border-[#3a404f] text-[#eef0f4]'
                : 'border-[#262a34] text-[#c5cbd6]',
            )}
          >
            <span className="flex min-w-0 items-center gap-2 truncate">
              {selectedOption ? (
                <>
                  <CountryFlag
                    code={selectedOption.code}
                    title={selectedOption.frName}
                    size="sm"
                  />
                  <span className="truncate">{selectedOption.frName}</span>
                </>
              ) : (
                <>
                  <Globe className="h-3.5 w-3.5 shrink-0 text-[#8e95a3]" />
                  <span className="truncate">Pays</span>
                </>
              )}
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
                placeholder="Rechercher un pays…"
                className="h-8 pl-8 pr-7 text-xs bg-[#0f1115]"
                autoFocus
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Effacer la recherche de pays"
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
                onSelectCountry(null)
                setOpen(false)
              }}
              className={cn(
                'flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-[13px] transition-colors cursor-pointer',
                selectedCountry === null
                  ? 'bg-[#222630] text-[#eef0f4]'
                  : 'text-[#c5cbd6] hover:bg-[#191c24]',
              )}
            >
              <span className="flex items-center gap-2">
                <Check
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    selectedCountry === null ? 'opacity-100' : 'opacity-0',
                  )}
                />
                <span className="inline-flex h-[15px] w-[22px] shrink-0 items-center justify-center rounded-[3px] border border-[#2a2e39] bg-[#0e1014] text-[#8e95a3]">
                  <Globe className="h-2.5 w-2.5" />
                </span>
                <span>Tous les pays</span>
              </span>
              <span className="font-mono-tabular text-[11px] text-[#788090]">
                {totalChannels.toLocaleString('fr-FR')}
              </span>
            </button>

            <div className="my-1 h-px bg-[#1f222a]" />

            {filteredCountries.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-[#788090]">
                Aucun pays trouvé pour « {search} »
              </div>
            ) : (
              filteredCountries.map((country) => {
                const active = selectedCountry === country.code
                return (
                  <button
                    key={country.code}
                    type="button"
                    onClick={() => {
                      onSelectCountry(country.code)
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
                      <CountryFlag
                        code={country.code}
                        title={country.frName}
                        size="md"
                      />
                      <span className="truncate">{country.frName}</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#788090] shrink-0">
                      {country.count}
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
          onClick={() => onSelectCountry(null)}
          aria-label="Retirer le filtre pays"
          className="ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#8e95a3] transition-colors hover:bg-[#1d2028] hover:text-[#eef0f4] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
