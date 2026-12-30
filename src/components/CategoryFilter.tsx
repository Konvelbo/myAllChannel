import * as React from 'react'
import { Check, ChevronDown, SlidersHorizontal, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { CategoryOption } from '@/types/tv'

const CATEGORY_LABELS_FR: Record<string, string> = {
  news: 'Actualités',
  sports: 'Sport',
  movies: 'Cinéma',
  music: 'Musique',
  documentary: 'Documentaires',
  entertainment: 'Divertissement',
  general: 'Généraliste',
  kids: 'Jeunesse',
  animation: 'Animation',
  business: 'Économie',
  culture: 'Culture',
  education: 'Éducation',
  family: 'Famille',
  lifestyle: 'Lifestyle',
  science: 'Sciences',
  series: 'Séries',
  travel: 'Voyage',
  weather: 'Météo',
  classic: 'Classiques',
  comedy: 'Comédie',
  cooking: 'Cuisine',
  religious: 'Religion',
  shop: 'Télé-achat',
  legislative: 'Parlementaire',
  outdoor: 'Plein air',
  auto: 'Automobile',
  relax: 'Détente',
  public: 'Service public',
}

export function formatCategoryLabel(id: string, fallbackName?: string): string {
  const key = id.toLowerCase()
  return CATEGORY_LABELS_FR[key] ?? fallbackName ?? id
}

interface CategoryFilterProps {
  categories: CategoryOption[]
  selectedCategory: string | null
  onSelectCategory: (id: string | null) => void
}

export function CategoryFilter({
  categories,
  selectedCategory,
  onSelectCategory,
}: CategoryFilterProps) {
  const [open, setOpen] = React.useState(false)

  const selectedOption = React.useMemo(
    () => categories.find((c) => c.id === selectedCategory) ?? null,
    [categories, selectedCategory],
  )

  return (
    <div className="flex min-w-0 flex-1 items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            size="default"
            aria-label="Filtrer par catégorie"
            className={cn(
              'h-8 w-full justify-between gap-1.5 bg-[#14161c] px-2.5 font-normal',
              selectedOption
                ? 'border-[#3a404f] text-[#eef0f4]'
                : 'border-[#262a34] text-[#c5cbd6]',
            )}
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#8e95a3]" />
              <span className="truncate">
                {selectedOption
                  ? formatCategoryLabel(selectedOption.id, selectedOption.name)
                  : 'Catégorie'}
              </span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#68707f]" />
          </Button>
        </PopoverTrigger>

        <PopoverContent className="w-60 p-1" align="start">
          <div className="max-h-72 overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                onSelectCategory(null)
                setOpen(false)
              }}
              className={cn(
                'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors cursor-pointer',
                selectedCategory === null
                  ? 'bg-[#222630] text-[#eef0f4]'
                  : 'text-[#c5cbd6] hover:bg-[#191c24]',
              )}
            >
              <Check
                className={cn(
                  'h-3.5 w-3.5 shrink-0',
                  selectedCategory === null ? 'opacity-100' : 'opacity-0',
                )}
              />
              <span>Toutes les catégories</span>
            </button>

            <div className="my-1 h-px bg-[#1f222a]" />

            {categories.map((cat) => {
              const active = selectedCategory === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    onSelectCategory(cat.id)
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
                    <span className="truncate">
                      {formatCategoryLabel(cat.id, cat.name)}
                    </span>
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#788090]">
                    {cat.count}
                  </span>
                </button>
              )
            })}
          </div>
        </PopoverContent>
      </Popover>

      {selectedOption && (
        <button
          type="button"
          onClick={() => onSelectCategory(null)}
          aria-label="Retirer le filtre catégorie"
          className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-md text-[#8e95a3] transition-colors hover:bg-[#1d2028] hover:text-[#eef0f4] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
}
