import type { TFunction } from 'i18next';

import type { ButtonConfirmReason } from './button-runner';

export function confirmButtonAction(t: TFunction, message: string, reason?: ButtonConfirmReason) {
  const keys = {
    agent: 'interactiveBlocks.confirmAgent', email: 'interactiveBlocks.confirmEmail',
    integration: 'interactiveBlocks.confirmIntegration', webhook: 'interactiveButtonExtras.confirmWebhook',
    slack: 'interactiveButtonExtras.confirmSlack', bulk: 'interactiveButtonExtras.confirmBulk',
  } as const;
  return window.confirm(reason ? t(keys[reason], { message, count: Number(message) }) : message);
}
