const OFFERS = {
  standard: { price: 'price_1Ukm0ARCe576kdraEJVcPdEk', amount: 30000 },
  advanced: { price: 'price_1Ukly3RCe576kdraWuAqGkk4', amount: 50000 }
};

function respondError(res, status, message) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  return res.status(status).send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Project checkout</title><body style="font:16px/1.6 system-ui,sans-serif;background:#101c32;color:#f4f7fb;padding:8vh 8%;"><main><h1>Project checkout</h1><p>${message}</p><p><a style="color:#80dff5" href="/#pricing">Return to pricing</a></p></main></body></html>`);
}

async function stripeRequest(path, key, body) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
      ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {})
    },
    body,
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`Stripe request failed (${response.status})`);
  return response.json();
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return respondError(res, 405, 'Please return to pricing and choose a project.');
  }
  const offer = typeof req.body?.project === 'string' && Object.hasOwn(OFFERS, req.body.project)
    ? OFFERS[req.body.project]
    : null;
  if (!offer) return respondError(res, 400, 'Please choose a valid project.');

  const key = process.env.STRIPE_SECRET_KEY;
  const deployment = process.env.VERCEL_URL;
  if (!key || !/^sk_test_[A-Za-z0-9_]+$/.test(key) ||
      !deployment || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.vercel\.app$/i.test(deployment)) {
    console.error('Project checkout requires a Stripe test secret and a Vercel deployment URL.');
    return respondError(res, 503, 'Test checkout is not configured. Please contact CAAFRAL.');
  }

  try {
    const prices = await Promise.all(Object.values(OFFERS).map(item =>
      stripeRequest(`prices/${item.price}`, key)
    ));
    const valid = Object.values(OFFERS).every((item, index) => {
      const price = prices[index];
      return price.id === item.price && price.active === true && price.livemode === false &&
        price.type === 'one_time' && price.currency === 'usd' && price.unit_amount === item.amount;
    });
    if (!valid) {
      console.error('Stripe project prices did not match the approved test-mode offers.');
      return respondError(res, 503, 'Project pricing could not be verified in Stripe test mode. Please contact CAAFRAL.');
    }

    const origin = `https://${deployment}`;
    const body = new URLSearchParams({
      mode: 'payment',
      'line_items[0][price]': offer.price,
      'line_items[0][quantity]': '1',
      'metadata[purchase_type]': 'project',
      'metadata[project_offer]': req.body.project,
      success_url: `${origin}/?project_checkout=returned#pricing`,
      cancel_url: `${origin}/?project_checkout=cancelled#pricing`
    });
    const session = await stripeRequest('checkout/sessions', key, body);
    const url = new URL(session.url);
    if (session.livemode !== false || session.mode !== 'payment' ||
        url.protocol !== 'https:' || url.hostname !== 'checkout.stripe.com' || url.port) {
      throw new Error('Stripe returned an unexpected checkout session.');
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Location', url.toString());
    return res.status(303).end();
  } catch (error) {
    console.error('Project checkout could not be created:', error.message);
    return respondError(res, 503, 'We could not verify pricing or open Stripe test checkout. Please try again or contact CAAFRAL.');
  }
};
