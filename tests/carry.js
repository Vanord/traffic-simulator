// a plan with a bit of everything survives a new import, also when streets are renumbered and turned round
require('../sim.js');require('../import.js');const T=globalThis.Traffic,l=JSON.parse(require('fs').readFileSync(process.argv[2]));const J=x=>JSON.parse(JSON.stringify(x)),ok=(n,x,m='')=>console.log(x?'ok  ':'FAIL',n,m);
const base=new T.Network(l,null),plan={nodes:{},roads:{},areas:[{name:'a',out:2,in:1,pts:[[0,0],[50,0],[50,50]]}]},add=(k,i,e)=>{const p=J(plan);p[k][i]={...p[k][i],...e};if(!T.check(l,p,base)){Object.assign(plan,p);return 1}return 0};
let n=0;l.nodes.forEach((q,i)=>{if(q.gate||n>5)return;n+=add('nodes',i,[{control:'mini'},{control:'ring',ring:{r:16,lanes:1}},{control:'lights'}][n%3])});
let m=0;l.roads.forEach((r,i)=>{if(l.nodes[r.a].gate||l.nodes[r.b].gate||m>9)return;m+=add('roads',i,[{kmh:30},{lanes:[r.lanes[0]+1,r.lanes[1]]},{bus:[true,false],lanes:[2,1]},{extra:{0:{kerb:35}}},{limits:{0:[[20,20]],1:[[30,30]]},bumps:[30]}][m%5])});
const net=new T.Network(l,plan);let j=0;for(const k of net.links){if(j>3||k.road.id<0||!/^r\d+[<>]$/.test(k.key)||k.n<1)continue;const o=k.out[0];if(!o||!/^r\d+[<>]$/.test(o.key))continue;const i=k.road.id,d=k.dir;j+=add('roads',i,{joins:{[d]:{0:k.out.filter(x=>/^r\d+[<>]$/.test(x.key)).flatMap(x=>k.joins.get(x)[0].slice(0,1).map(q=>x.key+':'+q))}}})}
console.log(process.argv[2],Object.keys(plan.nodes).length,'nodes',Object.keys(plan.roads).length,'roads',j,'lane links');
const same=T.carryPlan(l,J(l),plan);ok('unchanged map keeps all',JSON.stringify(same.plan)===JSON.stringify(plan),same.kept+'/'+same.all);
// renumber, turn round, shift
const f=J(l),N=l.nodes.map((_,i)=>(i*7+3)%l.nodes.length),uniq=new Set(N).size===N.length;const nn=uniq?N:l.nodes.map((_,i)=>l.nodes.length-1-i);f.nodes=[];nn.forEach((k,i)=>f.nodes[k]=J(l.nodes[i]));
const R=l.roads.map((_,i)=>l.roads.length-1-i);f.roads=[];l.roads.forEach((r,i)=>{const q=J(r);q.a=nn[r.a];q.b=nn[r.b];if(i%2){[q.a,q.b]=[q.b,q.a];q.pts.reverse();q.lanes.reverse();if(q.bus)q.bus.reverse();if(q.only)q.only.reverse();Object.assign(q,T.postsTurned(q,T.lengths(q.pts).at(-1)))}f.roads[R[i]]=q});f.bus_lines=[];
const l2={...J(l),bus_lines:[]},c=T.carryPlan(l2,f,plan);ok('renumbered map keeps all',c.kept===c.all,c.kept+'/'+c.all);
const w=(L,p)=>{const x=new T.Network(L,p);return x.links.filter(k=>k.road.id>=0).map(k=>[...[k.lanes[0].pts[0],k.lanes[0].pts.at(-1)].flat().map(v=>Math.round(v)),k.n,Math.round(k.speed*10),k.bus?1:0,(k.zones||[]).map(z=>z.kmh).join(),(k.bumps||[]).length,k.out.map(o=>k.joins.get(o).map(a=>a.length).join('')).sort().join('|')].join()).sort()};
const A=w(l2,plan),B=w(f,c.plan);let diff=0;A.forEach((x,i)=>{if(!B.includes(x))diff++});ok('and drives the same',diff===0,diff+' of '+A.length+' links differ');
{const at=(L,p)=>new T.Network(L,p).links.flatMap(k=>[...(k.zones||[]).map(z=>z.pos),...(k.bumps||[])]).sort((a,b)=>a-b),a=at(l2,plan),b=at(f,c.plan);ok('signs and bumps stand where they stood',a.length===b.length&&a.every((x,i)=>Math.abs(x-b[i])<1.5),a.length)}

const g=J(l);g.roads=g.roads.map(r=>r);const gone=+Object.keys(plan.nodes)[0];g.nodes[gone].x+=400;const h=T.carryPlan(l,g,plan);ok('lost junction is left out',h.kept<h.all,h.kept+'/'+h.all);
// drawn roads move over too, with the changes on them and at their junctions
{const B=(l,v)=>{for(const r of l.roads){const c=T.lengths(r.pts),L=c.at(-1);if(L<80||r.level)continue;const m=T.sample(r.pts,c,L/2),d=T.unit(m,T.sample(r.pts,c,L/2+1));for(const k of [45,-45]){const p={nodes:{},roads:{},built:[{id:1,type:'two',name:'x',pts:[m,[m[0]-d[1]*k,m[1]+d[0]*k]]}]};if(!T.check(l,p,base))return p}}},p=B(l2),e=T.extend(l2,p),k=e.roads.findIndex(r=>r.built);
p.roads[k]={kmh:15};p.nodes[e.nodes.length-2]={control:'lights'};const c=T.carryPlan(l2,f,p);ok('drawn road, its limit and its lights move over',c.kept===3&&c.plan.built.length===1,c.kept+'/'+c.all);const A=w(l2,p),Z=w(f,c.plan);ok('and drives the same',A.every(x=>Z.includes(x)))}
