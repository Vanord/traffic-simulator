require('../sim.js');const T=globalThis.Traffic,fs=require('fs');
const f=process.argv[2],flow=+process.argv[3];const lv=JSON.parse(fs.readFileSync(f));lv.flow=flow;
const base=new T.Network(lv,null);const S={time:'midday',volume:1,accidents:'often'};
const run=(plan)=>{const s=new T.Sim(new T.Network(lv,null),new T.Demand(base,1,S));for(let i=0;i<1500;i++)s.step();const n=new T.Network(lv,plan);s.adopt(n);
 for(let i=0;i<4500;i++)s.step();
 for(const l of n.links)for(const k of l.lanes){let u=0;k.cars.forEach((c,i)=>{u+=c.length+2;if(i&&k.cars[i-1].pos-k.cars[i-1].length<c.pos-.5)bad++;if(!isFinite(c.pos))bad+=100});for(const m of n.links)for(const q of m.lanes)for(const c of q.cars)if(c.granted&&c.next===l&&c.nextLane===l.lanes.indexOf(k))u+=c.length+2;if(Math.abs(u-k.used)>.1)bad++}
 return s};let bad=0;
const b=run({nodes:{},roads:{}});console.log(f,'base lost/trip',(b.lost/b.made).toFixed(0),'bad',bad);
let ok=0;const why={},res=[];
for(const n of base.nodes){if(n.gate||n.mouths.length<3)continue;
 let plan,e;for(const r of [16,12,22]){plan={nodes:{[n.id]:{control:'ring',ring:{r,lanes:1}}},roads:{}};e=T.check(lv,plan,base);if(!e)break}
 if(e){why[e.replace(/from.*/,'')]=(why[e.replace(/from.*/,'')]||0)+1;continue}ok++;const s=run(plan);res.push([n.id,Math.round(s.lost/s.made),s.stuck,plan.nodes[n.id].ring.r])}
res.sort((a,b)=>a[1]-b[1]);console.log('rings ok',ok,why,'bad',bad,'best',JSON.stringify(res.slice(0,6)),'worst',JSON.stringify(res.slice(-5)));
bad=0;const r2=[];for(const n of base.nodes){if(n.gate||n.mouths.length<3)continue;const plan={nodes:{[n.id]:{control:n.phases.length?'priority':'lights'}},roads:{}};const e=T.check(lv,plan,base);if(e){console.log(e);continue}const s=run(plan);r2.push([n.id,Math.round(s.lost/s.made),s.stuck])}
r2.sort((a,b)=>a[1]-b[1]);console.log('toggle bad',bad,'best',JSON.stringify(r2.slice(0,5)),'worst',JSON.stringify(r2.slice(-5)));
