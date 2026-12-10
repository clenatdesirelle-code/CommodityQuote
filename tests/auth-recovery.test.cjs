const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createHarness() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*;$/m, '');
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        id, style: {}, dataset: {}, value: '', textContent: '', className: '',
        disabled: false, listeners: {}, attributes: {},
        classList: { add() {}, remove() {}, toggle() { return false; } },
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(type, listener) { this.listeners[type] = listener; },
        reset() {}
      });
    }
    return elements.get(id);
  }
  const buttons = ['si-submit', 'su-submit', 'fp-submit', 'recovery-submit'].map(element);
  buttons.forEach(button => { button.textContent = button.id; });
  let onAuthStateChange;
  const updates = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: callback => { onAuthStateChange = callback; },
      updateUser: async data => { updates.push(data); return { error: null }; },
      signOut: async () => ({ error: new Error('Sign-out failed') })
    }
  };
  const document = {
    getElementById: element,
    querySelectorAll: selector => selector.startsWith('#signin-form button') ? buttons : [],
    querySelector: () => element('signin-tab'),
    addEventListener() {}
  };
  const window = { location: { origin: 'https://example.test', pathname: '/app/', hash: '' } };
  const context = vm.createContext({ document, window, URL, Error, createClient: () => client, console });
  vm.runInContext(script, context);
  return { element, client, updates, window, notify: (event, session) => onAuthStateChange(event, session) };
}

test('password recovery requires matching passwords and updates through Supabase Auth', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  app.notify('PASSWORD_RECOVERY', { user: { email: 'user@example.test' } });
  assert.equal(app.element('auth-recovery').style.display, '');
  assert.equal(app.element('auth-dashboard').style.display, 'none');
  assert.equal(app.window.location.hash, 'account');

  app.element('new-password').value = 'a-valid-password';
  app.element('confirm-password').value = 'different-password';
  const form = app.element('recovery-form');
  await form.listeners.submit({ preventDefault() {}, target: form });
  assert.equal(app.updates.length, 0);
  assert.equal(app.element('recovery-status').textContent, 'Passwords do not match.');

  app.element('confirm-password').value = 'a-valid-password';
  await form.listeners.submit({ preventDefault() {}, target: form });
  assert.equal(app.updates.length, 1);
  assert.equal(app.updates[0].password, 'a-valid-password');
  assert.equal(app.element('auth-recovery').style.display, 'none');
  assert.equal(app.element('auth-dashboard').style.display, '');
  assert.equal(app.element('dashboard-status').textContent, 'Your password has been updated.');
});

test('password recovery errors remain visible and do not leave recovery', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  app.client.auth.updateUser = async () => ({ error: new Error('Expired recovery session') });
  app.notify('PASSWORD_RECOVERY', { user: { email: 'user@example.test' } });
  app.element('new-password').value = 'a-valid-password';
  app.element('confirm-password').value = 'a-valid-password';
  const form = app.element('recovery-form');
  await form.listeners.submit({ preventDefault() {}, target: form });
  assert.equal(app.element('auth-recovery').style.display, '');
  assert.equal(app.element('recovery-status').textContent, 'Expired recovery session');
  assert.equal(app.element('recovery-submit').disabled, false);
});

test('sign-out errors are visible in the signed-in account view', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  app.notify('SIGNED_IN', { user: { email: 'user@example.test' } });
  await app.element('btn-signout').listeners.click();
  assert.equal(app.element('dashboard-status').textContent, 'Sign-out failed');
});

test('authentication buttons expose and clear their loading state', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  let finish;
  app.client.auth.signInWithPassword = () => new Promise(resolve => { finish = resolve; });
  const button = app.element('si-submit');
  const submission = app.element('signin-form').listeners.submit({ preventDefault() {} });
  assert.equal(button.disabled, true);
  assert.equal(button.dataset.busy, 'true');
  assert.equal(button.attributes['aria-busy'], 'true');
  finish({ error: null });
  await submission;
  assert.equal(button.disabled, false);
  assert.equal(button.dataset.busy, 'false');
  assert.equal(button.attributes['aria-busy'], 'false');
  assert.equal(button.textContent, 'si-submit');
});
