const test = require('node:test');
const assert = require('node:assert/strict');
const { comparePrices, landedCost } = require('../demos.js');

test('normalizes each supplier price with its unit and supplied currency rate', () => {
  const result = comparePrices([
    { name: 'A', price: '3800', quantity: '20', currency: 'USD', unit: 'mt', term: 'FOB' },
    { name: 'B', price: '3.5', quantity: '20000', currency: 'EUR', unit: 'kg', term: 'CIF' },
    { name: 'C', price: '1.72', quantity: '44092.45', currency: 'GBP', unit: 'lb', term: 'FOB' }
  ], { EUR: '1.1', GBP: '1.2' });
  assert.equal(result.results[0].perKg, 3.8);
  assert.ok(Math.abs(result.results[1].perKg - 3.85) < 1e-10);
  assert.ok(Math.abs(result.results[2].perKg - 1.72 * 1.2 / 0.45359237) < 1e-10);
  assert.equal(result.termsDiffer, true);
  assert.equal(result.quantitiesDiffer, false);
  assert.ok(result.difference > 0);
});

test('does not silently invent exchange rates or accept missing prices and quantities', () => {
  const result = comparePrices([
    { name: 'A', price: '', quantity: '0', currency: 'EUR', unit: 'kg', term: '' },
    { name: 'B', price: '5', quantity: '1', currency: 'GBP', unit: 'kg', term: 'FOB' }
  ], { EUR: '', GBP: '0' });
  assert.equal(result.results[0].perKg, null);
  assert.equal(result.results[1].perKg, null);
  assert.equal(result.difference, null);
  assert.deepEqual(result.results[0].missing, ['valid price', 'positive quantity', 'exchange rate', 'delivery term']);
  assert.deepEqual(result.results[1].missing, ['exchange rate']);
});

test('landed costs include only entered amounts and reject missing or invalid inputs', () => {
  assert.equal(landedCost({ price: '3800', quantity: '20', freight: '2600', insurance: '240', other: '450' }), 79290);
  assert.equal(landedCost({ price: '0', quantity: '1', freight: '0', insurance: '0', other: '0' }), 0);
  assert.equal(landedCost({ price: '', quantity: '20', freight: '0', insurance: '0', other: '0' }), null);
  assert.equal(landedCost({ price: '5', quantity: '0', freight: '0', insurance: '0', other: '0' }), null);
  assert.equal(landedCost({ price: '5', quantity: '1', freight: '-1', insurance: '0', other: '0' }), null);
});
