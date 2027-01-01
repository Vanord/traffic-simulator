require('../sim.js');const T=globalThis.Traffic,fs=require('fs');const f=process.argv[2],lv=JSON.parse(fs.readFileSync(f));const base=new T.Network(lv,null);
let bad=0,viol=0,seen=0,ok=0,refused=0,r=(s=>()=>(s=s*16807%2147483647)/2147483647)(7);
for(let k=0;k<25;k++){const plan={nodes:{},roads:{}};
 for(let q=0;q<4;q++){const l=base.links[Math.floor(r()*base.links.length)];if(base.nodes[l.to].gate)continue;const J={};for(let i=0;i<l.n;i++){if(r()<.3)continue;J[i]=[];const n=1+Math.floor(r()*3);for(let z=0;z<n;z++){const o=base.nodes[l.to].out.filter(o=>o.road!==l.road);const b=o[Math.floor(r()*o.length)];if(b)J[i].push(b.key+':'+Math.floor(r()*b.n))}}
  const e=plan.roads[l.road.id]||(plan.roads[l.road.id]={joins:{}});e.joins[l.dir]=J}
 if(T.check(lv,plan,base)){refused++;continue}ok++;
 const s=new T.Sim(new T.Network(lv,null),new T.Demand(base,k,{time:'morning',volume:1,accidents:'off'}));for(let i=0;i<1200;i++)s.step();const n=new T.Network(lv,plan);s.adopt(n);const t0=s.now;
 for(let i=0;i<4000;i++){s.step();if(i%20==0)for(const l of n.links)if(l.byHand)l.lanes.forEach((x,i)=>{const c=x.cars[0];if(c&&c.granted&&!c.line&&s.now-t0>60){seen++;if(!l.joins.get(c.next)?.[i].includes(c.nextLane))viol++}})}
 for(const l of n.links)for(const k of l.lanes)k.cars.forEach((c,i)=>{if(i&&k.cars[i-1].pos-k.cars[i-1].length<c.pos-.5||!isFinite(c.pos))bad++})}
console.log(f,{ok,refused,bad,seen,viol});
