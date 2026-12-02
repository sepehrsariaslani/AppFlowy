import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { forwardRef } from 'react';
import { useTranslation } from 'react-i18next';

import { ReactComponent as HideIcon } from '@/assets/icons/hide.svg';
import { ReactComponent as ShowIcon } from '@/assets/icons/show.svg';
import { Button } from '@/components/ui/button';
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
  'disabled:pointer-events-none disabled:cursor-not-allowed'
);

const inputVariants = cva('flex items-center gap-1', {
  variants: {
    variant: {
      // Default variant with focus styles
      default:
        'border-border-primary border focus-within:border-border-theme-thick focus-within:ring-border-theme-thick focus-within:ring-1 data-[disabled=true]:border-border-primary data-[disabled=true]:bg-fill-content-hover data-[disabled=true]:text-text-tertiary hover:border-border-primary-hover',
      // Destructive variant for error states
      destructive:
        'border border-border-error-thick focus-within:border-border-error-thick focus-within:ring-border-error-thick focus-within:ring-1 focus:caret-text-primary data-[disabled=true]:border-border-primary data-[disabled=true]:bg-fill-content-hover data-[disabled=true]:text-text-tertiary',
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
});

export interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size' | 'variant' | 'type'>,
    VariantProps<typeof inputVariants> {
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  inputRef?: React.Ref<HTMLInputElement>;
}

const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, variant, size, inputProps, inputRef, disabled, ...props }, ref) => {
    const { t } = useTranslation();
    const [showPassword, setShowPassword] = React.useState(false);
    const isDisabled = Boolean(disabled || inputProps?.disabled);

    const invalid = inputProps?.['aria-invalid'] ?? props['aria-invalid'];
    const isInvalid = variant === 'destructive' || (invalid != null && invalid !== false && invalid !== 'false');

    return (
      <div
        ref={ref}
        data-slot='input'
        className={cn(inputVariants({ variant, size }),
          'data-[invalid=true]:border-border-error-thick data-[invalid=true]:focus-within:border-border-error-thick data-[invalid=true]:focus-within:ring-border-error-thick', className)}
        data-disabled={isDisabled}
        data-invalid={isInvalid}
        aria-disabled={isDisabled || undefined}
      >
        <input
          ref={inputRef}
          className={cn(
            'flex-1',
            baseInputStyles,
            // Invalid state styling (applied via aria-invalid attribute)
            'aria-invalid:ring-border-error-thick aria-invalid:border-border-error-thick',
            inputProps?.className
          )}
          {...props}
          {...inputProps}
          type={showPassword ? 'text' : 'password'}
          disabled={isDisabled}
          aria-invalid={variant === 'destructive' ? true : invalid}
          onFocus={(e) => {
            (inputProps?.onFocus ?? props.onFocus)?.(e);
          }}
          onBlur={(e) => {
            (inputProps?.onBlur ?? props.onBlur)?.(e);
          }}
        />
        <Button
          type='button'
          size='icon-sm'
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShowPassword((visible) => !visible)}
          variant='ghost'
          disabled={isDisabled}
          aria-label={showPassword ? t('hidePassword', 'hide password') : t('showPassword', 'show password')}
          aria-pressed={showPassword}
        >
          {showPassword ? <HideIcon aria-hidden='true' className='h-5 w-5' /> : <ShowIcon aria-hidden='true' className='h-5 w-5' />}
        </Button>
      </div>
    );
  }
);

PasswordInput.displayName = 'PasswordInput';

export { PasswordInput, inputVariants, baseInputStyles };
