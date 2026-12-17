import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const componentPath = join(__dirname, 'WorkspaceCalendar.tsx');
const stylesheetPath = join(__dirname, 'workspace-calendar.css');

describe('workspace calendar layout styling', () => {
  const component = readFileSync(componentPath, 'utf8');
  const stylesheet = readFileSync(stylesheetPath, 'utf8');

  it('keeps the workspace month preview and hides DayFlow’s duplicate day panel', () => {
    const sourcesSidebarStart = component.indexOf("<aside className='workspace-calendar-sources'");
    const sourcesSidebarEnd = component.indexOf('</aside>', sourcesSidebarStart);

    expect(sourcesSidebarStart).toBeGreaterThanOrEqual(0);
    expect(component.slice(sourcesSidebarStart, sourcesSidebarEnd)).toContain('<PersonalCalendarMiniMonth');
    expect(stylesheet).toMatch(/\.workspace-calendar-canvas \.df-right-panel\s*\{\s*display:\s*none;/);
  });

  it('uses the theme hover border token for timeline divisions', () => {
    const timelineRules = stylesheet.slice(stylesheet.indexOf('.workspace-calendar-canvas .df-calendar-container .df-time-grid-row'));

    expect(timelineRules).toContain('.workspace-calendar-canvas .df-calendar-container .df-time-grid-boundary');
    expect(timelineRules).toContain('.workspace-calendar-canvas .df-calendar-container .df-time-grid-cell');
    expect(timelineRules).toContain('var(--border-primary-hover, var(--border-primary))');
  });
});
