import * as React from 'react'
import { cn } from '@/lib/utils'

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-8 w-full rounded-md border border-[#2a2e39] bg-[#16181e] px-3 py-1 text-[13px] text-[#eef0f4] placeholder:text-[#788090] transition-colors duration-150 focus-visible:outline-none focus-visible:border-[#555e72] focus-visible:bg-[#191c24] disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        ref={ref}
        {...props}
      />
    )
  },
)
Input.displayName = 'Input'

export { Input }
