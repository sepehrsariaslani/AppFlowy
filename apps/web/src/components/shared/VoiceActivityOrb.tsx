import { Orb, type OrbProps, type OrbState } from 'orb-ui';
import { createElement, type ComponentType } from 'react';

const CompatibleOrb = Orb as unknown as ComponentType<OrbProps>;

export function VoiceActivityOrb({
  state,
  inputVolume,
  label,
  size = 56,
  className,
}: {
  state: OrbState;
  inputVolume: number;
  label: string;
  size?: number;
  className?: string;
}) {
  return createElement(CompatibleOrb, {
    signal: { state, inputVolume },
    theme: 'bars',
    size,
    interactive: false,
    'aria-label': label,
    className,
  });
}
