const root='/api/pos/online-checkout';
const blank=()=>({id:null,city:'',area:'',fee:'',estimate:'',active:true});
export function deliveryFeeMinor(text){
 const s=String(text??'').trim();
 if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(s))throw new Error('Enter a delivery fee between Rs. 0 and Rs. 99,999.99.');
 const [whole,decimal='']=s.split('.');
 return Number(whole)*100+Number(decimal.padEnd(2,'0'));
}
export function createDeliverySettingsMixin(request){
 return {
  data:()=>({deliveryConfig:null,deliveryDraft:null,deliveryForm:null,deliveryBusy:false,deliverySaving:false,deliverySettingsError:'',deliveryConflict:false,deliverySeq:0}),
  watch:{
   page(next,prior){if(prior==='settings'&&next!=='settings')this.resetDeliverySettings();},
   user(value){if(!value)this.resetDeliverySettings();}
  },
  methods:{
   resetDeliverySettings(){
     this.deliverySeq++;this.deliveryConfig=null;this.deliveryDraft=null;this.deliveryForm=null;
     this.deliveryBusy=false;this.deliverySaving=false;this.deliverySettingsError='';this.deliveryConflict=false;
   },
   applyDeliverySettings(data){
     this.deliveryConfig=data;this.deliveryDraft=data.accepting_orders;this.deliveryForm=null;this.deliveryConflict=false;
   },
   async loadDeliverySettings(){
     const seq=++this.deliverySeq;
     this.deliveryBusy=true;this.deliverySettingsError='';
     try{
       const data=await request(root+'/settings');
       if(seq===this.deliverySeq)this.applyDeliverySettings(data);
     }catch(err){
       if(seq===this.deliverySeq&&!await this.expireSession(err))this.deliverySettingsError=err.message;
     }finally{if(seq===this.deliverySeq)this.deliveryBusy=false;}
   },
   startDeliveryZone(zone=null){
     if(this.deliverySaving||this.deliveryConflict||this.deliveryBusy)return;
     this.deliveryForm=zone?{...zone,fee:(zone.fee_minor/100).toFixed(2),estimate:zone.estimate??''}:blank();
     this.$nextTick(()=>document.getElementById('delivery-zone-city')?.focus());
   },
   stopDeliveryZone(){
     if(this.deliverySaving)return;
     const id=this.deliveryForm?.id;
     this.deliveryForm=null;
     this.$nextTick(()=>document.getElementById(id?'delivery-zone-edit-'+id:'delivery-zone-add')?.focus());
   },
   saveDeliveryPause(){
     if(this.deliveryDraft===this.deliveryConfig?.accepting_orders)return;
     return this.writeDeliverySettings('/settings','PUT',{accepting_orders:this.deliveryDraft});
   },
   saveDeliveryZone(){
     if(!this.deliveryForm)return;
     const {id,city,area,fee,estimate,active}=this.deliveryForm;
     let fee_minor;
     try{fee_minor=deliveryFeeMinor(fee);}
     catch(err){this.notify('error',err.message,'Check delivery fee');return;}
     return this.writeDeliverySettings('/zones'+(id?'/'+id:''),id?'PUT':'POST',{
       city:city.trim(),area:area.trim(),fee_minor,estimate:estimate.trim()||null,active,
     });
   },
   async writeDeliverySettings(suffix,method,body){
     if(!this.deliveryConfig||this.deliveryBusy||this.deliverySaving||this.deliveryConflict)return;
     const seq=this.deliverySeq;
     this.deliverySaving=true;
     try{
       const before=this.deliveryConfig.accepting_orders;
       const data=await request(root+suffix,{method,csrf:this.csrf,body:{...body,revision:this.deliveryConfig.revision}});
       if(seq!==this.deliverySeq)return;
       this.applyDeliverySettings(data);
       this.notify('success',before&&!data.accepting_orders?'New COD orders are paused. Existing orders stay available.':'Delivery settings are up to date.','Settings saved');
       this.$nextTick(()=>document.getElementById(suffix==='/settings'?'delivery-pause-switch':'delivery-zone-add')?.focus());
     }catch(err){
       if(seq!==this.deliverySeq||await this.expireSession(err))return;
       if(err.status===409)this.deliveryConflict=true;
       this.notify('error',err.message,'Could not save delivery settings');
     }finally{if(seq===this.deliverySeq)this.deliverySaving=false;}
   }
  },
 };
}
