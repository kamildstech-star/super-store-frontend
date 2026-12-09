import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {receiptLanguage,receiptDirection,receiptLabel,receiptPaymentLabel} from '../src/receipt-language.mjs';

test('receipt labels support English fallback and Urdu RTL in every printable template',()=>{
  assert.equal(receiptLanguage(undefined),'en');
  assert.equal(receiptLanguage('xx'),'en');
  assert.equal(receiptDirection('en'),'ltr');
  assert.equal(receiptDirection('ur'),'rtl');
  const page=readFileSync(new URL('../src/index.html',import.meta.url),'utf8');
  const khata=readFileSync(new URL('../src/khata.html',import.meta.url),'utf8');
  const templates=[page.slice(page.indexOf('<dialog id="receipt-dialog"')),khata.slice(khata.indexOf('<dialog id="khata-receipt-dialog"'))];
  for(const html of templates){
    assert.match(html,/:lang="activeReceiptLanguage" :dir="receiptDirection\(activeReceiptLanguage\)"/);
    assert.match(html,/@change="receiptLanguageOverride=\$event.target.value"/);
    for(const [,key] of html.matchAll(/receiptLabel\(activeReceiptLanguage,'([^']+)'\)/g)){
      assert.ok(receiptLabel('en',key),key);
      assert.match(receiptLabel('ur',key),/\p{Script=Arabic}/u,key);
    }
  }
  assert.equal(receiptLabel('en','total'),'Total');
  assert.equal(receiptLabel('ur','total'),'کل رقم');
  assert.match(page,/v-model="settingsForm.receipt_language"/);
});

test('receipt distinguishes cash, full Udhar and a split without changing the stored method',()=>{
  assert.equal(receiptPaymentLabel('en','cash',5000),'Cash');
  assert.equal(receiptPaymentLabel('en','credit',0),'Udhar');
  assert.equal(receiptPaymentLabel('en','credit',2000),'Cash + Udhar');
  assert.equal(receiptPaymentLabel('ur','cash',5000),'نقد');
  assert.equal(receiptPaymentLabel('ur','credit',0),'ادھار');
  assert.equal(receiptPaymentLabel('ur','credit','2000'),'نقد اور ادھار');
  assert.equal(receiptPaymentLabel('ur',null,0),'—');
});
