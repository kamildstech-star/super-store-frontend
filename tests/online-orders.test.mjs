import test from 'node:test';
import assert from 'node:assert/strict';
import { createOnlineOrdersMixin, onlineOrderCommand, onlineOrderQuery, onlineMinor, formatOnlineMinor, onlineResolutionCommand } from '../src/online-orders.mjs';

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

test('COD forms preserve paisa and keep deductions separate',()=>{
 assert.equal(onlineMinor('120.07'),12007);
 assert.match(formatOnlineMinor(12007),/120\.07/);
 assert.throws(()=>onlineMinor('10.001'));
 assert.throws(()=>onlineMinor('-1'));
 assert.deepEqual(onlineResolutionCommand('settlement',{reference:'RUN/01',note:'',cash:'880.25',fee:'100',tax:'19.75'}),{
   reference:'RUN/01',cash_minor:88025,fee_minor:10000,tax_minor:1975
 });
});
test('return forms separate inspected sellable items from physically received items',()=>{
 const form={reference:'RET-1',note:'Dented box',lines:[{product_id:8,due:5,received:2,restock:1},{product_id:9,due:1,received:'',restock:''}]};
 assert.deepEqual(onlineResolutionCommand('return',form),{reference:'RET-1',note:'Dented box',lines:[{product_id:8,received:2,restock:1}]});
 form.lines[0].restock=3;
 assert.throws(()=>onlineResolutionCommand('return',form));
 assert.deepEqual(onlineOrderCommand('failed_delivery',{reason:' Refused '}),{status:'failed_delivery',reason:'Refused'});
});

test('a delivered customer refund records evidence only after explicit payment confirmation', () => {
  const form = {note:'Transfer for verified refund',reference:'REF-42',refund:'125.50',refundPaid:false};
  assert.throws(() => onlineResolutionCommand('refund', form), /Confirm an actual refund/);
  assert.deepEqual(onlineResolutionCommand('refund', {...form,refundPaid:true}),
    {note:'Transfer for verified refund',reference:'REF-42',refund_minor:12550});
});


test('COD close opens the unrecorded collections queue across all dates', () => {
 const mixin=createOnlineOrdersMixin(async()=>{});
 const ctx={onlineFilter:{status:'packed',reference:'abcdef'},codCloseFrom:'2026-12-17',codCloseTo:'2026-12-17',
   loadOnlineOrders(page){return onlineOrderQuery(page,this.onlineApplied);}};
 ctx.filterOnlineOrders=mixin.methods.filterOnlineOrders.bind(ctx);
 assert.equal(mixin.methods.showMissingOnlineCollections.call(ctx),'/api/pos/online-orders?page=1&status=collection_missing');
 assert.equal(onlineOrderQuery(2,ctx.onlineApplied),'/api/pos/online-orders?page=2&status=collection_missing');
 assert.equal(ctx.codCloseFrom,'2026-12-17');
});
