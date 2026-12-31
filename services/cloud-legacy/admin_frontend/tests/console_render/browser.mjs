import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const page = pathToFileURL(process.argv[2]).href;
const driverPath = process.env.CHROMEWEBDRIVER
  ? join(process.env.CHROMEWEBDRIVER, 'chromedriver') : 'chromedriver';
const port = 9515;
const driver = spawn(driverPath, [`--port=${port}`, '--allowed-ips=127.0.0.1'], { stdio: 'inherit' });
let driverError;
driver.on('error', (error) => { driverError = error; });
const host = `http://127.0.0.1:${port}`;
let session;

async function run(route, method = 'GET', data) {
  const operation = route.replace(/^\/session\/[^/]+(?=\/|$)/, '/session/:id');
  // Starting isolated Chrome can take longer on a cold CI runner than a page command.
  const timeoutMs = method === 'POST' && route === '/session' ? 45_000 : 15_000;
  const response = await fetch(host + route, {
    method, signal: AbortSignal.timeout(timeoutMs),
    ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  }).catch((cause) => {
    throw new Error(`Console browser fixture: WebDriver ${method} ${operation} failed`, { cause });
  });
  const { value } = await response.json();
  if (!response.ok) throw new Error(value?.message ?? `Driver: ${response.status}`);
  return value;
}

