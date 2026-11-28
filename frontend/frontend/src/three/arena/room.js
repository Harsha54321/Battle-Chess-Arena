// The Hogwarts-style hall: board, platform, columns, windows, banners, braziers and floating candles.
// Everything static is baked into merged geometries by GeoBuilder.
import { GeoBuilder } from "./builder.js";

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
export const FLOOR_Y = -1.1;
export const TRAY_Y = -0.35;
function glowSph(b,pos,r,col,k=1){b.push().T(...pos).S(r).sph(col,{pass:'glow',tex:8,em:1,a:k}).pop()}
function sq(f,r){return [f-3.5,3.5-r]}
function board(b,th){
 const {light,dark,slab,border,trim}=th;
 for(let f=0;f<8;f++)for(let r=0;r<8;r++){const [x,z]=sq(f,r);const lt=(f+r)%2===1;
  b.push().T(x,-.03,z).S(.99,.06,.99).box(lt?light:dark,{tex:2,spec:.55}).pop();}
 b.push().T(0,-.3,0).S(8.0,.5,8.0).box(slab,{tex:1,spec:.1}).pop();
 // border frame
 for(const s of[-1,1]){
  b.push().T(0,-.06,s*4.3).S(8.8,.2,.6).box(border,{tex:2,spec:.35}).pop();
  b.push().T(s*4.3,-.06,0).S(.6,.2,8.0).box(border,{tex:2,spec:.35}).pop();
  b.push().T(0,.045,s*4.04).S(8.1,.02,.06).box(trim,{tex:4,spec:.8}).pop();
  b.push().T(s*4.04,.045,0).S(.06,.02,8.1).box(trim,{tex:4,spec:.8}).pop();
  b.push().T(0,.05,s*4.58).S(9.2,.02,.06).box(trim,{tex:4,spec:.8}).pop();
  b.push().T(s*4.58,.05,0).S(.06,.02,9.2).box(trim,{tex:4,spec:.8}).pop();}
 b.push().T(0,-.55,0).S(9.6,.4,9.6).box(slab,{tex:1,spec:.1}).pop();
 b.push().T(0,-.85,0).S(10.8,.3,10.8).box(slab,{tex:1,spec:.1}).pop();
 // rank/file gems
 for(let i=0;i<8;i++){for(const s of[-1,1]){b.push().T(i-3.5,.07,s*4.2).S(.07).sph(trim,{em:.8,spec:1}).pop();b.push().T(s*4.2,.07,3.5-i).S(.07).sph(trim,{em:.8,spec:1}).pop();}}
}
function column(b,x,z,h,r,th,P){
 b.push().T(x,0,z);
 b.push().S(r*1.35,.5,r*1.35).box(th,{tex:1}).pop();
 b.push().T(0,.5,0).S(r,h-1.4,r).cyl(th,{tex:1,spec:.1},1,1.06).pop();
 b.push().T(0,h-.9,0).S(r*1.5,.9,r*1.5).cyl(th,{tex:1},1.3,1).pop();
 b.pop();}
function torch(b,x,y,z,lights,i=3,r=3,col=[1,.55,.2]){
 b.push().T(x,y,z).S(.08,.5,.08).cyl([.15,.1,.07],{spec:.6,tex:4},1.6,.8).pop();
 b.push().T(x,y+.5,z).S(.11,.32,.11).cone([1,.6,.2],{em:3}).pop();
 glowSph(b,[x,y+.62,z],.55,[1,.5,.15],1.2);glowSph(b,[x,y+.62,z],.25,[1,.8,.4],1.2);
 lights.push({p:[x,y+.75,z],c:col,i,r})}
function brazier(b,x,y,z,lights,s=1,i=6,col=[1,.5,.18]){
 b.push().T(x,y,z).S(s);
 b.push().S(.5,1.0,.5).cyl([.12,.1,.08],{spec:.7,tex:4},.35,.2).pop();
 b.push().T(0,.95,0).S(.45,.28,.45).cyl([.14,.12,.1],{spec:.7,tex:4},1.4,.7).pop();
 b.push().T(0,1.2,0).S(.32,.7,.32).cone([1,.45,.1],{em:3.5}).pop();
 b.push().T(0,1.15,0).S(.2,.55,.2).cone([1,.85,.4],{em:4}).pop();
 glowSph(b,[0,1.5,0],1.1,[1,.45,.12],1.4);glowSph(b,[0,1.4,0],.4,[1,.8,.4],1.6);
 b.pop();lights.push({p:[x,y+1.6*s,z],c:col,i,r:3.2*s,real:true})}
function embers(b,n,box,col,r=.02){for(let i=0;i<n;i++){const p=[box[0]+rnd()*(box[3]-box[0]),box[1]+rnd()*(box[4]-box[1]),box[2]+rnd()*(box[5]-box[2])];
 b.push().T(...p).S(r*(.5+rnd())).sph(col,{pass:'glow',tex:8,em:1,a:1}).pop();b.push().T(...p).S(r*0.25).sph(col,{em:3}).pop()}}
