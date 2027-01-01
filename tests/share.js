// A plan with many changes goes into a link and comes out the same, also on the plain map without the sender's numbers at hand.
// Usage: node tests/share.js data/london.json [a newer copy of the same map, to see what still fits]
require('../sim.js');require('../import.js');const T=globalThis.Traffic,fs=require('fs'),raw=JSON.parse(fs.readFileSync(process.argv[2])),l=T.whole(raw),J=x=>JSON.parse(JSON.stringify(x)),ok=(n,x,m='')=>console.log(x?'ok  ':'FAIL',n,m);
(async()=>{
const base=new T.Network(l,null);let seed=7;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
let plan={form:2,nodes:{},roads:{},areas:[{name:'Szkoła <b>',kind:'school',out:2,in:1,pts:[[0,0],[50,0],[50,50]]}]},tries=0;
// a drawn road first, so that streets are cut and numbers go past those of the map
for(const r of l.roads){const c=T.lengths(r.pts),L=c.at(-1);if(L<80||r.level)continue;const m=T.sample(r.pts,c,L/2),d=T.unit(m,T.sample(r.pts,c,L/2+1));const p={...plan,built:[{id:1,type:'two',name:'x',pts:[m,[m[0]-d[1]*45,m[1]+d[0]*45]].map(q=>q.map(v=>Math.round(v*10)/10))}]};if(!T.check(l,p,base)){plan=p;break}}
ok('has a drawn road',!!plan.built);
const e=T.extend(l,plan),put=(k,i,v)=>{const p=J(plan);p[k][i]={...p[k][i],...v};if(!T.check(l,p,base))plan=p};
const size=async()=>(await T.toLink({v:1,name:'x',city:'x',plan,marks:T.marksOf(T.extend(l,plan),plan)})).length,count=()=>Object.keys(plan.nodes).length+Object.keys(plan.roads).length;let told=0;
for(const want of [10,40]){
  while(count()<want&&tries++<400){
    const n=Math.floor(rnd()*e.nodes.length),i=Math.floor(rnd()*e.roads.length),r=e.roads[i],L=T.lengths(r.pts).at(-1);
    if(tries%2){if(!e.nodes[n].gate)put('nodes',n,[{control:'mini'},{control:'ring',ring:{r:16,lanes:1}},{control:'lights'}][tries%3])}
    else put('roads',i,[{kmh:30},{lanes:[r.lanes[0]+1,r.lanes[1]]},{limits:{0:[[Math.round(L/2),20]]},bumps:[Math.round(L/3)]},{noLorry:true}][tries/2%4]);
  }
  console.log(process.argv[2],count(),'changed places, link text',await size(),'characters');
}
const net=new T.Network(l,plan);let j=0;for(const k of net.links){if(j>5||k.road.id<0||!/^r\d+[<>]$/.test(k.key)||k.n<1)continue;const q=k.out.filter(x=>/^r\d+[<>]$/.test(x.key)).flatMap(x=>(k.joins.get(x)?.[0]||[]).slice(0,1).map(a=>x.key+':'+a));if(q.length){const was=JSON.stringify(plan);put('roads',k.road.id,{joins:{[k.dir]:{0:q}}});if(JSON.stringify(plan)!==was)j++}}
ok('has lane connections',j>0,j);
let lit=0;e.nodes.forEach((q,n)=>{if(q.gate||lit>2||plan.nodes[n])return;const R=e.roads.map((r,i)=>i).filter(i=>e.roads[i].a===n||e.roads[i].b===n);if(R.length<3||R.some(i=>plan.roads[i]))return;const was=JSON.stringify(plan);put('nodes',n,{control:'lights',stages:R.map(i=>({[i]:7})),greens:R.map(()=>12)});if(JSON.stringify(plan)!==was)lit++});
ok('has lights with their own steps, on streets that are not changed',lit>0,lit);
const text=await T.toLink({v:1,plan,marks:T.marksOf(T.extend(l,plan),plan)}),got=await T.fromLink(text);
ok('only letters that a link allows',/^[\w-]+$/.test(text));ok('text comes back whole',JSON.stringify(got.plan)===JSON.stringify(plan));
const back=T.carryPlan(T.mapOfMarks(got.marks),l,got.plan),sort=o=>o&&typeof o==='object'&&!Array.isArray(o)?Object.fromEntries(Object.keys(o).sort().map(k=>[k,sort(o[k])])):o;
ok('all changes find their place',back.kept===back.all,back.kept+'/'+back.all);ok('and are the same',JSON.stringify(sort({...back.plan,form:2}))===JSON.stringify(sort(plan)));
for(const [n,t] of [['cut off',text.slice(0,-40)],['rubbish','z%%%'],['empty','']]){let why;try{await T.fromLink(t)}catch(x){why=1}ok('refuses a link that is '+n,why)}
if(process.argv[3]){const f=JSON.parse(fs.readFileSync(process.argv[3])),c=T.carryPlan(T.mapOfMarks(got.marks,raw.at),T.whole(f),got.plan);console.log('on the newer map',c.kept+'/'+c.all,'changes fit')}
})();
