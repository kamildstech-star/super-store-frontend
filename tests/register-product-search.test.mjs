import assert from 'node:assert/strict';
import test from 'node:test';
import { matchingRegisterProducts } from '../src/register-product-search.mjs';

const catalog = [
  { id: 'ABC-91', name: 'Black Tea', code: '0123', barcode: '8990001200', unit: 'box', category: 'grocery' },
  { id: 'COL-23', name: 'Cola Can', code: '9021', barcode: '0123', unit: 'piece', category: 'drinks' },
  { id: 'TIN-12', name: 'Loose Tea', code: '1211', barcode: '', unit: 'kg', category: 'grocery' },
];

test('register filter uses partial name and internal code only', () => {
  const ids = query => matchingRegisterProducts(catalog, query).map(product => product.id);
  assert.deepEqual(ids('  tEA '), ['ABC-91', 'TIN-12']);
  assert.deepEqual(ids('12'), ['ABC-91', 'TIN-12']);
  assert.deepEqual(ids('0123'), ['ABC-91']);
  assert.deepEqual(ids('box'), []);
  assert.deepEqual(ids('COL-23'), []);
  assert.deepEqual(ids('8990001200'), []);
  assert.equal(ids(' ').length, 3);
});

test('Enter candidates require an exact visible match and keep codes as strings', () => {
  const exact = (query, category) => matchingRegisterProducts(catalog, query, category, true).map(product => product.id);
  assert.deepEqual(exact(' 0123 ', 'all'), ['ABC-91']);
  assert.deepEqual(exact('BLACK TEA', 'grocery'), ['ABC-91']);
  assert.deepEqual(exact('0123', 'drinks'), []);
  assert.deepEqual(exact('123', 'all'), []);
  assert.deepEqual(exact('tea', 'grocery'), []);
  assert.deepEqual(exact(' ', 'all'), []);
});
