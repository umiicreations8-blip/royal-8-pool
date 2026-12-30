import { useEffect, useRef, useState } from "react";
import "./styles.css";

type Ball = { id: number; x: number; y: number; vx: number; vy: number; color: string; number: number; stripe?: boolean; pocketed?: boolean };
const W = 900, H = 480, R = 13, LEFT = 54, RIGHT = 846, TOP = 54, BOTTOM = 426;
const colors = ["#f7f2e8","#e7bd22","#285fc4","#d9473b","#75449b","#ed7c24","#278c62","#a62e49","#171717","#e7bd22","#285fc4","#d9473b","#75449b","#ed7c24","#278c62","#a62e49"];
function makeRack(): Ball[] {
  const balls: Ball[] = [{id:0,x:260,y:240,vx:0,vy:0,color:colors[0],number:0}];
  const rows = [[1],[9,2],[3,8,10],[11,4,12,5],[13,6,14,7,15]];
  rows.forEach((row, col) => row.forEach((n, i) => balls.push({id:n,x:610+col*R*1.78,y:240+(i-(row.length-1)/2)*R*2.05,vx:0,vy:0,color:colors[n],number:n,stripe:n>8})));
  return balls;
}
const pockets = [[LEFT,TOP],[450,TOP],[RIGHT,TOP],[LEFT,BOTTOM],[450,BOTTOM],[RIGHT,BOTTOM]];
function GameCanvas({onShot,power}:{onShot:()=>void;power:number}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const game = useRef({balls:makeRack(), aim:{x:600,y:240}, power:0.62, dragging:false, pointer:{x:600,y:240}, moving:false});
  useEffect(() => { game.current.power = power / 100; }, [power]);
  useEffect(() => {
    const canvas = ref.current; if (!canvas) return;
    const ctx = canvas.getContext("2d"); if (!ctx) return;
    let raf = 0, last = performance.now();
    const draw = (now:number) => {
      const dt = Math.min((now-last)/16.67, 2); last=now;
      const g=game.current, bs=g.balls;
      for(let sub=0;sub<2;sub++){
        bs.forEach(b=>{if(b.pocketed)return;b.x+=b.vx*dt/2;b.y+=b.vy*dt/2;b.vx*=Math.pow(.988,dt/2);b.vy*=Math.pow(.988,dt/2);if(Math.hypot(b.vx,b.vy)<.035)b.vx=b.vy=0;
          if(b.x<LEFT+R){b.x=LEFT+R;b.vx=Math.abs(b.vx)*.91;}if(b.x>RIGHT-R){b.x=RIGHT-R;b.vx=-Math.abs(b.vx)*.91;}if(b.y<TOP+R){b.y=TOP+R;b.vy=Math.abs(b.vy)*.91;}if(b.y>BOTTOM-R){b.y=BOTTOM-R;b.vy=-Math.abs(b.vy)*.91;}
        });
        for(let i=0;i<bs.length;i++)for(let j=i+1;j<bs.length;j++){const a=bs[i],b=bs[j];if(a.pocketed||b.pocketed)continue;const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),min=R*2;if(d>0&&d<min){const nx=dx/d,ny=dy/d,over=(min-d)/2;a.x-=nx*over;a.y-=ny*over;b.x+=nx*over;b.y+=ny*over;const rel=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;if(rel>0){const impulse=rel*.96;a.vx-=impulse*nx;a.vy-=impulse*ny;b.vx+=impulse*nx;b.vy+=impulse*ny;}}}
      }
      bs.forEach(b=>{if(b.pocketed)return;for(const [px,py] of pockets)if(Math.hypot(b.x-px,b.y-py)<22){b.pocketed=true;b.vx=b.vy=0;}});
      g.moving=bs.some(b=>!b.pocketed&&Math.hypot(b.vx,b.vy)>.08);
      ctx.clearRect(0,0,W,H);
      ctx.fillStyle="#26150e";ctx.fillRect(0,0,W,H);
      ctx.fillStyle="#b77b43";ctx.fillRect(13,13,W-26,H-26);
      ctx.fillStyle="#075b49";ctx.fillRect(LEFT,TOP,RIGHT-LEFT,BOTTOM-TOP);
      ctx.strokeStyle="rgba(226,207,153,.5)";ctx.lineWidth=2;ctx.strokeRect(LEFT+12,TOP+12,RIGHT-LEFT-24,BOTTOM-TOP-24);
      ctx.beginPath();ctx.moveTo(450,TOP+5);ctx.lineTo(450,BOTTOM-5);ctx.strokeStyle="rgba(240,230,200,.15)";ctx.stroke();
      pockets.forEach(([x,y])=>{ctx.beginPath();ctx.arc(x,y,21,0,Math.PI*2);ctx.fillStyle="#080909";ctx.fill();ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);ctx.fillStyle="#020303";ctx.fill();});
      bs.forEach(b=>{if(b.pocketed)return;ctx.save();ctx.shadowColor="#000";ctx.shadowBlur=8;ctx.shadowOffsetY=4;ctx.beginPath();ctx.arc(b.x,b.y,R,0,Math.PI*2);ctx.fillStyle=b.stripe?"#f4eee0":b.color;ctx.fill();ctx.restore();if(b.stripe){ctx.save();ctx.beginPath();ctx.arc(b.x,b.y,R,0,Math.PI*2);ctx.clip();ctx.fillStyle=b.color;ctx.fillRect(b.x-R,b.y-6,R*2,12);ctx.restore();}const grad=ctx.createRadialGradient(b.x-5,b.y-6,1,b.x,b.y,R);grad.addColorStop(0,"rgba(255,255,255,.85)");grad.addColorStop(.38,"rgba(255,255,255,.08)");grad.addColorStop(1,"rgba(0,0,0,.28)");ctx.beginPath();ctx.arc(b.x,b.y,R,0,Math.PI*2);ctx.fillStyle=grad;ctx.fill();if(b.number>0){ctx.beginPath();ctx.arc(b.x,b.y,6.5,0,Math.PI*2);ctx.fillStyle="#fff";ctx.fill();ctx.fillStyle="#111";ctx.font="bold 8px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(String(b.number),b.x,b.y+.5);}});
      const cue=bs[0];if(cue&&!g.moving&&!cue.pocketed){const dx=cue.x-g.pointer.x,dy=cue.y-g.pointer.y,len=Math.hypot(dx,dy)||1,nx=dx/len,ny=dy/len;ctx.save();ctx.setLineDash([8,7]);ctx.strokeStyle="rgba(255,255,255,.65)";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(cue.x,cue.y);ctx.lineTo(cue.x+nx*180,cue.y+ny*180);ctx.stroke();ctx.setLineDash([]);ctx.strokeStyle="#d6b17a";ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(cue.x-nx*(30+g.power*55),cue.y-ny*(30+g.power*55));ctx.lineTo(cue.x-nx*170,cue.y-ny*170);ctx.stroke();ctx.restore();}
      raf=requestAnimationFrame(draw);
    };
    raf=requestAnimationFrame(draw);
    const pos=(e:PointerEvent)=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*W/r.width,y:(e.clientY-r.top)*H/r.height};};
    const move=(e:PointerEvent)=>{game.current.pointer=pos(e);};
    const down=(e:PointerEvent)=>{canvas.setPointerCapture(e.pointerId);game.current.dragging=true;game.current.pointer=pos(e);};
    const up=(e:PointerEvent)=>{const g=game.current,c=g.balls[0],p=pos(e);g.dragging=false;if(!g.moving&&c&&!c.pocketed){const dx=c.x-p.x,dy=c.y-p.y,d=Math.hypot(dx,dy)||1,speed=2.5+g.power*13;c.vx=dx/d*speed;c.vy=dy/d*speed;onShot();}};
    canvas.addEventListener("pointermove",move);canvas.addEventListener("pointerdown",down);canvas.addEventListener("pointerup",up);
    return()=>{cancelAnimationFrame(raf);canvas.removeEventListener("pointermove",move);canvas.removeEventListener("pointerdown",down);canvas.removeEventListener("pointerup",up);};
  },[onShot]);
  return <canvas ref={ref} width={W} height={H} aria-label="Playable pool table. Drag from the cue ball in the opposite direction to aim and shoot." />;
}
export default function App(){
 const [power,setPower]=useState(62),[shots,setShots]=useState(0),[remaining,setRemaining]=useState(16),[resetKey,setResetKey]=useState(0);
 const shot=()=>setShots(v=>v+1);
 return <main className="game"><header><a className="brand" href="#">♛ ROYAL <b>8 POOL</b></a><span className="alpha">PRACTICE ARENA · ALPHA</span><span className="guest">♙ Guest</span></header><section className="intro"><div><small>YOUR TABLE. YOUR SHOT.</small><h1>Practice <i>makes</i><br/>champions.</h1><p>Drag back from the cue ball, aim, and release to shoot.</p></div><div className="stats"><div><small>SHOTS</small><b>{shots}</b></div><div><small>BALLS LEFT</small><b>{remaining}</b></div></div></section><section className="table-card"><div className="table-head"><span>8-BALL · SOLO PRACTICE</span><span className="live"><i/> PHYSICS ACTIVE</span></div><GameCanvas key={resetKey} onShot={shot} power={power}/><div className="table-foot"><span>DRAG BACK TO AIM · RELEASE TO SHOOT</span><span>6 POCKETS</span></div></section><section className="controls"><div className="power-label"><label htmlFor="power">SHOT POWER</label><b>{power}%</b></div><input id="power" type="range" min="10" max="100" value={power} onChange={e=>setPower(Number(e.target.value))}/><button onClick={()=>{setResetKey(v=>v+1);setShots(0);setRemaining(16);}}>↻ RACK AGAIN</button></section><p className="note">Practice prototype · Online multiplayer and rules are being built next.</p></main>;
}
