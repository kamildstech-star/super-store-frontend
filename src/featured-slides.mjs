const root='/api/pos/settings/featured-slides';
const imageMime=new Set(['image/png','image/jpeg','image/webp']);
const validId=id=>Number.isSafeInteger(id)&&id>0;
const validKey=key=>typeof key==='string'&&/^[a-f0-9]{64}$/.test(key);
const validPosition=number=>Number.isInteger(number)&&number>=1&&number<=1000;
const maxImageBytes=2*1024*1024;
export const maxFeaturedSlides=12;

export function featuredSlideRows(data){
 const rows=data?.slides;
 if(!Array.isArray(rows)||rows.length>maxFeaturedSlides||new Set(rows.map(x=>x?.id)).size!==rows.length||
    rows.some(r=>!validId(r?.id)||typeof r.name!=='string'||!r.name.trim()||Array.from(r.name).length>100||
       !validKey(r.image_key)||!validPosition(r.position)||typeof r.active!=='boolean')){
   throw new Error('The POS backend returned an invalid featured slider list.');
 }
 return rows.map(({id,name,image_key,position,active})=>({id,name,image_key,position,active}))
   .sort((a,b)=>a.position-b.position||a.id-b.id);
}

export function featuredSlideImageUrl(base,slide){
 return validId(slide?.id)&&validKey(slide.image_key)?base+root+'/'+slide.id+'/image/'+slide.image_key:null;
}

export function assertFeaturedSlideImage(file){
 if(!file||!imageMime.has(file.type))throw new Error('Choose a PNG, JPEG or WebP image.');
 if(!file.size||file.size>maxImageBytes)throw new Error('Choose an image no larger than 2 MB.');
}

export function featuredSlideBody(form,file){
 const name=typeof form?.name==='string'?form.name.trim():'';
 const rawPosition=String(form?.position??'');
 const position=Number(rawPosition);
 if(!name||Array.from(name).length>100)throw new Error('Enter a product name of 1 to 100 characters.');
 if(!/^\d+$/.test(rawPosition)||!validPosition(position))throw new Error('Enter a display order from 1 to 1000.');
 if(form.id!=null&&!validId(form.id))throw new Error('Select a saved slide to edit.');
 if(typeof form.active!=='boolean')throw new Error('Choose whether to show this slide.');
 if(file||form.id==null)assertFeaturedSlideImage(file);
 const body=new FormData();
 body.set('name',name);body.set('position',String(position));body.set('active',form.active?'1':'0');
 if(file)body.set('image',file);
 return body;
}

