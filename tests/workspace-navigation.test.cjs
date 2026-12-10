const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createHarness(initialSession = null) {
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
  let notify;
  const document = {
    getElementById: element,
    querySelectorAll(selector) {
      if (selector === '.workspace-panel') return panels;
      if (selector === '[data-workspace]') return buttons;
      if (selector === '[data-workspace-link]') return [quickAction];
      return [];
    },
    addEventListener() {}
  };
  const auth = {
    getSession: async () => ({ data: { session: initialSession }, error: null }),
    onAuthStateChange: callback => { notify = callback; }
  };
  vm.runInNewContext(script, {
    document, URL, Error,
    window: { location: { origin: 'https://example.test', pathname: '/', hash: '' } },
    createClient: () => ({ auth })
  });
  return { element, names, buttons, panels, quickAction, notify: (...args) => notify(...args) };
}

test('workspace navigation and quick actions select one panel at a time', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(app.names, ['overview', 'new-audit', 'matching', 'history', 'trade', 'api', 'billing', 'settings']);
  app.notify('SIGNED_IN', { user: { email: 'user@example.test' } });
  assert.equal(app.element('home').classList.contains('app-mode'), true);
  assert.equal(app.element('site-header').style.display, 'none');
  assert.equal(app.element('site-footer').style.display, 'none');
  for (const name of app.names) {
    app.element('nav-' + name).listeners.click();
    assert.deepEqual(app.panels.filter(panel => !panel.hidden).map(panel => panel.id), ['workspace-' + name]);
    assert.equal(app.element('nav-' + name).attributes['aria-current'], 'page');
  }
  app.quickAction.listeners.click();
  assert.deepEqual(app.panels.filter(panel => !panel.hidden).map(panel => panel.id), ['workspace-history']);
  assert.equal(app.element('settings-email').textContent, 'user@example.test');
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
