import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, useState, useRef, useEffect, KeyboardEvent } from 'react';
import * as React from 'react';

import { SelectOptionColor } from '@/application/database-yjs/fields/select-option/select_option.type';
import { useTranslation } from 'react-i18next';
import { ReactComponent as CloseIcon } from '@/assets/icons/close.svg';
import { cn } from '@/lib/utils';

const tagColorClasses = {
  [SelectOptionColor.OptionColor1]: 'bg-tag-fill-01-light text-tag-text-01-light',
  [SelectOptionColor.OptionColor2]: 'bg-tag-fill-02-light text-tag-text-02-light',
  [SelectOptionColor.OptionColor3]: 'bg-tag-fill-03-light text-tag-text-03-light',
  [SelectOptionColor.OptionColor4]: 'bg-tag-fill-04-light text-tag-text-04-light',
  [SelectOptionColor.OptionColor5]: 'bg-tag-fill-05-light text-tag-text-05-light',
  [SelectOptionColor.OptionColor6]: 'bg-tag-fill-06-light text-tag-text-06-light',
  [SelectOptionColor.OptionColor7]: 'bg-tag-fill-07-light text-tag-text-07-light',
  [SelectOptionColor.OptionColor8]: 'bg-tag-fill-08-light text-tag-text-08-light',
  [SelectOptionColor.OptionColor9]: 'bg-tag-fill-09-light text-tag-text-09-light',
  [SelectOptionColor.OptionColor10]: 'bg-tag-fill-10-light text-tag-text-10-light',
  [SelectOptionColor.OptionColor11]: 'bg-tag-fill-01-thick text-tag-text-01-thick',
  [SelectOptionColor.OptionColor12]: 'bg-tag-fill-02-thick text-tag-text-02-thick',
  [SelectOptionColor.OptionColor13]: 'bg-tag-fill-03-thick text-tag-text-03-thick',
  [SelectOptionColor.OptionColor14]: 'bg-tag-fill-04-thick text-tag-text-04-thick',
  [SelectOptionColor.OptionColor15]: 'bg-tag-fill-05-thick text-tag-text-05-thick',
  [SelectOptionColor.OptionColor16]: 'bg-tag-fill-06-thick text-tag-text-06-thick',
  [SelectOptionColor.OptionColor17]: 'bg-tag-fill-07-thick text-tag-text-07-thick',
  [SelectOptionColor.OptionColor18]: 'bg-tag-fill-08-thick text-tag-text-08-thick',
  [SelectOptionColor.OptionColor19]: 'bg-tag-fill-09-thick text-tag-text-09-thick',
  [SelectOptionColor.OptionColor20]: 'bg-tag-fill-10-thick text-tag-text-10-thick',
};

export interface Tag {
  id: string;
  text: string;
  color?: SelectOptionColor;
}

// Base input styles that apply to all variants and sizes
const baseInputStyles = cn(
  // Text and placeholder styling
  'text-text-primary placeholder:text-text-tertiary',

  // Selection styling
  'selection:bg-fill-theme-thick selection:text-text-on-fill focus:caret-fill-theme-thick',

  'bg-fill-content',

  // Layout
  'flex min-w-[100px]',

  // Typography
  'text-sm',

  // Effects
  'outline-none',

  // File input styling
  'file:inline-flex file:border-0 file:bg-fill-content file:text-sm file:font-medium',

  // Disabled state
  'disabled:pointer-events-none disabled:cursor-not-allowed'
);

const tagInputVariants = cva('flex items-center gap-1 overflow-x-auto scrollbar-hide', {
  variants: {
    variant: {
      // Default variant with focus styles
      default:
        'border-border-primary border focus-within:border-border-theme-thick focus-within:ring-border-theme-thick focus-within:ring-1 data-[disabled=true]:bg-fill-content-hover data-[disabled=true]:text-text-tertiary hover:border-border-primary-hover',
    },
    size: {
      // Small size input
      sm: 'h-8 px-2 rounded-300 [@media(pointer:coarse)]:h-12',

      // Medium size input (default)
      md: 'h-10 px-2 rounded-400 [@media(pointer:coarse)]:h-12',
    },
  },
  defaultVariants: {
    variant: 'default',
    size: 'sm',
  },
});

// Tag component styles
const tagStyles = cva(
  'flex shrink-0 items-center min-h-6 py-[1px] max-w-[160px] rounded-100 px-1 text-sm gap-1 whitespace-nowrap [@media(pointer:coarse)]:min-h-[44px]',
  {
    variants: {
      color: tagColorClasses,
    },
    defaultVariants: {
      color: SelectOptionColor.OptionColor1,
    },
  }
);

// Tag component
interface TagComponentProps {
  tag: Tag;
  onRemove: (id: string) => void;
  disabled: boolean;
}

