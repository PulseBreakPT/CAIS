// Medir numa fotografia: quatro cantos de um objeto conhecido, na mesma face, dão a escala e a perspetiva.
export type Pt = [number, number];
export const REFERENCES: {id: string; name: string; w: number; h: number}[] = [
  {id:'a4',name:'Folha A4',w:21,h:29.7}, {id:'a4l',name:'Folha A4 deitada',w:29.7,h:21}, {id:'a3',name:'Folha A3',w:29.7,h:42}, {id:'card',name:'Cartão bancário',w:8.56,h:5.4}
];
// Resolve a transformação que leva os quatro cantos da imagem para centímetros.
export function homography(corners: Pt[], w: number, h: number): number[] | null {
  const target: Pt[] = [[0,0],[w,0],[w,h],[0,h]], m: number[][] = [];
  corners.forEach(([x,y],i) => { const [u,v] = target[i]; m.push([x,y,1,0,0,0,-u * x,-u * y,u],[0,0,0,x,y,1,-v * x,-v * y,v]); });
  for (let c = 0; c < 8; c++) {
    const pivot = m.slice(c).reduce((best,row,i) => Math.abs(row[c]) > Math.abs(m[best][c]) ? i + c : best,c);
    if (Math.abs(m[pivot][c]) < 1e-9) return null;
    [m[c],m[pivot]] = [m[pivot],m[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const k = m[r][c] / m[c][c]; for (let j = c; j < 9; j++) m[r][j] -= k * m[c][j]; }
  }
  return m.map((row,i) => row[8] / row[i]);
}
export function project(H: number[], [x,y]: Pt): Pt {
  const d = H[6] * x + H[7] * y + 1;
  return [(H[0] * x + H[1] * y + H[2]) / d,(H[3] * x + H[4] * y + H[5]) / d];
}
export function length(H: number[], a: Pt, b: Pt) {
  const [p,q] = [project(H,a),project(H,b)];
  return Math.hypot(p[0] - q[0],p[1] - q[1]);
}