function hall(b,lights){
 const ST=[.40,.38,.36],ST2=[.28,.26,.25];
 // floor, walls
 b.push().T(0,-1.6,-3).S(40,1,44).box([.18,.17,.17],{tex:1,spec:.25}).pop();
 b.push().T(-13.5,8,-3).S(1,18,44).box(ST,{tex:1}).pop();b.push().T(13.5,8,-3).S(1,18,44).box(ST,{tex:1}).pop();
 b.push().T(0,8,-25).S(40,18,1).box(ST,{tex:1}).pop();b.push().T(0,8,19).S(40,18,1).box(ST,{tex:1}).pop();
 b.push().T(0,17.5,-3).S(40,1,44).box(ST2,{tex:1}).pop();
 // columns + torches + banners
 for(const zz of[-19,-13,-7,-1,5,11]){for(const sx of[-1,1]){const x=sx*9.8;column(b,x,zz,16,.9,ST);
   torch(b,x-sx*1.0,4.2,zz,lights,2.3,3.4);
   const hc=(Math.abs(zz)%2<1)?[[.6,.08,.08],[.9,.65,.15]]:[[.1,.4,.2],[.8,.8,.85]];
   b.push().T(x-sx*.98,9,zz).S(.08,5.2,1.3).box(hc[0],{spec:.1}).pop();b.push().T(x-sx*1.03,9,zz).S(.04,5.4,.28).box(hc[1],{spec:.6,tex:4}).pop();b.push().T(x-sx*.98,6.4,zz).S(.1,.08,1.5).box(hc[1],{tex:4}).pop();}}
 // windows on far wall (tall)
 for(const sx of[-1,1])for(const zz of[-19,-13,-7,-1,5,11]){const x=sx*13;const zc=zz+3;
   b.push().T(x-sx*.05,8.5,zc).S(.3,9,2.1).box([.6,.75,1],{em:.55}).pop();
   b.push().T(x-sx*.05,13.1,zc).S(.3,2.1,2.1).cone([.6,.75,1],{em:.55}).Rx(0).pop();
   b.push().T(x-sx*.3,8.5,zc).S(.2,9.2,.1).box([.1,.1,.12],{tex:4}).pop();b.push().T(x-sx*.3,7,zc).S(.2,.1,2.2).box([.1,.1,.12],{tex:4}).pop();b.push().T(x-sx*.3,10,zc).S(.2,.1,2.2).box([.1,.1,.12],{tex:4}).pop();}
 // big archway back wall with stairs & fire
 b.push().T(0,5,-24.3).S(7,10,1).box([.02,.02,.03],{}).pop();
 b.push().T(0,12,-24.4).S(9,2,1).box(ST2,{tex:1}).pop();
 for(let i=0;i<5;i++){b.push().T(0,-.8+i*.18,-23+i*-.0).S(12+i*.0,.3,2.6).T(0,0,0).box(ST,{tex:1}).pop()}
 for(const sx of[-1,1]){column(b,sx*4.6,-23.6,14,.8,ST);brazier(b,sx*7,-.9,-20,lights,1.6,5)}
 // 4 corner braziers
 for(const sx of[-1,1])for(const sz of[-1,1])brazier(b,sx*6.4,-.9,sz*5.6+1,lights,1.1,3.2);
 // floating candles
 for(let i=0;i<70;i++){const x=(rnd()-.5)*20,z=-20+rnd()*32,y=7+rnd()*6.5;
  b.push().T(x,y,z).S(.05,.3,.05).cyl([.9,.88,.8],{em:.4},1,1).pop();b.push().T(x,y+.33,z).S(.03,.1,.03).cone([1,.8,.4],{em:4}).pop();glowSph(b,[x,y+.4,z],.35,[1,.7,.3],1.2);}
 for(const [x,z] of[[-5,-12],[5,-12],[-5,-2],[5,-2],[0,-16],[0,6]])lights.push({p:[x,10,z],c:[1,.75,.4],i:7,r:4.2});
 // chandeliers
 for(const [x,z] of[[-4,-8],[4,-8],[0,-2],[-4,4],[4,4]]){
   b.push().T(x,12.5,z).S(1.6).torus(1,.04,[.8,.6,.2],{spec:.8,tex:4}).pop();b.push().T(x,12.5,z).S(1.0).torus(1,.035,[.8,.6,.2],{spec:.8,tex:4}).pop();
   b.push().T(x,12.5,z).S(.02,4.6,.02).box([.2,.2,.2],{}).pop();b.push().T(x,17,z).S(.02,.5,.02).box([.2,.2,.2],{}).pop();
   for(let k=0;k<12;k++){const a=k/12*Math.PI*2;const R=1.6;b.push().T(x+Math.cos(a)*R,12.5,z+Math.sin(a)*R).S(.04,.28,.04).cyl([.95,.9,.8],{em:.5},1,1).pop();
    b.push().T(x+Math.cos(a)*R,12.8,z+Math.sin(a)*R).S(.03,.1,.03).cone([1,.8,.4],{em:4}).pop();glowSph(b,[x+Math.cos(a)*R,12.9,z+Math.sin(a)*R],.3,[1,.7,.3],1.1)}}
 embers(b,160,[-9,.5,-20,9,10,10],[1,.7,.3],.018);
 return {fog:[.05,.045,.06],fogD:.020,sun:[-6,18,8],sunCol:[.20,.26,.48],ambSky:[.10,.12,.2],ambGnd:[.06,.05,.05],exposure:1.0,bt:{light:[.86,.84,.80],dark:[.13,.12,.15],slab:[.3,.28,.27],border:[.2,.18,.18],trim:[.95,.75,.25]}}
}

function walkways(b) {
  // Raised side platforms where captured pieces are laid to rest.
  for (const sx of [-1, 1]) {
    b.push().T(sx * 7.4, -0.7, 0).S(2.8, 0.7, 9.6).box([0.3, 0.28, 0.27], { tex: 1 }).pop();
    b.push().T(sx * 6.0, -0.33, 0).S(0.12, 0.06, 9.6).box([0.9, 0.7, 0.25], { tex: 4, spec: 0.8 }).pop();
  }
}

export function buildHall() {
  seed = 7;
  const b = new GeoBuilder();
  const lights = [];
  const env = hall(b, lights);
  board(b, env.bt);
  walkways(b);
  return { geometry: b.build(), lights, env };
}
