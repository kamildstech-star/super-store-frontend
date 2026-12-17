import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeliverySettingsMixin } from '../src/delivery-settings.mjs';

test('storefront branding is loaded and saved independently of delivery fees and receipt settings', async () => {
  const requests=[];
  const mixin=createDeliverySettingsMixin(async (path,options)=>{
    requests.push({path,options});
    return options?{name:'New Store',logo_key:null,revision:2}:{name:'Super Store',logo_key:'a'.repeat(64),revision:1};
  });
  const vm={...mixin.data(),...mixin.methods,$nextTick:()=>{},notify:()=>{},csrf:'test-token'};
  Object.defineProperties(vm,Object.fromEntries(Object.entries(mixin.computed).map(([key,fn])=>[key,{get:()=>fn.call(vm)}])));
  await vm.loadOnlineBrand();
  assert.match(vm.onlineBrandImage,/\/settings\/storefront-branding\/logo\//);
  vm.removeOnlineBrandLogo();
  vm.onlineBrandName=' New Store ';
  await vm.saveOnlineBrand();
  assert.equal(requests.length,2);
  assert.equal(requests[0].path,'/api/pos/settings/storefront-branding');
  assert.equal(requests[1].options.method,'POST');
  assert.deepEqual(Object.fromEntries(requests[1].options.body),{_method:'PUT',name:'New Store',revision:'1',remove_logo:'1'});
  assert.equal(vm.onlineBrandImage,null);
  assert.equal(vm.onlineBrandName,'New Store');
  assert.equal(vm.onlineBrandDirty,false);
});
