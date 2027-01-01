// extra lanes on every approach of random junctions, switched on and off under live traffic
require('../sim.js');const T=globalThis.Traffic,fs=require('fs');const f=process.argv[2],l=JSON.parse(fs.readFileSync(f)),base=new T.Network(l,null);base.pairs=base.gatePairs();
const deg=l.nodes.map((n,i)=>l.roads.filter(r=>r.a===i||r.b===i).length),S={time:'morning',volume:1,accidents:'off'};let r=(s=>()=>(s=s*16807%2147483647)/2147483647)(5);
let plan={nodes:{},roads:{}};const s=new T.Sim(new T.Network(l,plan),new T.Demand(base,1,S));let bad=0,nan=0,ed=0,no={},lost=0,used=0,tele=0,t0=Date.now(),maxDrop=0,laneBad=0;
for(let i=0;Date.now()-t0<45000&&i<40000;i++){s.step();
if(i%20===0)for(const L of s.net.links)for(const k of L.lanes){let u=0;for(let q=0;q<k.cars.length;q++){const c=k.cars[q];if(c.link!==L)laneBad++;if(!isFinite(c.pos))nan++;if(q&&k.cars[q-1].pos-k.cars[q-1].length<c.pos-.05)bad++}}
if(i%20===0)for(const L of s.net.links)if(L.ext.kerb>0&&L.lanes[0].cars.length||L.ext.mid>0&&L.lanes[L.n-1].cars.length)used++;
if(i%150===149){const p=JSON.parse(JSON.stringify(plan)),k=Math.floor(r()*l.roads.length),d=r()<.5?0:1,R=l.roads[k];if(!R.lanes[d]||l.nodes[d?R.a:R.b].gate)continue;const n=d?R.a:R.b;
if(deg[n]>2&&r()<.25)p.nodes[n]=[{control:'priority'},{control:'lights'},{control:'mini'},{control:'ring',ring:{r:16,lanes:1}}][Math.floor(r()*4)];
const e=p.roads[k]=p.roads[k]||{};if(r()<.3)delete e.extra;else e.extra={...e.extra,[d]:{...(e.extra||{})[d],[r()<.5?'kerb':'mid']:(r()<.5?-1:1)*(20+r()*90)}};
const w=T.check(l,p,base);if(w){no[w.slice(0,40)]=1+(no[w.slice(0,40)]||0);continue}const a=s.count,pos=new Map();for(const L of s.net.links)for(const o of L.lanes)for(const c of o.cars)pos.set(c,s.pose(c,0));
plan=p;s.adopt(new T.Network(l,p));ed++;lost+=a-s.count;for(const L of s.net.links)for(const o of L.lanes)for(const c of o.cars){const q=pos.get(c),z=s.pose(c,0);if(q&&Math.hypot(q[0]-z[0],q[1]-z[1])>12)tele++}}}
console.log(f,'min',(s.now/60).toFixed(0),'edits',ed,no,'removed',lost,'overlaps',bad,'nan',nan,'wrong link',laneBad,'moved>12m',tele,'extra lane used',used,'cars',s.count,'stuck',s.stuck,'roads',Object.keys(plan.roads).length);
