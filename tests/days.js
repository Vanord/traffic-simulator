// whole days: usage: node tests/days.js - data/london.json
const dir=process.argv[2];require('../sim.js');const T=globalThis.Traffic,l=JSON.parse(require('fs').readFileSync(process.argv[3]));
const ok=(n,x,m='')=>console.log(x?'ok  ':'FAIL',n,m),b=new T.Network(l,null),sq=(x,y,r)=>[[x-r,y-r],[x+r,y-r],[x+r,y+r],[x-r,y+r]],sum=a=>a.reduce((x,y)=>x+y,0);
const S=(day,more)=>({time:'midday',volume:1,accidents:'off',areas:[],day,from:0,pace:12,...more});
for(const k in T.DAYS){const d=T.DAYS[k];ok(k+' has 24 hours from 0 to 200 in every row',Object.keys(T.WEEKDAY).every(r=>d.hours[r].length===24&&d.hours[r].every(v=>v>=0&&v<=200)))}
// an ordinary weekday is about as busy as the fixed times of day
for(const t in T.CLOCK){const a=T.TIMES[t].busy,h=T.hourOf(T.DAYS.weekday,T.CLOCK[t]).busy;if(t!=='night')ok('weekday at the hour of '+t,Math.abs(h/a-1)<.15,h.toFixed(2)+' and '+a)}
// trips of one whole day, by hour and reason
const run=(s,seed=5)=>{const D=new T.Demand(b,seed,s),by=Array.from({length:24},()=>({n:0,in:0,out:0,why:{}})),key=[];for(let i=0;i<86400/s.pace;i++){const o=by[D.hour];for(const t of D.trips(1)){o.n++;o.why[t.why]=(o.why[t.why]||0)+1;if(t.to?.name==='q')o.in++;if(t.from?.name==='q')o.out++;key.push([t.why,t.dest,t.entry,t.street].join())}}return{by,key:key.join(' '),end:D.clock}};
const week=run(S(T.DAYS.weekday)),free=run(S(T.DAYS.holiday)),xmas=run(S(T.DAYS.christmas)),sat=run(S(T.DAYS.saturday)),why=(r,k)=>sum(r.by.map(o=>o.why[k]||0));
ok('the clock goes round once',week.end<1e-6||86400-week.end<1e-6,week.end);
ok('same seed, same trips',week.key===run(S(T.DAYS.weekday)).key);
ok('no trips to school when schools are closed',why(free,'school')===0&&why(week,'school')>0,why(week,'school'));
ok('Christmas brings more shoppers than a Saturday',why(xmas,'shop')>why(sat,'shop')*1.15,why(xmas,'shop')+' and '+why(sat,'shop'));
ok('nights are quiet',week.by[3].n<week.by[8].n*.2,week.by.map(o=>o.n).join(' '));
ok('no broken numbers when everything is closed',(()=>{const z=T.hourOf({hours:Object.fromEntries(Object.keys(T.WEEKDAY).map(k=>[k,Array(24).fill(0)]))},8);return[z.busy,z.tide,...z.mix,...Object.values(z.why),...Object.values(z.back)].every(isFinite)})());
// marked areas follow the day, and so does a kind of one's own: 200 arrive from 18:00 to 19:00 and leave 3 hours later
const area=(kind,f)=>{const s=S(T.DAYS.weekday,{pace:1,areas:[{name:'q',kind,pts:sq(40,30,70),out:1,in:1}],...f});return run(s).by};
const sc=area('school');ok('a school is busiest at 8 and 15',[8,15].every(h=>sc[h].in+sc[h].out>3*(sc[11].in+sc[11].out)),sc.map(o=>o.in+o.out).join(' '));
const off=area('school',{day:T.DAYS.holiday});ok('a closed school has no traffic',!sum(off.map(o=>o.in+o.out)));
const H=Array(24).fill(0);H[18]=100;const own=area('own1',{kinds:{own1:{name:'Stadium',peak:200,stay:3,hours:H}}});
ok('a kind of one’s own',Math.abs(own[18].in-200)<20&&Math.abs(own[21].out-200)<20&&own[18].out===0&&own[12].in===0,own.map(o=>o.in+'/'+o.out).join(' '));
const a={name:'x',kind:'own1',pts:sq(40,30,70),out:1,in:1},fixed=T.countArea(b,{...S(null),time:'evening',areas:[a],kinds:{own1:{name:'x',peak:200,stay:0,hours:Array(24).fill(50)}}},a);ok('and without a day',fixed.in===100&&fixed.out===100,fixed.in);
// the whole day on the streets
const r=T.measure(l,null,7,S(T.DAYS.weekday,{from:3,pace:l.big?12:4,areas:[]}),0);ok('a whole day runs through',r.hours.length===24&&r.hours.every(h=>isFinite(h.held))&&r.hours[3].held<r.hours[17].held,'held up: '+r.hours.map(h=>h.held.toFixed(0)).join(' '));
// times of one's own: the amount follows them to the minute, whatever the places say
{const A=T.tidyAmount([[465,250],[0,50],[510,200],[300,80],[420,125],[540,100]]),per=[[0,300],[300,420],[420,465],[465,510],[510,540],[540,1440]];
 const D=new T.Demand(b,5,S({name:'x',hours:T.WEEKDAY,amount:A},{pace:1})),n=A.map(()=>0);for(let s=0;s<86400;s++){const i=A.findLastIndex(x=>x[0]<=s/60);n[i]+=D.rate/3600;D.clock=s+1}
 const f=l.flow||3000;ok('own times, to the minute',A.every(([,v],i)=>Math.abs(n[i]/(f*v/100*(per[i][1]-per[i][0])/60)-1)<.01),n.map(x=>x.toFixed(0)).join(' '));
 const r=run(S({name:'x',hours:T.WEEKDAY,amount:[[0,100],[465,250],[510,0]]},{pace:1})).by;ok('no traffic at 0%, more at 250%',r[10].n===0&&r[23].n===0&&r[7].n>r[6].n*1.2&&r[6].n>0,r.map(o=>o.n).join(' '));
 ok('times in order, once each, from midnight',JSON.stringify(T.tidyAmount([[600,900],[60,-5],[60,20],['x',3],null,[1440,9]]))==='[[0,500],[60,20],[600,500]]'&&T.tidyAmount([])===null&&T.tidyAmount('x')===null);}
