import {receiptLanguage} from './receipt-language.mjs';

// Customer ledger UI. Keep the original request, including the drawer shift,
// until Laravel confirms a write; never construct a fresh retry.
const base='/api/pos/khata';
const maxMinor=9000000000000000;
const requestKinds=new Set(['opening','collection','reversal']);
const labels={sale:'Credit sale',opening:'Opening balance',collection:'Cash collection',return:'Return credit',refund:'Return credit',reversal:'Reversal'};
const blankForm=(kind,entry=null)=>({kind,entry,amount:'',reference:'',dueDate:'',reason:''});
const blankList=()=>({data:[],current_page:1,last_page:1,total:0});
const validId=value=>Number.isSafeInteger(value)&&value>0;
const uuidPattern=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const rupeeFormat=new Intl.NumberFormat('en-PK',{maximumFractionDigits:0});
const exactMinor=value=>typeof value==='string'&&/^-?\d+$/.test(value)?BigInt(value):Number.isSafeInteger(value)?BigInt(value):null;

export function khataMoney(amount,signed=false){
  const minor=exactMinor(amount);
  if(minor===null)return '—';
  const abs=minor<0n?-minor:minor;
  return (minor<0n?'−':signed&&minor>0n?'+':'')+'Rs. '+rupeeFormat.format(abs/100n)+'.'+String(abs%100n).padStart(2,'0');
}
const dateInPakistan=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'});

export function parseKhataAmount(value){
  const match=/^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value).trim());
  if(!match)return null;
  const minor=Number(match[1])*100+Number((match[2]??'').padEnd(2,'0'));
  return Number.isSafeInteger(minor)&&minor>0&&minor<=maxMinor?minor:null;
}

const statementLabels={sale:'statementSale',opening:'statementOpening',collection:'statementCollection',return:'statementReturn',refund:'statementReturn',reversal:'statementReversal'};

export function prepareKhataStatement(data, customerId, from, to){
  let balance=exactMinor(data?.opening_minor);
  const close=exactMinor(data?.closing_minor);
  if(data?.customer?.id!==customerId||data?.range?.from!==from||data?.range?.to!==to||
     balance===null||close===null||!Array.isArray(data?.entries))throw new Error('The statement data could not be verified.');
  const entries=data.entries.map(entry=>{
    const delta=exactMinor(entry.amount_minor);
    if(delta===null||!validId(entry.id)||!Number.isFinite(Date.parse(entry.posted_at)))throw new Error('A statement entry could not be verified.');
    balance+=delta;
    return {...entry,running_minor:balance.toString()};
  });
  if(balance!==close)throw new Error('The statement balances do not match. Reload the statement before printing.');
  return {...data,entries};
}

