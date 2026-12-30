import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-[#1d2028] text-[#c5cbd6] border border-[#2a2e39]',
        subtle: 'bg-[#16181e] text-[#98a0ae] border border-[#22252e]',
        live: 'bg-[#dc3848]/15 text-[#f06b78] border border-[#dc3848]/35',
        solid: 'bg-[#eef0f4] text-[#0a0b0d]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  )
}

export { Badge, badgeVariants }
