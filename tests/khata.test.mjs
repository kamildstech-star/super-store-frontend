import assert from 'node:assert/strict';
import test from 'node:test';
import { createKhataMixin, khataMoney, parseKhataAmount, prepareKhataStatement } from '../src/khata.mjs';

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

test('Khata opens the original sale without changing ledger balances',async()=>{
  const previousDocument=globalThis.document;
  const dialog={open:false,showModal(){this.open=true;},close(){this.open=false;}};
  globalThis.document={getElementById:id=>id==='khata-bill-dialog'?dialog:null};
  try{
    const bill={id:9,order_id:31,reference:'2026-12-09 #0003',amount_minor:'300000',outstanding_minor:'260000'};
    const order={id:31,customer_id:4,payment_method:'credit',finalized_at:'2026-12-09T09:15:00Z',total_minor:500000,cash_paid_minor:200000,
      lines:[{sku:'demo',name:'Demo product',qty:2,price_minor:250000,total_minor:500000}]};
    let finish, nextOrder=order;
    const reads=[];
    const mixin=createKhataMixin(async(path,opts)=>{
      assert.equal(opts,undefined);
      reads.push(path);
      return nextOrder??new Promise(resolve=>{finish=resolve;});
    });
    const state={...mixin.data(),...mixin.methods,page:'khata',khataEnabled:true,user:{id:1},khataDetail:{customer:{id:4},bills:[bill]},$nextTick(callback){callback();},expireSession:async()=>false};
    await state.viewKhataBill({id:8,order_id:null});
    assert.equal(dialog.open,false);
    assert.equal(reads.length,0);
    await state.viewKhataBill(bill);
    assert.deepEqual(reads,['/api/pos/orders/31']);
    assert.equal(dialog.open,true);
    assert.equal(state.khataBillOrder.lines[0].name,'Demo product');
    assert.equal(state.khataBillOrder.cash_paid_minor,200000);
    assert.equal(state.khataBill.amount_minor,'300000');
    assert.equal(state.khataBill.outstanding_minor,'260000');

    nextOrder={...order,customer_id:6};
    await state.viewKhataBill(bill);
    assert.equal(state.khataBillOrder,null);
    assert.match(state.khataBillError,/could not be matched/);
    nextOrder=null;
    const pending=state.viewKhataBill(bill);
    state.closeKhataBill();
    finish(order);
    await pending;
    assert.equal(dialog.open,false);
    assert.equal(state.khataBillOrder,null);
    assert.equal(state.khataBillBusy,false);
    assert.equal(state.khataDetail.bills[0],bill);
  }finally{globalThis.document=previousDocument;}
});

test('a printed date range uses historical balances and exact signed changes',()=>{
  const from='2025-12-10',to='2025-12-10';
  const data={customer:{id:1},range:{from,to},opening_minor:'9007199254740992',closing_minor:'9007199254720992',entries:[
    {id:4,kind:'collection',posted_at:'2025-12-09T19:05:00Z',amount_minor:'-20000'},
  ]};
  assert.equal(prepareKhataStatement(data,1,from,to).entries[0].running_minor,data.closing_minor);
  assert.throws(()=>prepareKhataStatement(data,2,from,to),/could not be verified/);
  assert.throws(()=>prepareKhataStatement({...data,closing_minor:data.opening_minor},1,from,to),/do not match/);
});

test('Khata statement fetch is read-only and resets language on the next preview',async()=>{
  const previousDocument=globalThis.document;
  const dialog={open:false,showModal(){this.open=true;},close(){this.open=false;}};
  globalThis.document={getElementById:id=>id==='khata-statement-dialog'?dialog:null};
  try{
    const from='2025-12-10',to='2025-12-10';
    const reads=[];
    const mixin=createKhataMixin(async(path,options)=>{
      assert.equal(options,undefined);
      reads.push(path);
      return {customer:{id:1},range:{from,to},opening_minor:'60000',closing_minor:'40000',entries:[
        {id:4,kind:'collection',posted_at:'2025-12-09T19:05:00Z',amount_minor:'-20000'},
      ]};
    });
    const state={...mixin.data(),...mixin.methods,page:'khata',khataEnabled:true,user:{id:3},storeProfile:{receipt_language:'ur'},
      khataDetail:{customer:{id:1},balance_minor:'60000'},khataStatementFrom:from,khataStatementTo:to,
      $nextTick:callback=>callback(),expireSession:async()=>false};
    await state.openKhataStatement();
    assert.deepEqual(reads,['/api/pos/khata/1/statement?from=2025-12-10&to=2025-12-10']);
    assert.equal(dialog.open,true);
    assert.equal(state.khataStatement.closing_minor,'40000');
    assert.equal(state.khataStatementLanguage,'ur');
    state.khataStatementLanguage='en';
    state.closeKhataStatement();
    await state.openKhataStatement();
    assert.equal(state.khataStatementLanguage,'ur');
    assert.equal(state.khataDetail.balance_minor,'60000');
  }finally{globalThis.document=previousDocument;}
});
