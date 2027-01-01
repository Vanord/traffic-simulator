// every junction as mini roundabout: overlaps, delay against give way / lights, never the wrong way round
require('../sim.js');const T=globalThis.Traffic,fs=require('fs');const [,,f,flow]=process.argv,l=JSON.parse(fs.readFileSync(f));if(flow)l.flow=+flow;
const deg=l.nodes.map((n,i)=>l.roads.filter(r=>r.a===i||r.b===i).length),base=new T.Network(l,null);let bad=0,geo=0,ref=0,ok=0,why={};const D={mini:[],priority:[],lights:[]};const t0=Date.now();
const S={time:'midday',volume:1,accidents:'off'};
for(let n=0;n<l.nodes.length&&Date.now()-t0<50000;n++){if(l.nodes[n].gate||deg[n]<3)continue;const p={nodes:{[n]:{control:'mini'}},roads:{}},w=T.check(l,p,base);if(w){ref++;why[w]=1+(why[w]||0);continue}ok++;
const net=new T.Network(l,p),N=net.nodes[n];for(const a of N.in)for(const b of a.out)for(let i=0;i<a.n;i++)for(const j of a.joins.get(b)[i]){const t=net.turn(a,i,b,j);for(const q of t.pts)if(Math.hypot(q[0]-N.x,q[1]-N.y)<2.4){geo++;break}}
const s=new T.Sim(net,new T.Demand(base,1,S));for(let k=0;k<3600;k++){s.step();if(k%20==0){const C=[];for(const a of N.in)for(const o of a.lanes)if(o.cars[0])C.push(o.cars[0]);for(const a of N.out)for(const o of a.lanes)for(const c of o.cars)if(c.pos-c.length<0)C.push(c);
for(let x=0;x<C.length;x++)for(let y=x+1;y<C.length;y++){const P=C[x],Q=C[y];if(!P.turn&&!Q.turn)continue;const a=s.pose(P,0),b=s.pose(Q,0);if(Math.hypot(a[0]-b[0],a[1]-b[1])<1.7)bad++}}}
D.mini.push(s.lost/s.made)}
const m=a=>a.reduce((x,y)=>x+y,0)/a.length;const all={};for(const c of [null,'mini','priority','lights']){const p={nodes:{},roads:{}};if(c)l.nodes.forEach((n,i)=>{if(!n.gate&&deg[i]>2&&deg[i]<5){const q=JSON.parse(JSON.stringify(p));q.nodes[i]={control:c};if(!T.check(l,q,base))p.nodes[i]=q.nodes[i]}});const r=T.measure(l,c?p:null,3,S,8);all[c||'today']=[r.lost.toFixed(0),r.stuck,r.done]}
console.log(f,'ok',ok,'refused',ref,why,'overlap samples',bad,'inside dome',geo,'one mini',m(D.mini).toFixed(0),'everywhere',JSON.stringify(all));
