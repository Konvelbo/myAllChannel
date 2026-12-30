import flags from 'react-phone-number-input/flags'
import frLabels from 'react-phone-number-input/locale/fr'
import type { Country } from 'react-phone-number-input'
import { Globe } from 'lucide-react'
import { cn } from '@/lib/utils'

const FR_LABELS = frLabels as Record<string, string | undefined>

function normalizeFlagCode(code: string): Country | null {
  const upper = code.trim().toUpperCase()
  if (upper === 'UK') return 'GB'
  if (upper.length === 2 && upper in flags) {
    return upper as Country
  }
  return null
}

export function getCountryNameFr(code: string, fallbackName?: string): string {
  const normalized = normalizeFlagCode(code) ?? code.trim().toUpperCase()
  return FR_LABELS[normalized] ?? fallbackName ?? code.toUpperCase()
}

interface CountryFlagProps {
  code: string
  title?: string
  size?: 'xs' | 'sm' | 'md'
  className?: string
}

export function CountryFlag({
  code,
  title,
  size = 'md',
  className,
}: CountryFlagProps) {
  const normalized = normalizeFlagCode(code)
  const FlagComponent = normalized ? flags[normalized] : undefined
  const label = title ?? getCountryNameFr(code)

  const sizeClass =
    size === 'xs'
      ? 'h-[11px] w-[16px] rounded-[2px]'
      : size === 'sm'
        ? 'h-[13px] w-[19px] rounded-[2px]'
        : 'h-[15px] w-[22px] rounded-[3px]'

  if (!FlagComponent) {
    return (
      <span
        title={label}
        className={cn(
          'inline-flex shrink-0 items-center justify-center border border-[#2a2e39] bg-[#14161c] text-[#8e95a3]',
          sizeClass,
          className,
        )}
      >
        <Globe className="h-2.5 w-2.5" />
      </span>
    )
  }

  return (
    <span
      title={label}
      className={cn(
        'inline-flex shrink-0 overflow-hidden border border-white/10 bg-[#14161c] [&_svg]:h-full [&_svg]:w-full [&_svg]:object-cover',
        sizeClass,
        className,
      )}
    >
      <FlagComponent title={label} />
    </span>
  )
}