export function createFeaturedSlidesMixin(request,base){
 return {
  data:()=>({featuredSlides:null,featuredSlideForm:null,featuredSlideFile:null,featuredSlidePreview:'',
    featuredSlideDelete:null,featuredSlideBusy:false,featuredSlideSaving:false,featuredSlideLoadError:'',
    featuredSlideError:'',featuredSlideImageError:'',featuredSlideReloadNeeded:false,featuredSlideSeq:0}),
  watch:{page(next,prior){if(prior==='settings'&&next!=='settings')this.resetFeaturedSlides();}},
  methods:{
   featuredImageUrl(slide){return featuredSlideImageUrl(base,slide);},
   revokeFeaturedSlidePreview(){
     if(this.featuredSlidePreview)URL.revokeObjectURL(this.featuredSlidePreview);
     this.featuredSlidePreview='';this.featuredSlideFile=null;
   },
   clearFeaturedSlideDraft(){
     this.revokeFeaturedSlidePreview();
     this.featuredSlideForm=null;this.featuredSlideDelete=null;this.featuredSlideError='';this.featuredSlideImageError='';
   },
   resetFeaturedSlides(){
     ++this.featuredSlideSeq;
     this.clearFeaturedSlideDraft();
     this.featuredSlides=null;this.featuredSlideBusy=false;this.featuredSlideSaving=false;
     this.featuredSlideLoadError='';this.featuredSlideReloadNeeded=false;
   },
   focusFeaturedSlide(id){this.$nextTick(()=>document.getElementById(id)?.focus());},
   async loadFeaturedSlides(){
     if(this.featuredSlideBusy||this.featuredSlideSaving)return;
     const seq=++this.featuredSlideSeq;
     this.featuredSlideBusy=true;this.featuredSlideLoadError='';
     try{
       const data=await request(root);
       if(seq!==this.featuredSlideSeq)return;
       this.featuredSlides=featuredSlideRows(data);
       if(this.featuredSlideReloadNeeded){this.clearFeaturedSlideDraft();this.featuredSlideReloadNeeded=false;}
     }catch(err){
       if(seq!==this.featuredSlideSeq||await this.expireSession(err))return;
       this.featuredSlideLoadError=err.status===404?'Featured Product Slider needs the matching Laravel update.':err.message;
     }finally{if(seq===this.featuredSlideSeq)this.featuredSlideBusy=false;}
   },
   startFeaturedSlide(slide){
     if(!this.featuredSlides||this.featuredSlideBusy||this.featuredSlideSaving||this.featuredSlideReloadNeeded)return;
     if(!slide&&this.featuredSlides.length>=maxFeaturedSlides)return;
     this.clearFeaturedSlideDraft();
     const currentInput=document.getElementById('featured-slide-file');
     if(currentInput)currentInput.value='';
     const last=this.featuredSlides.at(-1)?.position??0;
     this.featuredSlideForm=slide?{...slide}:{name:'',position:Math.min(last+10,1000),active:true};
     this.focusFeaturedSlide('featured-slide-name');
   },
   cancelFeaturedSlide(){
     if(this.featuredSlideSaving)return;
     const id=this.featuredSlideForm?.id;
     this.clearFeaturedSlideDraft();
     this.focusFeaturedSlide(id?'featured-slide-edit-'+id:'featured-slide-add');
   },
   chooseFeaturedSlideFile(event){
     const input=event.target,file=input.files?.[0];
     this.revokeFeaturedSlidePreview();
     this.featuredSlideImageError='';
     if(!file)return;
     try{
       assertFeaturedSlideImage(file);
       this.featuredSlidePreview=URL.createObjectURL(file);
       this.featuredSlideFile=file;
     }catch(err){input.value='';this.featuredSlideImageError=err.message;}
   },
   clearFeaturedSlideFile(){
     this.revokeFeaturedSlidePreview();this.featuredSlideImageError='';
     const input=document.getElementById('featured-slide-file');
     if(input){input.value='';input.focus();}
   },
   async saveFeaturedSlide(){
     if(!this.featuredSlideForm||this.featuredSlideImageError)return;
     let body;
     try{body=featuredSlideBody(this.featuredSlideForm,this.featuredSlideFile);}
     catch(err){this.featuredSlideError=err.message;return;}
     const id=this.featuredSlideForm.id;
     return this.writeFeaturedSlide(id,'POST',body,id?'Slide updated.':'Slide added.',id?'featured-slide-edit-'+id:'featured-slide-add');
   },
   askDeleteFeaturedSlide(slide){
     if(this.featuredSlideBusy||this.featuredSlideSaving||this.featuredSlideReloadNeeded)return;
     this.clearFeaturedSlideDraft();
     this.featuredSlideDelete=slide;
     this.focusFeaturedSlide('featured-slide-keep');
   },
   cancelDeleteFeaturedSlide(){
     if(this.featuredSlideSaving||!this.featuredSlideDelete)return;
     const id=this.featuredSlideDelete.id;
     this.clearFeaturedSlideDraft();this.focusFeaturedSlide('featured-slide-delete-'+id);
   },
   async deleteFeaturedSlide(){
     if(!validId(this.featuredSlideDelete?.id))return;
     return this.writeFeaturedSlide(this.featuredSlideDelete.id,'DELETE',undefined,'Slide removed.','featured-slide-add');
   },
   async writeFeaturedSlide(id,method,body,success,focus){
     if(!this.featuredSlides||this.featuredSlideBusy||this.featuredSlideSaving||this.featuredSlideReloadNeeded)return;
     const seq=++this.featuredSlideSeq;
     this.featuredSlideSaving=true;this.featuredSlideError='';
     try{
       const data=await request(root+(id?'/'+id:''),{method,body,csrf:this.csrf});
       if(seq!==this.featuredSlideSeq)return;
       this.featuredSlides=featuredSlideRows(data);
       this.clearFeaturedSlideDraft();
       this.notify('success',success,'Featured product slider');
       this.focusFeaturedSlide(this.featuredSlides.length===maxFeaturedSlides&&focus==='featured-slide-add'?'featured-slides-reload':focus);
     }catch(err){
       if(seq!==this.featuredSlideSeq||await this.expireSession(err))return;
       this.featuredSlideReloadNeeded=!err.status||err.status>=500||err.status===404||err.status===409;
       this.featuredSlideError=this.featuredSlideReloadNeeded?err.message+' Reload the saved list before trying again.':err.message;
       this.notify('error',this.featuredSlideError,'Featured product slider');
     }finally{if(seq===this.featuredSlideSeq)this.featuredSlideSaving=false;}
   },
  },
  beforeUnmount(){this.resetFeaturedSlides();},
 };
}
