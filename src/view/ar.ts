// O volume em tamanho real, pela câmara. No Android usa WebXR; no iPhone, a vista de objetos do sistema.
import * as THREE from 'three';

export interface Real { name: string; color: string; l: number; w: number; h: number }
interface Hit { getPose(space: unknown): {transform: {matrix: Float32Array}} | undefined }
interface Session extends EventTarget { requestReferenceSpace(t: string): Promise<unknown>; requestHitTestSource?(o: object): Promise<unknown>; end(): Promise<void> }
interface Xr { isSessionSupported(mode: string): Promise<boolean>; requestSession(mode: string, options: object): Promise<Session> }
const xr = () => (navigator as unknown as {xr?: Xr}).xr;
export type Way = 'xr' | 'quicklook' | null;
export async function arWay(): Promise<Way> {
  try { if (await xr()?.isSessionSupported('immersive-ar')) return 'xr'; } catch { /* segue para a outra hipótese */ }
  return document.createElement('a').relList.supports('ar') ? 'quicklook' : null;
}
function model({l,w,h,color}: Real) {
  const box = new THREE.Mesh(new THREE.BoxGeometry(l / 100,h / 100,w / 100),new THREE.MeshStandardMaterial({color,roughness:.8,transparent:true,opacity:.82})), group = new THREE.Group();
  box.position.y = h / 200; group.add(box);
  return {group,box};
}
export async function openAr(real: Real, way: Exclude<Way,null>, done: () => void) {
  if (way === 'quicklook') {
    const {USDZExporter} = await import('three/examples/jsm/exporters/USDZExporter.js'), {group,box} = model(real), scene = new THREE.Scene();
    box.material.transparent = false; box.material.opacity = 1; scene.add(group);
    const bytes = await new USDZExporter().parseAsync(scene), url = URL.createObjectURL(new Blob([bytes as BlobPart],{type:'model/vnd.usdz+zip'})), a = document.createElement('a');
    a.rel = 'ar'; a.href = url; a.download = 'volume.usdz'; a.append(document.createElement('img')); a.click();
    setTimeout(() => URL.revokeObjectURL(url),60000); done(); return;
  }
  const overlay = document.createElement('div');
  overlay.className = 'ar-over';
  overlay.innerHTML = '<p></p><div><button type="button" class="btn" data-ar="turn">Rodar</button><button type="button" class="btn primary" data-ar="end">Fechar</button></div>';
  const text = overlay.querySelector('p')!, say = (t: string) => { text.textContent = t; };
  say('Aponte para o chão e mova o telemóvel devagar.'); document.body.append(overlay);
  let session: Session;
  try { session = await xr()!.requestSession('immersive-ar',{requiredFeatures:['hit-test'],optionalFeatures:['dom-overlay'],domOverlay:{root:overlay}}); } catch (e) { overlay.remove(); done(); throw new Error('O telemóvel não abriu a câmara em realidade aumentada.',{cause:e}); }
  const renderer = new THREE.WebGLRenderer({antialias:true,alpha:true}), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), {group} = model(real);
  renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth,innerHeight); renderer.xr.enabled = true;
  scene.add(new THREE.HemisphereLight('#fff','#777',2.4),group); group.visible = false;
  const reticle = new THREE.Mesh(new THREE.RingGeometry(.09,.12,36).rotateX(-Math.PI / 2),new THREE.MeshBasicMaterial({color:'#ffda08'}));
  reticle.matrixAutoUpdate = false; reticle.visible = false; scene.add(reticle);
  renderer.xr.setReferenceSpaceType('local'); await renderer.xr.setSession(session as never);
  const viewer = await session.requestReferenceSpace('viewer'), source = await session.requestHitTestSource?.({space:viewer});
  const controller = renderer.xr.getController(0);
  controller.addEventListener('select',() => { if (!reticle.visible) return; group.position.setFromMatrixPosition(reticle.matrix); group.visible = true; say(`${real.name}, em tamanho real. Toque noutro sítio para o mudar.`); });
  scene.add(controller);
  overlay.addEventListener('beforexrselect',e => e.preventDefault());
  overlay.addEventListener('click',e => { const what = (e.target as HTMLElement).dataset.ar; if (what === 'turn') group.rotation.y += Math.PI / 12; if (what === 'end') session.end().catch(() => {}); });
  session.addEventListener('end',() => { renderer.setAnimationLoop(null); renderer.dispose(); overlay.remove(); done(); });
  renderer.setAnimationLoop((_,frame) => {
    const hit = source ? (frame as unknown as {getHitTestResults(s: unknown): Hit[]}).getHitTestResults(source)[0] : undefined, pose = hit && hit.getPose(renderer.xr.getReferenceSpace());
    reticle.visible = Boolean(pose);
    if (pose) { reticle.matrix.fromArray(pose.transform.matrix); if (!group.visible) say('Toque no ecrã para pousar o volume.'); }
    renderer.render(scene,camera);
  });
}
