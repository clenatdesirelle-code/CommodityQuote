const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createHarness(initialSession = null, storage = new Map()) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*;$/m, '');
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, {
        id, style: {}, dataset: {}, listeners: {}, attributes: {}, hidden: false,
        classList: {
          add(name) { classes.add(name); },
          remove(name) { classes.delete(name); },
          contains(name) { return classes.has(name); },
          toggle(name, force) {
            const active = force ?? !classes.has(name);
            if (active) classes.add(name); else classes.delete(name);
            return active;
          }
        },
        setAttribute(name, value) { this.attributes[name] = value; },
        removeAttribute(name) { delete this.attributes[name]; },
        addEventListener(name, callback) { this.listeners[name] = callback; }
      });
    }
    return elements.get(id);
  }
  const names = [...html.matchAll(/data-workspace="([^"]+)"/g)].map(match => match[1]);
  const buttons = names.map(name => {
    const button = element('nav-' + name);
    button.dataset.workspace = name;
    return button;
  });
  const panels = names.map(name => element('workspace-' + name));
  const quickAction = element('history-action');
  quickAction.dataset.workspaceLink = 'history';
  const toolLinks = ['price-compare', 'spec-check', 'doc-review', 'landed-cost', 'trade-terms', 'new-audit'].map(name => {
    const link = element('public-' + name);
    link.dataset.publicTool = name;
    return link;
  });
  const documentListeners = {};
  let notify;
  const document = {
    body: element('body'),
    getElementById: element,
    querySelectorAll(selector) {
      if (selector === '.workspace-panel') return panels;
      if (selector === '[data-workspace]') return buttons;
      if (selector === '[data-workspace-link]') return [quickAction];
      if (selector === '[data-public-tool]') return toolLinks;
      if (selector === '.auth-tab') return ['signin', 'signup'].map(name => {
        const tab = element('tab-' + name);
        tab.dataset.tab = name;
        return tab;
      });
      if (selector === '.auth-panel') return ['signin', 'signup', 'forgot', 'recover'].map(name => element('panel-' + name));
      return [];
    },
    addEventListener(name, callback) { documentListeners[name] = callback; }
  };
  const auth = {
    getSession: async () => ({ data: { session: initialSession }, error: null }),
    onAuthStateChange: callback => { notify = callback; }
  };
  const windowListeners = {};
  const window = {
    location: { origin: 'https://example.test', pathname: '/', hash: '' },
    addEventListener(name, callback) { windowListeners[name] = callback; },
    sessionStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key)
    }
  };
  vm.runInNewContext(script, {
    document, URL, Error,
    window,
    createClient: () => ({ auth })
  });
  return { element, names, buttons, panels, quickAction, window, documentListeners, route: () => windowListeners.hashchange(), notify: (...args) => notify(...args) };
}

test('homepage signup CTA selects signup instead of following the account anchor', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  let prevented = false;
  app.documentListeners.click({
    target: { closest: () => ({ dataset: { authTarget: 'signup' } }) },
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, true);
  assert.equal(app.window.location.hash, 'signup');
  assert.equal(app.element('panel-signup').classList.contains('active'), true);
});

test('homepage tool links open the selected tool after sign-in and survive a reload', async () => {
  const storage = new Map();
  const app = createHarness(null, storage);
  await new Promise(resolve => setImmediate(resolve));
  app.element('public-landed-cost').listeners.click();
  const restored = createHarness({ user: { email: 'buyer@example.test' } }, storage);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(restored.panels.filter(panel => !panel.hidden).map(panel => panel.id), ['workspace-landed-cost']);
  assert.equal(storage.has('commodityquote-public-tool'), false);
  restored.element('nav-history').listeners.click();
  restored.notify('TOKEN_REFRESHED', { user: { email: 'buyer@example.test' } });
  assert.deepEqual(restored.panels.filter(panel => !panel.hidden).map(panel => panel.id), ['workspace-history']);
});

test('workspace navigation and quick actions select one panel at a time', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(app.names, ['overview', 'price-compare', 'spec-check', 'doc-review', 'supplier-review', 'landed-cost', 'trade-terms', 'decision', 'new-audit', 'matching', 'history', 'trade', 'billing', 'projects', 'api', 'settings']);
  app.notify('SIGNED_IN', { user: { email: 'user@example.test' } });
  assert.equal(app.element('home').classList.contains('app-mode'), true);
  assert.equal(app.element('site-header').style.display, 'none');
  assert.equal(app.element('site-footer').style.display, 'none');
  assert.equal(app.window.location.hash, 'workspace');
  for (const name of app.names) {
    app.element('nav-' + name).listeners.click();
    assert.deepEqual(app.panels.filter(panel => !panel.hidden).map(panel => panel.id), ['workspace-' + name]);
    assert.equal(app.element('nav-' + name).attributes['aria-current'], 'page');
  }
  app.quickAction.listeners.click();
  assert.deepEqual(app.panels.filter(panel => !panel.hidden).map(panel => panel.id), ['workspace-history']);
  assert.equal(app.element('settings-email').textContent, 'user@example.test');
});

