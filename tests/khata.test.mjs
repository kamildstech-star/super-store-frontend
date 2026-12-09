import assert from 'node:assert/strict';
import test from 'node:test';
import { createKhataMixin, khataMoney, parseKhataAmount } from '../src/khata.mjs';

test('Khata amounts preserve exact paisa, reject malformed input and stop at the cash limit',()=>{
  assert.equal(khataMoney('9000000000000000001'),'Rs. 90,000,000,000,000,000.01');
  assert.equal(khataMoney('-190025',true),'−Rs. 1,900.25');
  assert.equal(khataMoney('100001',true),'+Rs. 1,000.01');
  assert.equal(parseKhataAmount('1000.05'),100005);
  assert.equal(parseKhataAmount('01.5'),150);
  for(const bad of ['-', '0', '0.00', '1e4', '12.345', '90000000000000.01']){
    assert.equal(parseKhataAmount(bad),null,bad);
  }
});

test('Khata validates a cash entry, restores it across reload and retries the same reference',async()=>{
  const storage=new Map(), posted=[];
  const previousStorage=globalThis.sessionStorage, previousDocument=globalThis.document;
  globalThis.sessionStorage={
    getItem:key=>storage.get(key),
    setItem:(key,val)=>storage.set(key,val),
    removeItem:key=>storage.delete(key),
  };
  globalThis.document={getElementById:()=>null};
  try{
    const customer={id:4,name:'Synthetic customer',archived:false};
    const entry={id:8,kind:'collection',amount_minor:'-50001',cash_session_id:17,created_at:'2026-12-09T10:00:00+00:00'};
    const detail={customer,balance_minor:'300000',bills:[],entries:[],bill_page:1,bill_last_page:1,entry_page:1,entry_last_page:1};
    let mode='lost-response';
    const mixin=createKhataMixin(async(path,opts)=>{
      if(path==='/api/pos/cash-drawer')return {active:{id:17}};
      if(opts?.method==='POST'){
        assert.equal(path,'/api/pos/khata/4/entries');
        posted.push(structuredClone(opts.body));
        if(mode==='lost-response')throw new Error('Timed out');
        if(mode==='invalid')throw Object.assign(new Error('Drawer changed'),{status:422,apiError:true});
        return {...detail,entry};
      }
      if(path.startsWith('/api/pos/khata?'))return {data:[{...customer,balance_minor:detail.balance_minor}],current_page:1,last_page:1,total:1};
      if(path.startsWith('/api/pos/khata/4/entries/'))return {entry:mode==='status-found'?entry:null};
      if(path.startsWith('/api/pos/khata/4?'))return detail;
      throw new Error('Unexpected API path '+path);
    },'https://api.test');
    const widget=()=>{
      const vm={
        page:'khata',user:{id:1},csrf:'synthetic',cashRecoveryReady:true,
        ...mixin.data(),...mixin.methods,
        notify(){},expireSession(){return false;},$nextTick(callback){callback();},
      };
      for(const [key,get] of Object.entries(mixin.computed))Object.defineProperty(vm,key,{get});
      return vm;
    };
    let vm=widget();
    await vm.loadKhataList();
    assert.equal(vm.khataList.total,1);
    await vm.loadKhataDetail(4);
    vm.openKhataForm('collection');
    await vm.loadKhataShift();
    vm.khataForm.amount='3500';
    await vm.submitKhataForm();
    assert.match(vm.khataFormError,/exceed/);
    assert.equal(posted.length,0);
    vm.khataForm.amount='500.01';
    vm.cashPending={id:'unresolved-cash-action'};
    await vm.submitKhataForm();
    assert.match(vm.khataFormError,/pending cash action/);
    assert.equal(posted.length,0);
    vm.cashPending=null;
    await vm.submitKhataForm();
    assert.equal(posted.length,1);
    assert.equal(posted[0].amount_minor,50001);
    assert.equal(posted[0].cash_session_id,17);
    assert.equal(vm.khataPending.body.request_id,posted[0].request_id);
    assert.equal(storage.size,1);
    assert.match(vm.khataRecoveryError,/not confirmed/);

    vm=widget();
    mixin.watch.khataUserId.call(vm,1);
    assert.equal(vm.khataPending.body.request_id,posted[0].request_id);
    await vm.checkKhataEntry();
    assert.match(vm.khataRecoveryError,/No entry/);
    assert.equal(storage.size,1);
    mode='succeed';
    await vm.sendKhataEntry();
    assert.deepEqual(posted[1],posted[0]);
    assert.equal(vm.khataPending,null);
    assert.equal(storage.size,0);
    assert.equal(vm.khataReceipt.entry.id,8);

    vm.openKhataForm('reversal',entry);
    await vm.loadKhataShift();
    vm.khataForm.reason='Synthetic reason';
    mode='invalid';
    await vm.submitKhataForm();
    assert.equal(posted[2].entry_id,8);
    assert.equal(posted[2].cash_session_id,17);
    assert.equal(posted[2].reason,'Synthetic reason');
    assert.equal(vm.khataPending,null);
    assert.equal(vm.khataFormError,'Drawer changed');
  }finally{
    globalThis.sessionStorage=previousStorage;
    globalThis.document=previousDocument;
  }
});