const TagComponent = ({ tag, onRemove, disabled }: TagComponentProps) => {
  const { t } = useTranslation();
  return (
    <div className={cn(tagStyles({ color: tag.color ?? SelectOptionColor.OptionColor9 }))}>
      <span title={tag.text} className={'min-w-0 flex-1 truncate text-[0.75rem] leading-[1.5]'}>{tag.text}</span>
      <button
        type='button'
        disabled={disabled}
        aria-label={`${t('grid.selectOption.deleteTag')}: ${tag.text}`}
        className='flex h-5 w-5 shrink-0 items-center justify-center rounded-100 hover:bg-fill-content-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-theme-thick disabled:opacity-40 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11'
        onClick={(event) => {
          event.stopPropagation();
          onRemove(tag.id);
        }}
      >
        <CloseIcon aria-hidden='true' className='h-3 w-3' />
      </button>
    </div>
  );
};

export interface TagInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size' | 'variant' | 'value' | 'onChange'>,
    VariantProps<typeof tagInputVariants> {
  multiple?: boolean;
  tags: Tag[];
  onTagsChange: (tags: Tag[]) => void;
  inputProps?: React.InputHTMLAttributes<HTMLInputElement>;
  inputRef?: React.Ref<HTMLInputElement>;
  onInputChange?: (value: string) => void;
  inputValue?: string;
}

const TagsInput = forwardRef<HTMLDivElement, TagInputProps>(
  (
    {
      className,
      variant,
      size,
      multiple = false,
      tags,
      onTagsChange,
      inputProps,
      inputRef,
      onInputChange,
      inputValue = '',
      ...props
    },
    ref
  ) => {
    const [internalInputValue, setInternalInputValue] = useState(inputValue);
    const containerRef = useRef<HTMLDivElement>(null);
    const inputElementRef = useRef<HTMLInputElement | null>(null);

    const isDisabled = Boolean(props.disabled || inputProps?.disabled);
    const isReadOnly = Boolean(props.readOnly || inputProps?.readOnly);
    const immutable = isDisabled || isReadOnly;
    const setInputRef = React.useCallback((element: HTMLInputElement | null) => {
      inputElementRef.current = element;
      if (typeof inputRef === 'function') inputRef(element);
      else if (inputRef) (inputRef as React.MutableRefObject<HTMLInputElement | null>).current = element;
    }, [inputRef]);

    useEffect(() => {
      setInternalInputValue(inputValue);
    }, [inputValue]);

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (immutable) return;
      const value = e.target.value;
      inputProps?.onChange?.(e);
      setInternalInputValue(value);
      onInputChange?.(value);
    };

    const handleRemoveTag = (id: string) => {
      if (immutable) return;
      const newTags = tags.filter((tag) => tag.id !== id);

      onTagsChange(newTags);
      inputElementRef.current?.focus();
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
      if (immutable || e.nativeEvent.isComposing || e.keyCode === 229) return;
      // The database menu owns option IDs and Enter/Arrow behavior. Give its
      // handler first refusal; only unhandled keys use the generic fallback.
      (inputProps?.onKeyDown ?? props.onKeyDown)?.(e);
      if (e.defaultPrevented) return;
      // Handle a backspace key when input is empty to remove the last tag
      if (e.key === 'Backspace' && internalInputValue === '' && tags.length > 0) {
        const newTags = [...tags];

        newTags.pop();
        e.preventDefault();
        onTagsChange(newTags);
      }

      // Handle Enter key to add a new tag
      if (e.key === 'Enter' && internalInputValue.trim() !== '') {
        e.preventDefault();

        // For single tag mode, replace the existing tag
        if (!multiple) {
          onTagsChange([
            {
              id: Date.now().toString(),
              text: internalInputValue.trim(),
            },
          ]);
        } else {
          // For multiple tags, add to the existing ones
          onTagsChange([
            ...tags,
            {
              id: Date.now().toString(),
              text: internalInputValue.trim(),
            },
          ]);
        }

        setInternalInputValue('');
        onInputChange?.('');
      }
    };

    const focusInput = () => {
      if (!isDisabled) inputElementRef.current?.focus();
    };

    return (
      <div
        ref={ref}
        data-slot='tag-input'
        className={cn(tagInputVariants({ variant, size }), className)}
        data-disabled={isDisabled}
        aria-disabled={isDisabled || undefined}
        onClick={focusInput}
      >
        <div ref={containerRef} className={'appflowy-hidden-scroller h-full w-full overflow-x-auto'}>
          <div className={'flex h-full flex-grow flex-nowrap items-center gap-1'}>
            {/* Render tags */}
            {tags.map((tag) => (
              <TagComponent key={tag.id} tag={tag} onRemove={handleRemoveTag} disabled={immutable} />
            ))}

            {/* Input field */}
            <input
              {...props}
              {...inputProps}
              ref={setInputRef}
              type='text'
              className={cn(
                'min-w-[100px] flex-1',
                baseInputStyles,
                // Invalid state styling (applied via aria-invalid attribute)
                'aria-invalid:ring-border-error-thick aria-invalid:border-border-error-thick',
                inputProps?.className
              )}
              disabled={isDisabled}
              readOnly={isReadOnly}
              onKeyDown={handleKeyDown}
              value={internalInputValue}
              onChange={handleInputChange}
            />
          </div>
        </div>
      </div>
    );
  }
);

export { TagsInput };
