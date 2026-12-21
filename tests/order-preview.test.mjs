import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {compile} from '@vue/compiler-dom';
import {renderToString} from 'vue/server-renderer';
import * as Vue from 'vue';

const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const [returnButton] = html.match(/<button[^>]*@click="openReturn\(previewedOrder\)"[^>]*>[\s\S]*?<\/button>/) ?? [];
assert.ok(returnButton, 'The order preview must retain its Returns action');
const {code} = compile(returnButton, {mode:'function', prefixIdentifiers:true});
const render = new Function('Vue', code)(Vue);

const preview = (previewedOrder, pendingSubmission = null) => renderToString(Vue.createSSRApp({
  render,
  components: {'pos-icon': Vue.defineComponent({render: () => null})},
  data: () => ({previewedOrder, pendingSubmission, viewedOrder: null, openReturn: () => {}}),
}));

test('finalized Cash and Udhar order previews expose Returns without a register order', async () => {
  for (const payment_method of ['cash', 'credit']) {
    assert.match(await preview({finalized_at:'2026-12-21T10:00:00Z',payment_method}), /Returns/);
  }
});

test('a preview cannot expose Returns for a draft, unsupported payment, or pending checkout', async () => {
  assert.doesNotMatch(await preview(null), /Returns/);
  assert.doesNotMatch(await preview({finalized_at:null,payment_method:'cash'}), /Returns/);
  assert.doesNotMatch(await preview({finalized_at:'2026-12-21T10:00:00Z',payment_method:'legacy'}), /Returns/);
  assert.doesNotMatch(await preview({finalized_at:'2026-12-21T10:00:00Z',payment_method:'cash'}, {id:1}), /Returns/);
});
