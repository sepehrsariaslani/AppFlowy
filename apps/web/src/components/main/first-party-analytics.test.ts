import { analyticsClickDimensions, analyticsRouteKey } from './first-party-analytics';

describe('first-party analytics dimensions', () => {
  it('maps public paths to fixed categories without retaining workspace or publication names', () => {
    expect(analyticsRouteKey('/app')).toBe('app-home');
    expect(analyticsRouteKey('/app/6a4b60b1-6478-4e15-95a1-087e71bc4771')).toBe('workspace-home');
    expect(analyticsRouteKey('/app/6a4b60b1-6478-4e15-95a1-087e71bc4771/92df8adb-e3b4-488a-b3b2-c78e17ac8603')).toBe('workspace-view');
    expect(analyticsRouteKey('/private-workspace-name/private-page-name')).toBe('published-page');
    expect(analyticsRouteKey('/app/private-workspace-name')).toBe('other');
  });

  it('groups clicks by structural placement and control kind without reading labels', () => {
    document.body.innerHTML = '<main><nav><a href="/next">Private label</a></nav><button>Another private label</button></main>';
    const link = document.querySelector('a');
    const button = document.querySelector('button');
    expect(link && analyticsClickDimensions(link)).toEqual({ placement_key: 'navigation', control_type: 'link' });
    expect(button && analyticsClickDimensions(button)).toEqual({ placement_key: 'content', control_type: 'button' });
    expect(analyticsClickDimensions(document.querySelector('main') as Element)).toBeNull();
  });
});
