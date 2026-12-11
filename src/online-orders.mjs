const base = '/api/pos/online-orders';
const date = new Intl.DateTimeFormat('en-PK', {dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Karachi'});
const money = new Intl.NumberFormat('en-PK', {style:'currency', currency:'PKR'});
const labels = Object.freeze({pending:'Pending', confirmed:'Confirmed', packed:'Packed', dispatched:'Dispatched', delivered:'Delivered', cancelled:'Cancelled', expired:'Expired'});
const verbs = Object.freeze({confirmed:'Confirm order', packed:'Mark packed', dispatched:'Mark dispatched', delivered:'Mark delivered', cancelled:'Cancel order'});
const notes = Object.freeze({
 confirmed:'Keep the reserved stock for this order.',
 packed:'Record that the parcel is ready. Stock is not deducted yet.',
 dispatched:'Only record this after handover to the rider or courier. This deducts the reserved items from physical stock.',
 delivered:'Confirm that the parcel reached the customer. This does not record any COD cash.',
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
 if(status==='cancelled')body.reason=form.reason.trim();
 if(status==='dispatched'){
   if(form.courier.trim())body.courier=form.courier.trim();
   if(form.tracking_reference.trim())body.tracking_reference=form.tracking_reference.trim();
 }
 return body;
}
export function createOnlineOrdersMixin(request) {
 return {
  data:()=>({onlineList:null,onlineFilter:{status:'',reference:''},onlineApplied:{status:'',reference:''},onlinePage:1,
   onlineListBusy:false,onlineListError:'',onlineOrder:null,onlineDetailBusy:false,onlineDetailError:'',
   onlineReference:null,onlineListSeq:0,onlineDetailSeq:0,onlineAction:null,onlineForm:null,onlineWriteBusy:false}),
  watch:{
   page(next,previous){if(previous==='online-orders'&&next!==previous)this.resetOnlineOrders();},
   user(value){if(!value)this.resetOnlineOrders();}
  },
  methods:{
   onlineDate:value=>date.format(new Date(value)),
   onlineMoney:minor=>money.format(minor/100),
   onlineLabel:status=>labels[status]??status,
   onlineStatuses:()=>labels,
   onlineVerb:status=>verbs[status],
   onlineNote:status=>notes[status],
   resetOnlineOrders(){
     ++this.onlineListSeq;++this.onlineDetailSeq;
     for(const id of ['online-packing-slip','online-order-detail'])document.getElementById(id)?.close();
     this.onlineList=null;this.onlineOrder=null;this.onlineReference=null;this.onlineAction=null;this.onlineForm=null;this.onlineWriteBusy=false;
     this.onlineListBusy=false;this.onlineDetailBusy=false;this.onlineListError='';this.onlineDetailError='';
     this.onlinePage=1;this.onlineFilter={status:'',reference:''};this.onlineApplied={...this.onlineFilter};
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
     this.onlineReference=reference;this.onlineOrder=null;this.onlineAction=null;this.onlineForm=null;
     await this.$nextTick();
     const dialog=document.getElementById('online-order-detail');
     if(this.onlineReference!==reference||!dialog)return;
     if(!dialog.open)dialog.showModal();
     await this.readOnlineOrder();
   },
   closeOnlineOrder(){
     ++this.onlineDetailSeq;this.onlineReference=null;this.onlineOrder=null;this.onlineAction=null;this.onlineForm=null;this.onlineDetailBusy=false;this.onlineDetailError='';
   },
   async readOnlineOrder({keepError=false}={}){
     const reference=this.onlineReference;
     if(!reference)return;
     const seq=++this.onlineDetailSeq;
     this.onlineDetailBusy=true;
     if(!keepError)this.onlineDetailError='';
     try{
       const {order}=await request(base+'/'+encodeURIComponent(reference));
       if(seq===this.onlineDetailSeq){this.onlineOrder=order;if(!order.actions.includes(this.onlineAction))this.onlineAction=null;}
     }catch(err){
       if(seq!==this.onlineDetailSeq)return;
       if(await this.expireSession(err))return;
       this.onlineOrder=null;this.onlineDetailError=err.message;
     }finally{if(seq===this.onlineDetailSeq)this.onlineDetailBusy=false;}
   },
   reviewOnlineStatus(status){
     if(!this.onlineOrder?.actions.includes(status)||this.onlineWriteBusy)return;
     this.onlineAction=status;this.onlineForm={reason:'',courier:'',tracking_reference:''};this.onlineDetailError='';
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
