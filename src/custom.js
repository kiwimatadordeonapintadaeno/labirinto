// Personalização da formiga (online #14, parte do Muse): cor + acessório,
// só visual, salvo no aparelho. Lobby consome getCustom() -> {nick,color,accessory}.
import * as THREE from 'three';
export const CUSTOM_COLORS = [0xe8b04a,0x6fc3df,0xd46a8c,0x9bd46a,0xb48cff,0xff8a3d,0x4fe0b0,0xf0e070,0xff4a4a,0xffffff];
export const ACCESSORIES = [
  { id:'', name:'Nenhum' }, { id:'folha', name:'Folha' }, { id:'flor', name:'Flor' },
  { id:'coroa', name:'Coroa' }, { id:'chapeu', name:'Chapéu' }, { id:'lacinho', name:'Lacinho' },
];
const KEY='formigueiro.custom.v1';
export function getCustom(){
  try{ const c=JSON.parse(localStorage.getItem(KEY)||'{}');
    return { nick:String(c.nick||'').slice(0,16),
      color:CUSTOM_COLORS.includes(c.color)?c.color:CUSTOM_COLORS[0],
      accessory:ACCESSORIES.some(a=>a.id===c.accessory)?c.accessory:'' };
  }catch{ return {nick:'',color:CUSTOM_COLORS[0],accessory:''}; }
}
export function saveCustom(p){ const c={...getCustom(),...p};
  try{localStorage.setItem(KEY,JSON.stringify(c));}catch{} return c; }
const M=(c,e=0)=>new THREE.MeshStandardMaterial({color:c,roughness:.6,emissive:c,emissiveIntensity:e});
function mesh(geo,mat,x,y,z,rx=0,rz=0){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,0,rz);return m;}
// Anexa o acessório na cabeça do modelo da formiga (makeAnt expõe head via finish? usa root/body)
export function applyAccessory(model, accessory, color){
  if(!model||!accessory) return;
  const head=model.head||model.body||model.root; if(!head) return;
  const g=new THREE.Group(); g.name='accessory';
  const acc=M(color,.25);
  if(accessory==='folha'){ const l=mesh(new THREE.SphereGeometry(.16,8,6),M(0x3fae4a),0,.16,0,0,.5); l.scale.set(1,.18,1.6); g.add(l); }
  else if(accessory==='flor'){ for(let i=0;i<5;i++){const a=i/5*Math.PI*2; g.add(mesh(new THREE.SphereGeometry(.055,6,5),acc,Math.cos(a)*.08,.15,Math.sin(a)*.08));} g.add(mesh(new THREE.SphereGeometry(.05,6,5),M(0xffe070,.4),0,.17,0)); }
  else if(accessory==='coroa'){ g.add(mesh(new THREE.CylinderGeometry(.11,.13,.09,8,1,true),M(0xffd24a,.35),0,.16,0));
    for(let i=0;i<4;i++){const a=i/4*Math.PI*2; g.add(mesh(new THREE.ConeGeometry(.035,.09,4),M(0xffd24a,.35),Math.cos(a)*.11,.24,Math.sin(a)*.11));} }
  else if(accessory==='chapeu'){ g.add(mesh(new THREE.CylinderGeometry(.19,.19,.02,12),acc,0,.13,0)); g.add(mesh(new THREE.ConeGeometry(.12,.2,10),acc,0,.24,0)); }
  else if(accessory==='lacinho'){ for(const s of[-1,1]){const l=mesh(new THREE.ConeGeometry(.07,.16,6),acc,s*.1,.18,0,0,s*1.2); g.add(l);} g.add(mesh(new THREE.SphereGeometry(.045,6,5),acc,0,.18,0)); }
  head.add(g);
}
