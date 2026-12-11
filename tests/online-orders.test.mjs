import test from 'node:test';
import assert from 'node:assert/strict';
import { onlineOrderCommand, onlineOrderQuery } from '../src/online-orders.mjs';

test('online orders preserve applied filters when requesting another page',()=>{
 const url=new URL(onlineOrderQuery(2,{status:'packed',reference:' abc-123 '}),'http://localhost');
 assert.equal(url.pathname,'/api/pos/online-orders');
 assert.deepEqual(Object.fromEntries(url.searchParams),{page:'2',status:'packed',reference:'abc-123'});
 assert.equal(onlineOrderQuery(1,{status:'',reference:''}),'/api/pos/online-orders?page=1');
});

test('only the relevant action fields are sent; COD never posts cash',()=>{
 const form={courier:' Rider ',tracking_reference:' ',reason:' customer requested '};
 assert.deepEqual(onlineOrderCommand('dispatched',form),{status:'dispatched',courier:'Rider'});
 assert.deepEqual(onlineOrderCommand('cancelled',form),{status:'cancelled',reason:'customer requested'});
 assert.deepEqual(onlineOrderCommand('delivered',form),{status:'delivered'});
});
