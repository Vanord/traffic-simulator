// marked areas: usage: node tests/kinds.js - data/paris.json
const dir=process.argv[2];require('../sim.js');const T=globalThis.Traffic,l=JSON.parse(require('fs').readFileSync(process.argv[3]));
const ok=(n,x,m='')=>console.log(x?'ok  ':'FAIL',n,m),b=new T.Network(l,null),sq=(x,y,r)=>[[x-r,y-r],[x+r,y-r],[x+r,y+r],[x-r,y+r]];
for(const k in T.KINDS){const a={name:k,kind:k,pts:sq(40,30,k==='home'?150:70),out:1,in:2},D=new T.Demand(b,5,{time:'evening',volume:1,areas:[a]}),v=D.typical(a);let i=0,o=0,off=0;for(let s=0;s<3600;s++)for(const t of D.trips(1)){if(t.to?.name===k){i++;if(!t.dest.startsWith('r'))off++}if(t.from?.name===k)o++}
 ok(k,Math.abs(i-2*v[0])<=.08*2*v[0]+2&&Math.abs(o-v[1])<=.08*v[1]+2&&!off,`in ${i} of ${(2*v[0]).toFixed(0)}, out ${o} of ${v[1].toFixed(0)}, doors ${D.marked[0].doors.length}`)}
// an outline between the streets still gets its traffic, and the rest of the traffic stays the same
const a={name:'q',kind:'school',pts:sq(5,5,3),out:1,in:1},S=A=>({time:'morning',volume:1,accidents:'off',areas:A}),D=new T.Demand(b,5,S([a]));ok('tiny outline has a door',D.marked[0].doors.length===1);
const net=new T.Network(l,null),big={...a,pts:sq(30,0,120),in:1},s=new T.Sim(net,new T.Demand(b,5,S([big])));if(l.big)s.prefill(20);let bad=0,got=0;for(let i=0;i<(l.big?1200:12000);i++){s.step();for(const q of s.arrived)if(!q.n){q.n=1;if(q.to?.name==='q')got++}if(i%50===0)for(const k of net.links)for(const q of k.lanes)for(let j=1;j<q.cars.length;j++)if(q.cars[j-1].pos-q.cars[j-1].length<q.cars[j].pos-.05)bad++}
ok('vehicles reach it',got>(l.big?1:20),got);ok('no overlaps',!bad);
console.log(Object.keys(T.KINDS).map(k=>{const c={name:k,kind:k,pts:sq(40,30,70),out:1,in:1},r=T.countArea(b,S([c]),c);return k+' '+r.in.toFixed(0)+'/'+r.out.toFixed(0)+' '+Object.keys(r.why)}).join('\n'));
