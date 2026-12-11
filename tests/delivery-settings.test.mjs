import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryFeeMinor} from '../src/delivery-settings.mjs';

test('delivery fees preserve paisa and reject invalid or out-of-range input',()=>{
 assert.equal(deliveryFeeMinor('0'),0);
 assert.equal(deliveryFeeMinor('150.25'),15025);
 assert.equal(deliveryFeeMinor('99999.99'),9999999);
 for(const bad of ['','-1','150.256','100000','1e2','Infinity'])assert.throws(()=>deliveryFeeMinor(bad));
});