test('buyer tool previews expose the cost and purchase path without enabling pending analyses', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  for (const name of ['price-compare', 'spec-check', 'doc-review', 'supplier-review', 'landed-cost', 'trade-terms', 'decision', 'new-audit', 'matching']) {
    const start = html.indexOf(`id="workspace-${name}"`);
    const end = html.indexOf('<section class="workspace-panel"', start);
    const panel = html.slice(start, end);
    assert.match(panel, /1 credit/);
    assert.match(panel, /Preview|preview/);
    assert.match(panel, /data-workspace-link="billing">Buy Credits/);
    assert.match(panel, /<button[^>]*disabled[^>]*>Run Real Analysis — 1 Credit \(pending\)<\/button>/);
    assert.match(panel, /Commodity/);
    assert.match(panel, /origin/i);
    assert.match(panel, /price/i);
    assert.match(panel, /Currency/);
  }
  assert.match(html, /full audit, including its modules, costs 1 credit total/);
  assert.match(html, /insufficient-credit checks are not connected/);
  assert.match(html, /returning from Stripe does not add credits/);
});

test('sign-out clears the account and returns navigation to overview', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  app.notify('SIGNED_IN', { user: { email: 'user@example.test' } });
  app.element('nav-billing').listeners.click();
  app.notify('SIGNED_OUT', null);
  assert.deepEqual(app.panels.filter(panel => !panel.hidden).map(panel => panel.id), ['workspace-overview']);
  assert.equal(app.element('settings-email').textContent, '—');
  assert.equal(app.element('auth-dashboard').style.display, 'none');
  assert.equal(app.element('home').classList.contains('app-mode'), false);
  assert.equal(app.element('site-header').style.display, '');
  assert.equal(app.element('site-footer').style.display, '');
});

test('restored sessions enter the full workspace', async () => {
  const app = createHarness({ user: { email: 'user@example.test' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.element('home').classList.contains('app-mode'), true);
  assert.equal(app.element('auth-dashboard').style.display, '');
  assert.equal(app.element('auth-forms').style.display, 'none');
});

test('signed-in users can visit public demos and return to the same workspace', async () => {
  const app = createHarness({ user: { email: 'buyer@example.test' } });
  await new Promise(resolve => setImmediate(resolve));
  app.element('nav-doc-review').listeners.click();
  app.window.location.hash = '#demo';
  app.route();
  assert.equal(app.element('home').classList.contains('app-mode'), false);
  assert.equal(app.element('site-header').style.display, '');
  assert.match(app.element('auth-state').innerHTML, /Open Workspace/);
  app.documentListeners.click({
    target: { closest: () => ({ dataset: { authTarget: 'signup' } }) },
    preventDefault() {}
  });
  assert.equal(app.window.location.hash, 'workspace');
  app.window.location.hash = '#workspace';
  app.route();
  assert.equal(app.element('home').classList.contains('app-mode'), true);
  assert.deepEqual(app.panels.filter(panel => !panel.hidden).map(panel => panel.id), ['workspace-doc-review']);
});

test('login and registration use separate account routes', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.element('body').classList.contains('auth-route'), false);
  app.window.location.hash = '#signup';
  app.route();
  assert.equal(app.element('body').classList.contains('auth-route'), true);
  assert.equal(app.element('account-title').textContent, 'Create your CommodityQuote account');
  assert.equal(app.element('panel-signup').classList.contains('active'), true);
  app.window.location.hash = '#login';
  app.route();
  assert.equal(app.element('account-title').textContent, 'Log in to CommodityQuote');
  assert.equal(app.element('panel-signin').classList.contains('active'), true);
});

test('homepage story and team follow the sectors and precede the platform', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const sectors = html.indexOf('id="problem"');
  const story = html.indexOf('id="story"');
  const team = html.indexOf('id="team"');
  const platform = html.indexOf('id="platform"');
  assert.ok(sectors >= 0 && sectors < story && story < team && team < platform);
  assert.match(html.slice(story, team), /Built around the complexity of global commodity trade\./);
  assert.match(html.slice(team, platform), /Built by people who understand international trade\./);
});

test('settings offer a deletion request without claiming automated deletion', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const settings = html.slice(html.indexOf('id="workspace-settings"'), html.indexOf('<footer'));
  assert.match(settings, /Delete My Account/);
  assert.match(settings, /deletion is permanent and cannot be undone/);
  assert.match(settings, /Automated deletion is not available/);
  assert.match(settings, /href="https:\/\/www\.linkedin\.com\/company\/caafral\/"[^>]*>Contact CAAFRAL about deletion/);
});
