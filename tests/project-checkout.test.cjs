const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const handler = require('../api/project-checkout.js');

const prices = {
  price_1Ukm0ARCe576kdraEJVcPdEk: 30000,
  price_1Ukly3RCe576kdraWuAqGkk4: 50000
};

function response() {
  return {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    send(body) { this.body = body; return this; },
    end() { return this; }
  };
}

async function withStripe(fetchImpl, run) {
  const originalFetch = global.fetch;
  const originalKey = process.env.STRIPE_SECRET_KEY;
  const originalUrl = process.env.VERCEL_URL;
  global.fetch = fetchImpl;
  process.env.STRIPE_SECRET_KEY = 'sk_test_local_example';
  process.env.VERCEL_URL = 'commodityquote-preview.vercel.app';
  try {
    await run();
  } finally {
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = originalKey;
    if (originalUrl === undefined) delete process.env.VERCEL_URL;
    else process.env.VERCEL_URL = originalUrl;
  }
}

function fakeStripe(calls, changes = {}) {
  return async (url, options) => {
    calls.push({ url, options });
    const id = url.split('/').pop();
    if (Object.hasOwn(prices, id)) {
      return {
        ok: true,
        json: async () => ({
          id, active: true, livemode: false, type: 'one_time',
          currency: 'usd', unit_amount: prices[id], ...changes[id]
        })
      };
    }
    return {
      ok: true,
      json: async () => ({
        livemode: false, mode: 'payment',
        url: 'https://checkout.stripe.com/c/pay/cs_test_example',
        ...changes.session
      })
    };
  };
}

test('both project buttons create separate one-time checkout sessions after both prices are verified', async () => {
  const calls = [];
  await withStripe(fakeStripe(calls), async () => {
    for (const [project, price] of Object.entries({
      standard: 'price_1Ukm0ARCe576kdraEJVcPdEk',
      advanced: 'price_1Ukly3RCe576kdraWuAqGkk4'
    })) {
      const res = response();
      await handler({ method: 'POST', body: { project } }, res);
      assert.equal(res.statusCode, 303);
      assert.equal(res.headers.Location, 'https://checkout.stripe.com/c/pay/cs_test_example');
      const sessionCall = calls.at(-1);
      assert.equal(sessionCall.url, 'https://api.stripe.com/v1/checkout/sessions');
      assert.equal(sessionCall.options.method, 'POST');
      const body = sessionCall.options.body;
      assert.equal(body.get('mode'), 'payment');
      assert.equal(body.get('line_items[0][price]'), price);
      assert.equal(body.get('line_items[0][quantity]'), '1');
      assert.equal(body.get('metadata[purchase_type]'), 'project');
      assert.equal(body.get('metadata[project_offer]'), project);
      assert.equal(body.has('metadata[credits]'), false);
      assert.equal(body.has('metadata[org_id]'), false);
      assert.match(body.get('success_url'), /^https:\/\/commodityquote-preview\.vercel\.app\//);
    }
    assert.equal(calls.filter(call => call.url.includes('/prices/')).length, 4);
    assert.equal(calls.filter(call => call.url.endsWith('/checkout/sessions')).length, 2);
  });
});

test('rejects invalid offers, methods, live keys, and untrusted return domains', async () => {
  const calls = [];
  await withStripe(fakeStripe(calls), async () => {
    for (const [req, expected] of [
      [{ method: 'GET' }, 405],
      [{ method: 'POST', body: { project: 'toString' } }, 400],
      [{ method: 'POST', body: { project: 'other' } }, 400]
    ]) {
      const res = response();
      await handler(req, res);
      assert.equal(res.statusCode, expected);
    }
    process.env.STRIPE_SECRET_KEY = 'sk_live_never_use';
    const live = response();
    await handler({ method: 'POST', body: { project: 'standard' } }, live);
    assert.equal(live.statusCode, 503);
    process.env.STRIPE_SECRET_KEY = 'sk_test_local_example';
    process.env.VERCEL_URL = 'attacker.example';
    const domain = response();
    await handler({ method: 'POST', body: { project: 'standard' } }, domain);
    assert.equal(domain.statusCode, 503);
    assert.equal(calls.length, 0);
  });
});

test('fails closed if either configured price is not the expected test-mode offer', async () => {
  for (const invalid of [
    { livemode: true }, { active: false }, { currency: 'eur' },
    { unit_amount: 50001 }, { type: 'recurring' }
  ]) {
    const calls = [];
    await withStripe(fakeStripe(calls, { price_1Ukly3RCe576kdraWuAqGkk4: invalid }), async () => {
      const res = response();
      await handler({ method: 'POST', body: { project: 'standard' } }, res);
      assert.equal(res.statusCode, 503);
      assert.match(res.body, /could not be verified/);
      assert.equal(calls.some(call => call.url.endsWith('/checkout/sessions')), false);
    });
  }
});

test('fails closed if Stripe is unreachable or returns an unexpected checkout URL', async () => {
  for (const fake of [
    async () => { throw new Error('DNS unavailable'); },
    fakeStripe([], { session: { url: 'https://attacker.example/' } }),
    fakeStripe([], { session: { livemode: true } })
  ]) {
    await withStripe(fake, async () => {
      const res = response();
      await handler({ method: 'POST', body: { project: 'advanced' } }, res);
      assert.equal(res.statusCode, 503);
      assert.match(res.body, /could not verify pricing or open Stripe test checkout/);
      assert.doesNotMatch(res.body, /sk_test_local_example/);
    });
  }
});

test('public and workspace pricing use the exact Stripe Sandbox payment links', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const publicPricing = html.slice(html.indexOf('id="pricing"'), html.indexOf('id="api"'));
  const billing = html.slice(html.indexOf('id="workspace-billing"'), html.indexOf('id="workspace-projects"'));
  const projects = html.slice(html.indexOf('id="workspace-projects"'), html.indexOf('id="workspace-api"'));
  const links = [
    ['Buy Starter — Sandbox', 'https://buy.stripe.com/test_9B69ATg4H67Ebql4B20co02'],
    ['Buy Growth — Sandbox', 'https://buy.stripe.com/test_4gM5kD6u7eEa6612sU0co01'],
    ['Buy Standard Project', 'https://buy.stripe.com/test_6oUeVf2TI4zc383eV4frW03'],
    ['Buy Advanced Project', 'https://buy.stripe.com/test_8x2fZj9i64zcgYT28ifrW04']
  ];
  for (const [section, sectionLinks] of [[publicPricing, links], [billing, links.slice(0, 2)], [projects, links.slice(2)]]) {
    for (const [label, url] of sectionLinks) {
      const link = [...section.matchAll(/<a\b([^>]*)>([^<]*)<\/a>/g)].find(match => match[2] === label);
      assert.ok(link, `Missing ${label}`);
      assert.ok(link[1].includes(`href="${url}"`), `Wrong URL for ${label}`);
      assert.match(link[1], /target="_blank"/);
      assert.match(link[1], /rel="noopener noreferrer"/);
    }
  }
  assert.doesNotMatch(html, /price_1Ukm0ARCe576kdraEJVcPdEk|price_1Ukly3RCe576kdraWuAqGkk4/);
  assert.doesNotMatch(html, /\/api\/project-checkout|Discuss (?:Standard |Advanced )?Project|checkout is not enabled|checkout verifies (?:the project )?prices/i);
  assert.doesNotMatch(billing, /Stripe Sandbox Payment Links do not associate purchases with your account or organization/);
  assert.match(billing, /Credit Packs/);
  assert.match(billing, /Transaction history/);
  assert.match(projects, /separate from credits/);
});
