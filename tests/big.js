// big map: vehicles overlapping in a lane, lanes over-full, while junctions are rebuilt
require('../sim.js');const T=globalThis.Traffic,l=JSON.parse(require('fs').readFileSync(process.argv[2]));
const base=new T.Network(l,null);base.pairs=base.gatePairs();let plan={nodes:{},roads:{}},net=new T.Network(l,plan);const s=new T.Sim(net,new T.Demand(base,2,{time:'morning',volume:1,accidents:'rare'}));s.prefill(40);
let bad=0,nan=0,ed=0,no=0,start=s.count,t0=Date.now();const deg=l.nodes.map(()=>0);l.roads.forEach(r=>{deg[r.a]++;deg[r.b]++});const can=l.nodes.map((n,i)=>i).filter(i=>deg[i]>2&&!l.nodes[i].gate);
for(let i=0;Date.now()-t0<55000;i++){s.step();if(i%60===0){for(const L of s.net.links)for(const k of L.lanes)for(let q=0;q<k.cars.length;q++){const c=k.cars[q];if(!isFinite(c.pos))nan++;if(q&&k.cars[q-1].pos-k.cars[q-1].length<c.pos-.05)bad++}}
if(i%60===30){const n=can[ed++*37%can.length],p=JSON.parse(JSON.stringify(plan));p.nodes[n]=[{control:'priority'},{control:'lights'},{control:'ring',ring:{r:16,lanes:1}}][ed%3];if(T.check(l,p,base))no++;else{plan=p;s.adopt(new T.Network(l,p))}}}
console.log(process.argv[2],'minutes',(s.now/60).toFixed(0),'cars',start,'->',s.count,'edits',ed-no,'refused',no,'overlaps',bad,'nan',nan,'stuck',s.stuck);
