// purposes and drawn areas: usage: node tests/areas.js - data/paris.json
const dir=process.argv[2];require('../sim.js');const T=globalThis.Traffic,l=JSON.parse(require('fs').readFileSync(process.argv[3]));
const ok=(n,x,m='')=>console.log(x?'ok  ':'FAIL',n,m),b=new T.Network(l,null),s=l.size,sq=(f,g=f)=>[[s[0]*f,s[1]*g],[s[2]*f,s[1]*g],[s[2]*f,s[3]*g],[s[0]*f,s[3]*g]];
const run=(areas,time='morning',n=40000)=>{const D=new T.Demand(b,3,{time,volume:1,areas}),o=[];for(let i=0;i<n;i++){const t=D.one();if(t)o.push(t)}return{D,o}};
{const {o,D}=run([]);ok('every vehicle has a reason',o.every(t=>T.WHY[t.why]));ok('the place fits the reason',o.every(t=>!t.to||t.to.lot||t.why==='goods'||t.why==='ride'||D.all[t.why].includes(t.to)));
 ok('edge to edge is passing through, and nothing else is',o.every(t=>(t.why==='pass')===(!t.from&&!t.to)),(o.filter(t=>t.why==='pass').length/o.length).toFixed(2));
 const stay=o.filter(t=>t.dest[0]==='r');ok('trips that end here end at a place',stay.every(t=>t.to),stay.length);}
const a={name:'x',pts:sq(.45),out:1,in:1},per=(out,inn,t='morning')=>{const x={...a,out,in:inn};return T.countArea(b,{time:t,volume:1,areas:[x]},x,60000)};
const one=per(1,1),r=v=>+v.toFixed(2);
for(const f of [0,.5,3,10]){const c=per(f,1);ok('setting out x'+f,Math.abs(c.out/one.out-f)<.12*Math.max(f,1),r(c.out/one.out))}
for(const f of [0,.5,3,10]){const c=per(1,f);ok('coming here x'+f,Math.abs(c.in/one.in-f)<.12*Math.max(f,1),r(c.in/one.in))}
const S={time:'morning',volume:1,accidents:'off',areas:[{...a,out:4,in:2}]},x=new T.Demand(b,9,S),y=new T.Demand(b,9,JSON.parse(JSON.stringify(S)));let same=true;for(let i=0;i<5000;i++){const p=x.one(),q=y.one();if((p&&p.dest+p.why)!==(q&&q.dest+q.why))same=false}ok('same trips again',same);
{const net=new T.Network(l,null),m=new T.Sim(net,new T.Demand(b,9,{...S,areas:[{...a,out:10,in:3}]}));if(l.big)m.prefill(20);let bad=0;for(let i=0;i<(l.big?1500:9000);i++){m.step();if(i%50===0)for(const k of net.links)for(const q of k.lanes)for(let j=1;j<q.cars.length;j++)if(q.cars[j-1].pos-q.cars[j-1].length<q.cars[j].pos-.05)bad++}ok('no overlaps with ten times the traffic',!bad,m.count+' vehicles, arrived '+m.done)}
