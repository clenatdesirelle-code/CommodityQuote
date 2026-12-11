/* Public, browser-only examples. No customer data is sent or saved. */
(function (root) {
  'use strict';

  const kgPerUnit = { kg: 1, mt: 1000, lb: 0.45359237 };
  const money = value => '$' + value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const number = value => value === '' || value == null ? null : Number(value);
  const nonNegative = value => value !== null && Number.isFinite(value) && value >= 0;
  const positive = value => value !== null && Number.isFinite(value) && value > 0;

  function comparePrices(quotes, rates) {
    const results = quotes.map(quote => {
      const price = number(quote.price);
      const quantity = number(quote.quantity);
      const rate = quote.currency === 'USD' ? 1 : number(rates[quote.currency]);
      const missing = [];
      if (!nonNegative(price)) missing.push('valid price');
      if (!positive(quantity)) missing.push('positive quantity');
      if (!positive(rate)) missing.push('exchange rate');
      if (!quote.term) missing.push('delivery term');
      if (!kgPerUnit[quote.unit]) missing.push('unit');
      const converted = nonNegative(price) && positive(rate) && kgPerUnit[quote.unit] ? price * rate / kgPerUnit[quote.unit] : null;
      return {
        name: quote.name,
        perKg: Number.isFinite(converted) ? converted : null,
        quantityKg: positive(quantity) && kgPerUnit[quote.unit] ? quantity * kgPerUnit[quote.unit] : null,
        missing
      };
    });
    const comparable = results.filter(result => result.perKg !== null);
    const prices = comparable.map(result => result.perKg);
    return {
      results,
      difference: prices.length >= 2 ? Math.max(...prices) - Math.min(...prices) : null,
      termsDiffer: new Set(quotes.map(quote => quote.term).filter(Boolean)).size > 1,
      quantitiesDiffer: new Set(results.filter(result => result.quantityKg !== null).map(result => result.quantityKg.toFixed(2))).size > 1
    };
  }

  function landedCost(offer) {
    const fields = ['price', 'quantity', 'freight', 'insurance', 'other'];
    const values = Object.fromEntries(fields.map(key => [key, number(offer[key])]));
    if (!fields.every(key => nonNegative(values[key])) || !positive(values.quantity)) return null;
    const total = values.price * values.quantity + values.freight + values.insurance + values.other;
    return Number.isFinite(total) ? total : null;
  }

  const api = { comparePrices, landedCost };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;

  const document = root.document;
  const mount = document.getElementById('demo-gallery');
  if (!mount) return;
  const examples = [
    { id: 'price', short: 'Price', title: 'Three suppliers. Three different quotes. Which is actually cheaper?', intro: 'Normalize fictional coffee quotes using your own illustrative exchange-rate inputs.' },
    { id: 'specs', short: 'Specifications', title: 'Same commodity. Different specifications.', intro: 'Compare sample coffee offers against buyer requirements.' },
    { id: 'documents', short: 'Documents', title: 'Documents received. But is everything in order?', intro: 'Review a sample document pack. Review is not authentication.' },
    { id: 'freight', short: 'Landed cost', title: 'The cheapest quote may not be the cheapest delivered.', intro: 'Compare estimated delivered costs using entered amounts only.' },
    { id: 'payment', short: 'Payment terms', title: 'Before you pay, understand the conditions.', intro: 'Inspect two fictional payment offers and the questions they raise.' },
    { id: 'supplier', short: 'Supplier', title: 'Who are you actually buying from?', intro: 'Separate supplier declarations from review and independent verification.' },
    { id: 'decision', short: 'Buyer decision', title: 'Bring everything together before making a purchase.', intro: 'Generate an illustrative decision summary from the sample inputs.' }
  ];

  const quoteDefaults = [
    { name: 'Fictional supplier A', price: 3800, currency: 'USD', quantity: 20, unit: 'mt', term: 'FOB' },
    { name: 'Fictional supplier B', price: 3.65, currency: 'EUR', quantity: 20000, unit: 'kg', term: 'CIF' },
    { name: 'Fictional supplier C', price: 1.72, currency: 'GBP', quantity: 44092.45, unit: 'lb', term: 'FOB' }
  ];
  const sampleSpecs = [
    { name: 'Fictional supplier A', grade: 'AA', moisture: 11.2, origin: 'Colombia', quantity: 20, screen: '16/18' },
    { name: 'Fictional supplier B', grade: 'A', moisture: 12.5, origin: 'Brazil', quantity: 20, screen: '15/16' },
    { name: 'Fictional supplier C', grade: 'AA', moisture: null, origin: 'Colombia', quantity: 8, screen: '' }
  ];
  const docNames = ['Certificate of origin', 'Quality certificate', 'Inspection report', 'Product specification sheet', 'Other supporting documents'];
  const docDefaults = ['Review needed', 'Expired', 'Missing', 'Inconsistent information', 'Issuer verification needed'];
  const supplierItems = ['Company information', 'Registered address supplied', 'Contact information', 'Supplier documents', 'References'];

  function input(id, label, value, options = {}) {
    const type = options.type || 'text';
    const attrs = type === 'number' ? ' min="0" step="any"' + (options.max ? ' max="' + options.max + '"' : '') : '';
    return '<label class="gallery-field" for="' + id + '">' + label + '<input id="' + id + '" type="' + type + '"' + attrs + ' value="' + value + '"></label>';
  }
  function select(id, label, options, value) {
    return '<label class="gallery-field" for="' + id + '">' + label + '<select id="' + id + '">' +
      options.map(option => '<option value="' + option[0] + '"' + (option[0] === value ? ' selected' : '') + '>' + option[1] + '</option>').join('') +
      '</select></label>';
  }
  const units = [['mt', 'Metric tonne'], ['kg', 'Kilogram'], ['lb', 'Pound']];
  const currencies = [['USD', 'USD'], ['EUR', 'EUR'], ['GBP', 'GBP']];
  const terms = [['', 'Not provided'], ['FOB', 'FOB'], ['CIF', 'CIF'], ['FCA', 'FCA'], ['EXW', 'EXW'], ['CFR', 'CFR']];
  const statuses = ['Review needed', 'Missing', 'Expired', 'Inconsistent information', 'Issuer verification needed'].map(item => [item, item]);
  const quoteFields = quoteDefaults.map((quote, i) => '<fieldset class="gallery-card"><legend>' + quote.name + '</legend><div class="gallery-fields">' +
    input('q' + i + '-price', 'Unit price', quote.price, { type: 'number' }) +
    select('q' + i + '-currency', 'Currency', currencies, quote.currency) +
    input('q' + i + '-quantity', 'Quantity', quote.quantity, { type: 'number' }) +
    select('q' + i + '-unit', 'Price / quantity unit', units, quote.unit) +
    select('q' + i + '-term', 'Delivery term', terms, quote.term) + '</div></fieldset>').join('');
  const freightFields = [
    { name: 'Fictional supplier A', price: 3800, quantity: 20, freight: 2600, insurance: 240, other: 450, term: 'FOB' },
    { name: 'Fictional supplier B', price: 4050, quantity: 20, freight: 700, insurance: 180, other: 350, term: 'CIF' }
  ].map((offer, i) => '<fieldset class="gallery-card"><legend>' + offer.name + '</legend><div class="gallery-fields">' +
    input('f' + i + '-price', 'Product price (USD / mt)', offer.price, { type: 'number' }) +
    input('f' + i + '-quantity', 'Quantity (mt)', offer.quantity, { type: 'number' }) +
    input('f' + i + '-freight', 'Freight (USD)', offer.freight, { type: 'number' }) +
    input('f' + i + '-insurance', 'Insurance (USD)', offer.insurance, { type: 'number' }) +
    input('f' + i + '-other', 'Other costs (USD)', offer.other, { type: 'number' }) +
    select('f' + i + '-term', 'Incoterm', terms, offer.term) + '</div></fieldset>').join('');
  const paymentFields = [
    { title: 'Fictional supplier A · Advance + balance', advance: 30, deadline: 'Balance after inspection', documents: 'Signed contract; inspection report; bill of lading', delivery: 'FOB origin port', responsibility: 'Buyer arranges freight' },
    { title: 'Fictional supplier B · Letter of Credit (LC)', advance: 0, deadline: 'At sight after document presentation', documents: 'Invoice; packing list; bill of lading; certificate of origin', delivery: 'CIF destination port', responsibility: 'Confirm bank charges and insurance' }
  ].map((offer, i) => '<fieldset class="gallery-card"><legend>' + offer.title + '</legend><div class="gallery-fields">' +
    input('p' + i + '-advance', 'Advance payment (%)', offer.advance, { type: 'number', max: 100 }) +
    input('p' + i + '-deadline', 'Payment deadline / trigger', offer.deadline) +
    input('p' + i + '-documents', 'Required documents', offer.documents) +
    input('p' + i + '-delivery', 'Delivery conditions', offer.delivery) +
    input('p' + i + '-responsibility', 'Commercial responsibilities', offer.responsibility) + '</div></fieldset>').join('');

  const content = {
    price: '<div class="gallery-columns"><div class="gallery-stack">' + quoteFields + '</div><div><div class="gallery-card"><h4>Illustrative FX inputs</h4><p>USD per currency unit; no live exchange rates.</p><div class="gallery-fields">' +
      input('fx-eur', '1 EUR in USD', '1.08', { type: 'number' }) + input('fx-gbp', '1 GBP in USD', '1.27', { type: 'number' }) +
      '</div></div><div class="gallery-result" id="price-result" aria-live="polite"></div></div></div>',
    specs: '<div class="gallery-columns"><div class="gallery-card"><h4>Buyer requirements</h4><div class="gallery-fields">' +
      input('s-grade', 'Required grade', 'AA') + input('s-moisture', 'Max moisture (%)', '12', { type: 'number' }) +
      input('s-origin', 'Required origin', 'Colombia') + input('s-quantity', 'Minimum quantity (mt)', '10', { type: 'number' }) +
      '</div><p>Inspect a fictional offer:</p>' + select('s-offer', 'Supplier offer', sampleSpecs.map((item, i) => [String(i), item.name]), '0') +
      '</div><div class="gallery-result" id="specs-result" aria-live="polite"></div></div>',
    documents: '<div class="gallery-columns"><div class="gallery-card"><h4>Supplier document checklist</h4>' +
      docNames.map((name, i) => select('d' + i, name, statuses, docDefaults[i])).join('') +
      '</div><div><div class="gallery-result" id="documents-result" aria-live="polite"></div><p class="gallery-note">A review is not independent verification. An expired sample date or inconsistent company/product details require follow-up. Confirm authenticity directly with the issuer; this demo cannot prove a document is genuine.</p></div></div>',
    freight: '<div class="gallery-card gallery-destination">' + input('f-destination', 'Destination', 'Rotterdam') + '</div><div class="gallery-two">' + freightFields +
      '</div><div class="gallery-result" id="freight-result" aria-live="polite"></div><p class="gallery-note">No live freight rates, duties, taxes or exchange rates are supplied. Enter each cost once and check what the Incoterm already covers.</p>',
    payment: '<div class="gallery-two">' + paymentFields + '</div><div class="gallery-result" id="payment-result" aria-live="polite"></div><p class="gallery-note">Illustrative commercial questions only; not legal or banking advice or a guarantee of payment.</p>',
    supplier: '<div class="gallery-columns"><div class="gallery-card"><h4>Fictional supplier profile · declared</h4>' +
      input('v-company', 'Company name supplied', 'Example Coffee Exporter') +
      input('v-address', 'Registered address supplied', 'Example address — sample only') +
      input('v-contact', 'Contact supplied', 'contact@example.invalid') +
      '<p>Supplier documents and references: listed by the fictional supplier; not independently confirmed.</p></div><div class="gallery-card"><h4>Review checklist</h4><p>Mark what you have reviewed. This does not verify it.</p>' +
      supplierItems.map((item, i) => '<label class="gallery-check"><input type="checkbox" id="v' + i + '"> ' + item + '</label>').join('') +
      '<div class="gallery-result" id="supplier-result" aria-live="polite"></div></div></div>',
    decision: '<div class="gallery-card"><h4>Illustrative purchasing case · coffee</h4><p>Uses the sample quotations, requirements, document statuses, costs, payment conditions and supplier review in this gallery.</p><button type="button" class="button primary" id="generate-report">Generate sample buyer report</button></div><div class="gallery-result" id="decision-result" aria-live="polite">Adjust any demo, then generate the sample report. This does not create or save a real audit.</div>'
  };

  const nav = document.createElement('nav');
  nav.className = 'gallery-nav';
  nav.setAttribute('aria-label', 'Choose a free interactive demo');
  const display = document.createElement('div');
  display.className = 'gallery-display';
  mount.append(nav, display);
  examples.forEach((example, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gallery-tab';
    button.dataset.demo = example.id;
    button.setAttribute('aria-controls', 'gallery-' + example.id);
    button.innerHTML = '<span>0' + (i + 1) + '</span><strong>' + example.short + '</strong><small>Try demo →</small>';
    nav.appendChild(button);
    const panel = document.createElement('section');
    panel.id = 'gallery-' + example.id;
    panel.className = 'gallery-panel';
    panel.hidden = i !== 0;
    panel.innerHTML = '<p class="gallery-kicker">Interactive Demo — Free</p><h3>' + example.title + '</h3><p class="gallery-intro">' + example.intro +
      '</p><p class="gallery-sample">Illustrative sample data — not a live analysis.</p>' + content[example.id] +
      '<div class="gallery-actions"><a class="gallery-link" href="#workspace">Run Real Analysis — 1 Credit (pending) →</a><span>Real analysis and the wallet are not connected. No charges occur.</span></div>';
    display.appendChild(panel);
  });

  function activate(id) {
    if (!examples.some(example => example.id === id)) return;
    nav.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.demo === id)));
    display.querySelectorAll('.gallery-panel').forEach(panel => { panel.hidden = panel.id !== 'gallery-' + id; });
  }
  nav.addEventListener('click', event => {
    const button = event.target.closest('button[data-demo]');
    if (button) activate(button.dataset.demo);
  });
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-demo-select]');
    if (link) activate(link.dataset.demoSelect);
  });
  activate('price');

  const value = id => document.getElementById(id).value;
  function addLine(parent, text, strong) {
    const row = document.createElement('p');
    if (strong) {
      const label = document.createElement('strong');
      label.textContent = strong;
      row.append(label, document.createTextNode(' ' + text));
    } else row.textContent = text;
    parent.appendChild(row);
  }
  function result(id, heading, lines) {
    const node = document.getElementById(id);
    node.replaceChildren();
    const title = document.createElement('h4');
    title.textContent = heading;
    node.appendChild(title);
    lines.forEach(line => addLine(node, line));
  }
  function readPrices() {
    return comparePrices(quoteDefaults.map((quote, i) => ({
      name: quote.name, price: value('q' + i + '-price'), quantity: value('q' + i + '-quantity'),
      currency: value('q' + i + '-currency'), unit: value('q' + i + '-unit'), term: value('q' + i + '-term')
    })), { EUR: value('fx-eur'), GBP: value('fx-gbp') });
  }
  function readFreight() {
    return [0, 1].map(i => {
      const offer = {};
      ['price', 'quantity', 'freight', 'insurance', 'other', 'term'].forEach(key => { offer[key] = value('f' + i + '-' + key); });
      return { ...offer, total: landedCost(offer) };
    });
  }
  function specChecks() {
    const offer = sampleSpecs[Number(value('s-offer'))];
    const maxMoisture = number(value('s-moisture'));
    const minQuantity = number(value('s-quantity'));
    return [
      ['Grade', offer.grade, value('s-grade').trim() !== '' && offer.grade.toLowerCase() === value('s-grade').trim().toLowerCase()],
      ['Moisture', offer.moisture === null ? 'Missing' : offer.moisture + '%', offer.moisture !== null && nonNegative(maxMoisture) && offer.moisture <= maxMoisture],
      ['Origin', offer.origin, value('s-origin').trim() !== '' && offer.origin.toLowerCase() === value('s-origin').trim().toLowerCase()],
      ['Quantity', offer.quantity + ' mt', nonNegative(minQuantity) && offer.quantity >= minQuantity],
      ['Screen size', offer.screen || 'Missing', Boolean(offer.screen)]
    ];
  }
  function update() {
    const prices = readPrices();
    const priceLines = prices.results.map(item => item.name + ': ' + (item.perKg === null ? 'Cannot normalize' : money(item.perKg) + ' / kg') +
      (item.missing.length ? ' · Missing/invalid: ' + item.missing.join(', ') : ''));
    priceLines.push(prices.difference === null ? 'Enter valid prices and FX inputs to compare.' : 'Highest-to-lowest unit price difference: ' + money(prices.difference) + ' / kg.');
    if (prices.termsDiffer) priceLines.push('Comparability warning: delivery terms differ; these are not like-for-like delivered costs.');
    if (prices.quantitiesDiffer) priceLines.push('Comparability warning: normalized quantities differ; confirm volume basis.');
    priceLines.push('Confirm grade, origin, dates and delivery responsibilities before deciding.');
    result('price-result', 'Structured price comparison', priceLines);

    const checks = specChecks();
    result('specs-result', 'Specification review · ' + sampleSpecs[Number(value('s-offer'))].name,
      checks.map(([name, item, ok]) => name + ': ' + item + ' — ' + (ok ? 'matches / provided' : 'clarification needed'))
        .concat(checks.filter(check => !check[2]).length + ' item(s) need clarification. Screen size is shown as supplied; no screen-size requirement is specified.'));

    const states = docNames.map((_, i) => value('d' + i));
    result('documents-result', 'Document completeness and review', [
      states.filter(state => state === 'Missing').length + ' missing · ' + states.filter(state => state === 'Expired').length + ' expired · ' +
      states.filter(state => state === 'Inconsistent information').length + ' inconsistent.',
      states.filter(state => state === 'Issuer verification needed').length + ' marked for issuer verification. Independent authenticity verification remains outstanding for all documents.'
    ]);

    const costs = readFreight();
    const destination = value('f-destination').trim();
    const costLines = costs.map((offer, i) => 'Fictional supplier ' + String.fromCharCode(65 + i) + ': ' +
      (offer.total === null ? 'Enter valid non-negative amounts and positive quantity.' : money(offer.total) + ' total (' + money(number(offer.price) * number(offer.quantity)) + ' product + entered costs)') +
      ' · ' + (offer.term || 'Incoterm missing'));
    if (costs.every(offer => offer.total !== null)) costLines.push(
      costs[0].total === costs[1].total ? 'Entered totals are equal.' : 'Lower entered total: fictional supplier ' + (costs[0].total < costs[1].total ? 'A' : 'B') + '.'
    );
    if (costs[0].quantity !== costs[1].quantity) costLines.push('Quantities differ; compare on a consistent volume basis.');
    costLines.push('Destination: ' + (destination || 'not provided') + '. Costs are estimates, not a quotation.');
    result('freight-result', 'Estimated landed cost', costLines);

    const paymentLines = [0, 1].map(i => {
      const advance = number(value('p' + i + '-advance'));
      const missing = ['deadline', 'documents', 'delivery', 'responsibility'].filter(key => !value('p' + i + '-' + key).trim());
      const advanceText = nonNegative(advance) && advance <= 100 ? advance + '% advance; ' + (100 - advance) + '% balance' : 'invalid or missing advance percentage';
      return 'Supplier ' + String.fromCharCode(65 + i) + ': ' + advanceText + (missing.length ? ' · Clarify: ' + missing.join(', ') : ' · Check deadlines and document conditions.');
    });
    paymentLines.push('Ask who pays bank fees, which documents trigger payment, who arranges delivery, and what happens if documents differ.');
    result('payment-result', 'Payment and trade terms review', paymentLines);

    const reviewed = supplierItems.filter((_, i) => document.getElementById('v' + i).checked);
    result('supplier-result', 'Due diligence status', [
      'Supplier declared: company, address, contact, documents and references.',
      'Information reviewed: ' + reviewed.length + ' of ' + supplierItems.length + ' items.',
      'Independently verified: none. Not yet verified: registration, address, documents and references. No authoritative source is connected.'
    ]);
  }

  function generateReport() {
    const prices = readPrices();
    const checks = specChecks();
    const costs = readFreight();
    const issues = docNames.filter((_, i) => value('d' + i) !== 'Review needed');
    const lines = [
      'Offers compared: ' + prices.results.map(item => item.name + ' (' + (item.perKg === null ? 'price not available' : money(item.perKg) + '/kg') + ')').join('; ') + '.',
      'Differences: ' + (prices.difference === null ? 'not enough valid prices' : money(prices.difference) + '/kg range') + '; ' + (prices.termsDiffer ? 'delivery terms differ.' : 'check delivery responsibilities.'),
      'Specifications: ' + checks.filter(check => !check[2]).length + ' clarification(s) for ' + sampleSpecs[Number(value('s-offer'))].name + '.',
      'Document review: ' + (issues.length ? issues.join(', ') + ' need attention.' : 'all marked for review; issuer verification remains outstanding.'),
      'Estimated landed costs: ' + costs.map((offer, i) => 'supplier ' + String.fromCharCode(65 + i) + ' ' + (offer.total === null ? 'incomplete' : money(offer.total))).join('; ') + '.',
      'Payment terms: ' + value('p0-deadline') + ' / ' + value('p1-deadline') + '. Confirm documents, responsibilities and deadlines.',
      'Supplier: ' + (value('v-company').trim() || 'name not provided') + '; registration, documents and references are not independently verified.',
      'Ask suppliers to resolve missing prices, specifications, certificates, freight responsibilities and payment terms.',
      'Human review: verify documents and supplier independently; confirm currency inputs, quantities, Incoterms, taxes and other excluded costs.'
    ];
    result('decision-result', 'Illustrative buyer decision summary · not a recommendation', lines);
  }
  function changed() {
    update();
    document.getElementById('decision-result').textContent = 'Sample inputs changed. Generate the sample report again to see the latest information.';
  }
  display.addEventListener('input', changed);
  display.addEventListener('change', changed);
  document.getElementById('generate-report').addEventListener('click', generateReport);
  update();
})(typeof window !== 'undefined' ? window : null);
