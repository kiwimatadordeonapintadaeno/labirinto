import assert from 'node:assert';
globalThis.localStorage={_:{},getItem(k){return this._[k]||null},setItem(k,v){this._[k]=v}};
const {getCustom,saveCustom,CUSTOM_COLORS,ACCESSORIES,applyAccessory}=await import('../src/custom.js');
assert.equal(getCustom().accessory,'');
saveCustom({nick:'Mateus',color:CUSTOM_COLORS[2],accessory:'coroa'});
assert.deepEqual(getCustom(),{nick:'Mateus',color:CUSTOM_COLORS[2],accessory:'coroa'});
saveCustom({color:123,accessory:'x'}); assert.equal(getCustom().color,CUSTOM_COLORS[0]);
for(const a of ACCESSORIES){ const head={children:[],add(o){this.children.push(o)}};
  applyAccessory({head},a.id,CUSTOM_COLORS[0]); assert.equal(head.children.length,a.id?1:0,a.id); }
console.log('custom ok');
