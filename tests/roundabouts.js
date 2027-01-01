// roundabouts under heavy traffic: does any of them ever stand still?
const dir=process.argv[2];require('../sim.js');const T=globalThis.Traffic,fs=require('fs');const f=process.argv[3],vol=+process.argv[4],l=JSON.parse(fs.readFileSync(f)),base=new T.Network(l,null);
const deg=l.nodes.map((n,i)=>l.roads.filter(r=>r.a===i||r.b===i).length),t0=Date.now();let rings=0,locks=0,bad=0,done=0,lost=0,made=0,ex=[];
for(let n=0;n<l.nodes.length&&Date.now()-t0<70000;n++){if(l.nodes[n].gate||deg[n]<3||n%(+process.argv[5]||1))continue;let p=null;for(const r of [16,12,22]){const q={nodes:{[n]:{control:'ring',ring:{r,lanes:n%3===0?2:1}}},roads:{}};if(!T.check(l,q,base)){p=q;break}}if(!p)continue;rings++;
const s=new T.Sim(new T.Network(l,p),new T.Demand(base,3,{time:'morning',volume:vol,accidents:'off'})),R=s.net.rings[n];let still=0,lock=false,prev='';
for(let k=0;k<12000;k++){s.step();if(k%50===0){let m=0,c=0;const sig=[];for(const L of R.links)for(const q of L.lanes)for(const v of q.cars){c++;sig.push(v.id+':'+v.pos.toFixed(0))}const j=sig.join();if(c&&j===prev){still+=5;if(still>=90)lock=true}else still=0;prev=j;
for(const L of R.links)for(const q of L.lanes)for(let i=1;i<q.cars.length;i++)if(q.cars[i-1].pos-q.cars[i-1].length<q.cars[i].pos-.05)bad++}}
if(lock){locks++;ex.push(n)}done+=s.done;lost+=s.lost;made+=s.made}
console.log(dir,f,'volume',vol,'roundabouts',rings,'locked',locks,ex.slice(0,8).join(),'overlaps',bad,'trips',Math.round(done/rings),'lost/trip',(lost/made).toFixed(0));
