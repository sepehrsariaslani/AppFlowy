import { analyticsClickDimensions, analyticsRouteKey } from './first-party-analytics';

describe('first-party analytics dimensions', () => {
  it('maps public paths to fixed categories without retaining workspace or publication names', () => {
    expect(analyticsRouteKey('/app')).toBe('app-home');
    expect(analyticsRouteKey('/app/6a4b60b1-6478-4e15-95a1-087e71bc4771')).toBe('workspace-home');
    expect(analyticsRouteKey('/app/6a4b60b1-6478-4e15-95a1-087e71bc4771/92df8adb-e3b4-488a-b3b2-c78e17ac8603')).toBe('workspace-view');
    expect(analyticsRouteKey('/app/6a4b60b1-6478-4e15-95a1-087e71bc4771', '?calendar=1')).toBe('calendar');
    expect(analyticsRouteKey('/app/6a4b60b1-6478-4e15-95a1-087e71bc4771', '?agents=home')).toBe('agent-home');
    expect(analyticsRouteKey('/app/6a4b60b1-6478-4e15-95a1-087e71bc4771', '?agents=mail')).toBe('agent-mail');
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

  it('records only allowlisted control keys and ignores user-provided labels', () => {
    document.body.innerHTML = '<main><button data-haf-analytics-target="create-page-mobile">Private page title</button><button data-haf-analytics-target="private-email@example.test">Private label</button></main>';
    const buttons = document.querySelectorAll('button');
    expect(analyticsClickDimensions(buttons[0])).toEqual({
      placement_key: 'content',
      control_type: 'button',
      target_key: 'create-page-mobile',
    });
    expect(analyticsClickDimensions(buttons[1])).toEqual({ placement_key: 'content', control_type: 'button' });
  });
});
