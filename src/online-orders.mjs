const base = '/api/pos/online-orders';
const date = new Intl.DateTimeFormat('en-PK', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Karachi'});
const money = new Intl.NumberFormat('en-PK', {style:'currency', currency:'PKR', minimumFractionDigits:2, maximumFractionDigits:2});
const labels = Object.freeze({pending:'Pending', confirmed:'Confirmed', packed:'Packed', dispatched:'Dispatched', delivered:'Delivered', failed_delivery:'Delivery failed', returned:'Returned', cancelled:'Cancelled', expired:'Expired'});
const verbs = Object.freeze({confirmed:'Confirm order', packed:'Mark packed', dispatched:'Mark dispatched', delivered:'Mark delivered', failed_delivery:'Mark delivery failed', cancelled:'Cancel order'});
const notes = Object.freeze({
 confirmed:'Keep the reserved stock for this order.',
 packed:'Record that the parcel is ready. Stock is not deducted yet.',
 dispatched:'Only record this after handover to the rider or courier. This deducts the reserved items from physical stock.',
 delivered:'Confirm that the parcel reached the customer. This does not record any COD cash.',
 failed_delivery:'Record why delivery failed. Stock and cash will not change until you record what physically came back.',
 cancelled:'Release reserved stock. This order cannot be reopened.'
});
export function onlineOrderQuery(page, {status,reference}) {
 const params = new URLSearchParams({page:String(page)});
 if(status)params.set('status',status);
 if(reference.trim())params.set('reference',reference.trim());
 return base+'?'+params;
}
export function onlineOrderCommand(status, form) {
 const body = {status};
 if(['cancelled','failed_delivery'].includes(status))body.reason=form.reason.trim();
 if(status==='dispatched'){
   if(form.courier.trim())body.courier=form.courier.trim();
   if(form.tracking_reference.trim())body.tracking_reference=form.tracking_reference.trim();
   if(form.tracking_verified)body.tracking_verified=true;
 }
 return body;
}
const resolutionLabels=Object.freeze({return:'Receive returned items',collection:'Record courier collection',settlement:'Record remittance',refund:'Record customer refund'});
export const formatOnlineMinor=minor=>money.format(minor/100);
export function onlineMinor(value, optional=false){
 const s=String(value??'').trim();
 if(!s&&optional)return 0;
 if(!/^\d{1,13}(?:\.\d{1,2})?$/.test(s))throw new Error('Enter a PKR amount with at most two decimal places.');
 const [whole,dec='']=s.split('.');
 const minor=Number(whole)*100+Number(dec.padEnd(2,'0'));
 if(!Number.isSafeInteger(minor))throw new Error('This amount is too large.');
 return minor;
}
export function onlineResolutionCommand(mode,form){
 const note=form.note.trim();
 const body=note?{note}:{};
 if(mode==='collection')return {...body,collected_minor:onlineMinor(form.collected)};
 const reference=form.reference.trim();
 if(!/^[a-z0-9][a-z0-9._/-]{0,63}$/i.test(reference))throw new Error('Enter a receipt or statement reference (letters, numbers, dots, slashes, dashes or underscores).');
 if(mode==='refund'){
   const refund_minor=onlineMinor(form.refund);
   if(!refund_minor||!note||!form.refundPaid)throw new Error('Confirm an actual refund, and enter its amount, payment reference and reason.');
   return {...body,reference,refund_minor};
 }
 if(mode==='settlement')return {...body,reference,cash_minor:onlineMinor(form.cash,true),fee_minor:onlineMinor(form.fee,true),tax_minor:onlineMinor(form.tax,true)};
 const lines=[];
 for(const row of form.lines){
   const read=v=>{
     if(!/^\d{0,2}$/.test(String(v)))throw new Error('Use whole quantities for received and sellable items.');
     return Number(v);
   };
   const received=read(row.received),restock=read(row.restock);
   if(received>row.due||restock>received)throw new Error('Received cannot exceed remaining; sellable cannot exceed received.');
   if(received)lines.push({product_id:row.product_id,received,restock});
 }
 if(!lines.length)throw new Error('Enter at least one physically received item.');
 return {...body,reference,lines};
}
const closingDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'});
const pkDay=()=>closingDate.format(new Date());
export function createOnlineOrdersMixin(request) {
 return {
  data:()=>({codCloseOpen:false,codCloseFrom:pkDay(),codCloseTo:pkDay(),codCloseData:null,codCloseError:'',codCloseBusy:false,codCloseSeq:0,onlineList:null,onlineFilter:{status:'',reference:''},onlineApplied:{status:'',reference:''},onlinePage:1,
   onlineListBusy:false,onlineListError:'',onlineOrder:null,onlineDetailBusy:false,onlineDetailError:'',
   onlineReference:null,onlineListSeq:0,onlineDetailSeq:0,onlineAction:null,onlineForm:null,onlineWriteBusy:false,onlineResolutionMode:null,onlineResolutionForm:null}),
  computed:{
   onlineResolutionModes(){
     const d=this.onlineOrder?.resolution;
     if(!d)return [];
     if(this.onlineOrder.status==='failed_delivery'&&d.returns.some(l=>l.due>0))return ['return'];
     if(!d.cod)return [];
     if(d.cod.collected_minor===null)return ['collection'];
     return [...(d.cod.due_minor>0?['settlement']:[]),...(d.cod.refund_remaining_minor>0?['refund']:[])];
   },
  },
  watch:{
   page(next,previous){if(previous==='online-orders'&&next!==previous)this.resetOnlineOrders();},
   user(value){if(!value)this.resetOnlineOrders();}
  },
  methods:{
   onlineDate:value=>date.format(new Date(value)),
   onlineMoney:formatOnlineMinor,
   onlineLabel:status=>labels[status]??status,
   onlineStatuses:()=>labels,
   onlineVerb:status=>verbs[status],
   onlineNote:status=>notes[status],
   async loadCodClose(){
     const seq=++this.codCloseSeq;
     this.codCloseOpen=true;this.codCloseBusy=true;this.codCloseError='';this.codCloseData=null;
     try{
       const params=new URLSearchParams({from:this.codCloseFrom,to:this.codCloseTo});
       const report=await request(base+'/cod-close?'+params);
       if(seq===this.codCloseSeq)this.codCloseData=report;
     }catch(err){
       if(seq!==this.codCloseSeq||await this.expireSession(err))return;
       this.codCloseError=err.message;
     }finally{if(seq===this.codCloseSeq)this.codCloseBusy=false;}
   },
   resetOnlineOrders(){
     ++this.codCloseSeq;this.codCloseOpen=false;this.codCloseData=null;this.codCloseBusy=false;this.codCloseError='';
     ++this.onlineListSeq;++this.onlineDetailSeq;
     for(const id of ['online-packing-slip','online-order-detail'])document.getElementById(id)?.close();
     this.onlineList=null;this.onlineOrder=null;this.onlineReference=null;this.onlineAction=null;this.onlineForm=null;this.onlineWriteBusy=false;this.onlineResolutionMode=null;this.onlineResolutionForm=null;
     this.onlineListBusy=false;this.onlineDetailBusy=false;this.onlineListError='';this.onlineDetailError='';
     this.onlinePage=1;this.onlineFilter={status:'',reference:''};this.onlineApplied={...this.onlineFilter};
   },
   showMissingOnlineCollections(){
     this.onlineFilter={status:'collection_missing',reference:''};
     return this.filterOnlineOrders();
   },
   filterOnlineOrders(){
     this.onlineApplied={...this.onlineFilter};
     return this.loadOnlineOrders(1);
   },
   async loadOnlineOrders(page=this.onlinePage){
     const seq=++this.onlineListSeq;
     this.onlineListBusy=true;this.onlineListError='';
     try{
       const list=await request(onlineOrderQuery(page,this.onlineApplied));
       if(seq!==this.onlineListSeq||this.page!=='online-orders')return;
       if(page>1&&!list.data.length&&page>list.last_page){await this.loadOnlineOrders(list.last_page);return;}
       this.onlineList=list;this.onlinePage=page;
     }catch(err){
       if(seq!==this.onlineListSeq)return;
       if(await this.expireSession(err))return;
       this.onlineList=null;this.onlineListError=err.message;
     }finally{if(seq===this.onlineListSeq)this.onlineListBusy=false;}
   },
   async openOnlineOrder(reference){
     this.onlineReference=reference;this.onlineOrder=null;this.onlineAction=null;this.onlineForm=null;this.onlineResolutionMode=null;this.onlineResolutionForm=null;
     await this.$nextTick();
     const dialog=document.getElementById('online-order-detail');
     if(this.onlineReference!==reference||!dialog)return;
     if(!dialog.open)dialog.showModal();
     await this.readOnlineOrder();
   },
   closeOnlineOrder(){
     ++this.onlineDetailSeq;this.onlineReference=null;this.onlineOrder=null;this.onlineAction=null;this.onlineForm=null;this.onlineResolutionMode=null;this.onlineResolutionForm=null;this.onlineDetailBusy=false;this.onlineDetailError='';
   },
   async readOnlineOrder({keepError=false}={}){
     const reference=this.onlineReference;
     if(!reference)return;
     const seq=++this.onlineDetailSeq;
     this.onlineDetailBusy=true;
     if(!keepError)this.onlineDetailError='';
     try{
       const {order}=await request(base+'/'+encodeURIComponent(reference));
       if(seq===this.onlineDetailSeq){this.onlineOrder=order;if(!order.actions.includes(this.onlineAction))this.onlineAction=null;if(!this.onlineResolutionModes.includes(this.onlineResolutionMode))this.onlineResolutionMode=null;}
     }catch(err){
       if(seq!==this.onlineDetailSeq)return;
       if(await this.expireSession(err))return;
       this.onlineOrder=null;this.onlineDetailError=err.message;
     }finally{if(seq===this.onlineDetailSeq)this.onlineDetailBusy=false;}
   },
   reviewOnlineStatus(status){
     if(!this.onlineOrder?.actions.includes(status)||this.onlineWriteBusy)return;
     this.onlineAction=status;this.onlineForm={reason:'',courier:'',tracking_reference:'',tracking_verified:false};this.onlineDetailError='';
     this.$nextTick(()=>document.querySelector('#online-order-detail .online-review legend')?.focus());
   },
   async commitOnlineStatus(){
     const status=this.onlineAction, reference=this.onlineReference;
     if(!reference||!this.onlineOrder?.actions.includes(status)||this.onlineWriteBusy)return;
     const body=onlineOrderCommand(status,this.onlineForm);
     this.onlineWriteBusy=true;this.onlineDetailError='';
     const seq=this.onlineDetailSeq;
     try{
       const {order}=await request(base+'/'+encodeURIComponent(reference)+'/status',{method:'POST',csrf:this.csrf,body});
       if(seq!==this.onlineDetailSeq)return;
       this.onlineOrder=order;this.onlineAction=null;
       this.notify('success',this.onlineLabel(order.status),'Online order updated');
       void this.loadOnlineOrders();
     }catch(err){
       if(seq!==this.onlineDetailSeq)return;
       if(await this.expireSession(err))return;
       this.onlineDetailError=err.message+' Checking the latest order status before you retry.';
       await this.readOnlineOrder({keepError:true});
       void this.loadOnlineOrders();
     }finally{this.onlineWriteBusy=false;}
   },
   onlineResolutionLabel:mode=>resolutionLabels[mode],
   reviewOnlineResolution(mode){
     if(!this.onlineResolutionModes.includes(mode)||this.onlineWriteBusy)return;
     const lines=this.onlineOrder.resolution.returns.filter(l=>l.due>0).map(l=>({...l,received:'',restock:''}));
     this.onlineResolutionMode=mode;
     this.onlineResolutionForm={reference:'',note:'',collected:'',cash:'',fee:'',tax:'',refund:'',refundPaid:false,lines};
     this.onlineDetailError='';
     this.$nextTick(()=>document.querySelector('#online-resolution-review legend')?.focus());
   },
   async saveOnlineResolution(){
     const mode=this.onlineResolutionMode,reference=this.onlineReference;
     if(!reference||!this.onlineResolutionModes.includes(mode)||this.onlineWriteBusy)return;
     let body;
     try{body=onlineResolutionCommand(mode,this.onlineResolutionForm);}
     catch(err){this.onlineDetailError=err.message;return;}
     this.onlineWriteBusy=true;
     this.onlineDetailError='';
     const seq=this.onlineDetailSeq;
     try{
       const {order}=await request(base+'/'+encodeURIComponent(reference)+'/resolutions/'+mode,{method:'POST',csrf:this.csrf,body});
       if(seq!==this.onlineDetailSeq)return;
       this.onlineOrder=order;this.onlineResolutionMode=null;this.onlineResolutionForm=null;
       this.notify('success','The order history now includes this entry.','Entry recorded');
       void this.loadOnlineOrders();
     }catch(err){
       if(seq!==this.onlineDetailSeq)return;
       if(await this.expireSession(err))return;
       this.onlineDetailError=err.message+' Check this order’s history before retrying. If you retry, use the same reference.';
       await this.readOnlineOrder({keepError:true});
       void this.loadOnlineOrders();
     }finally{this.onlineWriteBusy=false;}
   },
   async openPackingSlip(){
     if(!this.onlineOrder)return;
     await this.$nextTick();
     const slip=document.getElementById('online-packing-slip');
     if(slip&&!slip.open)slip.showModal();
   },
   printPackingSlip(){
     if(this.onlineOrder&&document.getElementById('online-packing-slip')?.open)window.print();
   }
  }
 };
}