export function createKhataMixin(request,apiBase=''){
  const pendingKey=id=>'super-store.pos.khata.v1:'+apiBase+':'+id;
  return {
    data:()=>({
      khataList:blankList(),khataListBusy:false,khataListError:'',khataQuery:'',khataListRequest:0,khataSearchTimer:null,
      khataCustomerId:null,khataDetail:null,khataDetailBusy:false,khataDetailError:'',khataDetailRequest:0,
      khataForm:null,khataFormError:'',khataFormShift:null,khataFormShiftBusy:false,khataFormShiftError:'',
      khataStatementFrom:dateInPakistan.format(new Date()),khataStatementTo:dateInPakistan.format(new Date()),
      khataStatement:null,khataStatementLanguage:'en',khataStatementBusy:false,khataStatementError:'',khataStatementRequest:0,
      khataBill:null,khataBillOrder:null,khataBillBusy:false,khataBillError:'',khataBillRequest:0,
      khataPending:null,khataRecoveryError:'',khataWriteBusy:false,khataReceipt:null,
    }),
    computed:{
      khataStatementToday(){return dateInPakistan.format(new Date());},
      khataUserId(){return this.user?.id??null;},
      khataCashForm(){return this.khataForm?.kind==='collection'||(this.khataForm?.kind==='reversal'&&this.khataForm.entry?.kind==='collection');},
      khataFormTitle(){return {opening:'Enter opening balance',collection:'Record cash payment',reversal:'Reverse ledger entry'}[this.khataForm?.kind]??'';},
      khataCashBlocked(){return this.cashRecoveryReady!==true||Boolean(this.pendingSubmission||this.cashPending||this.cashSubmitting);},
    },
    watch:{
      khataEnabled(enabled){if(!enabled){this.closeKhataBill();this.closeKhataStatement();}},
      page(page){
        if(page==='khata'){this.loadKhataList();if(this.khataCustomerId)this.loadKhataDetail(this.khataCustomerId);}
        else{clearTimeout(this.khataSearchTimer);this.khataListRequest++;this.khataDetailRequest++;this.khataListBusy=false;this.khataDetailBusy=false;this.closeKhataBill();this.closeKhataStatement();}
      },
      khataUserId(id){
        this.closeKhataBill();this.closeKhataStatement();
        clearTimeout(this.khataSearchTimer);
        this.khataListRequest++;this.khataDetailRequest++;
        this.khataQuery='';this.khataList=blankList();this.khataCustomerId=null;this.khataDetail=null;
        this.khataListBusy=false;this.khataListError='';this.khataDetailBusy=false;this.khataDetailError='';
        document.getElementById('khata-entry-dialog')?.close();
        document.getElementById('khata-receipt-dialog')?.close();
        this.khataForm=null;this.khataReceipt=null;this.khataWriteBusy=false;
        this.khataPending=null;this.khataRecoveryError='';
        if(!id)return;
        try{
          const saved=JSON.parse(sessionStorage.getItem(pendingKey(id))??'null');
          if(saved&&validId(saved.customerId)&&requestKinds.has(saved.body?.kind)&&uuidPattern.test(saved.body?.request_id))this.khataPending=saved;
        }catch{}
        if(this.page==='khata')this.loadKhataList();
      },
    },
    beforeUnmount(){clearTimeout(this.khataSearchTimer);this.khataListRequest++;this.khataDetailRequest++;this.khataBillRequest++;this.khataStatementRequest++;},
    methods:{
      khataStatementLabel(kind){return Object.hasOwn(statementLabels,kind)?statementLabels[kind]:'statementOther';},
      async openKhataStatement(){
        const id=this.khataDetail?.customer.id, from=this.khataStatementFrom, to=this.khataStatementTo;
        if(this.page!=='khata'||!this.khataEnabled||!this.user||!validId(id)||this.khataStatementBusy)return;
        if(!from||!to||to<from||to>dateInPakistan.format(new Date())){
          this.khataStatementError='Choose a valid From and To date (PKT).';return;
        }
        const seq=++this.khataStatementRequest;
        this.khataStatement=null;this.khataStatementBusy=true;this.khataStatementError='';
        try{
          const data=await request(base+'/'+id+'/statement?'+new URLSearchParams({from,to}));
          if(seq!==this.khataStatementRequest||this.khataDetail?.customer.id!==id)return;
          this.khataStatement=prepareKhataStatement(data,id,from,to);
          this.khataStatementLanguage=receiptLanguage(this.storeProfile?.receipt_language);
          this.$nextTick(()=>{
            if(seq!==this.khataStatementRequest)return;
            const dialog=document.getElementById('khata-statement-dialog');
            if(dialog&&!dialog.open)dialog.showModal();
          });
        }catch(err){
          if(seq!==this.khataStatementRequest)return;
          const expired=await this.expireSession(err);
          if(seq===this.khataStatementRequest&&!expired)this.khataStatementError=err.message;
        }finally{if(seq===this.khataStatementRequest)this.khataStatementBusy=false;}
      },
      resetKhataStatement(){
        this.khataStatementRequest++;this.khataStatement=null;this.khataStatementBusy=false;this.khataStatementError='';
      },
      closeKhataStatement(){
        const dialog=document.getElementById('khata-statement-dialog');
        if(dialog?.open)dialog.close();
        this.resetKhataStatement();
      },
      printKhataStatement(){
        const dialog=document.getElementById('khata-statement-dialog');
        if(!this.khataStatement||!dialog?.open)return;
        const logo=dialog.querySelector('.receipt-logo');
        if(logo&&!logo.complete){
          this.notify('info','Wait for the store logo to load, then print again.','Statement still loading');return;
        }
        window.print();
      },
      async viewKhataBill(bill){
        const customerId=this.khataDetail?.customer.id;
        if(this.page!=='khata'||!this.khataEnabled||!this.user||!validId(customerId)||!validId(bill?.order_id))return;
        const seq=++this.khataBillRequest;
        this.khataBill=bill;this.khataBillOrder=null;this.khataBillError='';this.khataBillBusy=true;
        this.$nextTick(()=>{
          if(seq!==this.khataBillRequest)return;
          const dialog=document.getElementById('khata-bill-dialog');
          if(dialog&&!dialog.open)dialog.showModal();
        });
        try{
          const order=await request('/api/pos/orders/'+bill.order_id);
          if(seq!==this.khataBillRequest)return;
          if(order.id!==bill.order_id||order.customer_id!==customerId||order.payment_method!=='credit'||!order.finalized_at||!Array.isArray(order.lines)){
            throw new Error('The original sale could not be matched to this Khata bill.');
          }
          this.khataBillOrder=order;
        }catch(err){
          if(seq!==this.khataBillRequest)return;
          const expired=await this.expireSession(err);
          if(seq===this.khataBillRequest&&!expired)this.khataBillError=err.status===404?'The original sale could not be found.':err.message;
        }finally{if(seq===this.khataBillRequest)this.khataBillBusy=false;}
      },
      resetKhataBill(){
        this.khataBillRequest++;
        this.khataBill=null;this.khataBillOrder=null;this.khataBillBusy=false;this.khataBillError='';
      },
      closeKhataBill(){
        const dialog=document.getElementById('khata-bill-dialog');
        if(dialog?.open)dialog.close();
        this.resetKhataBill();
      },
      khataKindLabel(kind){return labels[kind]??kind;},
      khataEntryReference(entry){return 'KH-'+entry.id;},
      khataEntryReversed(entry){return Boolean(entry.reversed_by||(entry.kind==='collection' && this.khataDetail?.entries.find(row=>row.id===entry.id)?.reversible===false));},
      khataMoney,
      khataIsOverdue(bill){return bill.due_date&&bill.outstanding_minor>0&&bill.due_date<dateInPakistan.format(new Date());},
      khataMagnitude(amount){const minor=exactMinor(amount);return khataMoney(minor===null?null:String(minor<0n?-minor:minor));},
      saveKhataPending(attempt){
        this.khataPending=attempt;
        try{
          const key=pendingKey(this.khataUserId);
          if(attempt)sessionStorage.setItem(key,JSON.stringify(attempt));
          else sessionStorage.removeItem(key);
        }catch{
          if(attempt)this.notify('warning','Keep this tab open until the entry is confirmed. The browser could not save the recovery reference.','Khata recovery');
        }
      },
      searchKhata(query){
        this.khataQuery=query;
        clearTimeout(this.khataSearchTimer);
        this.khataListRequest++;this.khataListBusy=true;this.khataListError='';
        this.khataSearchTimer=setTimeout(()=>this.loadKhataList(1),250);
      },
      async loadKhataList(page=this.khataList.current_page){
        if(this.page!=='khata'||!this.user)return;
        clearTimeout(this.khataSearchTimer);
        const seq=++this.khataListRequest;
        this.khataListBusy=true;this.khataListError='';
        try{
          const query=new URLSearchParams({q:this.khataQuery.trim(),page:String(page)});
          const data=await request(base+'?'+query);
          if(seq!==this.khataListRequest)return;
          if(!Array.isArray(data.data)||!validId(data.current_page)||!validId(data.last_page)||!Number.isSafeInteger(data.total))throw new Error('The customer list is unavailable.');
          if(data.current_page>data.last_page){await this.loadKhataList(data.last_page);return;}
          this.khataList=data;
        }catch(err){
          if(seq===this.khataListRequest&&!(await this.expireSession(err)))this.khataListError=err.message;
        }finally{if(seq===this.khataListRequest)this.khataListBusy=false;}
      },
      async loadKhataDetail(id,{focus=false,billPage,entryPage}={}){
        if(this.page!=='khata'||!this.user||!validId(id))return null;
        const seq=++this.khataDetailRequest;
        if(this.khataCustomerId!==id){this.closeKhataStatement();this.khataDetail=null;}
        this.khataCustomerId=id;
        const bills=billPage??this.khataDetail?.bill_page??1,entries=entryPage??this.khataDetail?.entry_page??1;
        this.khataDetailBusy=true;this.khataDetailError='';
        try{
          const query=new URLSearchParams({bill_page:String(bills),entry_page:String(entries)});
          const data=await request(base+'/'+id+'?'+query);
          if(seq!==this.khataDetailRequest)return null;
          if(data.customer?.id!==id||!Array.isArray(data.bills)||!Array.isArray(data.entries)||exactMinor(data.balance_minor)===null
            ||![data.bill_page,data.bill_last_page,data.entry_page,data.entry_last_page].every(validId))
            throw new Error('The customer statement is unavailable.');
          if(data.bill_page>data.bill_last_page||data.entry_page>data.entry_last_page)
            return await this.loadKhataDetail(id,{focus,billPage:Math.min(data.bill_page,data.bill_last_page),entryPage:Math.min(data.entry_page,data.entry_last_page)});
          this.khataDetail=data;
          if(focus)this.$nextTick(()=>document.getElementById('khata-statement-heading')?.focus());
          return data;
        }catch(err){
          if(seq===this.khataDetailRequest&&!(await this.expireSession(err)))this.khataDetailError=err.message;
          return null;
        }finally{if(seq===this.khataDetailRequest)this.khataDetailBusy=false;}
      },
      openKhataForm(kind,entry=null){
        if(!this.khataDetail||this.khataDetailBusy||this.khataPending||this.khataWriteBusy||!requestKinds.has(kind))return;
        this.khataForm=blankForm(kind,entry);this.khataFormError='';this.khataFormShift=null;this.khataFormShiftError='';this.khataFormShiftBusy=false;
        this.$nextTick(()=>{
          const dialog=document.getElementById('khata-entry-dialog');
          if(this.khataForm&&dialog&&!dialog.open)dialog.showModal();
        });
        if(this.khataCashForm)this.loadKhataShift();
      },
      closeKhataForm(){
        if(!this.khataWriteBusy)document.getElementById('khata-entry-dialog')?.close();
      },
      resetKhataForm(){this.khataForm=null;this.khataFormError='';},
      async loadKhataShift(){
        const form=this.khataForm;
        this.khataFormShift=null;this.khataFormShiftError='';this.khataFormShiftBusy=true;
        try{
          const {active}=await request('/api/pos/cash-drawer');
          if(this.khataForm===form)this.khataFormShift=validId(active?.id)?active:null;
        }catch(err){
          if(this.khataForm===form&&!(await this.expireSession(err)))this.khataFormShiftError=err.message;
        }finally{if(this.khataForm===form)this.khataFormShiftBusy=false;}
      },
      khataOpenDrawer(){this.closeKhataForm();this.goPage('drawer');},
      async submitKhataForm(){
        const form=this.khataForm,detail=this.khataDetail;
        if(!form||!detail||this.khataWriteBusy||this.khataPending)return;
        this.khataFormError='';
        const {kind}=form;
        let body;
        if(kind==='reversal'){
          const reason=form.reason.trim();
          if(!reason||!validId(form.entry?.id)){this.khataFormError='Enter the reason for reversing this entry.';return;}
          body={kind,entry_id:form.entry.id,reason};
        }else{
          const amount=parseKhataAmount(form.amount);
          if(amount===null){this.khataFormError='Enter a positive amount with up to two decimal places.';return;}
          if(kind==='collection'&&BigInt(amount)>exactMinor(detail.balance_minor)){this.khataFormError='The payment cannot exceed the outstanding balance.';return;}
          const reference=form.reference.trim();
          if(kind==='opening'&&!reference){this.khataFormError='Enter a reference for the verified opening balance.';return;}
          body={kind,amount_minor:amount,reference:reference||null};
          if(kind==='opening'&&form.dueDate)body.due_date=form.dueDate;
        }
        if(this.khataCashForm){
          if(this.khataCashBlocked){this.khataFormError='Resolve the pending cash action before posting a cash entry.';return;}
          if(!validId(this.khataFormShift?.id)){this.khataFormError='An open cash drawer shift is required.';return;}
          body.cash_session_id=this.khataFormShift.id;
        }
        try{body.request_id=crypto.randomUUID();}
        catch{this.khataFormError='Secure entry references are not available in this browser. Open the local POS on localhost or use HTTPS.';return;}
        const attempt={customerId:detail.customer.id,body};
        this.saveKhataPending(attempt);
        await this.sendKhataEntry(attempt);
      },
      async sendKhataEntry(attempt=this.khataPending){
        if(!attempt||!this.user||this.khataWriteBusy)return;
        if(attempt.body.cash_session_id&&this.khataCashBlocked){
          this.khataRecoveryError='Resolve the other pending cash action before retrying this entry.';return;
        }
        const owner=this.khataUserId;
        this.khataWriteBusy=true;this.khataRecoveryError='';
        try{
          const data=await request(base+'/'+attempt.customerId+'/entries',{method:'POST',csrf:this.csrf,body:attempt.body});
          if(this.khataUserId!==owner)return;
          if(!validId(data?.entry?.id))throw new Error('The entry response could not be confirmed.');
          await this.finishKhataEntry(attempt,data.entry);
        }catch(err){
          if(this.khataUserId!==owner)return;
          if((err.status===409||err.status===422)&&err.apiError){
            this.saveKhataPending(null);
            if(this.khataForm){
              this.khataFormError=err.message;
              if(this.khataCashForm)await this.loadKhataShift();
            }else this.khataRecoveryError=err.message;
          }else{
            this.khataRecoveryError='The entry was not confirmed. Check its status or retry the same entry before recording it again.';
            document.getElementById('khata-entry-dialog')?.close();
            await this.expireSession(err);
          }
        }finally{if(this.khataUserId===owner)this.khataWriteBusy=false;}
      },
      async checkKhataEntry(){
        const attempt=this.khataPending,owner=this.khataUserId;
        if(!attempt||!owner||this.khataWriteBusy)return;
        this.khataWriteBusy=true;this.khataRecoveryError='';
        try{
          const {entry}=await request(base+'/'+attempt.customerId+'/entries/'+encodeURIComponent(attempt.body.request_id));
          if(this.khataUserId!==owner)return;
          if(entry===null){this.khataRecoveryError='No entry has been confirmed yet. Retry the original entry; do not enter it as a new payment.';return;}
          if(!validId(entry?.id))throw new Error('The entry status could not be confirmed.');
          await this.finishKhataEntry(attempt,entry);
        }catch(err){
          if(this.khataUserId===owner&&!(await this.expireSession(err)))this.khataRecoveryError=err.message;
        }finally{if(this.khataUserId===owner)this.khataWriteBusy=false;}
      },
      async finishKhataEntry(attempt,entry){
        const knownCustomer=this.khataDetail?.customer.id===attempt.customerId?this.khataDetail.customer:null;
        this.saveKhataPending(null);
        document.getElementById('khata-entry-dialog')?.close();
        this.notify('success','The customer statement was updated.',this.khataKindLabel(entry.kind),'khata-saved');
        if(this.page!=='khata')return;
        const [detail]=await Promise.all([this.loadKhataDetail(attempt.customerId,{billPage:1,entryPage:1}),this.loadKhataList()]);
        if(entry.kind==='collection'&&this.page==='khata'&&this.khataCustomerId===attempt.customerId){
          const customer=detail?.customer??knownCustomer;
          if(customer)this.openKhataReceipt(entry,customer);
        }
      },
      openKhataReceipt(entry,customer=this.khataDetail?.customer){
        if(!entry||entry.kind!=='collection'||!customer)return;
        this.khataReceipt={entry,customer,reversed:this.khataEntryReversed(entry)};
        this.$nextTick(()=>{
          const dialog=document.getElementById('khata-receipt-dialog');
          if(this.khataReceipt&&dialog&&!dialog.open)dialog.showModal();
        });
      },
      closeKhataReceipt(){document.getElementById('khata-receipt-dialog')?.close();},
      printKhataReceipt(){
        const dialog=document.getElementById('khata-receipt-dialog');
        if(!dialog?.open)return;
        const logo=dialog.querySelector('.receipt-logo');
        if(logo&&!logo.complete){this.notify('info','Wait for the store logo to load, then print again.','Receipt still loading');return;}
        window.print();
      },
    },
  };
}
