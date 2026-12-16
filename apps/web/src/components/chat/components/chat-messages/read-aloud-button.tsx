import { Square, Volume2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { canUseSpeechSynthesis } from '@/components/chat/assistant-ui-adapters';

export function ReadAloudButton({ text }: { text: string }) {
  const { t, i18n } = useTranslation();
  const [speaking, setSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance>();
  const supported = canUseSpeechSynthesis();

  useEffect(() => () => {
    if (utteranceRef.current && typeof window !== 'undefined') window.speechSynthesis.cancel();
  }, []);

  const toggle = () => {
    if (!supported) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      utteranceRef.current = undefined;
      setSpeaking(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);

    utterance.lang = i18n.language.startsWith('fa') ? 'fa-IR' : 'en-US';
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    utteranceRef.current = utterance;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    setSpeaking(true);
  };

  return <Button
    type='button'
    variant='ghost'
    size='icon'
    className='min-h-10 min-w-10 text-icon-secondary'
    disabled={!supported || !text.trim()}
    aria-label={t(speaking ? 'chat.button.stopReading' : 'chat.button.readAloud')}
    title={t(speaking ? 'chat.button.stopReading' : 'chat.button.readAloud')}
    aria-pressed={speaking}
    onClick={toggle}
  >
    {speaking ? <Square aria-hidden='true' className='h-4 w-4' /> : <Volume2 aria-hidden='true' className='h-4 w-4' />}
  </Button>;
}
