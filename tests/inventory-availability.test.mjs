import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile } from '@vue/compiler-dom';
import * as Vue from 'vue';
import { renderToString } from 'vue/server-renderer';

const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const section = html.match(/<main v-if="user && page==='inventory'"[\s\S]*?<\/main>/)?.[0];
assert.ok(section, 'Inventory template is present');
const { code } = compile(section, { mode: 'function', prefixIdentifiers: true });
const render = new Function('Vue', code)(Vue);
const item = {
    id: 1, name: 'Fixture item', internal_code: '9876',
    unit: { code: 'pcs' }, is_active: true,
    stock_milli: 5000, stock_value_minor: 15000, low_stock_milli: 1000,
};

const stub = { render: () => null };
function inventory(rows) {
    const app = Vue.createSSRApp({
        setup() {
            return {
                user: {}, page: 'inventory', listBusy: false,
                inventoryLow: false, inventoryStatus: '', listQuery: '', stockAlerts: null,
                listRows: rows, listError: false,
                listMeta: {}, listSize: 15, quantity: String, reportMoney: value => 'Rs '+value/100,
                refreshInventory() {}, goPage() {}, loadListing() {}, listingSize() {},
            };
        },
        render,
    });
    app.component('pos-icon', stub);
    app.component('pos-table-pagination', stub);
    return renderToString(app);
}

test('reserved physical stock is shown separately and not presented as sellable', async () => {
    const row = await inventory([{ ...item, reserved_milli: 5000, available_milli: 0 }]);
    assert.match(row, /On hand<\/th>.*Reserved<\/th>.*Available<\/th>/s);
    assert.match(row, /<td>5 pcs<\/td><td>5 pcs<\/td><td>0 pcs<\/td>/);
    assert.match(row, /Out of stock \(reserved\)/);
    assert.match(row, /Rs 150/);
});

test('partial reservation is low at the threshold and cancellation restores the in-stock badge', async () => {
    assert.match(await inventory([{ ...item, reserved_milli: 4000, available_milli: 1000 }]), /stock-low[^>]*>Low stock</);
    assert.match(await inventory([{ ...item, reserved_milli: 0, available_milli: 5000 }]), /stock-good[^>]*>In stock</);
});

test('archived quantity is not sellable, and older APIs do not guess availability', async () => {
    assert.match(await inventory([{ ...item, is_active: false, reserved_milli: 0, available_milli: 5000 }]), /<td>Not sellable<\/td>.*stock-archived[^>]*>Archived</s);
    assert.match(await inventory([item]), /Availability unknown/);
});
