// Stub mínimo do three.js para testes em Node (só geração de mapa/lógica,
// sem renderizar). Qualquer classe vira um objeto genérico encadeável.
class Stub {
  constructor(...args) {
    this.args = args;
    this.children = [];
    const vec = () => { const v = { x: 0, y: 0, z: 0 }; for (const m of ['set','copy','add','sub','multiplyScalar','normalize','lerp','setLength']) v[m] = () => v; v.length = () => 1; v.distanceTo = () => 0; return v; };
    this.position = vec();
    this.repeat = vec(); this.offset = vec(); // Texture.repeat/offset (casulo v2.3.17)
    this.rotation = vec(); this.rotation.order = 'XYZ';
    const sc = function () { return sc; }; sc.x = 1; sc.y = 1; sc.z = 1; sc.set = () => sc; sc.setScalar = () => sc; sc.multiply = () => sc; this.scale = sc;
    this.userData = {};
    this.matrix = { clone: () => ({ elements: new Array(16).fill(0) }), elements: new Array(16).fill(0), copy() {}, makeRotationY() { return this; } };
    this.quaternion = new Proxy({ x: 0, y: 0, z: 0, w: 1 }, { get: (q, p) => p in q ? q[p] : () => q });
    const col = new Proxy({ r: 1, g: 1, b: 1 }, { get: (c, p) => p in c ? c[p] : p === 'getHex' ? () => 0xffffff : () => col }); // encadeável (copy().multiplyScalar())
    this.color = col;
    this.groundColor = this.color;
    this.target = { position: this.position };
    this.shadow = { mapSize: { set() {} }, camera: {} };
    this.instanceMatrix = { needsUpdate: false };
    this.instanceColor = null;
    this.count = 0;
    this.attributes = new Proxy({}, { get: (a, p) => a[p] ?? (a[p] = { needsUpdate: false, array: new Float32Array(3), count: 0, setUsage() { return this; } }) });
    this.setAttribute = (name, attr) => { this.attributes[name] = attr; return this; };
    this.setDrawRange = () => {};
    this.material = { map: null, opacity: 1, transparent: false, userData: {}, color: { set() {}, copy() {} }, dispose() {}, clone() { return { ...this, userData: { ...this.userData } }; } };
    this.geometry = { attributes: new Proxy({}, { get: (a, p) => a[p] ?? (a[p] = { needsUpdate: false, array: new Float32Array(3), count: 0 }) }), setAttribute() {}, computeVertexNormals() {}, scale() {}, rotateX() {}, rotateY() {}, rotateZ() {}, translate() {}, dispose() {}, clone() { return this; } };
    const self = new Proxy(this, {
      get(t, p) {
        if (p in t) return t[p];
        if (typeof p === 'symbol') return undefined;
        return (...a) => self;
      },
      set(t, p, v) { t[p] = v; return true; },
    });
    return self;
  }
  add(...o) { this.children.push(...o); return this; }
  traverse(fn) { fn(this); for (const c of this.children) c?.traverse?.(fn); }
  set() { return this; }
  clone() { return new Stub(); }
}

const cache = new Map();
const three = new Proxy({}, {
  get(_, p) {
    if (typeof p === 'symbol') return undefined;
    if (!cache.has(p)) {
      // constantes (DoubleSide etc.) e classes compartilham o mesmo stub:
      // instanciar funciona, usar como valor também.
      const cls = class extends Stub {};
      cls.isStub = true;
      cache.set(p, cls);
    }
    return cache.get(p);
  },
});
export default three;

// Nomes usados pelo jogo (import * as THREE): todos apontam para o stub.
const NAMES = ['ACESFilmicToneMapping','AdditiveBlending','BackSide','BoxGeometry','BufferAttribute','BufferGeometry','CanvasTexture','CircleGeometry','Color','ConeGeometry','CylinderGeometry','DataTexture','DepthTexture','DirectionalLight','DodecahedronGeometry','DoubleSide','FogExp2','Group','HalfFloatType','HemisphereLight','IcosahedronGeometry','InstancedMesh','LinearFilter','Matrix3','Matrix4','Mesh','MeshBasicMaterial','MeshLambertMaterial','MeshPhongMaterial','MeshPhysicalMaterial','MeshStandardMaterial','MeshToonMaterial','NearestFilter','NoToneMapping','Object3D','OctahedronGeometry','OrthographicCamera','PerspectiveCamera','PlaneGeometry','PointLight','Points','PointsMaterial','Quaternion','RedFormat','RepeatWrapping','RingGeometry','SRGBColorSpace','Scene','ShaderMaterial','SphereGeometry','SpotLight','Sprite','SpriteMaterial','TetrahedronGeometry','TorusGeometry','Vector2','Vector3','WebGLRenderTarget','WebGLRenderer'];
const named = {};
for (const n of NAMES) named[n] = class extends Stub {};
export const {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry,
  CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DataTexture, DepthTexture,
  DirectionalLight, DodecahedronGeometry, DoubleSide, FogExp2, Group, HalfFloatType, HemisphereLight,
  IcosahedronGeometry, InstancedMesh, LinearFilter, Matrix3, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshPhongMaterial, MeshPhysicalMaterial, MeshStandardMaterial, MeshToonMaterial, NearestFilter,
  NoToneMapping, Object3D, OctahedronGeometry, OrthographicCamera, PerspectiveCamera, PlaneGeometry,
  PointLight, Points, PointsMaterial, Quaternion, RedFormat, RepeatWrapping, RingGeometry, SRGBColorSpace,
  Scene, ShaderMaterial, SphereGeometry, SpotLight, Sprite, SpriteMaterial, TetrahedronGeometry, TorusGeometry, Vector2, Vector3,
  WebGLRenderTarget, WebGLRenderer,
} = named;
