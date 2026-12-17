const root='/api/pos/online-checkout';
const branding='/api/pos/settings/storefront-branding';
const brandMimes=['image/png','image/jpeg','image/webp'];
const blank=()=>({id:null,city:'',area:'',fee:'',estimate:'',active:true});
export function deliveryFeeMinor(text){
 const s=String(text??'').trim();
 if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(s))throw new Error('Enter a delivery fee between Rs. 0 and Rs. 99,999.99.');
 const [whole,decimal='']=s.split('.');
 return Number(whole)*100+Number(decimal.padEnd(2,'0'));
}
export function createDeliverySettingsMixin(request,apiBase=typeof __POS_API_BASE_URL__==='string'?__POS_API_BASE_URL__:''){
 return {
  data:()=>({deliveryConfig:null,deliveryDraft:null,deliveryForm:null,deliveryBusy:false,deliverySaving:false,deliverySettingsError:'',deliveryConflict:false,deliverySeq:0,onlineBrand:null,onlineBrandName:'',onlineBrandFile:null,onlineBrandPreview:null,onlineBrandRemove:false,onlineBrandInput:0,onlineBrandBusy:false,onlineBrandError:'',onlineBrandSeq:0}),
  computed:{
   onlineBrandImage(){const key=this.onlineBrand?.logo_key;return this.onlineBrandRemove?null:(this.onlineBrandPreview??(typeof key==='string'&&/^[a-f0-9]{64}$/.test(key)?apiBase+branding+'/logo/'+key:null));},
   onlineBrandDirty(){return this.onlineBrand&&(this.onlineBrandName.trim()!==this.onlineBrand.name||this.onlineBrandFile||this.onlineBrandRemove);}
  },
  watch:{
   page(next,prior){
     if(prior==='settings'&&next!=='settings'){this.resetDeliverySettings();this.resetOnlineBrand();}
     if(next==='settings'&&this.user)void this.loadOnlineBrand();
   },
   user(value){if(!value){this.resetDeliverySettings();this.resetOnlineBrand();}}
  },
  methods:{
   clearOnlineBrandFile(){
     if(this.onlineBrandPreview)URL.revokeObjectURL(this.onlineBrandPreview);
     this.onlineBrandFile=null;this.onlineBrandPreview=null;this.onlineBrandRemove=false;this.onlineBrandInput++;
   },
   resetOnlineBrand(){
     this.onlineBrandSeq++;this.onlineBrand=null;this.onlineBrandName='';
     this.onlineBrandBusy=false;this.onlineBrandError='';this.clearOnlineBrandFile();
   },
   applyOnlineBrand(data){
     this.onlineBrand=data;this.onlineBrandName=data.name;this.clearOnlineBrandFile();
   },
   async loadOnlineBrand(){
     if(this.onlineBrandBusy)return;
     const seq=++this.onlineBrandSeq;
     this.onlineBrandBusy=true;this.onlineBrandError='';
     try{
       const data=await request(branding);
       if(seq===this.onlineBrandSeq)this.applyOnlineBrand(data);
     }catch(err){
       if(seq===this.onlineBrandSeq&&!await this.expireSession(err))this.onlineBrandError=err.message;
     }finally{if(seq===this.onlineBrandSeq)this.onlineBrandBusy=false;}
   },
   pickOnlineBrandLogo(event){
     const file=event.target.files?.[0];
     if(!file)return;
     if(!brandMimes.includes(file.type)||file.size>1048576){
       event.target.value='';
       this.notify('error','Use a PNG, JPG or WebP logo, up to 1 MB.','Check the logo');
       return;
     }
     if(this.onlineBrandPreview)URL.revokeObjectURL(this.onlineBrandPreview);
     this.onlineBrandFile=file;this.onlineBrandPreview=URL.createObjectURL(file);this.onlineBrandRemove=false;
   },
   removeOnlineBrandLogo(){
     this.clearOnlineBrandFile();this.onlineBrandRemove=Boolean(this.onlineBrand?.logo_key);
   },
   async saveOnlineBrand(){
     if(!this.onlineBrandDirty||this.onlineBrandBusy||this.onlineBrandError)return;
     const seq=this.onlineBrandSeq;
     this.onlineBrandBusy=true;
     const body=new FormData();
     body.append('_method','PUT');
     body.append('name',this.onlineBrandName.trim());
     body.append('revision',String(this.onlineBrand.revision));
     if(this.onlineBrandFile)body.append('logo',this.onlineBrandFile);
     if(this.onlineBrandRemove)body.append('remove_logo','1');
     try{
       const data=await request(branding,{method:'POST',csrf:this.csrf,body});
       if(seq!==this.onlineBrandSeq)return;
       this.applyOnlineBrand(data);
       this.notify('success','The storefront will show the updated branding on its next load.','Storefront branding saved');
     }catch(err){
       if(seq!==this.onlineBrandSeq||await this.expireSession(err))return;
       if(err.status===409)this.onlineBrandError=err.message;
       this.notify('error',err.message,'Could not save storefront branding');
     }finally{if(seq===this.onlineBrandSeq)this.onlineBrandBusy=false;}
   },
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
