// usage: node first-exit.js <folder with sim.js> <level.json> [volume] [every nth junction] [seconds]
// lanes for the first exit only: everybody in them leaves at the first way out, nothing overlaps or locks up
const [,,dir,f,vol='1',step='1',LIM='60']=process.argv;require(dir+'/sim.js');const T=globalThis.Traffic,l=JSON.parse(require('fs').readFileSync(f)),base=new T.Network(l,null);base.pairs=base.gatePairs();
const deg=l.nodes.map((n,i)=>l.roads.filter(r=>r.a===i||r.b===i).length),t0=Date.now();let rings=0,refused=0,errs={},used=0,wrong=0,bus=0,busWrong=0,bad=0,locks=[],elsewhere=0,none=0,leftFirst=0,done=0,made=0;
for(let n=0;n<l.nodes.length&&Date.now()-t0<+LIM*1000;n++){if(l.nodes[n].gate||deg[n]<3||n%+step)continue;
let p=null;for(const r of [16,22,28]){const q={nodes:{[n]:{control:'ring',ring:{r,lanes:n%2?2:1}}},roads:{}};
 for(const [i,r2] of l.roads.entries()){const d=r2.b===n?0:r2.a===n?1:-1;if(d<0||!r2.lanes[d])continue;const e=q.roads[i]={first:{[d]:[l.drive_side==='left'?0:0]}};if(r2.lanes[d]<2){const t={nodes:q.nodes,roads:{...q.roads,[i]:{extra:{[d]:{kerb:40}},first:{[d]:[0]}}}};if(!T.check(l,t,base))Object.assign(q.roads,t.roads);else delete q.roads[i]}}
 const why=T.check(l,q,base);if(!why&&Object.keys(q.roads).length){p=q;break}errs[why]=(errs[why]||0)+1}
if(!p){refused++;continue}rings++;
const s=new T.Sim(new T.Network(l,p),new T.Demand(base,3,{time:'morning',volume:+vol,accidents:'off'})),R=s.net.rings[n];s.prefill(20);const seen=new Map();let still=0,prev='';
const firstOut=o=>{for(let k=0;k<12&&o;k++){const e=s.net.exits(o);if(e.length)return e;o=o.out[0]}return[]};
for(let k=0;k<6000;k++){s.step();const sig=[];
 for(const L of R.links)for(const q of L.lanes)for(const c of q.cars){sig.push(c.id+':'+c.pos.toFixed(0));if(!seen.has(c)){const a=c.prev;if(a&&a.road.ring===undefined&&a.first){const want=a.first[c.prevLane]?firstOut(L):null;seen.set(c,want);if(want)used++;else{none++}}}}
 for(const [c,w] of seen)if(c.link&&c.link.road.ring===undefined&&c.link.road.ring!==n){const ok=w&&w.includes(c.link);if(w){if(c.line){bus++;if(!ok)busWrong++}else if(!ok)wrong++}seen.delete(c)}
 if(k%50===0){const j=sig.join();if(sig.length&&j===prev){still+=5;if(still===90)locks.push(n)}else still=0;prev=j;for(const L of s.net.links)for(const q of L.lanes)for(let i=1;i<q.cars.length;i++)if(q.cars[i-1].pos-q.cars[i-1].length<q.cars[i].pos-.05)bad++}}
done+=s.done;made+=s.made}
console.log(f,'vol',vol,'rings',rings,'refused',refused,'| through marked lanes',used,'wrong exit',wrong,'buses',bus,'wrong',busWrong,'| other lanes',none,'| overlaps',bad,'locked',locks.join(),'done/made',done,made,JSON.stringify(errs));
