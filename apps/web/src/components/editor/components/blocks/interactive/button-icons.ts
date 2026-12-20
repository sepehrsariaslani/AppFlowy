import { Check, MousePointerClick, Plus, Smile, Zap } from 'lucide-react';

export const buttonIcons = { pointer: MousePointerClick, plus: Plus, check: Check, smile: Smile, zap: Zap };

export function getButtonIcon(name?: string) {
  return name && Object.prototype.hasOwnProperty.call(buttonIcons, name)
    ? buttonIcons[name as keyof typeof buttonIcons] : buttonIcons.pointer;
}
