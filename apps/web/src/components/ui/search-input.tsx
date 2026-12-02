import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef } from 'react';
import type * as React from 'react';

import { ReactComponent as SearchIcon } from '@/assets/icons/search.svg';
import { cn } from '@/lib/utils';

// Base input styles that apply to all variants and sizes
const baseInputStyles = cn(
  // Text and placeholder styling
  'text-text-primary placeholder:text-text-tertiary',

  // Selection styling
  'selection:bg-fill-theme-thick selection:text-text-on-fill focus:caret-fill-theme-thick',

  'bg-fill-content',

  // Layout
  'flex min-w-0',

  // Typography
  'text-sm',

  // Effects
  'outline-none',

  // File input styling
  'file:inline-flex file:border-0 file:bg-fill-content file:text-sm file:font-medium',

  // Disabled state
  'disabled:pointer-events-none disabled:cursor-not-allowed',
);

const inputVariants = cva(
  'flex items-center gap-1',
  {
    variants: {
      variant: {
        // Default variant with focus styles
        default: 'border-border-primary border focus-within:border-border-theme-thick focus-within:ring-border-theme-thick focus-within:ring-1 data-[disabled=true]:border-border-primary data-[disabled=true]:bg-fill-content-hover data-[disabled=true]:text-text-tertiary hover:border-border-primary-hover',
        // Destructive variant for error states
        destructive: 'border border-border-error-thick focus-within:border-border-error-thick focus-within:ring-border-error-thick focus-within:ring-1 focus:caret-text-primary data-[disabled=true]:border-border-primary data-[disabled=true]:bg-fill-content-hover data-[disabled=true]:text-text-tertiary',
      },
      size: {
        // Small size input
        sm: 'h-8 px-2 rounded-300',

        // Medium size input (default)
        md: 'h-10 px-2 rounded-400',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'sm',
    },
  },
);

export interface InputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size' | 'variant'>,
    VariantProps<typeof inputVariants> {
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  inputRef?: React.Ref<HTMLInputElement>;
}

const SearchInput = forwardRef<HTMLInputElement, InputProps>(({
  className,
  type,
  variant,
  size,
  inputProps,
  inputRef,
  ...props
}, ref) => {
  const isDisabled = Boolean(props.disabled || inputProps?.disabled);
  const invalid = inputProps?.['aria-invalid'] ?? props['aria-invalid'];
  const isInvalid = variant === 'destructive' || (invalid != null && invalid !== false && invalid !== 'false');

  return (
    <div
      ref={ref}
      data-slot="input"
      className={cn(
        inputVariants({ variant, size }),
          'data-[invalid=true]:border-border-error-thick data-[invalid=true]:focus-within:border-border-error-thick data-[invalid=true]:focus-within:ring-border-error-thick',
        className,
      )}
      data-disabled={isDisabled}
      data-invalid={isInvalid}
    >
      <SearchIcon aria-hidden='true' className={'h-5 w-5 shrink-0'} />
      <input
        ref={inputRef}
        type={type}
        className={cn(
          'flex-1',
          baseInputStyles,
          // Invalid state styling (applied via aria-invalid attribute)
          'aria-invalid:ring-border-error-thick aria-invalid:border-border-error-thick',
          inputProps?.className,
        )}
        {...props}
        {...inputProps}
        disabled={isDisabled}
        aria-invalid={variant === 'destructive' ? true : invalid}
        onFocus={inputProps?.onFocus ?? props.onFocus}
        onBlur={inputProps?.onBlur ?? props.onBlur}
      />
    </div>

  );
});

export { SearchInput, inputVariants, baseInputStyles };