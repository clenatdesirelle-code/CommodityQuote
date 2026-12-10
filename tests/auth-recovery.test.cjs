const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createHarness(initialValues = {}) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const script = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
    .replace(/^import .*;$/m, '');
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        id, style: {}, dataset: {}, value: initialValues[id] ?? '', textContent: '', className: '',
        disabled: false, listeners: {}, attributes: {}, children: [],
        classList: { add() {}, remove() {}, toggle() { return false; } },
        setAttribute(name, value) { this.attributes[name] = value; },
        addEventListener(type, listener) { this.listeners[type] = listener; },
        replaceChildren() { this.children = []; },
        appendChild(child) { this.children.push(child); },
        reset() {}
      });
    }
    return elements.get(id);
  }
  const buttons = ['si-submit', 'su-submit', 'fp-submit', 'recovery-submit'].map(element);
  buttons.forEach(button => { button.textContent = button.id; });
  let onAuthStateChange;
  const updates = [];
  const resetRequests = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: callback => { onAuthStateChange = callback; },
      updateUser: async data => { updates.push(data); return { error: null }; },
      resetPasswordForEmail: async (email, options) => { resetRequests.push({ email, options }); return { error: null }; },
      signOut: async () => ({ error: new Error('Sign-out failed') })
    }
  };
  const document = {
    body: element('body'),
    getElementById: element,
    createElement: tag => ({ tag, textContent: '', children: [], appendChild(child) { this.children.push(child); } }),
    querySelectorAll: selector => selector.startsWith('#signin-form button') ? buttons : [],
    querySelector: () => element('signin-tab'),
    addEventListener() {}
  };
  const window = { location: { origin: 'https://example.test', pathname: '/app/', hash: '' } };
  window.addEventListener = () => {};
  const context = vm.createContext({ document, window, URL, Error, createClient: () => client, console });
  vm.runInContext(script, context);
  return { element, client, updates, resetRequests, window, notify: (event, session) => onAuthStateChange(event, session) };
}

test('password recovery requires matching passwords and updates through Supabase Auth', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  app.notify('PASSWORD_RECOVERY', { user: { email: 'user@example.test' } });
  assert.equal(app.element('auth-recovery').style.display, '');
  assert.equal(app.element('auth-dashboard').style.display, 'none');
  assert.equal(app.window.location.hash, 'recover');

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
  await app.element('btn-signout').listeners.click({ currentTarget: app.element('btn-signout') });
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

test('login submits credentials to Supabase Auth and reports completion', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  let credentials;
  app.client.auth.signInWithPassword = async value => {
    credentials = value;
    return { error: null };
  };
  app.element('si-email').value = 'buyer@example.test';
  app.element('si-password').value = 'correct-password';
  await app.element('signin-form').listeners.submit({ preventDefault() {} });
  assert.equal(credentials.email, 'buyer@example.test');
  assert.equal(credentials.password, 'correct-password');
  assert.equal(app.element('auth-status').textContent, 'Signed in.');
  assert.equal(app.element('si-submit').disabled, false);
});

test('illustrative audit comparison normalizes quotes and flags missing details', async () => {
  const app = createHarness({
    'demo-product': 'copper',
    'demo-quantity': '20',
    'demo-total-a': '184000',
    'demo-total-b': '180000',
    'demo-currency': 'USD',
    'demo-unit': 'Metric tonne',
    'demo-supplier-a': 'Meridian Metals (sample)',
    'demo-supplier-b': 'Northstar Trading (sample)',
    'demo-origin': 'Chile',
    'demo-grade': 'Grade A cathode',
    'demo-terms': 'FOB'
  });
  assert.equal(app.element('demo-winner').textContent, 'Northstar Trading (sample)');
  assert.equal(app.element('demo-value-a').textContent, '$9,200.00 / Metric tonne');
  assert.equal(app.element('demo-difference').textContent, '$200.00 / Metric tonne difference');
  assert.match(app.element('demo-flags').textContent, /quotation date/);

  app.element('demo-origin').value = '';
  app.element('demo-audit-form').listeners.input();
  assert.match(app.element('demo-flags').textContent, /origin/);

  app.element('demo-product').value = 'cocoa';
  app.element('demo-product').listeners.change({ target: app.element('demo-product') });
  assert.equal(app.element('demo-basis').textContent, '15 Metric tonne · USD per Metric tonne');
  assert.equal(app.element('demo-winner').textContent, 'Northstar Trading (sample)');

  app.element('demo-quantity').value = '0';
  app.element('demo-audit-form').listeners.input();
  assert.match(app.element('demo-winner').textContent, /positive quantity/);
  assert.doesNotMatch(app.element('demo-winner').textContent, /NaN/);
});

test('settings show the authenticated profile and send password reset to that email', async () => {
  const app = createHarness();
  await new Promise(resolve => setImmediate(resolve));
  app.notify('SIGNED_IN', {
    user: { email: 'buyer@example.test', user_metadata: { company: 'Example Trading' } }
  });
  assert.equal(app.element('settings-email').textContent, 'buyer@example.test');
  assert.equal(app.element('settings-company').textContent, 'Example Trading');
  const button = app.element('settings-reset-password');
  await button.listeners.click({ currentTarget: button });
  assert.equal(app.resetRequests.length, 1);
  assert.equal(app.resetRequests[0].email, 'buyer@example.test');
  assert.equal(app.resetRequests[0].options.redirectTo, 'https://example.test/app/#recover');
  assert.match(app.element('settings-status').textContent, /Password reset link sent/);
});

test('supplier matching compares demo criteria without changing sample prices', () => {
  const app = createHarness({
    'matching-commodity': 'coffee',
    'matching-origin': 'Brazil',
    'matching-terms': 'FOB',
    'matching-currency': 'EUR'
  });
  app.element('matching-form').listeners.submit({ preventDefault() {} });
  const rows = app.element('matching-results').children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children[0].textContent, 'Sample Supplier A');
  assert.equal(rows[0].children[2].textContent, 'USD 260 / 60 kg bag');
  assert.equal(rows[0].children[4].textContent, '67%');
  assert.equal(rows[0].children[5].textContent, 'Currency differs');
  assert.equal(rows[1].children[4].textContent, '0%');
});
