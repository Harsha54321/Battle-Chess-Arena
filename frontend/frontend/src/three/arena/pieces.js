// Procedural armour-warrior chess pieces (placeholder art until real models are dropped into the manifest).
// Every piece is baked into a few merged geometries (one per material bucket); white and black differ only in colour.
import { GeoBuilder } from "./builder.js";

export const PIECE_NAMES = { p: "pawn", r: "rook", n: "knight", b: "bishop", q: "queen", k: "king" };
// Approximate heights (world units, square = 1) used by cameras and by drop-in models.
export const PIECE_HEIGHT = { p: 1.9, r: 2.3, n: 2.3, b: 2.7, q: 3.0, k: 3.3 };

const PAL={
 w:{armor:[.50,.53,.60],under:[.22,.24,.30],trim:[.80,.56,.14],cloth:[.07,.16,.50],eye:[.55,.85,1],glow:[.4,.7,1]},
 b:{armor:[.10,.10,.13],under:[.04,.04,.05],trim:[.62,.46,.14],cloth:[.30,.03,.05],eye:[1,.3,.1],glow:[1,.3,.1],horns:true}
};
const STEEL={spec:.55,tex:4},GOLD={spec:.7,tex:4};
function basePlate(b,P){
 b.push().S(.50,.09,.50).cyl([.40,.39,.37],{tex:1,spec:.15},.92,1).pop();
 b.push().T(0,.09,0).S(.40,.03,.40).torus(1,.6,P.trim,{spec:.9,tex:4}).pop();
}
function glowSph(b,pos,r,col,k=1){b.push().T(...pos).S(r).sph(col,{pass:'glow',tex:8,em:1,a:k}).pop()}
function body(b,P,o={}){
 const wm=o.wm||1,legs=o.legs!==false,skirt=o.skirt;
 const A=P.armor,U=P.under,T=P.trim,C=P.cloth;
 if(legs&&!skirt){for(const sx of[-1,1]){
   b.limb([sx*.11,.84,0],[sx*.12,.47,.02],.095*wm,.075,U,STEEL);
   b.limb([sx*.12,.47,.02],[sx*.12,.12,0],.08,.064*wm,A,STEEL);
   b.push().T(sx*.12,.47,.05).S(.07*wm).sph(T,GOLD).pop();
   b.push().T(sx*.12,.06,.06).S(.075*wm,.06,.15).sph(A,STEEL).pop();
   b.push().T(sx*.12,.12,.0).S(.075).torus(1,.2,T,GOLD).pop();
  }
  // tassets
  b.push().T(0,.64,0).S(.25*wm,.3,.19*wm).cyl(A,STEEL,.78,1).pop();
  b.push().T(0,.62,0).S(.255*wm,.018,.195*wm).torus(1,1,T,GOLD).pop();
 }
 if(skirt){
  const pr=skirt;b.lathe(pr,A,{spec:.6,tex:4},36,true);
  b.push().T(0,.58,0).S(.2).torus(1,.1,T,GOLD).pop();
  const rAt=y=>{for(let k=0;k<pr.length-1;k++){if(y>=pr[k][1]&&y<=pr[k+1][1]){const t=(y-pr[k][1])/(pr[k+1][1]-pr[k][1]||1);return pr[k][0]+t*(pr[k+1][0]-pr[k][0])}}return pr[pr.length-1][0]};
  for(let i=0;i<18;i++){const a=i/18*Math.PI*2;const y0=.1,y1=.88;const r0=rAt(y0)+.01,r1=rAt(y1)+.01;
   b.limb([r0*Math.cos(a),y0,r0*Math.sin(a)],[r1*Math.cos(a),y1,r1*Math.sin(a)],.012,.008,i%2?T:C,{spec:.8,tex:4});}
  for(const yy of[.2,.42,.68]){b.push().T(0,yy,0).S(rAt(yy)+.015).torus(1,.02,T,GOLD).pop();}
  // front tabard
  b.push().T(0,.5,rAt(.5)*.98+.02).Rx(-.28).S(.2,.82,.015).box(C,{spec:.15}).pop();
  b.push().T(0,.5,rAt(.5)*.98+.032).Rx(-.28).S(.025,.82,.01).box(T,GOLD).pop();
 }
 if(P.horns){for(const sx of[-1,1]){b.push().T(sx*.285*wm,1.4,0).Rz(-sx*.5).S(.035,.2,.035).cone(T,GOLD).pop();b.push().T(sx*.1,1.62,0).Rz(-sx*.9).S(.03,.22,.03).cone(T,GOLD).pop();}}
 // belt
 b.push().T(0,.93,0).S(.205*wm,1,.158*wm).torus(1,.09,T,GOLD).pop();
 b.push().T(0,.93,.158*wm).S(.05,.05,.02).box(T,GOLD).pop();
 // torso
 b.push().T(0,.93,0).S(.2*wm,.47,.15*wm).cyl(A,STEEL,1.22,.84).pop();
 b.push().T(0,1.2,.045).S(.2*wm,.165,.13*wm).sph(A,STEEL).pop();
 b.push().T(0,1.12,.12*wm).S(.02,.28,.02).box(T,GOLD).pop();
 b.push().T(0,1.4,0).S(.105,.07,.105).cyl(A,STEEL,1.15,1).pop();
 // pauldrons
 for(const sx of[-1,1]){
  b.push().T(sx*.285*wm,1.34,0).S(.135*wm,.09,.125*wm).sph(A,STEEL).pop();
  b.push().T(sx*.285*wm,1.31,0).S(.13*wm,.02,.12*wm).torus(1,1,T,GOLD).pop();
 }
 // arms
 const ar=o.arms||{l:[[-.34,1.07,.06],[-.28,.86,.2]],r:[[.34,1.07,.06],[.28,.86,.2]]};
 for(const k of['l','r']){const sx=k==='l'?-1:1;const sh=[sx*.28*wm,1.3,0];const [el,ha]=ar[k];
  b.limb(sh,el,.058,.05,U,STEEL);b.limb(el,ha,.05,.044,A,STEEL);
  b.push().T(...el).S(.058).sph(T,GOLD).pop();
  b.push().T(...ha).S(.058).sph(A,STEEL).pop();}
 // head & helm
 b.push().T(0,1.53,0).S(.108,.122,.115).sph(A,STEEL).pop();
 b.push().T(0,1.525,.1).S(.082,.016,.04).box(P.eye,{em:2.2}).pop();
 glowSph(b,[0,1.525,.12],.09,P.glow,.55);
 const h=o.helm;
 if(h==='kettle'){b.push().T(0,1.575,0).lathe([[0,0],[.2,0],[.2,.02],[.125,.09],[.12,.16],[0,.2]],A,STEEL,28,false).pop();
   b.push().T(0,1.53,.105).S(.015,.1,.015).box(A,STEEL).pop();
   b.push().T(0,1.6,0).S(.125,.012,.125).torus(1,1,T,GOLD).pop();}
 if(h==='crenel'){b.push().T(0,1.56,0).S(.235,.2,.235).box(A,STEEL).pop();
   for(const sx of[-1,1])for(const sz of[-1,1]){b.push().T(sx*.085,1.69,sz*.085).S(.07,.075,.07).box(A,STEEL).pop()}
   b.push().T(0,1.67,0).S(.12,.025,.12).torus(1,1,T,GOLD).pop();
   b.push().T(0,1.527,.118).S(.2,.04,.02).box(U,{}).pop();b.push().T(0,1.527,.12).S(.15,.016,.02).box(P.eye,{em:2.2}).pop();}
 if(h==='mitre'){b.push().T(0,1.6,0).S(.145,.5,.1).cone(A,STEEL).pop();
   b.push().T(0,1.6,0).S(.15,.012,.108).torus(1,1,T,GOLD).pop();
   b.push().T(0,1.78,.102).S(.018,.2,.014).box(T,GOLD).pop();b.push().T(0,1.8,.104).S(.1,.018,.014).box(T,GOLD).pop();}
 if(h==='crownq'||h==='crownk'){const ks=h==='crownk';
   b.push().T(0,1.6,0).S(.13,.04,.13).torus(1,.4,T,GOLD).pop();
   const n=ks?8:10;for(let i=0;i<n;i++){const a=i/n*Math.PI*2;const hh=(ks?.17:.15)*(i%2?0.7:1);
    b.push().T(Math.cos(a)*.125,1.6,Math.sin(a)*.125).S(.028,hh,.028).cone(T,GOLD).pop();
    b.push().T(Math.cos(a)*.125,1.6+hh,Math.sin(a)*.125).S(.014).sph(ks?[.95,.15,.15]:[.5,.8,1],{em:1.2}).pop();}
   if(ks){b.push().T(0,1.74,0).S(.022,.15,.022).box(T,GOLD).pop();b.push().T(0,1.83,0).S(.1,.022,.022).box(T,GOLD).pop();b.push().T(0,1.82,.0).S(.035).sph([.95,.1,.1],{em:1.6}).pop();}
   else{b.push().T(0,1.6,-.12).Rx(-.5).S(.07,.35,.015).box(C,{}).pop();}
   b.push().T(0,1.51,.11).S(.075,.014,.02).box(P.eye,{em:2}).pop();}
 if(o.cape){const cw=(o.cw||.5)*wm;
  b.push().T(0,.76,-.2*wm).Rx(-.1).S(cw*.78,1.18,.03).box(C,{spec:.1}).pop();
  b.push().T(0,1.36,-.0).S(.22*wm,.04,.17*wm).torus(1,.6,T,GOLD).pop();
  b.push().T(0,.1,-.2*wm).S(cw*.8,.04,.04).box(T,GOLD).pop();}
}
function drawPiece(b,P,type){
 const A=P.armor,U=P.under,T=P.trim,C=P.cloth;
 const K={pawn:.86,rook:1.08,bishop:1.2,queen:1.32,king:1.46,knight:.8}[type];
 basePlate(b,P);b.push().T(0,.09,0);(()=>{
  b.push().S(K);
  if(type==='pawn'){
   body(b,P,{helm:'kettle',wm:1.05,arms:{l:[[-.34,1.07,.1],[-.3,1.0,.3]],r:[[.35,1.1,.08],[.3,1.0,.24]]}});
   // round shield
   b.push().T(-.33,1.02,.34).Rx(Math.PI/2).S(.27,.04,.27).cyl(A,STEEL).pop();
   b.push().T(-.33,1.02,.385).Rx(Math.PI/2).S(.27,.014,.27).torus(1,1,T,GOLD).pop();
   b.push().T(-.33,1.02,.4).S(.07).sph(T,GOLD).pop();
   // spear
   b.limb([.3,.35,.24],[.3,2.15,.2],.017,.017,[.45,.32,.2],{tex:3,spec:.2});
   b.push().T(.3,2.15,.2).S(.032,.25,.014).cone([.85,.88,.92],{spec:.95,tex:4}).pop();
   b.push().T(.3,2.05,.2).S(.045,.02,.045).torus(1,1,P.cloth,{}).pop();
   b.push().T(.3,2.0,.2).S(.05,.04,.05).cone(C,{}).pop();
  }
  if(type==='rook'){
   body(b,P,{helm:'crenel',wm:1.38,arms:{l:[[-.42,1.07,.1],[-.34,.95,.3]],r:[[.46,1.07,.06],[.4,.88,.26]]}});
   for(const sx of[-1,1]){b.push().T(sx*.36,1.43,0).S(.22,.09,.2).box(A,STEEL).pop();for(const k of[-1,0,1]){b.push().T(sx*.36+k*.075,1.5,0).S(.05,.07,.18).box(A,STEEL).pop()}}
   // tower shield
   b.push().T(-.36,.98,.36).S(.46,.95,.07).box(A,STEEL).pop();
   b.push().T(-.36,.98,.4).S(.5,.99,.02).box(T,GOLD).pop();
   b.push().T(-.36,.98,.425).S(.34,.82,.02).box(U,STEEL).pop();
   b.push().T(-.36,1.04,.44).S(.14).box(T,GOLD).pop();
   for(const k of[-1,0,1]){b.push().T(-.36+k*.17,1.5,.36).S(.1,.1,.07).box(A,STEEL).pop()}
   // war hammer
   b.limb([.4,.3,.26],[.4,1.5,.26],.022,.022,[.4,.28,.18],{tex:3});
   b.push().T(.4,1.58,.26).S(.28,.17,.17).box(A,STEEL).pop();b.push().T(.4,1.58,.26).S(.30,.05,.19).box(T,GOLD).pop();
  }
  if(type==='bishop'){
   const rob=[[.0,.03],[.33,.03],[.32,.2],[.27,.5],[.2,.8],[.15,.93]];
   body(b,P,{helm:'mitre',skirt:rob,cape:true,cw:.45,legs:false,arms:{l:[[-.36,1.12,.14],[-.32,1.3,.34]],r:[[.34,1.1,.1],[.3,1.0,.26]]}});
   b.limb([.3,.0,.26],[.3,2.05,.26],.02,.02,T,GOLD);
   b.push().T(.3,2.12,.26).S(.085).sph([.6,.85,1],{em:1.3}).pop();glowSph(b,[.3,2.12,.26],.28,P.glow,1);
   b.push().T(.3,2.05,.26).S(.1,.025,.1).torus(1,1,T,GOLD).pop();
   b.push().T(-.3,1.45,.36).S(.075).sph([.6,.85,1],{em:1.6}).pop();glowSph(b,[-.3,1.45,.36],.3,P.glow,1);
  }
  if(type==='queen'){
   const gown=[[.0,.03],[.36,.03],[.35,.18],[.29,.5],[.21,.78],[.16,.93]];
   body(b,P,{helm:'crownq',skirt:gown,cape:true,cw:.55,legs:false,wm:.82,arms:{l:[[-.3,1.12,.12],[-.24,1.3,.34]],r:[[.3,1.2,.12],[.26,1.5,.3]]}});
   b.limb([.26,1.35,.3],[.26,2.45,.3],.02,.016,[.86,.88,.92],{spec:.95,tex:4});
   b.push().T(.26,2.45,.3).S(.03,.14,.012).cone([.86,.88,.92],{spec:.95}).pop();
   b.push().T(.26,1.52,.3).S(.14,.03,.035).box(T,GOLD).pop();
   b.push().T(-.24,1.4,.38).S(.07).sph([.6,.85,1],{em:1.6}).pop();glowSph(b,[-.24,1.4,.38],.28,P.glow,1);
  }
  if(type==='king'){
   const gown=[[.0,.03],[.40,.03],[.38,.16],[.31,.5],[.23,.8],[.18,.93]];
   body(b,P,{helm:'crownk',skirt:gown,cape:true,cw:.68,wm:1.25,legs:false,arms:{l:[[-.36,1.12,.12],[-.04,1.0,.34]],r:[[.36,1.12,.12],[.04,1.0,.34]]}});
   // planted greatsword
   b.push().T(0,1.0,.36).S(.34,.045,.05).box(T,GOLD).pop();
   b.push().T(0,.62,.36).S(.052,1.0,.012).box([.88,.9,.94],{spec:.95,tex:4}).pop();
   b.push().T(0,.1,.36).S(.052,.14,.012).cone([.88,.9,.94],{spec:.95}).pop();
   b.push().T(0,1.14,.36).S(.03,.2,.03).box(U,{}).pop();b.push().T(0,1.27,.36).S(.055).sph(T,GOLD).pop();
   for(const sx of[-1,1]){b.push().T(sx*.3,1.38,0).S(.03,.14,.03).cone(T,GOLD).pop()}
  }
  if(type==='knight'){
   b.pop();b.push().S(1.02);
   // horse
   const H=[.86,.84,.80];const Hc=P===PAL.w?[.88,.88,.9]:[.12,.1,.1];
   b.push().T(0,.72,-.05).S(.3,.3,.62).sph(Hc,{spec:.4}).pop();
   b.push().T(0,.8,.42).S(.28,.3,.3).sph(Hc,{spec:.4}).pop();
   b.limb([0,.88,.46],[0,1.55,.8],.2,.12,Hc,{spec:.4});
   b.limb([0,1.55,.8],[0,1.25,1.1],.12,.075,Hc,{spec:.4});
   b.push().T(0,1.22,1.12).S(.075,.07,.1).sph(Hc,{spec:.4}).pop();
   // chamfron
   b.limb([0,1.58,.82],[0,1.25,1.1],.09,.06,A,STEEL);b.push().T(0,1.62,.8).S(.07,.08,.08).sph(T,GOLD).pop();
   for(const sx of[-1,1]){b.push().T(sx*.07,1.74,.78).S(.03,.14,.03).cone(Hc,{}).pop();
    b.push().T(sx*.05,1.7,1.02).S(.012).sph(P.eye,{em:2}).pop();}
   glowSph(b,[0,1.68,1.0],.18,P.glow,.5);
   // mane + plume
   for(let i=0;i<8;i++){const t=i/7;b.push().T(0,.95+t*.7,.42-.0+t*.4-.14).Rx(.4).S(.03,.2,.06).box(C,{}).pop()}
   b.limb([0,1.7,.78],[0,2.0,.5],.02,.07,T,GOLD);
   // legs
   for(const sx of[-1,1])for(const f of[-1,1]){const z=f>0?.4:-.5;
    b.limb([sx*.17,.62,z],[sx*.17,.33,z+(f>0?.06:-.04)],.09,.06,Hc,{spec:.3});
    b.limb([sx*.17,.33,z+(f>0?.06:-.04)],[sx*.17,.02,z+(f>0?.1:-.08)],.05,.04,A,STEEL);
    b.push().T(sx*.17,.02,z+(f>0?.12:-.08)).S(.07,.04,.1).sph(U,STEEL).pop();}
   b.limb([0,.8,-.6],[0,.35,-.95],.08,.025,Hc,{spec:.3});
   // barding
   for(const sx of[-1,1]){b.push().T(sx*.3,.62,-.05).S(.05,.4,.7).box(C,{spec:.1}).pop();b.push().T(sx*.3,.43,-.05).S(.055,.04,.72).box(T,GOLD).pop();
    b.push().T(sx*.31,.62,.0).S(.06,.2,.2).box(T,GOLD).pop();}
   b.push().T(0,.9,-.05).S(.4,.04,.4).box(P.under,{}).pop();
   // rider
   b.push().T(0,.82,-.12).S(.62);b.T(0,-.65,0);
   body(b,P,{helm:'kettle',legs:false,wm:1,arms:{l:[[-.36,1.1,.14],[-.3,1.0,.38]],r:[[.34,1.2,.1],[.3,1.5,.2]]}});
   b.pop();
   b.push().T(0,.82,-.12).S(.62).T(0,-.65,0);
   b.limb([.3,1.4,.2],[.3,2.6,.2],.02,.016,[.86,.88,.92],{spec:.95,tex:4});b.push().T(.3,2.6,.2).S(.03,.14,.012).cone([.86,.88,.92],{spec:.95}).pop();
   b.push().T(.3,1.52,.2).S(.14,.03,.035).box(T,GOLD).pop();
   b.pop();
  }
  b.pop();
 })();
 b.pop();
}

const geometryCache = new Map();

/** Merged geometries per material bucket for one piece. type: p r n b q k, side: w b */
export function pieceGeometry(type, side) {
  const key = type + side;
  if (!geometryCache.has(key)) {
    const b = new GeoBuilder();
    drawPiece(b, PAL[side], PIECE_NAMES[type]);
    geometryCache.set(key, b.build());
  }
  return geometryCache.get(key);
}

export function disposePieceGeometry() {
  geometryCache.forEach((buckets) => Object.values(buckets).forEach((g) => g.dispose()));
  geometryCache.clear();
}