async function press(key) {
  await run(`/session/${session}/actions`, 'POST', {
    actions: [{ type: 'key', id: 'physical-keys', actions: [
      { type: 'keyDown', value: key }, { type: 'keyUp', value: key },
    ] }],
  });
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (driverError) throw driverError;
    if (await run('/status').then((status) => status.ready).catch(() => false)) { ready = true; break; }
    await pause(200);
  }
  assert.ok(ready, 'isolated ChromeDriver did not start');

  for (const mobile of [false, true]) {
    const options = {
      // Keep automation on a dedicated browser through a pipe, rather than a DevTools port.
      args: ['--headless=new', '--remote-debugging-pipe', '--no-sandbox', '--disable-dev-shm-usage',
        '--disable-background-networking', '--window-size=1120,850'],
      ...(mobile ? { mobileEmulation: { deviceMetrics: { width: 390, height: 844, pixelRatio: 1, mobile: true, touch: true } } } : {}),
    };
    const started = await run('/session', 'POST', {
      capabilities: { alwaysMatch: { browserName: 'chrome', 'goog:chromeOptions': options } },
    });
    session = started.sessionId;
    try {
      await run(`/session/${session}/url`, 'POST', { url: page });
      const execute = (script) => run(`/session/${session}/execute/sync`, 'POST', { script, args: [] });
      const loadedFonts = await run(`/session/${session}/execute/async`, 'POST', {
        script: 'const done = arguments[arguments.length - 1]; Promise.all([400, 500, 600, 700].map((weight) => document.fonts.load(`${weight} 16px Peyda`))).then(() => done(Array.from(document.fonts, (face) => face.status)));',
        args: [],
      });
      const geometry = await execute(`
        const root = document.documentElement;
        const menu = document.querySelector('.admin-console-nav').getBoundingClientRect();
        const main = document.querySelector('#sidebar-content').getBoundingClientRect();
        const skip = document.querySelector('.admin-console-skip');
        const brand = document.querySelector('#top-menu-bar [data-console-brand]');
        const selfProfile = document.querySelector('[data-console-nav="self-profile"]');
        const accountEmail = document.getElementById(selfProfile.getAttribute('aria-describedby'));
        return {
          language: root.lang, direction: getComputedStyle(root).direction,
          font: getComputedStyle(document.body).fontFamily,
          buttonFont: getComputedStyle(document.querySelector('#logoutBtn')).fontFamily,
          fontFaces: document.fonts.size,
          email: accountEmail && selfProfile.contains(accountEmail) ? getComputedStyle(accountEmail).direction : null,
          menuX: menu.left, mainX: main.left, mainRight: main.right,
          menuBottom: menu.bottom, mainTop: main.top,
          width: root.clientWidth, scrollWidth: root.scrollWidth,
          unfocusedSkipWidth: skip.getBoundingClientRect().width,
          brand: [brand?.dataset.consoleBrand, brand?.getAttribute('aria-hidden'), brand?.getBoundingClientRect().width],
        };
      `);
      assert.equal(geometry.language, 'fa');
      assert.equal(geometry.direction, 'rtl');
      assert.equal(geometry.email, 'ltr');
      assert.match(geometry.font, /^["']?Peyda["']?,\s*["']?Inter["']?,\s*system-ui,\s*sans-serif$/);
      assert.equal(geometry.buttonFont, geometry.font);
      assert.equal(geometry.fontFaces, 4, 'administrator shell must bundle the four local Peyda weights');
      assert.deepEqual(loadedFonts, ['loaded', 'loaded', 'loaded', 'loaded']);
      assert.deepEqual(geometry.brand, ['hambaft', 'true', 32]);
      const icon = await execute(`
        const link = document.querySelector('link[rel=icon][data-console-icon]');
        if (!link) return null;
        return new Promise((resolve) => {
          const image = new Image();
          image.onload = () => resolve({ svg: link.type, width: image.naturalWidth, local: link.href.startsWith('file:') });
          image.onerror = () => resolve(null);
          image.src = link.href;
        });
      `);
      assert.deepEqual(icon, { svg: 'image/svg+xml', width: 32, local: true });
      assert.ok(geometry.scrollWidth <= geometry.width + 1, 'page has horizontal overflow');
      assert.ok(geometry.unfocusedSkipWidth <= 1, 'skip link should be visually hidden until focused');
      if (mobile) {
        assert.equal(geometry.width, 390);
        assert.ok(geometry.mainX >= -1 && geometry.mainRight <= geometry.width + 1,
          'the padded main panel must fit inside the mobile viewport');
        assert.ok(geometry.menuBottom <= geometry.mainTop + 1, 'mobile menu should be above content');
        const dashboardMetrics = await execute(`
          const metrics = document.querySelector('.console-dashboard-metrics');
          return metrics ? {
            count: metrics.children.length,
            columns: getComputedStyle(metrics).gridTemplateColumns.trim().split(/\\s+/).length,
          } : null;
        `);
        assert.ok(dashboardMetrics?.count > 0, 'mobile dashboard should keep its summary cards');
        assert.equal(dashboardMetrics.columns, 1, 'mobile summary cards should use a readable single column');
        const headerButtons = await execute(`
          return Array.from(document.querySelectorAll('#top-menu-bar button.button'), (button) => {
            const rect = button.getBoundingClientRect();
            return rect.height >= 44 && rect.width >= 44 && rect.left >= 0 && rect.right <= innerWidth;
          });
        `);
        assert.deepEqual(headerButtons, [true, true, true], 'mobile header controls should be reachable touch targets');
      } else {
        assert.ok(geometry.width > 760);
        assert.ok(geometry.menuX > geometry.mainX, 'desktop menu should be on the right');
        for (const [width, direction, sidebar] of [[760, 'column', 'flex'], [761, 'row', 'grid']]) {
          await run(`/session/${session}/window/rect`, 'POST', { width, height: 850 });
          const layout = await execute(`
            const body = document.querySelector('.admin-console-body');
            const sidebar = document.querySelector('#sidebar');
            return { width: innerWidth, direction: getComputedStyle(body).flexDirection,
              sidebar: getComputedStyle(sidebar).display };
          `);
          assert.deepEqual(layout, { width, direction, sidebar },
            `${width}px must use the correct console and sidebar layout`);
        }
        await run(`/session/${session}/window/rect`, 'POST', { width: 1120, height: 850 });
      }

      await press('\uE004');
      assert.ok(await execute(`
        const skip = document.querySelector('.admin-console-skip');
        return document.activeElement === skip && skip.getBoundingClientRect().width > 40;
      `), 'first Tab should reveal the skip link');
      await press('\uE007');
      assert.equal(await execute('return document.activeElement.id'), 'sidebar-content');
      console.log(`Persian console ${mobile ? '390px mobile' : 'desktop'} browser checks passed`);

      await run('/session/' + session + '/url', 'POST', { url: new URL('create-user.html', page).href });
      const required = await execute(`
        const email = document.getElementById('create-user-email');
        const password = document.getElementById('create-user-password');
        const form = email.form;
        const valid = form.checkValidity();
        const errorState = [email, password].map((input) => {
          const message = document.getElementById(input.dataset.consoleRequiredError);
          return [!message.hidden, message.textContent, input.getAttribute('aria-invalid'),
            input.getAttribute('aria-describedby').split(' ').includes(message.id)];
        });
        email.value = 'fixture@example.invalid';
        email.dispatchEvent(new Event('input', { bubbles: true }));
        return { valid, errorState,
          emailReset: email.getAttribute('aria-describedby') === 'create-user-email-help' &&
            !email.hasAttribute('aria-invalid') && document.getElementById('create-user-email-required').hidden,
          passwordStillMissing: password.validity.valueMissing,
        };
      `);
      assert.deepEqual(required, { valid: false, errorState: [
        [true, 'ایمیل را وارد کنید.', 'true', true],
        [true, 'رمز عبور را وارد کنید.', 'true', true],
      ], emailReset: true, passwordStillMissing: true });

      for (const [filename, first, second, fields, value] of [
        ['create-user.html', 'create-user-email', 'create-user-password',
          ['email', 'password', 'require_email_verification'], 'false'],
        ['create-sso.html', 'admin-sso-type', 'admin-sso-metadata-url',
          ['type', 'metadata_url'], 'saml'],
      ]) {
        await run(`/session/${session}/url`, 'POST', { url: new URL(filename, page).href });
        const form = await execute(`
          const form = document.querySelector('#sidebar-content form');
          const controls = Array.from(form.querySelectorAll('input, select'));
          return {
            direction: getComputedStyle(form).direction,
            names: controls.map((control) => control.name),
            dirs: controls.map((control) => getComputedStyle(control).direction),
            labels: controls.map((control) => control.labels?.[0]?.textContent?.trim()),
            defaultOption: form.querySelector('select').value,
            optionHelp: document.getElementById(form.querySelector('select').getAttribute('aria-describedby'))?.textContent ?? null,
            hints: controls.map((control) => {
              const hint = document.getElementById(control.getAttribute('aria-describedby'));
              return hint ? { text: hint.textContent, technicalDir: hint.querySelector('bdi')?.dir } : null;
            }),
            required: controls.map((control) => control.required),
            emptyInputs: controls.filter((control) => control.tagName === 'INPUT').every((control) => !control.value),
            overflowing: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          };
        `);
        assert.equal(form.direction, 'rtl');
        assert.deepEqual(form.names, fields);
        assert.equal(form.dirs[0], 'ltr');
        assert.equal(form.dirs[1], 'ltr');
        assert.ok(form.labels.every((label) => /[\u0600-\u06ff]/u.test(label)), filename + ': fields need Persian labels');
        assert.equal(form.defaultOption, value);
        if (filename === 'create-user.html') {
          assert.match(form.optionHelp, /«خیر».*تأییدشده.*«بله».*بدون تأیید/u);
          assert.deepEqual(form.required, [true, true, false]);
          assert.match(form.hints[0].text, /نشانی ایمیل.*user@example\.com/u);
          assert.equal(form.hints[0].technicalDir, 'ltr');
          assert.match(form.hints[1].text, /نویسه‌های رمز.*پنهان‌اند/u);
        } else {
          assert.deepEqual(form.required, [false, false]);
          assert.match(form.hints[1].text, /نه نشانی صفحهٔ ورود/u);
          assert.equal(form.hints[1].technicalDir, 'ltr');
        }
        assert.equal(form.emptyInputs, true);
        assert.equal(form.overflowing, false, filename + ': no horizontal page overflow');

        await press('\uE004');
        await press('\uE007');
        assert.equal(await execute('return document.activeElement.id'), 'sidebar-content');
        await press('\uE004');
        assert.equal(await execute('return document.activeElement.id'), first);
        await press('\uE004');
        assert.equal(await execute('return document.activeElement.id'), second);
      }
      console.log(`Persian forms ${mobile ? '390px mobile' : 'desktop'} browser checks passed`);
      await run(`/session/${session}/url`, 'POST', { url: new URL('user-times.html', page).href });
      const dates = await execute(`
        return Array.from(document.querySelectorAll('time[data-console-time]')).map((entry) => ({
          raw: entry.getAttribute('datetime'), text: entry.querySelector('bdi').textContent,
          shown: !entry.querySelector('[data-console-local-time]').hidden,
          local: entry.querySelector('[data-console-local-time]').textContent,
        }));
      `);
      assert.equal(dates.length, 3);
      assert.equal(dates[0].text, '2026-12-06T09:00:00Z');
      assert.equal(dates[1].raw, '2026-12-06T12:30:00+03:30');
      assert.equal(dates[0].local, dates[1].local);
      assert.ok(dates[0].shown && dates[1].shown);
      assert.match(dates[0].local, /۱۴۰۵.*UTC/u);
      assert.equal(dates[2].shown, false, 'invalid server dates should remain raw');
      assert.equal(dates[2].text, '2026-02-31T09:00:00Z');
      console.log('Persian console UTC timestamp checks passed');

      await run(`/session/${session}/url`, 'POST', { url: new URL('sso-detail-empty.html', page).href });
      const metadata = await execute(`
        const scope = document.querySelector('#sidebar-content section');
        const emptyXml = scope.querySelector('[data-admin-sso-metadata-empty]');
        const emptyMapping = scope.querySelector('[data-admin-sso-mapping-empty]');
        const rawCode = scope.querySelector('pre code');
        return {
          direction: getComputedStyle(scope).direction,
          missingXml: emptyXml.textContent,
          missingMapping: emptyMapping.textContent,
          raw: rawCode.textContent,
          rawDirection: getComputedStyle(rawCode).direction,
          overflowing: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        };
      `);
      assert.equal(metadata.direction, 'rtl');
      assert.match(metadata.missingXml, /در دسترس نیست/u);
      assert.match(metadata.missingMapping, /ثبت نشده/u);
      assert.equal(metadata.raw, '{"keys": null}');
      assert.equal(metadata.rawDirection, 'ltr');
      assert.equal(metadata.overflowing, false);
      console.log('Persian console SSO empty metadata checks passed');

      await run(`/session/${session}/url`, 'POST', { url: new URL('sso-detail-scroll.html', page).href });
      await press('\uE004'); // Skip link
      await press('\uE007'); // Main
      await press('\uE004'); // Back
      await press('\uE004'); // XML
      assert.equal(await execute("return document.activeElement.getAttribute('aria-labelledby')"), 'admin-sso-xml-heading');
      assert.deepEqual(await execute(`
        const region = document.activeElement;
        return [document.getElementById(region.dataset.consoleCodeHint).hidden, region.hasAttribute('aria-describedby')];
      `), [true, false]);
      await press('\uE004'); // JSON
      const codeRegion = await execute(`
        const region = document.activeElement;
        const id = region.getAttribute('aria-labelledby');
        return {
          name: document.getElementById(id)?.textContent,
          role: region.getAttribute('role'),
          dir: getComputedStyle(region).direction,
          outline: getComputedStyle(region).outlineStyle,
          overflow: region.scrollHeight > region.clientHeight,
          before: region.scrollTop,
          scrollHelp: document.getElementById(region.getAttribute('aria-describedby'))?.textContent,
          hintVisible: !document.getElementById(region.dataset.consoleCodeHint)?.hidden,
        };
      `);
      assert.match(codeRegion.name, /نگاشت ویژگی‌ها/u);
      assert.equal(codeRegion.role, 'region');
      assert.equal(codeRegion.dir, 'ltr');
      assert.notEqual(codeRegion.outline, 'none');
      assert.equal(codeRegion.overflow, true);
      assert.equal(codeRegion.hintVisible, true);
      assert.match(codeRegion.scrollHelp, /کلیدهای بالا و پایین/u);
      await press('\uE015'); // Down: scroll the focused JSON, not the page alone.
      let codeScroll = codeRegion.before;
      for (let attempt = 0; attempt < 10 && codeScroll === codeRegion.before; attempt += 1) {
        await pause(40);
        codeScroll = await execute('return document.activeElement.scrollTop');
      }
      assert.ok(codeScroll > codeRegion.before);
      console.log('Persian console SSO code keyboard scroll checks passed');

      await run(`/session/${session}/url`, 'POST', { url: new URL('admin-role.html', page).href });
      const role = await execute(`
        const value = document.querySelector('[data-admin-auth-role]');
        const raw = value.querySelector('bdi');
        return {
          direction: getComputedStyle(value).direction,
          label: value.textContent,
          raw: raw.textContent,
          rawDirection: getComputedStyle(raw).direction,
          overflowing: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
        };
      `);
      assert.equal(role.direction, 'rtl');
      assert.match(role.label, /کاربر احرازشده/u);
      assert.match(role.label, /فضای کاری را نشان نمی‌دهد/u);
      assert.equal(role.raw, 'authenticated');
      assert.equal(role.rawDirection, 'ltr');
      assert.equal(role.overflowing, false);
      const email = await execute(`
        const value = document.querySelector('[data-admin-contact-email] bdi');
        return [value.textContent, getComputedStyle(value).direction];
      `);
      assert.deepEqual(email, ['fixture@example.invalid', 'ltr']);
      await run(`/session/${session}/url`, 'POST', { url: new URL('admin-missing-email.html', page).href });
      const missingEmail = await execute(`
        const value = document.querySelector('[data-admin-contact-email]');
        return [value.textContent.trim(), getComputedStyle(value).direction, !!value.querySelector('bdi')];
      `);
      assert.deepEqual(missingEmail, ['ایمیلی ثبت نشده است.', 'rtl', false]);
      console.log('Persian console auth role and contact checks passed');
      await run(`/session/${session}/url`, 'POST', { url: new URL('admin-console-role.html', page).href });
      const systemRole = await execute(`
        const value = document.querySelector('[data-admin-auth-role]');
        return [value.innerText, value.querySelector('bdi').textContent];
      `);
      assert.match(systemRole[0], /نقش مدیر سامانه/u);
      assert.match(systemRole[0], /فضای کاری را نشان نمی‌دهد/u);
      assert.equal(systemRole[1], 'supabase_admin');

      for (const [file, regionId] of [['user-times.html', 'admin-users'], ['sso-table.html', 'sso-list'],
        ['admin-templates.html', 'admin-templates-table-scroll']]) {
        await run('/session/' + session + '/url', 'POST', { url: new URL(file, page).href });
        const regionQuery = 'document.getElementById(' + JSON.stringify(regionId) + ')';
        const scrollable = await execute('const region = ' + regionQuery + ';' + `
          region.querySelector('table').style.minInlineSize = (region.clientWidth + 250) + 'px';
          return {
            width: region.clientWidth, scrollWidth: region.scrollWidth,
            dir: getComputedStyle(region).direction,
            name: document.getElementById(region.getAttribute('aria-labelledby')).textContent,
          };
        `);
        assert.equal(scrollable.dir, 'rtl');
        assert.match(scrollable.name, /[\u0600-\u06ff]/u);
        assert.ok(scrollable.scrollWidth > scrollable.width, file + ': synthetic table must overflow horizontally');
        const readScrollHint = () => execute('const region = ' + regionQuery + ';' + `
          const hint = region.querySelector('[data-console-scroll-hint]');
          return { visible: !hint.hidden, linked: region.getAttribute('aria-describedby') === hint.id,
            text: hint.textContent.trim() };
        `);
        let hint = await readScrollHint();
        for (let attempt = 0; attempt < 10 && !hint.visible; attempt += 1) {
          await pause(40);
          hint = await readScrollHint();
        }
        assert.equal(hint.visible, true);
        assert.equal(hint.linked, true);
        assert.match(hint.text, /بقیهٔ ستون‌ها.*جدول را به پهلو بکشید.*کلیدهای جهت‌نما/u);
        await press('\uE004'); // Skip link
        await press('\uE007'); // Main
        if (file === 'admin-templates.html') {
          const content = await execute('const region = ' + regionQuery + ';' + `
            const name = region.querySelector('tbody th bdi');
            const details = region.querySelector('tbody td bdi');
            return [name, details].map((element) => ({
              text: element.textContent.trim(), dir: getComputedStyle(element).direction,
            }));
          `);
          assert.deepEqual(content, [
            { text: 'QA-12 (قالب نمونهٔ مدیریت پروژه)', dir: 'ltr' },
            { text: 'توضیحات ساختگی برای QA-12 (desktop)', dir: 'rtl' },
          ]);
          const references = await execute('const region = ' + regionQuery + ';' + `
            return Array.from(region.querySelectorAll('tbody tr')).map((row) => {
              const name = row.querySelector('th bdi');
              const links = Array.from(row.querySelectorAll('td a'));
              return {
                id: name.id,
                text: name.textContent.trim(),
                references: links.map((link) => {
                  const ids = link.getAttribute('aria-labelledby')?.split(/\\s+/) ?? [];
                  const action = document.getElementById(ids[0]);
                  const note = document.getElementById('console-template-external-note');
                  return ids.length === 2 && document.getElementById(ids[1]) === name &&
                    action !== null && link.contains(action) && action.textContent.trim() === link.textContent.trim() &&
                    document.getElementById(link.getAttribute('aria-describedby')) === note &&
                    note?.textContent.includes('در برگهٔ جدید باز می‌شوند') && link.target === '_blank';
                }),
              };
            });
          `);
          assert.deepEqual(references, [
            { id: 'console-template-name-1', text: 'QA-12 (قالب نمونهٔ مدیریت پروژه)', references: [true, true] },
            { id: 'console-template-name-2', text: 'نمونهٔ دوم QA-13', references: [true, true] },
          ]);
          await press('\uE004'); // Link to open Hambaft before the table
          assert.match(await execute('return document.activeElement.textContent'), /بازکردن هم‌بافت/u);
        }
        await press('\uE004'); // Table region, before row action buttons
        assert.equal(await execute('return document.activeElement.id'), regionId);
        assert.notEqual(await execute('return getComputedStyle(document.activeElement).outlineStyle'), 'none');
        const before = await execute('return ' + regionQuery + '.scrollLeft');
        await press('\uE012'); // Physical left arrow exposes content on the RTL table's far side.
        let after = before;
        for (let attempt = 0; attempt < 10 && after === before; attempt += 1) {
          await pause(40);
          after = await execute('return ' + regionQuery + '.scrollLeft');
        }
        assert.ok(after < before, file + ': arrow key must scroll the focused RTL table');
      }
      console.log('Persian console RTL table keyboard scroll checks passed');

      await run(`/session/${session}/url`, 'POST', { url: new URL('admin-role.html', page).href });
      await execute(`
        const state = window.consoleCopyFixture = { values: [], mode: 'ok', fallbackCount: 0 };
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          value: { writeText(text) {
            state.values.push(text);
            return state.mode === 'ok' ? Promise.resolve() : Promise.reject(new Error('Fixture permission denied'));
          } },
        });
        document.execCommand = () => { state.fallbackCount++; return false; };
      `);
      const passwordRequired = await execute(`
        const input = document.getElementById('admin-new-password');
        const message = document.getElementById('admin-new-password-required');
        const initial = message.hidden;
        const valid = input.form.checkValidity();
        const error = [!message.hidden, message.textContent, input.getAttribute('aria-invalid'),
          input.getAttribute('aria-describedby') === 'admin-new-password-help ' + message.id];
        input.value = 'Synthetic-fixture-only';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return { initial, valid, error,
          reset: message.hidden && !input.hasAttribute('aria-invalid') &&
            input.getAttribute('aria-describedby') === 'admin-new-password-help',
          direction: input.dir, required: input.required, type: input.type,
        };
      `);
      assert.deepEqual(passwordRequired, { initial: true, valid: false,
        error: [true, 'رمز عبور جدید را وارد کنید.', 'true', true],
        reset: true, direction: 'ltr', required: true, type: 'password',
      });
      const readCopy = () => execute(`
        const textarea = document.getElementById('inviteLink');
        return {
          status: document.getElementById('admin-invite-copy-status').textContent,
          selected: textarea.value.substring(textarea.selectionStart, textarea.selectionEnd),
          calls: window.consoleCopyFixture.values,
          fallbacks: window.consoleCopyFixture.fallbackCount,
        };
      `);
      await execute("document.getElementById('copyInviteLinkBtn').click()");
      assert.match((await readCopy()).status, /هنوز پیوند دعوتی/u);
      const fixtureLink = 'https://example.invalid/synthetic-invitation';
      await execute('document.getElementById("inviteLink").value = ' + JSON.stringify(fixtureLink) +
        '; document.getElementById("copyInviteLinkBtn").click();');
      const success = await readCopy();
      assert.match(success.status, /پیوند دعوت کپی شد/u);
      assert.deepEqual(success.calls, [fixtureLink]);
      assert.equal(success.fallbacks, 0);
      await execute("window.consoleCopyFixture.mode = 'denied'; document.getElementById('copyInviteLinkBtn').click()");
      const denied = await readCopy();
      assert.match(denied.status, /دستی کپی کنید/u);
      assert.deepEqual(denied.calls, [fixtureLink, fixtureLink]);
      assert.equal(denied.fallbacks, 1);
      assert.equal(denied.selected, fixtureLink);
      console.log('Persian console invite clipboard fixture checks passed');

      await run(`/session/${session}/url`, 'POST', { url: new URL('user-times.html', page).href });
      const setSearch = (value) => execute('const input = document.getElementById("admin-user-filter");' +
        'input.value = ' + JSON.stringify(value) + '; input.dispatchEvent(new Event("input", { bubbles: true }));');
      const readUsers = () => execute(`
        const list = document.getElementById('admin-users');
        const input = list.querySelector('input');
        return {
          direction: getComputedStyle(input).direction,
          visible: Array.from(list.querySelectorAll('tbody tr')).filter((row) => !row.hidden && getComputedStyle(row).display !== 'none').length,
          stored: list.querySelectorAll('tbody tr').length,
          status: list.querySelector('[data-console-user-filter-status]').textContent,
          deleteRoute: list.querySelector('tbody tr button[hx-delete]').getAttribute('hx-delete'),
        };
      `);
      await run(`/session/${session}/url`, 'POST', { url: new URL('user-contact.html', page).href });
      const contact = await execute(`
        const missing = document.querySelector('[data-console-user-email-missing]');
        const sort = document.querySelector('[data-console-user-sort]');
        const rows = () => [...document.querySelectorAll('#admin-users tbody tr')];
        const missingLast = () => rows().at(-1).contains(missing);
        sort.click();
        const ascending = missingLast();
        sort.click();
        const actions = [...missing.closest('tr').querySelectorAll('button[hx-get], button[hx-delete]')];
        const descriptions = actions.map((button) => {
          const description = document.getElementById(button.getAttribute('aria-describedby'));
          return description === missing ? description.textContent.trim() : null;
        });
        return [missing.textContent.trim(), ascending, missingLast(), getComputedStyle(missing).direction, descriptions];
      `);
      assert.deepEqual(contact, ['ایمیلی ثبت نشده است.', true, true, 'rtl', [
        'ایمیلی ثبت نشده است.', 'ایمیلی ثبت نشده است.',
      ]]);
      await setSearch('ایمیلی');
      assert.equal((await readUsers()).visible, 0);
      await setSearch('valid@example');
      assert.equal((await readUsers()).visible, 1);
      await run(`/session/${session}/url`, 'POST', { url: new URL('user-times.html', page).href });
      await setSearch('  OFFSET@EXAMPLE ');
      const match = await readUsers();
      assert.equal(match.direction, 'ltr');
      assert.equal(match.visible, 1);
      assert.equal(match.stored, 3);
      assert.equal(match.status, '۱ از ۳ کاربر در این فهرست نمایش داده می‌شود.');
      assert.equal(match.deleteRoute, '../../web-api/admin/user/valid');
      await setSearch('no matching address');
      const missing = await readUsers();
      assert.equal(missing.visible, 0);
      assert.match(missing.status, /در این فهرست پیدا نشد/u);
      const clearSearch = (listId, inputId) => execute(`
        const list = document.getElementById(${JSON.stringify(listId)});
        const clear = list.querySelector('[data-console-filter-clear]');
        const input = document.getElementById(${JSON.stringify(inputId)});
        const label = clear.textContent;
        const wasVisible = !clear.hidden;
        clear.click();
        return { label, wasVisible, hidden: clear.hidden, focused: document.activeElement === input, value: input.value };
      `);
      const cleared = { label: 'پاک‌کردن جست‌وجو', wasVisible: true, hidden: true, focused: true, value: '' };
      const clearByEscape = (inputId, value) => execute(`
        const input = document.getElementById(${JSON.stringify(inputId)});
        input.value = ${JSON.stringify(value)};
        input.focus();
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const escape = (isComposing) => new KeyboardEvent('keydown', {
          key: 'Escape', bubbles: true, cancelable: true, isComposing,
        });
        const composing = escape(true);
        input.dispatchEvent(composing);
        const before = input.value;
        const normal = escape(false);
        input.dispatchEvent(normal);
        const empty = escape(false);
        input.dispatchEvent(empty);
        return { before, after: input.value, focused: document.activeElement === input,
          composing: composing.defaultPrevented, normal: normal.defaultPrevented, empty: empty.defaultPrevented };
      `);
      const escapeResult = (before) => ({ before, after: '', focused: true, composing: false, normal: true, empty: false });
      assert.deepEqual(await clearByEscape('admin-user-filter', 'offset@example'), escapeResult('offset@example'));
      assert.equal((await readUsers()).visible, 3);
      await setSearch('offset@example');
      assert.deepEqual(await clearSearch('admin-users', 'admin-user-filter'), cleared);
      const usersAfterClear = await readUsers();
      assert.equal(usersAfterClear.visible, 3);
      assert.equal(usersAfterClear.status, '۳ کاربر در این فهرست نمایش داده می‌شود.');
      const sortState = await execute(`
        const list = document.getElementById('admin-users');
        const button = list.querySelector('[data-console-user-sort]');
        const state = () => ({
          sort: button.closest('th').getAttribute('aria-sort'),
          visible: [...list.querySelectorAll('tbody tr:not([hidden])')].length,
          emails: [...list.querySelectorAll('[data-console-user-email]')].map((cell) => cell.textContent.trim()),
          routes: [...list.querySelectorAll('tbody button[hx-delete]')].map((item) => item.getAttribute('hx-delete')),
        });
        const input = list.querySelector('input');
        input.value = 'offset@example';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const initial = state();
        button.click();
        const ascending = state();
        button.click();
        return { initial, ascending, descending: state() };
      `);
      const emailOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
      const expected = [...sortState.initial.emails].sort(emailOrder.compare);
      assert.equal(sortState.initial.sort, null);
      assert.deepEqual(sortState.ascending.emails, expected);
      assert.deepEqual(sortState.descending.emails, [...expected].reverse());
      assert.equal(sortState.ascending.sort, 'ascending');
      assert.equal(sortState.descending.sort, 'descending');
      assert.equal(sortState.descending.visible, 1);
      assert.deepEqual([...sortState.descending.routes].sort(), [...sortState.initial.routes].sort());
      const deleteLabels = (listId, cellSelector) => execute(`
        const list = document.getElementById(${JSON.stringify(listId)});
        return [...list.querySelectorAll('tbody tr')].map((row) => ({
          label: row.querySelector(${JSON.stringify(cellSelector)}).textContent.trim(),
          message: row.querySelector('button[hx-delete]').getAttribute('hx-confirm'),
        }));
      `);
      const checkDeleteLabels = (rows, heading, label) => {
        for (const row of rows) {
          assert.equal(row.message, heading + '\n' + label + ': \u2066' + row.label + '\u2069');
        }
      };
      checkDeleteLabels(await deleteLabels('admin-users', '[data-console-user-email]'),
        'از حذف این کاربر مطمئنید؟', 'ایمیل');
      const userActionDescriptions = await execute(`
        const rows = [...document.querySelectorAll('#admin-users tbody tr')];
        return rows.map((row) => {
          const email = row.querySelector('[data-console-user-email] bdi');
          const actions = [...row.querySelectorAll('button[data-console-open], button[hx-delete]')];
          return {
            id: email.id, direction: getComputedStyle(email).direction,
            linked: actions.every((button) => document.getElementById(button.getAttribute('aria-describedby')) === email),
            labels: actions.map((button) => button.getAttribute('aria-label')),
          };
        });
      `);
      assert.ok(userActionDescriptions.length >= 2);
      assert.equal(new Set(userActionDescriptions.map((item) => item.id)).size, userActionDescriptions.length);
      for (const row of userActionDescriptions) {
        assert.equal(row.direction, 'ltr');
        assert.equal(row.linked, true);
        assert.deepEqual(row.labels, ['جزئیات کاربر', 'حذف کاربر']);
      }
      const dateOrder = (listId, kind, cellSelector) => execute(`
        const list = document.getElementById(${JSON.stringify(listId)});
        const previous = list.querySelector('[data-console-${kind}-sort]').closest('th');
        const button = list.querySelector('[data-console-${kind}-date-sort]');
        const state = () => ({
          labels: [...list.querySelectorAll(${JSON.stringify(cellSelector)})].map((cell) => cell.textContent.trim()),
          visible: [...list.querySelectorAll('tbody tr:not([hidden])')].length,
          sort: button.closest('th').getAttribute('aria-sort'),
          prior: previous.getAttribute('aria-sort'),
        });
        const initial = state();
        button.click();
        const ascending = state();
        button.click();
        return { initial, ascending, descending: state() };
      `);
      const userDates = await dateOrder('admin-users', 'user', '[data-console-user-email]');
      const validInCurrentOrder = userDates.initial.labels.filter((label) => !label.startsWith('invalid@'));
      const invalid = userDates.initial.labels.find((label) => label.startsWith('invalid@'));
      assert.deepEqual(userDates.ascending, { labels: [...validInCurrentOrder, invalid], visible: 1, sort: 'ascending', prior: null });
      assert.deepEqual(userDates.descending, { labels: [...validInCurrentOrder, invalid], visible: 1, sort: 'descending', prior: null });
      console.log('Persian console local user search checks passed');

      await run(`/session/${session}/url`, 'POST', { url: new URL('sso-table.html', page).href });
      const setSsoSearch = (value) => execute('const input = document.getElementById("admin-sso-filter");' +
        'input.value = ' + JSON.stringify(value) + '; input.dispatchEvent(new Event("input", { bubbles: true }));');
      const readSso = () => execute(`
        const list = document.getElementById('sso-list');
        const panel = list.querySelector('[data-console-sso-filter]');
        const rows = Array.from(list.querySelectorAll('tbody tr'));
        return {
          available: !panel.hidden,
          direction: getComputedStyle(panel.querySelector('input')).direction,
          visible: rows.filter((row) => getComputedStyle(row).display !== 'none')
            .map((row) => row.querySelector('[data-console-sso-entity]').textContent),
          status: panel.querySelector('[role=status]').textContent,
          deleteRoutes: rows.map((row) => row.querySelector('[hx-delete]').getAttribute('hx-delete')),
          targets: rows.map((row) => {
            const entity = row.querySelector('[data-console-sso-entity] bdi');
            return { id: entity.id, direction: getComputedStyle(entity).direction,
              described: [...row.querySelectorAll('button')].map((button) =>
                document.getElementById(button.getAttribute('aria-describedby')) === entity) };
          }),
        };
      `);
      await setSsoSearch(' second  ');
      const ssoMatch = await readSso();
      assert.equal(ssoMatch.available, true);
      assert.equal(ssoMatch.direction, 'ltr');
      assert.equal(new Set(ssoMatch.targets.map(({ id }) => id)).size, 2);
      assert.deepEqual(ssoMatch.targets.map(({ direction, described }) => [direction, described]),
        [['ltr', [true, true]], ['ltr', [true, true]]]);
      assert.deepEqual(ssoMatch.visible, ['urn:fixture:SECOND']);
      assert.equal(ssoMatch.status, '۱ از ۲ ارائه‌دهنده در این فهرست نمایش داده می‌شود.');
      assert.deepEqual(ssoMatch.deleteRoutes, ['../../web-api/admin/sso/fixture-sso', '../../web-api/admin/sso/another-fixture']);
      await setSsoSearch('no matching identifier');
      const ssoMissing = await readSso();
      assert.deepEqual(ssoMissing.visible, []);
      assert.match(ssoMissing.status, /در این فهرست پیدا نشد/u);
      assert.deepEqual(await clearSearch('sso-list', 'admin-sso-filter'), cleared);
      assert.deepEqual(await clearByEscape('admin-sso-filter', 'urn:fixture:SECOND'), escapeResult('urn:fixture:SECOND'));
      const ssoAfterClear = await readSso();
      assert.equal(ssoAfterClear.visible.length, 2);
      assert.equal(ssoAfterClear.status, '۲ ارائه‌دهنده در این فهرست نمایش داده می‌شود.');
      const ssoSort = await execute(`
        const list = document.getElementById('sso-list');
        const button = list.querySelector('[data-console-sso-sort]');
        const state = () => ({
          sort: button.closest('th').getAttribute('aria-sort'),
          visible: [...list.querySelectorAll('tbody tr:not([hidden])')].length,
          ids: [...list.querySelectorAll('[data-console-sso-entity]')].map((cell) => cell.textContent.trim()),
          routes: [...list.querySelectorAll('tbody button[hx-delete]')].map((item) => item.getAttribute('hx-delete')),
        });
        const input = list.querySelector('input');
        input.value = 'second';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        const initial = state();
        button.click();
        const ascending = state();
        button.click();
        return { initial, ascending, descending: state() };
      `);
      const expectedSso = [...ssoSort.initial.ids].sort(emailOrder.compare);
      assert.equal(ssoSort.initial.sort, null);
      assert.deepEqual(ssoSort.ascending.ids, expectedSso);
      assert.deepEqual(ssoSort.descending.ids, [...expectedSso].reverse());
      assert.equal(ssoSort.ascending.sort, 'ascending');
      assert.equal(ssoSort.descending.sort, 'descending');
      assert.equal(ssoSort.descending.visible, 1);
      assert.deepEqual([...ssoSort.descending.routes].sort(), [...ssoSort.initial.routes].sort());
      const ssoDates = await dateOrder('sso-list', 'sso', '[data-console-sso-entity]');
      const orderedDates = ['urn:fixture:SECOND', 'fixture-domain.example.invalid'];
      assert.deepEqual(ssoDates.ascending, { labels: orderedDates, visible: 1, sort: 'ascending', prior: null });
      assert.deepEqual(ssoDates.descending, { labels: [...orderedDates].reverse(), visible: 1, sort: 'descending', prior: null });
      checkDeleteLabels(await deleteLabels('sso-list', '[data-console-sso-entity]'),
        'از حذف این ارائه‌دهندهٔ ورود مطمئنید؟', 'شناسه');
      await run(`/session/${session}/url`, 'POST', { url: new URL('sso-no-entity.html', page).href });
      const blankSso = await execute(`
        const list = document.getElementById('sso-list');
        const missing = list.querySelector('[data-console-sso-entity-missing]');
        const sort = list.querySelector('[data-console-sso-sort]');
        const input = list.querySelector('input');
        const rows = () => [...list.querySelectorAll('tbody tr')];
        const last = () => rows().at(-1).contains(missing);
        const search = (value) => {
          input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          return rows().filter((row) => !row.hidden).length;
        };
        sort.click();
        const ascending = last();
        sort.click();
        return [missing.textContent, getComputedStyle(missing).direction, ascending, last(),
          search('ثبت نشده'), search('present'), search(''),
          missing.closest('tr').querySelector('[hx-delete]').getAttribute('hx-delete')];
      `);
      assert.deepEqual(blankSso, ['شناسهٔ ارائه‌دهنده ثبت نشده است.', 'rtl', true, true, 0, 1, 2,
        '../../web-api/admin/sso/fixture-absent']);
      console.log('Persian console local SSO search checks passed');

      const currentItems = () => execute(`
        return Array.from(document.querySelectorAll('[data-console-nav][aria-current=true]'),
          (item) => item.getAttribute('data-console-nav'));
      `);
      for (const [file, expected] of [['', 'tools'], ['user-times.html', 'users'],
        ['create-user.html', 'create-user'], ['sso-table.html', 'sso'],
        ['create-sso.html', 'create-sso'], ['self-profile.html', 'self-profile'], ['sso-detail-scroll.html', 'sso']]) {
        await run(`/session/${session}/url`, 'POST', { url: file ? new URL(file, page).href : page });
        assert.deepEqual(await currentItems(), [expected]);
      }
      await execute(`
        const panel = document.getElementById('sidebar-content');
        const section = panel.querySelector(':scope > [data-console-section]');
        section.setAttribute('data-console-section', 'users');
        panel.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true }));
      `);
      assert.deepEqual(await currentItems(), ['users']);
      await execute(`
        const panel = document.getElementById('sidebar-content');
        panel.replaceChildren();
        panel.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true }));
      `);
      assert.deepEqual(await currentItems(), []);
      console.log('Persian console current-section checks passed');

      await run(`/session/${session}/url`, 'POST', { url: page });
      const readNavStatus = () => execute(`
        const panel = document.getElementById('sidebar-content');
        return { busy: panel.getAttribute('aria-busy'),
          text: document.getElementById('admin-navigation-status').textContent.trim() };
      `);
      await execute(`
        const panel = document.getElementById('sidebar-content');
        const userNav = document.querySelector('[data-console-nav=users]');
        const ssoNav = document.querySelector('[data-console-nav=sso]');
        const emit = (event, elt, xhr, failed) => elt.dispatchEvent(new CustomEvent(event, {
          bubbles: true, detail: { target: panel, elt, xhr, failed },
        }));
        const a = {}, b = {};
        emit('htmx:beforeSend', document.body, {}, false);
        window.consoleNavFixture = {
          sendBoth() {
            emit('htmx:beforeSend', userNav, a, false);
            emit('htmx:beforeSend', ssoNav, b, false);
          },
          finishOld() { emit('htmx:afterRequest', userNav, a, true); },
          finishLatest(failed) { emit('htmx:afterRequest', ssoNav, b, failed); },
          settle(section, xhr) {
            panel.querySelector('[data-console-section]').setAttribute('data-console-section', section);
            emit('htmx:afterSettle', panel, xhr === 'latest' ? b : a, false);
          },
        };
      `);
      assert.deepEqual(await readNavStatus(), { busy: null, text: '' });
      await execute('window.consoleNavFixture.sendBoth()');
      assert.deepEqual(await readNavStatus(), { busy: 'true', text: 'در حال باز کردن بخش…' });
      await execute('window.consoleNavFixture.finishOld()');
      assert.equal((await readNavStatus()).busy, 'true');
      await execute('window.consoleNavFixture.finishLatest(true)');
      assert.deepEqual(await readNavStatus(), { busy: null, text: 'بخش باز نشد. دوباره دکمهٔ همان بخش را بزنید.' });
      assert.deepEqual(await currentItems(), ['tools']);
      await execute('window.consoleNavFixture.sendBoth(); window.consoleNavFixture.finishLatest(false)');
      assert.deepEqual(await readNavStatus(), { busy: null, text: '' });
      const focus = await execute(`
        const sso = document.querySelector('[data-console-nav=sso]');
        const users = document.querySelector('[data-console-nav=users]');
        const fixture = window.consoleNavFixture;
        sso.focus();
        fixture.settle('users', 'old');
        const ignoresOld = document.activeElement === sso;
        fixture.settle('sso', 'latest');
        const movesAfterLatest = document.activeElement.id === 'sidebar-content';
        sso.focus();
        fixture.sendBoth();
        fixture.finishLatest(false);
        users.focus();
        fixture.settle('sso', 'latest');
        return { ignoresOld, movesAfterLatest, preservesNewFocus: document.activeElement === users };
      `);
      assert.deepEqual(focus, { ignoresOld: true, movesAfterLatest: true, preservesNewFocus: true });
      const profileNav = await execute(`
        const panel = document.getElementById('sidebar-content');
        const profile = document.querySelector('[data-console-nav=self-profile]');
        const status = document.getElementById('admin-navigation-status');
        const request = {};
        const emit = (event, node, failed) => node.dispatchEvent(new CustomEvent(event, {
          bubbles: true, detail: { target: panel, elt: profile, xhr: request, failed },
        }));
        profile.focus();
        emit('htmx:beforeSend', profile, false);
        const busy = panel.getAttribute('aria-busy');
        const loading = status.textContent;
        panel.querySelector('[data-console-section]').setAttribute('data-console-section', 'self-profile');
        emit('htmx:afterRequest', profile, false);
        emit('htmx:afterSettle', panel, false);
        return { busy, loading, stillBusy: panel.hasAttribute('aria-busy'),
          relocated: document.activeElement === panel, requestPath: profile.getAttribute('hx-get') };
      `);
      assert.deepEqual(profileNav, { busy: 'true', loading: 'در حال باز کردن بخش…',
        stillBusy: false, relocated: true, requestPath: '../../web/components/user/user' });
      assert.deepEqual(await currentItems(), ['self-profile']);
      for (const [file, section] of [['admin-role.html', 'users'], ['sso-detail-scroll.html', 'sso']]) {
        await run('/session/' + session + '/url', 'POST', { url: new URL(file, page).href });
        const returnState = await execute(`
          const panel = document.getElementById('sidebar-content');
          const button = panel.querySelector('[data-console-return]');
          const status = document.getElementById('admin-navigation-status');
          const xhr = {};
          const dispatch = (name, at) => at.dispatchEvent(new CustomEvent(name, {
            bubbles: true, detail: { target: panel, elt: button, xhr, failed: false },
          }));
          button.focus();
          dispatch('htmx:beforeSend', button);
          const waiting = [panel.getAttribute('aria-busy'), status.textContent];
          const list = document.createElement('section');
          list.dataset.consoleSection = ${JSON.stringify(section)};
          panel.replaceChildren(list);
          dispatch('htmx:afterRequest', panel);
          dispatch('htmx:afterSettle', panel);
          return { waiting, focused: document.activeElement === panel,
            route: button.getAttribute('hx-get'), busy: panel.hasAttribute('aria-busy') };
        `);
        assert.deepEqual(returnState, {
          waiting: ['true', 'در حال باز کردن بخش…'], focused: true, busy: false,
          route: '../../web/components/admin/' + section,
        });
        assert.deepEqual(await currentItems(), [section]);
      }
      for (const [file, section, listId, headingId] of [
        ['admin-role.html', 'users', 'admin-users', 'admin-user-details-heading'],
        ['sso-detail-scroll.html', 'sso', 'sso-list', 'admin-sso-detail-heading'],
      ]) {
        await run('/session/' + session + '/url', 'POST', { url: new URL(file, page).href });
        const opened = await execute(`
          const panel = document.getElementById('sidebar-content');
          const fragment = panel.firstElementChild;
          const heading = fragment.querySelector('[data-console-detail-heading]');
          const target = document.createElement('div');
          target.id = ${JSON.stringify(listId)};
          target.dataset.consoleSection = ${JSON.stringify(section)};
          const button = document.createElement('button');
          button.dataset.consoleOpen = target.dataset.consoleSection;
          button.className = 'button cyan';
          target.append(button);
          panel.replaceChildren(target);
          const xhr = {};
          const dispatch = (name, at) => at.dispatchEvent(new CustomEvent(name, {
            bubbles: true, detail: { target, elt: button, xhr, failed: false },
          }));
          button.focus();
          dispatch('htmx:beforeRequest', button);
          const disabledWhileLoading = button.disabled;
          // If the browser defers the disabled control losing focus, force the
          // same lost-focus state before beforeSend for this regression.
          button.blur();
          dispatch('htmx:beforeSend', button);
          const waiting = [panel.getAttribute('aria-busy'), document.getElementById('admin-navigation-status').textContent];
          target.replaceChildren(fragment);
          dispatch('htmx:afterRequest', target);
          dispatch('htmx:afterSettle', fragment);
          return { waiting, heading: heading?.id, focused: document.activeElement === heading,
            disabledWhileLoading, busy: panel.hasAttribute('aria-busy') };
        `);
        assert.deepEqual(opened, {
          waiting: ['true', 'در حال باز کردن بخش…'], heading: headingId, focused: true,
          disabledWhileLoading: true, busy: false,
        });
      }
      console.log('Persian console navigation request-state checks passed');

      await run(`/session/${session}/url`, 'POST', { url: page });
      const tools = await execute(`
        const list = document.querySelector('.admin-service-list');
        const items = [...list.querySelectorAll('li')];
        return {
          direction: getComputedStyle(list).direction,
          width: list.clientWidth,
          scrollWidth: list.scrollWidth,
          names: items.map((item) => item.querySelector('a').getAttribute('aria-label')),
          paths: items.map((item) => item.querySelector('a').getAttribute('href')),
          iconsDecorative: items.every((item) => item.querySelector('.admin-service-logo').getAttribute('aria-hidden') === 'true'),
          stacking: items[1].getBoundingClientRect().top > items[0].getBoundingClientRect().top,
        };
      `);
      assert.equal(tools.direction, 'rtl');
      assert.ok(tools.scrollWidth <= tools.width + 1);
      assert.deepEqual(tools.names, ['باز کردن pgAdmin', 'باز کردن MinIO']);
      assert.deepEqual(tools.paths, ['/pgadmin', '/minio']);
      assert.equal(tools.iconsDecorative, true);
      assert.equal(tools.stacking, mobile);
      await press('\uE004'); // Skip link
      await press('\uE007'); // Main
      await press('\uE004'); // First service
      assert.equal(await execute("return document.activeElement.getAttribute('href')"), '/pgadmin');
      assert.notEqual(await execute('return getComputedStyle(document.activeElement).outlineStyle'), 'none');
      await press('\uE004'); // Second service
      assert.equal(await execute("return document.activeElement.getAttribute('href')"), '/minio');
      console.log('Persian console service cards checks passed');

      const selfButton = await execute(`
        const profile = document.querySelector('.admin-self-profile-button');
        return { label: profile.getAttribute('aria-label'), path: profile.getAttribute('hx-get'),
          text: profile.querySelector('span').textContent, emailDirection: getComputedStyle(profile.querySelector('bdi')).direction };
      `);
      assert.deepEqual(selfButton, {
        label: 'مشاهدهٔ حساب من', path: '../../web/components/user/user', text: 'حساب من', emailDirection: 'ltr',
      });
      await run(`/session/${session}/url`, 'POST', { url: new URL('self-profile.html', page).href });
      const selfProfile = await execute(`
        const profile = document.querySelector('.console-profile');
        const date = profile.querySelector('time');
        return { language: document.documentElement.lang, direction: getComputedStyle(profile).direction,
          missing: [...profile.querySelectorAll('dd:not([data-console-profile-auth-role]) .console-profile-fa')].filter((node) => getComputedStyle(node).display !== 'none').length,
          english: [...profile.querySelectorAll('.console-profile-en')].filter((node) => getComputedStyle(node).display !== 'none').length,
          datetime: date.getAttribute('datetime'),
          localized: date.querySelector('[data-console-local-time]').textContent,
          originalDirection: getComputedStyle(date.querySelector('bdi')).direction,
          width: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth };
      `);
      assert.equal(selfProfile.language, 'fa');
      assert.equal(selfProfile.direction, 'rtl');
      assert.equal(selfProfile.missing, 3);
      assert.equal(selfProfile.english, 0);
      assert.equal(selfProfile.datetime, '2026-12-06T12:00:00Z');
      assert.match(selfProfile.localized, /UTC/);
      assert.equal(selfProfile.originalDirection, 'ltr');
      assert.ok(selfProfile.scrollWidth <= selfProfile.width + 1);
      console.log('Persian console self-profile date checks passed');

      await run(`/session/${session}/url`, 'POST', { url: new URL('self-profile-no-contact.html', page).href });
      const missingContact = await execute(`
        return ['email', 'phone'].map((field) => {
          const value = document.querySelector('[data-console-profile-' + field + ']');
          const label = value.querySelector('.console-profile-fa');
          return [label.innerText, getComputedStyle(label).display !== 'none', value.querySelector('bdi').textContent.trim()];
        });
      `);
      assert.deepEqual(missingContact, [['ایمیلی ثبت نشده است.', true, ''], ['شمارهٔ تلفنی ثبت نشده است.', true, '']]);

      await run(`/session/${session}/url`, 'POST', { url: new URL('self-profile-role.html', page).href });
      const roleLabel = await execute(`
        const value = document.querySelector('[data-console-profile-auth-role]');
        const raw = value.querySelector('bdi');
        const label = value.querySelector('.console-profile-fa');
        const help = value.querySelector('small');
        return { label: label.innerText, explanation: help.innerText, raw: raw.textContent,
          visible: getComputedStyle(label).display !== 'none', rawDirection: getComputedStyle(raw).direction };
      `);
      assert.match(roleLabel.label, /کاربر احرازشده/u);
      assert.match(roleLabel.explanation, /دسترسی شما به فضای کاری را نشان نمی‌دهد/u);
      assert.equal(roleLabel.raw, 'authenticated');
      assert.equal(roleLabel.visible, true);
      assert.equal(roleLabel.rawDirection, 'ltr');

      const toast = await execute(`
        const target = document.getElementById('none');
        const detail = { failed: false, target, xhr: { responseText: JSON.stringify({ message: 'User created' }) } };
        target.dispatchEvent(new CustomEvent('htmx:afterRequest', { bubbles: true, detail }));
        const notice = document.querySelector('.message[role=status]');
        return { text: notice?.textContent, dir: notice ? getComputedStyle(notice).direction : null };
      `);
      assert.deepEqual(toast, { text: 'کاربر ساخته شد.', dir: 'rtl' });
      const unconfirmed = await execute(`
        const target = document.getElementById('none');
        const detail = { failed: false, target, xhr: { responseText: '<html>Unexpected content</html>' } };
        target.dispatchEvent(new CustomEvent('htmx:afterRequest', { bubbles: true, detail }));
        const notice = [...document.querySelectorAll('.message[role=alert]')].at(-1);
        return notice?.textContent;
      `);
      assert.equal(unconfirmed, 'نتیجهٔ درخواست تأیید نشد. پیش از تلاش دوباره، وضعیت را بررسی کنید.');
      const failure = await execute(`
        const target = document.getElementById('none');
        const detail = { failed: true, target, xhr: { status: 403, statusText: 'Forbidden', responseText: '<fixture>' } };
        target.dispatchEvent(new CustomEvent('htmx:afterRequest', { bubbles: true, detail }));
        const notice = [...document.querySelectorAll('.message[role=alert]')].at(-1);
        const text = notice?.textContent;
        const code = '403';
        const index = text?.indexOf(code) ?? -1;
        let codeVisible = false;
        if (index >= 0 && notice.firstChild?.nodeType === Node.TEXT_NODE) {
          const range = document.createRange();
          range.setStart(notice.firstChild, index);
          range.setEnd(notice.firstChild, index + code.length);
          const rect = range.getBoundingClientRect();
          codeVisible = rect.width > 0 && rect.height > 0 &&
            rect.left >= 0 && rect.right <= innerWidth;
        }
        return {
          text, dir: notice ? getComputedStyle(notice).direction : null,
          bidi: notice ? getComputedStyle(notice).unicodeBidi : null,
          codeVisible,
        };
      `);
      assert.deepEqual(failure, {
        text: 'دسترسی لازم برای این درخواست وجود ندارد.\nکد خطا: 403',
        dir: 'rtl', bidi: 'plaintext', codeVisible: true,
      });
      const unavailable = await execute(`
        const target = document.getElementById('none');
        const detail = { failed: true, target, xhr: { status: 503, statusText: 'Service Unavailable', responseText: 'fixture' } };
        target.dispatchEvent(new CustomEvent('htmx:afterRequest', { bubbles: true, detail }));
        return [...document.querySelectorAll('.message[role=alert]')].at(-1)?.textContent;
      `);
      assert.equal(unavailable, 'سرویس موقتاً در دسترس نیست.\nکد خطا: 503');
      console.log('Persian console known notification checks passed');

      await run(`/session/${session}/url`, 'POST', { url: new URL('../legacy-login.html', page).href });
      const login = await execute(`
        const root = document.documentElement;
        const form = document.querySelector('#login-signin form');
        const email = form.elements.namedItem('email');
        const password = form.elements.namedItem('password');
        const controls = [email, password, ...form.querySelectorAll('button')];
        return {
          language: root.lang, direction: getComputedStyle(form).direction,
          emailDirection: getComputedStyle(email).direction,
          passwordHelp: [...(password.getAttribute('aria-describedby') ?? '').split(/\\s+/)]
            .map((id) => document.getElementById(id)?.textContent.trim()).filter(Boolean),
          labels: [email, password].map((input) => input.labels[0].textContent.trim()),
          endpoints: [...form.querySelectorAll('button')].map((button) => button.getAttribute('hx-post')),
          redirectsTo: form.elements.namedItem('redirect_to').value,
          fonts: controls.map((control) => getComputedStyle(control).fontFamily),
          width: root.clientWidth, scrollWidth: root.scrollWidth,
          targetsVisible: controls.every((control) => {
            const rect = control.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && rect.left >= 0 && rect.right <= root.clientWidth + 1;
          }),
        };
      `);
      assert.equal(login.language, 'fa');
      assert.equal(login.direction, 'rtl');
      assert.equal(login.emailDirection, 'ltr');
      assert.deepEqual(login.passwordHelp, ['اگر گذرواژه وارد نکنید، پیوند ورود به ایمیلتان فرستاده می‌شود.']);
      assert.deepEqual(login.labels, ['ایمیل', 'گذرواژه']);
      assert.deepEqual(login.endpoints, ['../web-api/signin', '../web-api/signup']);
      assert.equal(login.redirectsTo, '/web/admin/home');
      assert.ok(login.fonts.every((font) => /^["']?Peyda["']?,\s*Tahoma,/.test(font)));
      assert.ok(login.scrollWidth <= login.width + 1);
      assert.ok(login.targetsVisible);
      if (mobile) assert.equal(login.width, 390);
      for (const selector of ['#email', '#password', '[hx-post="../web-api/signin"]', '[hx-post="../web-api/signup"]']) {
        await press('\uE004');
        assert.equal(await execute(`return document.activeElement.matches(${JSON.stringify(selector)});`), true);
      }
      console.log(`Persian legacy console login ${mobile ? '390px mobile' : 'desktop'} fixture checks passed`);

    } finally {
      await run(`/session/${session}`, 'DELETE');
      session = null;
    }
  }
} finally {
  driver.kill();
}
