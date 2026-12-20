import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

export type ButtonMention = { token: string; label: string };
export function ButtonTextField({ label, value, multiline, maxLength, mentions, onChange }: {
  label: string; value: string; multiline?: boolean; maxLength: number; mentions: ButtonMention[]; onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const common = {
    value, maxLength, dir: 'auto' as const,
    className: 'rounded border border-border-primary bg-surface-primary p-2 text-text-primary',
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value),
  };
  return <div className='flex flex-col gap-1'>
    <label className='flex flex-col gap-1 text-sm text-text-secondary'>{label}
      {multiline ? <textarea {...common} ref={element => { ref.current = element; }} /> :
        <input {...common} ref={element => { ref.current = element; }} />}
    </label>
    <select value='' aria-label={t('interactiveButtonExtras.insertMention')}
      className='self-start rounded border border-border-primary bg-surface-primary px-2 py-1 text-sm text-text-secondary'
      onChange={event => {
        const input = ref.current;
        if (!input) return;
        const start = input.selectionStart ?? value.length, end = input.selectionEnd ?? start;
        const token = '{{' + event.target.value + '}}';
        if (value.length - (end - start) + token.length > maxLength) return;
        onChange(value.slice(0, start) + token + value.slice(end));
        requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start + token.length, start + token.length); });
      }}>
      <option value='' disabled>{t('interactiveButtonExtras.insertMention')}</option>
      {mentions.map(item => <option key={item.token} value={item.token}>{item.label}</option>)}
    </select>
  </div>;
}
