import test from 'node:test';
import assert from 'node:assert/strict';
import { assertFeaturedSlideImage, createFeaturedSlidesMixin, featuredSlideBody, featuredSlideImageUrl, featuredSlideRows } from '../src/featured-slides.mjs';

const key='a'.repeat(64), row={id:1,name:'Coffee',image_key:key,position:20,active:true}, second={...row,id:2,name:'Tea',position:10,active:false};
const jpeg=()=>new File([new Uint8Array([1])],'coffee.jpg',{type:'image/jpeg'});
test('expects a bounded, distinct list and sorts it without mutating the response',()=>{
 const data={slides:[row,second]};
 assert.deepEqual(featuredSlideRows(data),[second,row]);
 assert.equal(data.slides[0],row);
 assert.throws(()=>featuredSlideRows({slides:[row,row]}),/invalid/);
 assert.throws(()=>featuredSlideRows({slides:[{...row,active:1}]}),/invalid/);
 assert.throws(()=>featuredSlideRows(null),/invalid/);
});
test('previews only a valid slide ID and hash at the POS API',()=>{
 assert.equal(featuredSlideImageUrl('',second),'/api/pos/settings/featured-slides/2/image/'+key);
 assert.equal(featuredSlideImageUrl('https://pos.example',row),'https://pos.example/api/pos/settings/featured-slides/1/image/'+key);
 assert.equal(featuredSlideImageUrl('',{...row,id:'1?x=1'}),null);
 assert.equal(featuredSlideImageUrl('',{...row,image_key:'../not-a-key'}),null);
});
test('uploads multipart with an explicit active flag; updates can keep the saved image',()=>{
 const body=featuredSlideBody({name:' Coffee ',position:'40',active:false},jpeg());
 assert.equal(body.get('name'),'Coffee');assert.equal(body.get('position'),'40');assert.equal(body.get('active'),'0');
 assert.equal(body.get('image').name,'coffee.jpg');
 const edit=featuredSlideBody({id:1,name:'Coffee',position:1,active:true});
 assert.equal(edit.get('active'),'1');assert.equal(edit.has('image'),false);
 assert.throws(()=>featuredSlideBody({name:'Coffee',position:1,active:true}),/PNG/);
 assert.throws(()=>featuredSlideBody({id:1,name:'Coffee',position:'1e1',active:true}),/display order/);
 assert.throws(()=>assertFeaturedSlideImage({type:'image/png',size:2*1024*1024+1}),/2 MB/);
 assert.throws(()=>assertFeaturedSlideImage({type:'image/svg+xml',size:99}),/PNG/);
});
function model(request){
 const {data,methods}=createFeaturedSlidesMixin(request,'');
 return {...data(),...methods,notify(){},focusFeaturedSlide(){},async expireSession(){return false;},csrf:'qa-csrf'};
}
test('a loaded settings panel creates, edits and removes via the expected protected requests',async()=>{
 const calls=[];
 const vm=model(async (path,options)=>{
   calls.push({path,options});
   return calls.length===4?{slides:[]}:{slides:calls.length===3?[second]:[row]};
 });
 await vm.loadFeaturedSlides();
 vm.featuredSlideForm={name:'Coffee',position:20,active:true};vm.featuredSlideFile=jpeg();
 await vm.saveFeaturedSlide();
 assert.equal(calls[1].path,'/api/pos/settings/featured-slides');
 assert.equal(calls[1].options.method,'POST');assert.equal(calls[1].options.csrf,'qa-csrf');
 assert.ok(calls[1].options.body instanceof FormData);
 vm.featuredSlideForm={...row,active:false};await vm.saveFeaturedSlide();
 assert.equal(calls[2].path,'/api/pos/settings/featured-slides/1');
 assert.equal(calls[2].options.body.get('active'),'0');assert.equal(calls[2].options.body.has('image'),false);
 vm.askDeleteFeaturedSlide(second);
 assert.equal(calls.length,3);
 await vm.deleteFeaturedSlide();
 assert.equal(calls[3].path,'/api/pos/settings/featured-slides/2');
 assert.equal(calls[3].options.method,'DELETE');
 assert.deepEqual(vm.featuredSlides,[]);
});
test('on an uncertain write, retains the saved list and prevents a blind duplicate retry',async()=>{
 let calls=0;
 const vm=model(async (_path,options)=>{
   calls++;
   if(options?.method==='POST')throw new Error('No response.');
   return {slides:[row]};
 });
 await vm.loadFeaturedSlides();
 vm.featuredSlideForm={...row,name:'Edited'};
 await vm.saveFeaturedSlide();
 assert.deepEqual(vm.featuredSlides,[row]);assert.equal(vm.featuredSlideForm.name,'Edited');
 assert.match(vm.featuredSlideError,/Reload/);
 await vm.saveFeaturedSlide();assert.equal(calls,2);
 await vm.loadFeaturedSlides();assert.equal(vm.featuredSlideForm,null);assert.equal(vm.featuredSlideReloadNeeded,false);
});
