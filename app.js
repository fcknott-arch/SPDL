/* SPDL Hub — static site. Live data from the Sleeper API, dynasty values from data/ktc.json
   (refreshed daily by the GitHub Action), shared features on Firebase (Google sign-in + Firestore). */
(function(){
"use strict";
const API="https://api.sleeper.app/v1/";
const j=async u=>{const r=await fetch(u,{cache:"no-store"}); if(!r.ok) throw new Error(r.status+" "+u); return r.json();};
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const f1=x=>(Math.round(x*10)/10).toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1});
const f2=x=>(+x).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const f0=x=>Math.round(x).toLocaleString('en-US');
const pctS=x=> x>=0.995&&x<1 ? ">99%" : (x>0&&x<0.005 ? "<1%" : Math.round(x*100)+"%");
const sgn=x=>(x>0?"+":x<0?"−":"")+f0(Math.abs(x));
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:0;
const norm=s=>String(s).toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g,'').replace(/[^a-z]/g,'');

/* ---------------- state ---------------- */
let S=null, PLAYERS=null, KTCV=null, KHIST=null, LIVE_OK=false, LIVE_ERR=null, LIVE_AT=null;
let N=10, C, REG, PT, SEA, STAND, REMAIN, NEXTW, MODEL, GAP, OPT0, BASE, DORDER, KT, PR, TRADES, DECIDED={};
let MY_TEAM=null;
const ABBR=["GG","RAJ","KM","TES","WBT","SAS","YUT","OH","TAJ","KC","GZ"];
const SHORT=["Guǎndào gōng","Raj","Karl Marx","TeSlaa","WBT","Super A.S.S.","Yuta","Oh 🦌","Tommy","King Culture","georgebez"];
const NAME=i=> i===10 ? "georgebez (former)" : (S.owners[i]?S.owners[i][2]:"Team "+i);
const HANDLE=i=>S.owners[i]?S.owners[i][1]:"?";
const short=i=>SHORT[i]||NAME(i);
const abbr=i=>ABBR[i]||"T"+i;
const teamCell=(i,sub,sh)=>`<span class="team" data-o="${i}" tabindex="0" title="Open team profile"><span class="badge">${abbr(i)}</span><span style="min-width:0;display:grid"><b>${esc(sh?short(i):NAME(i))}</b>${sub?`<small>${esc(sub)}</small>`:""}</span></span>`;

/* ---------------- live Sleeper ---------------- */
const ELIG={QB:['QB'],RB:['RB'],WR:['WR'],TE:['TE'],FLEX:['RB','WR','TE'],SUPER_FLEX:['QB','RB','WR','TE'],WRRB_FLEX:['RB','WR'],REC_FLEX:['WR','TE'],K:['K'],DEF:['DEF']};
const posOf=id=>PLAYERS&&PLAYERS[id]?PLAYERS[id][1]:null;
const nameOf=id=>PLAYERS&&PLAYERS[id]?PLAYERS[id][0]:("Player "+id);
function optimal(pp,slots){ if(!PLAYERS) return null; const pl=Object.entries(pp||{}).map(([id,v])=>({p:posOf(id),v})).sort((a,b)=>b.v-a.v); const used=new Set(); let tot=0;
  const order=[...slots].sort((a,b)=>(ELIG[a]||[]).length-(ELIG[b]||[]).length);
  for(const s of order){const e=ELIG[s]||[]; const i=pl.findIndex((x,k)=>!used.has(k)&&e.includes(x.p)); if(i>=0){used.add(i);tot+=pl[i].v;}} return +tot.toFixed(2); }
async function live(){
  const L=S.league;
  const [lg,users,rosters,tp,wb]=await Promise.all([j(API+"league/"+L),j(API+`league/${L}/users`),j(API+`league/${L}/rosters`),j(API+`league/${L}/traded_picks`),j(API+`league/${L}/winners_bracket`).catch(()=>[])]);
  const oi={}; S.owners.forEach((o,i)=>oi[o[0]]=i);
  users.forEach(u=>{ if(oi[u.user_id]==null){ oi[u.user_id]=S.owners.length; S.owners.push([u.user_id,u.display_name,(u.metadata&&u.metadata.team_name)||u.display_name]); } else { const o=S.owners[oi[u.user_id]]; o[1]=u.display_name; o[2]=(u.metadata&&u.metadata.team_name)||o[2]; } });
  const m={}; rosters.forEach(r=>m[r.roster_id]=oi[r.owner_id]);
  const pws=lg.settings.playoff_week_start, lastW=lg.settings.last_scored_leg||0, slots=lg.roster_positions.filter(p=>!['BN','IR','TAXI'].includes(p));
  const nW=Math.min(pws+2,18);
  const ms=await Promise.all(Array.from({length:nW},(_,i)=>j(API+`league/${L}/matchups/${i+1}`).catch(()=>[])));
  const old=S.cur&&+S.cur.season===+lg.season?S.cur.weeks:[];
  const weeks=ms.map((mm,i)=>(mm||[]).map(x=>{ const w=i+1, o=m[x.roster_id], played=w<=lastW; let opt=null;
    if(played){ opt=optimal(x.players_points,slots); if(opt==null){ const ow=(old[i]||[]).find(y=>y[0]===o); if(ow&&ow[2]!=null) opt=ow[2]; } }
    return [o,played?x.points:null,opt,x.matchup_id]; }));
  S.cur={season:+lg.season,pws,pteams:lg.settings.playoff_teams,lastW,weeks:weeks.slice(0,Math.max(pws-1,lastW))};
  S.curAll=weeks; // includes playoff weeks
  // bracket results already decided
  S.status=lg.status; const fin=(wb||[]).find(b=>b.p===1); S.champ=fin&&fin.w!=null?m[fin.w]:null; S.runner=fin&&fin.l!=null?m[fin.l]:null;
  DECIDED={}; (wb||[]).forEach(b=>{ if(b.w!=null&&b.t1!=null&&b.t2!=null){ const a=m[b.t1],c=m[b.t2]; DECIDED[[a,c].sort().join('-')]=m[b.w]; } });
  // future pick ownership
  const season=+lg.season, fut={}; for(let y=season+1;y<=season+3;y++){ fut[y]={}; for(let r=1;r<=4;r++) fut[y][r]=Array.from({length:10},(_,i)=>i); }
  const ridOfOwner={}; Object.entries(m).forEach(([rid,o])=>ridOfOwner[o]=+rid);
  (tp||[]).forEach(t=>{ const y=+t.season; if(fut[y]&&fut[y][t.round]){ const o=m[t.roster_id], n=m[t.owner_id]; if(o!=null&&n!=null&&o<10) fut[y][t.round][o]=n; } });
  S.fut=fut;
  // rosters for dynasty values
  S.rosters={}; rosters.forEach(r=>{ S.rosters[m[r.roster_id]]=r.players||[]; });
  // new trades this season
  const have=new Set(S.trades.map(t=>t[2]));
  const txs=(await Promise.all(Array.from({length:18},(_,i)=>j(API+`league/${L}/transactions/${i+1}`).catch(()=>[])))).flat().filter(t=>t&&t.type==='trade'&&t.status==='complete');
  txs.forEach(t=>{ const ts=Math.round((t.status_updated||t.created)/1000); if(have.has(ts)) return; const sides={}; (t.roster_ids||[]).forEach(r=>sides[r]=[]);
    Object.entries(t.adds||{}).forEach(([p,r])=>(sides[r]=sides[r]||[]).push(`${nameOf(p)} (${posOf(p)||'?'})`));
    (t.draft_picks||[]).forEach(d=>{ const on=S.owners[m[d.roster_id]]?S.owners[m[d.roster_id]][1]:'?'; (sides[d.owner_id]=sides[d.owner_id]||[]).push(`${d.season} R${d.round} (${on})`); });
    S.trades.unshift([season,t.leg,ts,Object.entries(sides).map(([r,it])=>[m[r],0,it.join('; ')])]); });
  S.trades.sort((a,b)=>b[2]-a[2]);
  LIVE_OK=true; LIVE_AT=new Date();
}

/* ---------------- dynasty values ---------------- */
function ktcValue(name,oneQB){ if(!KTCV) return null; return (oneQB?KTCV.map1:KTCV.map)[norm(name)]||0; }
let PSLOT=null;
function pickSlotVal(y,r,name,oneQB){ // a used pick is worth what its slot is worth on KTC (Early/Mid/Late in its round), never the player it became
  if(!KTCV||r>4) return 0; if(!PSLOT){ PSLOT={}; if(LEDGER) LEDGER.drafts.forEach(d=>{ if(d[6]==='rookie') PSLOT[`${d[0]}|${d[1]}|${norm(lname(d[5])[0])}`]=((d[2]-1)%N)+1; }); }
  const sl=PSLOT[`${y}|${r}|${norm(name)}`], tier=sl==null?'Mid':sl<=3?'Early':sl<=7?'Mid':'Late';
  return (oneQB?KTCV.picks1:KTCV.picks)[`${C.season+1} ${tier} ${ROUNDS[r-1]}`]||0; }
function itemValue(it,oneQB){ // "Name (POS)", "2025 R1 → Name (POS)", "2028 R2 (handle)"
  let m=it.match(/^(\d{4}) R(\d) → (.+) \([A-Z?]+\)$/); if(m) return pickSlotVal(+m[1],+m[2],m[3],oneQB);
  m=it.match(/^(\d{4}) R(\d) \(/); if(m){ const y=+m[1], r=+m[2]; return y>C.season? ((oneQB?KTCV.picks1:KTCV.picks)[`${y} Mid ${['1st','2nd','3rd','4th'][r-1]}`]||0) : 0; }
  m=it.match(/^(.+) \([A-Z?]+\)$/); if(m) return ktcValue(m[1],oneQB);
  return 0; }
/* KeepTradeCut's trade-calculator "value adjustment" (adjustPackageNew in KTC's site.min.js, ported as-is).
   A side getting the single best asset is credited for consolidation, so a pile of mid pieces doesn't beat a star. */
// 1QB for the 2020 season and the 2021 rookie draft. The league voted to add a superflex spot on June 1, 2021
// ("Superflex is official" poll in the Sleeper league chat, 8:24 p.m. ET); everything after that is superflex.
const SF_TS=Date.UTC(2021,5,2,0,24)/1000;
const oneQBAt=ts=>ts<SF_TS;
function ktcAdjust(A,B,top){
  const T=(top||9999)+100, M=Math.max(A[0]||0,B[0]||0, 1);
  const pv=v=>(.1*Math.pow(v/10099,1.4)+.7*Math.pow(v/(1.05*M),1.25)+.2)*v;
  const solve=e=>{ let x=5*e||1; for(let k=0;k<20;k++){ const f=(.1*Math.pow(x/T,1.4)+.7*Math.pow(x/(1.05*M),1.25)+.2)*x-e, d=.24*Math.pow(x,1.4)/Math.pow(T,1.4)+1.575*Math.pow(x,1.25)/(Math.pow(1.05,1.25)*Math.pow(M,1.25))+.2; const nx=x-f/d; if(Math.abs(nx-x)<1e-8) return Math.round(nx); x=nx; } return Math.round(x); };
  const eq=(a,b)=>{ a=Math.max(0,a); b=Math.max(0,b); const n=Math.min(100,Math.abs(a-b)/((a+b)||1)*100); return !(Math.round(10*n)/10>5); };
  const tA=A.reduce((s,v)=>s+v,0), tB=B.reduce((s,v)=>s+v,0); if(!A.length||!B.length) return [0,0];
  const e=A.reduce((s,v)=>s+pv(v),0), a=B.reduce((s,v)=>s+pv(v),0), c=Math.floor(Math.abs(e-a));
  let adj1=0, adj2=0, b, v;
  const pickG=()=> tA<tB?1:(tB<tA?2:-1);
  if(eq(tA,tB)&&eq(e,a)){
    if(e>a){ v=solve(c); b=tB+v-tA; if(b>0) adj1=b; else adj2=-b; }
    else if(a>e){ v=solve(c); b=tA+v-tB; if(b>0) adj2=b; else adj1=-b; }
  } else if(e/tA>a/tB){
    if(e>a){ v=solve(c); b=tB+v-tA; if(b>0) adj1=b; else adj2=Math.abs(b); }
    else { const g=pickG(), w=solve(Math.abs(e-a)); if(w>0&&g>0){
      if(g===2){ adj2=w-(tA-tB); }
      else { const t=w-(tB-tA); if(t>0){ if(t<=10000) adj2=t; } else adj1=-t; } } }
  } else {
    if(a>e){ v=solve(c); b=tA+v-tB; if(b>0) adj2=b; else adj1=Math.abs(b); }
    else { const g=pickG(), w=solve(Math.abs(e-a)); if(w>0&&g>0){
      if(g===1){ adj1=w-(tB-tA); }
      else { const t=w-(tA-tB); if(t>0){ if(t<=10000) adj1=t; } else adj2=-t; } } }
  }
  return [adj1,adj2]; }

/* Trade grading value = each asset's average KTC value from the trade date to today (weekly KTC history),
   so a deal is judged on the whole stretch after it, not just the day it happened or today. */
const ROUNDS=['1st','2nd','3rd','4th'];
const yymmdd=d=>((d.getFullYear()%100)*10000+(d.getMonth()+1)*100+d.getDate());
const draftDay=y=>new Date(y,4,10); // rookie drafts happen in early-to-mid May
function seriesFrom(ser,startN){ return ser?ser.filter(p=>p[0]>=startN).map(p=>p[1]):[]; }
const HALF_LIFE_WEEKS=52; // a week of value one year after the deal counts half as much as the week of the deal
const ymdMs=n=>Date.UTC(2000+Math.floor(n/10000),Math.floor(n/100)%100-1,n%100);
function decayAvg(ser,ts,tN,now,endN){ // exponentially weighted: what an asset was worth soon after the trade matters most
  const t0=ts*1000, pts=(ser||[]).filter(p=>p[0]>=tN&&(!endN||p[0]<=endN)).map(p=>[(ymdMs(p[0])-t0)/6048e5,p[1]]);
  if(now!=null&&!endN) pts.push([(Date.now()-t0)/6048e5,now]);
  if(!pts.length) return now??0; let sw=0,sv=0; pts.forEach(([wk,v])=>{ const w=Math.pow(.5,Math.max(0,wk)/HALF_LIFE_WEEKS); sw+=w; sv+=w*v; }); return sv/sw; }
function avgItem(it,ts,oneQB){
  const now=itemValue(it,oneQB); if(!KHIST) return now;
  const key=oneQB?'q':'sf', tN=yymmdd(new Date(ts*1000));
  let m=it.match(/^(\d{4}) R(\d) → (.+) \([A-Z?]+\)$/);
  if(m) return pickSlotVal(+m[1],+m[2],m[3],oneQB);
  m=it.match(/^(\d{4}) R(\d) \(/);
  if(m){ const h=KHIST.picks[`${m[1]} Mid ${ROUNDS[+m[2]-1]}`]; if(!h) return now; if(+m[1]<=C.season){ const end=yymmdd(draftDay(+m[1])); return seriesFrom(h[key],tN).length?decayAvg(h[key],ts,tN,null,end):now; } return decayAvg(h[key],ts,tN,now); }
  m=it.match(/^(.+) \([A-Z?]+\)$/);
  if(m){ const h=KHIST.players[m[1]]; if(!h) return now; return decayAvg(h[key],ts,tN,now); }
  return now; }
function gradeTrade(sides,ts){ // sides: [[owner, [values...], items]]
  const oneQB=oneQBAt(ts), top=oneQB?KTCV.top1:KTCV.top;
  const tot=sides.map(s=>s[1].reduce((x,y)=>x+y,0));
  if(sides.length!==2) // KTC's adjustment is only defined for two sides; 3+ team deals compare each side with the average of the others
    return sides.map((s,i)=>[s[0], tot[i], s[2], tot[i]-mean(tot.filter((_,j)=>j!==i)), 0]);
  const [a0,a1]=ktcAdjust([...sides[0][1]].sort((x,y)=>y-x),[...sides[1][1]].sort((x,y)=>y-x),top);
  const d=(tot[0]+a0)-(tot[1]+a1);
  return [[sides[0][0],tot[0],sides[0][2],d,a0],[sides[1][0],tot[1],sides[1][2],-d,a1]]; }
/* Team value = KeepTradeCut's own power-rankings method (prProcessLeague/prProcessVNew on keeptradecut.com):
   every asset (players and picks) sorted by value; each roster slot is compared with the league's average asset in that
   same slot, so stars count for much more than depth and a pile of mid pieces doesn't inflate a team. */
function ktcPrAdj(v,slotAvg){ const t=10000; if(!(slotAvg>0)) slotAvg=.1; const r=t+100; let s=(.3*Math.pow(v/r,1.4)+.2*Math.pow(v/(1.05*slotAvg),1.25)+.2)*v; const n=Math.pow(v/(r+100),1.3); return s*((n+n+Math.pow(slotAvg/(r+100),1.2))/3*.7+.3); }
function teamValues(){
  if(!(KTCV&&PLAYERS&&S.rosters)) return S.ktc.map(k=>({...k,value:k.adj,src:"snap"}));
  // KTC values a pick with no known slot (prProcessPicks): that year's pick tiers sorted by value, each repeated 4x,
  // taking index 10*(round-1)+5 in a 10-team league (so 1st = Mid 1st, 2nd = Early 2nd, 3rd = Early 3rd, 4th = Late 3rd).
  const tiers={}; Object.entries(KTCV.picks).forEach(([n,v])=>{ const y=n.slice(0,4); (tiers[y]=tiers[y]||[]).push(v); }); Object.values(tiers).forEach(a=>a.sort((x,y)=>y-x));
  const pickV=(y,r)=>{ const a=tiers[String(y)]; if(!a) return 0; const idx=Math.floor((N*(r-1)+Math.min(N,Math.ceil(N*.5)))/4); return a[idx]||0; };
  const teams=[]; for(let o=0;o<N;o++){ const ids=S.rosters[o]||[];
    const pl=ids.map(id=>{const p=PLAYERS[id]; if(!p) return null; const k=KTCV.byName[norm(p[0])]; return [p[0],p[1],k?Math.floor(k[1]):(p[3]||0),k?k[0]:0];}).filter(x=>x&&['QB','RB','WR','TE'].includes(x[1]));
    const assets=pl.map(p=>({pos:p[1],v:p[3]}));
    Object.keys(S.fut).forEach(y=>[1,2,3,4].forEach(r=>S.fut[y][r].forEach((own,orig)=>{ if(own===o) assets.push({pos:'PICK',v:pickV(y,r)}); })));
    assets.sort((a,b)=>b.v-a.v); pl.sort((a,b)=>b[3]-a[3]); teams.push({o,pl,assets}); }
  const big=Math.max(...teams.map(t=>t.assets.length)), slotAvg=[];
  for(let i=0;i<big;i++){ const vals=teams.map(t=>t.assets[i]).filter(a=>a&&a.v>0).map(a=>a.v); slotAvg.push(vals.length?Math.round(mean(vals)):0); }
  const out=teams.map(({o,pl,assets})=>{ const pos={QB:0,RB:0,WR:0,TE:0,PICK:0}; let adj=0;
    assets.forEach((a,i)=>{ const x=ktcPrAdj(a.v,slotAvg[i]); a.adj=x; adj+=x; pos[a.pos]+=x; });
    const top=pl.slice(0,20); const age=top.length?mean(top.map(p=>p[2])):0;
    return {o,value:Math.round(adj),total:Math.round(assets.reduce((s,a)=>s+a.v,0)),age,pos,young:pl.filter(p=>p[2]<=25).slice(0,3),src:"live"}; });
  out.sort((a,b)=>b.value-a.value).forEach((k,i)=>k.rank=i+1); return out; }

/* ---------------- season math ---------------- */
function season(){
  const rec=Array.from({length:N},()=>({w:0,l:0,t:0,pf:0,pa:0,pts:[],act:0,opt:0,ap:[0,0],weeks:[]})); const games=[];
  for(let wi=0;wi<C.weeks.length;wi++){const w=wi+1; if(w>C.lastW||w>REG) continue; const wk=C.weeks[wi]; const by={};
    wk.forEach(([o,p,op,m])=>{ if(p==null||o==null||o>=N) return; const r=rec[o]; r.pf+=p; r.pts.push(p); r.weeks.push([w,p,op]); if(op!=null){r.act+=p; r.opt+=op;} (by[m]=by[m]||[]).push([o,p]); });
    Object.entries(by).forEach(([m,pr])=>{ if(pr.length!==2) return; const [a,b]=pr; rec[a[0]].pa+=b[1]; rec[b[0]].pa+=a[1];
      if(a[1]>b[1]){rec[a[0]].w++;rec[b[0]].l++} else if(b[1]>a[1]){rec[b[0]].w++;rec[a[0]].l++} else {rec[a[0]].t++;rec[b[0]].t++}
      games.push({w,m:+m,a:a[0],as:a[1],b:b[0],bs:b[1]}); });
    const sc=wk.filter(x=>x[1]!=null&&x[0]<N); sc.forEach(([o,p])=>sc.forEach(([o2,p2])=>{ if(o2!==o){ if(p>p2) rec[o].ap[0]++; else if(p<p2) rec[o].ap[1]++; }}));
  } return {rec,games}; }
function erf(x){const t=1/(1+0.3275911*Math.abs(x)); const y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x); return x>=0?y:-y;}
const winProb=(a,b)=>0.5*(1+erf((MODEL.mu[a]-MODEL.mu[b])/(MODEL.sd*Math.SQRT2)/Math.SQRT2));
function gauss(){let u=0,v=0;while(!u)u=Math.random();while(!v)v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
function simulate(forced,NS,draft){ NS=NS||8000; const out=Array.from({length:N},()=>({po:0,bye:0,top:0,last:0,wins:0,slots:new Array(N).fill(0)}));
  const baseW=SEA.rec.map(r=>r.w+r.t/2), baseP=SEA.rec.map(r=>r.pf);
  const W=new Float64Array(N), P=new Float64Array(N), MX=new Float64Array(N), idx=[...Array(N).keys()];
  const play=(a,b)=>{ const d=DECIDED[[a,b].sort().join('-')]; if(d!=null) return d===a?[a,b]:[b,a]; const sa=MODEL.mu[a]+gauss()*MODEL.sd, sb=MODEL.mu[b]+gauss()*MODEL.sd; return sa>=sb?[a,b]:[b,a]; };
  for(let s=0;s<NS;s++){ for(let i=0;i<N;i++){W[i]=baseW[i];P[i]=baseP[i];MX[i]=OPT0[i];}
    for(const g of REMAIN){ const f=forced[g.key]; let sa,sb;
      if(f!=null){ sa=MODEL.mu[g.a]; sb=MODEL.mu[g.b]; if(f===g.a){W[g.a]++} else {W[g.b]++} }
      else { sa=MODEL.mu[g.a]+gauss()*MODEL.sd; sb=MODEL.mu[g.b]+gauss()*MODEL.sd; if(sa>sb)W[g.a]++; else W[g.b]++; }
      P[g.a]+=sa; P[g.b]+=sb; MX[g.a]+=sa+GAP[g.a]; MX[g.b]+=sb+GAP[g.b]; }
    idx.sort((a,b)=>W[b]-W[a]||P[b]-P[a]);
    idx.forEach((t,r)=>{ const o=out[t]; o.wins+=W[t]; if(r<PT)o.po++; if(r<2)o.bye++; if(r===0)o.top++; if(r===N-1)o.last++; });
    if(draft){ const sd=idx.slice(0,PT), byMx=(a,b)=>MX[a]-MX[b];
      const r1a=play(sd[3],sd[4]), r1b=play(sd[2],sd[5]); const r2a=play(sd[0],r1a[0]), r2b=play(sd[1],r1b[0]); const fin=play(r2a[0],r2b[0]);
      [...idx.slice(PT).sort(byMx),...[r1a[1],r1b[1]].sort(byMx),...[r2a[1],r2b[1]].sort(byMx),fin[1],fin[0]].forEach((t,k)=>out[t].slots[k]++); } }
  out.forEach(o=>{o.po/=NS;o.bye/=NS;o.top/=NS;o.last/=NS;o.wins/=NS;o.slots=o.slots.map(x=>x/NS);o.avg=o.slots.reduce((a,p,k)=>a+p*(k+1),0)}); return out; }
function tradeNet(t){ const sides=t[3]; if(sides[0].length>3) return sides.map(s=>s[3]); return sides.map((s,i)=>s[1]-mean(sides.filter((_,j)=>j!==i).map(x=>x[1]))); }

let AT=null, H2H=null;
function liveAllTime(){ // snapshot covers through S.atThrough (Week 7 of 2026); add live regular-season weeks after it
  const thru=S.atThrough||7; AT=S.at.map(a=>({...a})); H2H=S.h2h.map(r=>r.map(x=>[...x]));
  if(+C.season!==2026) return;
  SEA.games.filter(g=>g.w>thru).forEach(g=>{ const A=AT[g.a],B=AT[g.b]; A.pf+=g.as; B.pf+=g.bs;
    if(g.as>g.bs){A.w++;B.l++;H2H[g.a][g.b][0]++;H2H[g.b][g.a][1]++;} else if(g.bs>g.as){B.w++;A.l++;H2H[g.b][g.a][0]++;H2H[g.a][g.b][1]++;} });
  SEA.rec.forEach((r,o)=>r.weeks.forEach(([w,p,op])=>{ if(w>thru&&op!=null){ AT[o].pts+=p; AT[o].opt+=op; } })); }
function compute(){
  C=S.cur; REG=C.pws-1; PT=C.pteams;
  SEA=season(); liveAllTime(); STAND=[...Array(N).keys()].sort((a,b)=>(SEA.rec[b].w+SEA.rec[b].t/2)-(SEA.rec[a].w+SEA.rec[a].t/2)||SEA.rec[b].pf-SEA.rec[a].pf);
  REMAIN=[]; for(let w=C.lastW+1; w<=REG; w++){ const wk=C.weeks[w-1]; if(!wk) continue; const by={}; wk.forEach(([o,p,op,m])=>{(by[m]=by[m]||[]).push(o)}); Object.entries(by).forEach(([m,pr])=>{ if(pr.length===2) REMAIN.push({w,m:+m,a:pr[0],b:pr[1],key:w+"-"+m}); }); }
  NEXTW=C.lastW+1<=REG?C.lastW+1:null;
  const all=SEA.rec.flatMap(r=>r.pts); const lm=mean(all)||120; let ss=0,n=0; SEA.rec.forEach(r=>{const mm=mean(r.pts); r.pts.forEach(x=>{ss+=(x-mm)**2;n++})});
  MODEL={lm,sd:Math.max(18,Math.sqrt(ss/Math.max(1,n-N))||30),mu:SEA.rec.map(r=>(r.pts.length*mean(r.pts)+3*lm)/(r.pts.length+3))};
  GAP=SEA.rec.map(r=>{const g=r.weeks.filter(x=>x[2]!=null).map(x=>x[2]-x[1]);return g.length?mean(g):15;});
  OPT0=SEA.rec.map(r=>r.weeks.reduce((s,x)=>s+(x[2]!=null?x[2]:x[1]),0));
  BASE=simulate({},12000,true); DORDER=[...Array(N).keys()].sort((a,b)=>BASE[a].avg-BASE[b].avg);
  const tv=teamValues(); KT={}; tv.forEach(k=>KT[k.o]=k); S.tv=tv;
  const posRank=pos=>{const arr=[...Array(N).keys()].sort((a,b)=>KT[b].pos[pos]-KT[a].pos[pos]); const r={}; arr.forEach((t,i)=>r[t]=i+1); return r;};
  PR={QB:posRank('QB'),RB:posRank('RB'),WR:posRank('WR'),TE:posRank('TE'),PICK:posRank('PICK')};
  const joke=new Set(S.jokeTs);
  TRADES=S.trades.filter(t=>t[3].length>=2&&!joke.has(t[2])).map(t=> KTCV ? [t[0],t[1],t[2],gradeTrade(t[3].map(s=>[s[0],s[2]?s[2].split('; ').map(it=>Math.round(avgItem(it,t[2],oneQBAt(t[2])))):[],s[2]]),t[2])] : t);
}
function windowOf(i){ // now = this season's playoff odds; later = KTC roster value rank and age
  const k=KT[i], po=BASE&&BASE[i]?BASE[i].po:0.5;
  if(po>=0.75) return (k.rank<=5&&k.age<27.5)?'Contend':'All-in';
  if(po>=0.25) return 'Bubble';
  return k.rank<=5?'Retool':'Rebuild'; }
const pillOf=w=>`<span class="pill p-${w.toLowerCase().replace(/[^a-z]/g,'')}">${w}</span>`;
const WCOL={"All-in":"var(--turf)","Contend":"var(--blue)","Bubble":"var(--muted)","Retool":"var(--amber-hi)","Rebuild":"var(--bad)"};
function bar(p,cls){const on=p>=0.7&&cls!=='amber';return `<span class="pct ${cls||''}"><i style="width:${Math.max(0,Math.min(100,p*100))}%"></i><em style="${on?'color:var(--turf-ink)':''}">${pctS(p)}</em></span>`;}
function lockTime(w){ return S.locks[w]||Infinity; }

/* ---------------- tabs ---------------- */
const TABS=[["home","Home"],["teams","All Teams"],["team","Team"],["offseason","Offseason"],["week","This Week"],["odds","Playoff Odds"],["luck","Luck & Lineups"],["trades","Trade Ledger"],["dynasty","Power Rankings"],["future","Next 4 Years"],["history","League Story"],["drafts","Drafts"],["whatif","What Ifs"],["pickem","Pick'em"],["polls","Polls"],["block","Trade Block"],["commish","Commish"]];
const GROUPS=[["home","Home",["home"]],["league","League",["week","odds","offseason","luck"]],["teams","Teams",["teams","team","dynasty","future"]],["trades","Trades",["trades"]],["history","History",["history","drafts","whatif"]],["club","Clubhouse",["pickem","polls","block","commish"]]];
const R={};
const SEASON_ONLY=new Set(["week","odds","pickem"]), OFF_ONLY=new Set(["offseason"]);
function modePref(){ try{ return localStorage.getItem('spdl_mode')||'auto'; }catch(e){ return 'auto'; } }
function autoMode(){ return (S&&(S.status==='complete'||S.champ!=null))?'off':'in'; }
function mode(){ const p=modePref(); return p==='in'||p==='off'?p:autoMode(); }
const visible=id=>mode()==='off'?!SEASON_ONLY.has(id):!OFF_ONLY.has(id);
const leaves=g=>GROUPS.find(x=>x[0]===g)[2].filter(visible);
const groupOf=id=>(GROUPS.find(x=>x[2].includes(id))||GROUPS[0])[0];
const label=id=>(TABS.find(t=>t[0]===id)||[id,id])[1];
let TEAM_SEL=0;
function current(){ const h=(location.hash||"").slice(1); const tm=/^team-(\d+)$/.exec(h); if(tm){ TEAM_SEL=+tm[1]; return 'team'; } if(TABS.some(t=>t[0]===h)) return h; if(GROUPS.some(g=>g[0]===h)) return leaves(h)[0]||"home"; return "home"; }
function renderNav(){ const g=groupOf(current()), picks=NEXTW&&Date.now()<lockTime(NEXTW)&&visible('pickem');
  $('tabs').innerHTML=GROUPS.map(([id,l])=>`<a href="#${leaves(id)[0]||id}" ${id===g?'aria-current="page"':''}>${l}${id==='club'&&picks?'<span class="dot" title="Pick\'em is open"></span>':''}</a>`).join(""); }
function subNav(cur){ const ls=leaves(groupOf(cur)).filter(x=>x!=='team'); if(ls.length<2) return ''; return `<nav class="subnav" aria-label="${esc(GROUPS.find(x=>x[0]===groupOf(cur))[1])}">${ls.map(id=>`<a href="#${id}" ${id===cur||(cur==='team'&&id==='teams')?'aria-current="page"':''}>${label(id)}</a>`).join("")}</nav>`; }
function show(){ if(!S) return; renderNav(); renderMode(); const cur=current(); const m=$('main'); m.innerHTML=`${subNav(cur)}<section class="panel" id="p-${cur}"></section>`; try{ R[cur]($('p-'+cur)); }catch(e){ console.error(e); m.innerHTML=`<div class="notice">Something went wrong drawing this page. Reload to try again.</div>`; } }
window.addEventListener('hashchange',()=>{show(); window.scrollTo({top:0});});
function renderMode(){ const el=$('modesw'); if(!el) return; const p=modePref(), a=autoMode();
  el.innerHTML=`<span>View</span>`+[['auto',`Auto${innerWidth<600?'':` (${a==='off'?'offseason':'in season'})`}`],['in','In season'],['off','Offseason']].map(([v,l])=>`<button type="button" data-mode="${v}" aria-pressed="${p===v}">${l}</button>`).join(""); }
document.addEventListener('click',e=>{ const b=e.target.closest('[data-mode]'); if(!b) return; try{ localStorage.setItem('spdl_mode',b.dataset.mode); }catch(x){}
  const cur=(location.hash||"").slice(1), hidden=mode()==='off'?SEASON_ONLY.has(cur):OFF_ONLY.has(cur); header(); if(hidden) location.hash='home'; else show(); });
function header(){ const top=STAND[0];
  if(mode()==='off'){ const c=S.champ, d1=DORDER?DORDER[0]:null, f=S.fut&&S.fut[C.season+1], o1=d1!=null&&f?f[1][d1]:d1;
    $('scorebug').innerHTML=`<div><b>${C.season+1}</b><span>Offseason</span></div><div><b>${c!=null?abbr(c):'TBD'}</b><span>${C.season} champ</span></div><div><b>${o1!=null?abbr(o1):'—'}</b><span>Pick 1.01</span></div>`; }
  else $('scorebug').innerHTML=`<div><b>${C.season}</b><span>Season</span></div><div><b>${NEXTW?('WK '+NEXTW):'POST'}</b><span>Up next</span></div><div><b>${abbr(top)}</b><span>No. 1 seed</span></div>`;
  const kd=KTCV?new Date(KTCV.gen):new Date(S.gen);
  $('fresh').textContent=(LIVE_OK?`Live from Sleeper · results through Week ${C.lastW}`:(LIVE_ERR?`Couldn't reach Sleeper, showing saved results through Week ${C.lastW}`:`Results through Week ${C.lastW}`))+` · KeepTradeCut values from ${kd.toLocaleDateString('en-US',{month:'short',day:'numeric'})}`;
  $('foot').innerHTML=`SPDL league hub · Results live from Sleeper, dynasty values from KeepTradeCut (superflex, refreshed daily). Playoff odds and draft order simulate the rest of the season 12,000 times.`; }

/* ---------------- HOME ---------------- */
const HOME_N=10; // regular teams
function pick(arr,seed){ return arr[Math.abs(seed)%arr.length]; }
function storylines(){ const out=[], add=(tag,score,head,sub,extra)=>out.push({tag,score,head,sub,extra:extra||''}); const sd=(C.lastW||0)+C.season;
  const nm=i=>`<b>${esc(short(i))}</b>`, T=[...Array(HOME_N).keys()], rec=SEA.rec;
  // rivalries: most lopsided all-time head-to-head
  const pairs=[]; T.forEach(a=>T.forEach(b=>{ if(a<b){ const [w,l]=H2H[a][b]; if(w+l>=6) pairs.push({a,b,w,l,edge:Math.abs(w-l)/(w+l)*Math.sqrt(w+l)}); } }));
  pairs.sort((x,y)=>y.edge-x.edge).slice(0,2).forEach((p,i)=>{ const [hi,lo,w,l]=p.w>=p.l?[p.a,p.b,p.w,p.l]:[p.b,p.a,p.l,p.w];
    add('Rivalry',90-i*15,`${nm(hi)} is ${w}-${l} all-time against ${nm(lo)}.`,pick([`That's not a rivalry, that's a landlord collecting rent.`,`${esc(short(lo))} should start paying ${esc(short(hi))} in advance.`,`At this point ${esc(short(lo))} just shows up to get the loss in.`],sd+i)); });
  // trades
  if(TRADES.length&&TRADES[0][3][0]&&TRADES[0][3][0].length>=4){
    const two=TRADES.filter(t=>t[3].length===2), net=new Array(HOME_N).fill(0), cnt=new Array(HOME_N).fill(0), pr={};
    TRADES.forEach(t=>t[3].forEach(sd_=>{ if(sd_[0]<HOME_N){ net[sd_[0]]+=sd_[3]; cnt[sd_[0]]++; } }));
    two.forEach(t=>{ const [x,y]=t[3]; if(x[0]>=HOME_N||y[0]>=HOME_N) return; const k=[x[0],y[0]].sort().join('-'); const e=pr[k]=pr[k]||{a:Math.min(x[0],y[0]),n:0,d:0}; e.n++; e.d+=x[0]===e.a?x[3]:y[3]; });
    const heist=[...two].sort((a,b)=>Math.max(b[3][0][3],b[3][1][3])-Math.max(a[3][0][3],a[3][1][3]))[0];
    if(heist){ const [w_,l_]=heist[3][0][3]>0?heist[3]:[heist[3][1],heist[3][0]];
      add('Heist',85,`The biggest robbery in league history: ${nm(w_[0])} took ${nm(l_[0])} for ${f0(w_[3])} in KTC value.`,`${esc(short(w_[0]))} got ${esc(w_[2]||'—')}. ${esc(short(l_[0]))} got ${esc(l_[2]||'—')}. Nobody has been that generous since.`,`<button class="btn sm" data-open-trade="${heist[2]}">See the crime scene</button>`); }
    Object.entries(pr).filter(([k,e])=>e.n>=2).map(([k,e])=>{ const [a,b]=k.split('-').map(Number); const wi=e.d>=0?e.a:(a===e.a?b:a), lo=wi===a?b:a; return {wi,lo,n:e.n,d:Math.abs(e.d)}; }).sort((x,y)=>y.d-x.d).slice(0,1)
      .forEach(f=>add('Trade partners',80,`${nm(f.wi)} has traded with ${nm(f.lo)} ${f.n} times and is up ${f0(f.d)} in KTC value.`,pick([`${esc(short(f.lo))} keeps answering the phone anyway.`,`Somebody take ${esc(short(f.lo))}'s phone away.`,`${esc(short(f.wi))} has ${esc(short(f.lo))} saved as "ATM" in their contacts.`],sd)));
    const byNet=T.filter(o=>cnt[o]>=3).sort((a,b)=>net[a]-net[b]);
    if(byNet.length){ const lo=byNet[0], hi=byNet[byNet.length-1];
      add('Trade record',75,`${nm(lo)} is ${f0(net[lo])} in KTC value across ${cnt[lo]} trades, worst in the league.`,pick([`Every trade offer from ${esc(short(lo))} is a gift. Accept immediately.`,`If ${esc(short(lo))} sends you a trade, don't even read it. Just hit accept.`],sd));
      add('Trade record',60,`${nm(hi)} is +${f0(net[hi])} in KTC value lifetime, best in the league.`,`If ${esc(short(hi))} sends you an offer, read it twice. Then decline.`); }
    const busy=[...T].sort((a,b)=>cnt[b]-cnt[a]), quiet=busy[busy.length-1];
    add('Trade volume',45,`${nm(busy[0])} has made ${cnt[busy[0]]} trades. ${nm(quiet)} has made ${cnt[quiet]}.`,`One of them treats this like a stock market. The other treats it like a museum.`); }
  // this season: bench points + luck + standings vs talent
  if(C.lastW>=3){ const bench=T.map(o=>({o,x:rec[o].opt-rec[o].act,g:rec[o].weeks.filter(w=>w[2]!=null).length})).sort((a,b)=>b.x-a.x)[0];
    if(bench.g) add('Lineups',70,`${nm(bench.o)} has left ${f0(bench.x)} points on the bench in ${C.season}, most in the league.`,`That's ${f1(bench.x/bench.g)} a week. The lineup is set by a coin flip and the coin is bad.`);
    const luck=T.map(o=>{ const g=rec[o].w+rec[o].l+rec[o].t, ap=rec[o].ap, exp=ap[0]+ap[1]?ap[0]/(ap[0]+ap[1])*g:0; return {o,d:rec[o].w+rec[o].t/2-exp,exp}; }).sort((a,b)=>b.d-a.d);
    const lk=luck[0], ul=luck[luck.length-1];
    if(lk.d>=1.5) add('Luck',72,`${nm(lk.o)} is ${rec[lk.o].w}-${rec[lk.o].l} but should be about ${f0(lk.exp)}-${f0(rec[lk.o].w+rec[lk.o].l-lk.exp)} based on points.`,(BASE&&BASE[lk.o].po<.01?`The schedule handed them free wins and they still missed the playoffs. Remarkable.`:pick([`Schedule merchant. Frauds get exposed in the playoffs.`,`Enjoy it while it lasts. The schedule gods are fickle.`],sd)));
    if(ul.d<=-1.5) add('Luck',68,`${nm(ul.o)} is ${rec[ul.o].w}-${rec[ul.o].l} but scored like a ${f0(ul.exp)}-win team.`,`Somebody check if they ran over a black cat in August.`);
    const st={}; STAND.forEach((o,i)=>st[o]=i+1);
    T.filter(o=>KT[o]&&KT[o].rank<=3&&st[o]>=7).forEach(o=>add('Paper tiger',66,`${nm(o)} has the ${ordinal(KT[o].rank)} most valuable roster and a ${rec[o].w}-${rec[o].l} record.`,`All that KTC value and nothing to show for it. Dynasty points don't count in the standings.`));
    T.filter(o=>KT[o]&&KT[o].rank>=7&&st[o]<=3).forEach(o=>add('Duct tape',64,`${nm(o)} is ${rec[o].w}-${rec[o].l} with the ${ordinal(KT[o].rank)}-ranked roster on KTC.`,`Held together with duct tape and prayers. It works until it doesn't.`)); }
  // dynasty
  if(S.tv&&S.tv[0]&&S.tv[0].age){ const old=[...S.tv].sort((a,b)=>b.age-a.age)[0];
    add('Roster age',50,`${nm(old.o)} has the oldest roster in the league, averaging ${old.age.toFixed(1)} years.`,pick([`The retirement home is open. Visiting hours are Sundays at 1.`,`Half the starting lineup is getting AARP mail.`],sd));
    const f=S.fut[C.season+1]; if(f){ const ones=T.map(o=>({o,n:f[1].filter(x=>x===o).length})).sort((a,b)=>b.n-a.n); if(ones[0].n>=2) add('Picks',55,`${nm(ones[0].o)} owns ${ones[0].n} first-round picks in ${C.season+1}.`,`Either a genius rebuild or a very expensive way to finish last. We'll know in three years.`); } }
  // all-time
  if(AT){ const ring=T.filter(o=>AT[o].titles===0&&AT[o].seasons>=4).sort((a,b)=>(AT[a].w/(AT[a].w+AT[a].l))-(AT[b].w/(AT[b].w+AT[b].l)));
    if(ring.length) add('Ringless',58,`${nm(ring[0])} is ${AT[ring[0]].w}-${AT[ring[0]].l} all-time with zero championships in ${AT[ring[0]].seasons} seasons.`,pick([`Still waiting on that first parade.`,`The trophy case is just a shelf with dust on it.`],sd));
    const eff=T.map(o=>({o,e:AT[o].opt?AT[o].pts/AT[o].opt:1})).sort((a,b)=>a.e-b.e)[0];
    add('Lineups',52,`${nm(eff.o)} has started the worst possible lineup more than anyone: ${(eff.e*100).toFixed(1)}% lineup efficiency all-time.`,`The bench has been the best part of this team for years.`); }
  if(S.records&&S.records.high&&S.records.high[0]){ const h=S.records.high[0]; add('Record book',40,`League record: ${nm(h[0])} put up ${f2(h[3])} in Week ${h[2]} of ${h[1]}.`,`Nobody has touched it since.`); }
  // phase 3: ledger-powered cards
  if(LEDGER&&KTCV&&S.rosters){ const trees=allTrees().filter(t=>t.chain.length>=2);
    const g=[...trees].sort((x,y)=>y.now-x.now)[0]; if(g){ const top=g.leaves.filter(l=>l.held).slice(0,2).map(l=>aShort(l.a));
      add('Trade tree',88,`${nm(g.o)} turned ${esc(g.got.map(aShort).slice(0,2).join(' and '))}${g.got.length>2?' and more':''} into ${esc(top.join(' and '))} over ${g.chain.length} trades.`,`What's left of that one deal is worth ${f0(g.now)} in KTC today. Compound interest, fantasy edition.`,`<button class="btn sm" data-open-trade="${g.ts}">Where it started</button>`); }
    const dust=[...trees].filter(t=>t.start>4000).sort((x,y)=>(x.now/x.start)-(y.now/y.start))[0];
    if(dust&&dust.now<dust.start*.15) add('Trade tree',74,`${nm(dust.o)} got ${esc(dust.got.map(aShort).slice(0,2).join(' and '))} (worth ${f0(dust.start)} at the time) and flipped it ${dust.chain.length} times.`,`Today all of it adds up to ${f0(dust.now)}. Turned gold into dust.`);
    const og=T.map(o=>({o,x:origins(o)})).filter(z=>z.x); if(og.length){ const sh=(z,k)=>{ const t=Object.values(z.x).reduce((a,b)=>a+b.v,0); return t?z.x[k].v/t:0; };
      const tr=[...og].sort((a,b)=>sh(b,'trade')-sh(a,'trade'))[0], dr=[...og].sort((a,b)=>sh(b,'draft')-sh(a,'draft'))[0];
      add('Roster build',62,`${Math.round(sh(tr,'trade')*100)}% of ${nm(tr.o)}'s roster value came from trades.`,pick([`Draft? Never heard of her. This roster was bought, not built.`,`Somebody check the receipts. Nothing on this team is homegrown.`],sd));
      add('Roster build',56,`${Math.round(sh(dr,'draft')*100)}% of ${nm(dr.o)}'s roster value was drafted by them.`,`Homegrown. Farm to table. Or nobody will trade with them.`);
      const wire=og.flatMap(z=>z.x.wire.p.map(p=>({...p,o:z.o}))).sort((a,b)=>b.v-a.v)[0];
      if(wire&&wire.v>1500) add('Waiver wire',60,`${nm(wire.o)} picked up ${esc(wire.n)} off the wire${wire.season?` in ${wire.season}`:''}. He's worth ${f0(wire.v)} now.`,`Free. Zero dollars. The rest of the league was asleep.`); }
    const mv=T.map(o=>{ const m=LEDGER.moves[o]||{}; return {o,n:Object.values(m).reduce((a,y)=>a+y.waiver+y.free_agent,0),c:(m[C.season]||{waiver:0,free_agent:0})}; }).sort((a,b)=>b.n-a.n);
    if(mv.length){ const hi=mv[0], lo=mv[mv.length-1]; add('Waiver wire',48,`${nm(hi.o)} has made ${hi.n} waiver and free-agent moves since 2020. ${nm(lo.o)} has made ${lo.n}.`,`One of them lives on the wire. The other thinks it's a scam.`); }
    const busts=LEDGER.drafts.filter(r=>r[6]==='rookie'&&r[1]===1&&r[0]<=C.season-2&&r[4]<N).map(r=>({r,n:lname(r[5])[0],v:ktcValue(lname(r[5])[0])||0})).sort((a,b)=>a.v-b.v||a.r[2]-b.r[2]);
    const b=busts.find(x=>x.r[2]<=5)||busts[0]; if(b) add('Draft bust',70,`${nm(b.r[4])} spent the ${pickLabel(1,b.r[2])} in ${b.r[0]} on ${esc(b.n)}.`,`He's worth ${f0(b.v)} now. ${pick([`The scouting department has been fired.`,`Somebody watched one highlight video.`],sd)}`);
    const steal=LEDGER.drafts.filter(r=>r[6]==='rookie'&&r[1]>=3&&r[4]<N).map(r=>({r,n:lname(r[5])[0],v:ktcValue(lname(r[5])[0])||0})).sort((a,b)=>b.v-a.v)[0];
    if(steal&&steal.v>3000) add('Draft steal',58,`${nm(steal.r[4])} took ${esc(steal.n)} in round ${steal.r[1]} of the ${steal.r[0]} draft.`,`Worth ${f0(steal.v)} today. Nine other teams passed on him two or more times.`); }
  // keep variety: at most 2 per tag
  const seen={}; return out.sort((a,b)=>b.score-a.score).filter(x=>(seen[x.tag]=(seen[x.tag]||0)+1)<=2).slice(0,10); }
R.home=function(el){ const off=mode()==='off', rec=SEA.rec; const stories=storylines();
  const snap=off?`<div class="card"><div class="h-row"><h3>${C.season+1} offseason</h3><a class="note" href="#offseason">Draft order and mock →</a></div><p style="margin:6px 0 0">${S.champ!=null?`<b>${esc(short(S.champ))}</b> are your ${C.season} champions.`:`The ${C.season} title hasn't been decided yet.`} ${DORDER?`<b>${esc(short((S.fut[C.season+1]||{1:[]})[1][DORDER[0]]??DORDER[0]))}</b> is on the clock at 1.01.`:''}</p></div>`
   :`<div class="card"><div class="h-row"><h3>${NEXTW?`Week ${NEXTW}`:'Playoffs'}</h3><a class="note" href="#week">Matchups and odds →</a></div><div class="tw"><table><thead><tr><th>#</th><th>Team</th><th class="r">Record</th><th class="r">Playoffs</th></tr></thead><tbody>${STAND.slice(0,10).map((o,i)=>`<tr class="${o===MY_TEAM?'me':''}"><td class="num muted">${i+1}</td><td>${teamCell(o)}</td><td class="r num">${rec[o].w}-${rec[o].l}</td><td class="r num">${BASE?pctS(BASE[o].po):''}</td></tr>`).join("")}</tbody></table></div></div>`;
  let seen=false; try{ seen=!!localStorage.getItem('spdl_welcome'); }catch(e){}
  const welcome=seen?'':`<div class="welcome" id="welcome"><b>Welcome to the SPDL hub.</b><ul>
    <li><b>Home</b> is the feed: auto-written storylines from the league's real numbers. Nobody is safe.</li>
    <li><b>Teams</b> has a scouting report for every team. Tap any team name anywhere on the site to open it.</li>
    <li><b>Trades</b> grades every deal since 2020 and follows trade trees to what they became.</li>
    <li><b>History</b> is the league story, old drafts and what-ifs. <b>Clubhouse</b> is pick'em, polls and the trade block: sign in with Google and claim your team.</li></ul>
    <div><button class="btn sm" id="welcome-x">Got it</button></div></div>`;
  el.innerHTML=`<div class="h-row"><div><div class="kicker">${off?`${C.season+1} offseason`:`${C.season} · ${NEXTW?'Week '+NEXTW:'Playoffs'}`}</div><h2>The Feed</h2></div></div>${welcome}
  <div class="feed">${stories.map(x=>`<article class="story"><div class="tag">${esc(x.tag)}</div><h4>${x.head}</h4><p>${x.sub}</p>${x.extra}</article>`).join("")}</div>
  ${snap}`;
  const wx=$('welcome-x'); if(wx) wx.onclick=()=>{ try{ localStorage.setItem('spdl_welcome','1'); }catch(e){} const w=$('welcome'); if(w) w.remove(); }; };

/* ---------------- LEDGER: trade trees, roster origins, draft results ---------------- */
let LEDGER=null, LX=null;
function lname(pid){ const n=LEDGER&&LEDGER.names[pid]; if(n) return n; const p=PLAYERS&&PLAYERS[pid]; return p?[p[0],p[1]]:['Player '+pid,'?']; }
function aItem(a){ // ledger asset id -> the item strings the value functions understand
  if(a.startsWith('p:')){ const n=lname(a.slice(2)); return `${n[0]} (${n[1]||'?'})`; }
  const [,y,r,o]=a.split(':'); const pp=LEDGER.pickPlayer[a]; if(pp){ const n=lname(pp); return `${y} R${r} → ${n[0]} (${n[1]||'?'})`; }
  return `${y} R${r} (${HANDLE(+o)})`; }
const aShort=a=>{ const it=aItem(a); const m=it.match(/→ (.+) \(/); return m?m[1]+` (${it.slice(0,7)})`:it.replace(/ \([A-Z?]+\)$/,''); };
function ledgerIndex(){ if(LX||!LEDGER) return LX; const gave={};
  LEDGER.trades.forEach((t,i)=>t[2].forEach(([o,got,gv])=>gv.forEach(a=>(gave[o+'|'+a]=gave[o+'|'+a]||[]).push([t[0],i]))));
  Object.values(gave).forEach(v=>v.sort((x,y)=>x[0]-y[0])); LX={gave,trees:null}; return LX; }
function holds(o,a){ if(a.startsWith('p:')) return (S.rosters&&S.rosters[o]||[]).includes(a.slice(2));
  const [,y,r,orig]=a.split(':'); const f=S.fut[y]; return !!(f&&f[r]&&f[r][+orig]===o); }
const curVal=a=>{ const it=aItem(a); if(a.startsWith('k:')&&!LEDGER.pickPlayer[a]&&+a.split(':')[1]<=C.season) return 0; return itemValue(it,false)||0; };
const tsVal=(a,ts)=>{ const it=aItem(a); return valueAt(it,ts,oneQBAt(ts))??itemValue(it,oneQBAt(ts))??0; };
function growTree(o,got,ts0){ // follow what a team received as it keeps flipping it; credit splits by value at the time
  const X=ledgerIndex(), leaves={}, chain=new Set(), steps={}; const q=got.map(a=>[a,1,ts0,0]);
  while(q.length){ const [a,w,after,d]=q.shift(); const pp=a.startsWith('k:')?LEDGER.pickPlayer[a]:null, ids=pp?[a,'p:'+pp]:[a];
    let nx=null; ids.forEach(id=>(X.gave[o+'|'+id]||[]).forEach(([t,i])=>{ if(t>after&&(!nx||t<nx[0])) nx=[t,i]; }));
    if(nx&&d<15&&w>=.03){ const [t,i]=nx; if(w>=.2) chain.add(t); const side=LEDGER.trades[i][2].find(x=>x[0]===o); const vs=side[2].map(g=>Math.max(1,tsVal(g,t))), tot=vs.reduce((x,y)=>x+y,0);
      const me=side[2].findIndex(g=>ids.includes(g)), share=me<0?1/side[2].length:vs[me]/tot; side[1].forEach(r=>q.push([r,w*share,t,d+1]));
      if(w>=.2){ const st=steps[t]=steps[t]||{t,i,sent:new Set(),got:side[1],to:LEDGER.trades[i][2].filter(x=>x[0]!==o).map(x=>x[0]),w:0,sentV:0,gotV:side[1].reduce((x,r)=>x+Math.max(0,tsVal(r,t)),0)}; st.sent.add(me<0?a:side[2][me]); st.all=side[2].length; st.w=Math.max(st.w,w); st.sentV+=me<0?0:vs[me]; }
      continue; }
    const id=pp?'p:'+pp:a, held=holds(o,id)||holds(o,a); const k=held?id:a; const L=leaves[k]=leaves[k]||{a:k,w:0,held}; L.w+=w; }
  const ls=Object.values(leaves).map(l=>({...l,v:l.held?l.w*curVal(l.a):0})).sort((x,y)=>y.v-x.v);
  return {o,ts:ts0,got,steps:Object.values(steps).sort((x,y)=>x.t-y.t).map(x=>({...x,sent:[...x.sent]})),chain:[...chain].sort(),leaves:ls,now:ls.reduce((x,l)=>x+l.v,0),start:got.reduce((x,a)=>x+tsVal(a,ts0),0)}; }
function allTrees(){ const X=ledgerIndex(); if(!X) return []; if(X.trees) return X.trees;
  X.trees=LEDGER.trades.flatMap(t=>t[2].filter(sd=>sd[0]<N&&sd[1].length).map(sd=>growTree(sd[0],sd[1],t[0]))).filter(tr=>tr.chain.length>=1); return X.trees; }
function treeHTML(tr,open){ const held=tr.leaves.filter(l=>l.held&&l.v>=50), gone=tr.leaves.filter(l=>!l.held);
  const dt=t=>new Date(t*1000).toLocaleDateString('en-US',{month:'short',year:'numeric'}), ch=(a,cls,extra)=>`<span class="tchip ${cls||''}">${esc(aShort(a))}${extra||''}</span>`;
  const pctChg=tr.start>0?(tr.now-tr.start)/tr.start:0, up=pctChg>=0, maxV=Math.max(tr.start,tr.now,1);
  const steps=tr.steps.map(st=>`<li class="tstep"><div class="tdot"></div><div class="tcontent"><div class="tdate">${dt(st.t)} · flipped to ${esc(st.to.map(short).join(' & '))}</div>
      <div class="tswap"><div class="tside out">${st.sent.map(x=>ch(x,'out')).join("")}${st.all>st.sent.length?`<span class="muted" style="font-size:12px;align-self:center">+ ${st.all-st.sent.length} other piece${st.all-st.sent.length===1?'':'s'}</span>`:''}</div><div class="tarrow" aria-hidden="true">→</div><div class="tside in">${st.got.slice(0,5).map(x=>ch(x,'in')).join("")}${st.got.length>5?`<span class="muted" style="font-size:12px">+${st.got.length-5}</span>`:''}</div></div>
      <button class="btn sm" data-open-trade="${st.t}">Trade details</button></div></li>`).join("");
  return `<details class="tree" ${open?'open':''}><summary>
    <span class="tsum-who"><span class="badge">${abbr(tr.o)}</span><span><b>${esc(short(tr.o))}</b><small class="muted">${dt(tr.ts)} · ${tr.chain.length} flip${tr.chain.length===1?'':'s'}</small></span></span>
    <span class="tsum-got">${tr.got.slice(0,3).map(a=>esc(aShort(a))).join(', ')}${tr.got.length>3?` <span class="muted">+${tr.got.length-3}</span>`:''}</span>
    <span class="tsum-val"><span class="tbar"><i style="width:${tr.start/maxV*100}%" class="then"></i></span><span class="tbar"><i style="width:${tr.now/maxV*100}%" class="${up?'nowup':'nowdn'}"></i></span><span class="num tnums">${f0(tr.start)} → <b>${f0(tr.now)}</b> <span class="${up?'up':'down'}">${up?'+':'−'}${Math.round(Math.abs(pctChg)*100)}%</span></span></span></summary>
    <ol class="ttl">
      <li class="tstep start"><div class="tdot"></div><div class="tcontent"><div class="tdate">${dt(tr.ts)} · got in a trade${(()=>{ const T=LEDGER.trades.find(x=>x[0]===tr.ts); const fr=T?T[2].filter(x=>x[0]!==tr.o).map(x=>short(x[0])):[]; return fr.length?' with '+esc(fr.join(' & ')):''; })()}</div><div class="tside in">${tr.got.map(a=>ch(a,'in')).join("")}</div><div class="note">Worth about ${f0(tr.start)} at the time.</div></div></li>
      ${steps}
      <li class="tstep end"><div class="tdot"></div><div class="tcontent"><div class="tdate">Today</div>
        ${held.length?`<div class="tside in">${held.slice(0,8).map(l=>ch(l.a,'keep',` <em>${f0(l.v)}${l.w<.995?` · ${Math.round(l.w*100)}%`:''}</em>`)).join("")}</div>`:'<div class="note">Nothing left. All of it was flipped, cut or retired.</div>'}
        ${gone.length?`<div class="note" style="margin-top:6px">Lost along the way: ${esc(gone.slice(0,6).map(l=>aShort(l.a)).join(', '))}${gone.length>6?` +${gone.length-6} more`:''}</div>`:''}
        ${held.some(l=>l.w<.995)?'<div class="note" style="margin-top:4px;font-size:12px">A % means only part of that player traces back to this deal, because other assets went out in the same trade.</div>':''}</div></li>
    </ol></details>`; }
function origins(o){ if(!LEDGER||!LEDGER.origins[o]||!KTCV) return null; const out={draft:{n:0,v:0,p:[]},trade:{n:0,v:0,p:[]},wire:{n:0,v:0,p:[]},original:{n:0,v:0,p:[]}};
  LEDGER.origins[o].forEach(([pid,how,ts,season,x])=>{ const n=lname(pid); if(!['QB','RB','WR','TE'].includes(n[1])) return; const v=ktcValue(n[0])||0; const k=how==='draft'||how==='startup'?'draft':how==='trade'?'trade':(how==='waiver'||how==='free_agent'||how==='commish')?'wire':'original';
    out[k].n++; out[k].v+=v; out[k].p.push({n:n[0],v,how,season,from:how==='trade'?x:null}); });
  Object.values(out).forEach(b=>b.p.sort((a,c)=>c.v-a.v)); return out; }
function draftRows(o){ if(!LEDGER) return []; return LEDGER.drafts.filter(r=>r[6]==='rookie'&&r[4]===o).map(r=>{ const n=lname(r[5]); return {y:r[0],r:r[1],no:r[2],orig:r[3],n:n[0],pos:n[1],v:ktcValue(n[0])||0,held:(S.rosters[o]||[]).includes(r[5])}; }); }
const pickLabel=(r,no)=>`${r}.${String(((no-1)%N)+1).padStart(2,'0')}`;

/* ---------------- TEAMS ---------------- */
function teamFacts(o){ const cur=o<N, T=[...Array(N).keys()];
  const trades=TRADES.map(t=>{ const i=t[3].findIndex(s=>s[0]===o); return i<0?null:{t,net:tradeNet(t)[i],got:t[3][i][2],gave:t[3].filter((_,j)=>j!==i).map(x=>x[2]).join('; ')}; }).filter(Boolean);
  const net=trades.reduce((a,x)=>a+x.net,0), won=trades.filter(x=>x.net>0).length;
  const partners={}; trades.forEach(x=>{ if(x.t[3].length!==2) return; const other=x.t[3].find(s=>s[0]!==o)[0]; const p=partners[other]=partners[other]||{n:0,d:0}; p.n++; p.d+=x.net; });
  const allNet=T.map(t=>TRADES.reduce((a,tr)=>{ const i=tr[3].findIndex(s=>s[0]===t); return i<0?a:a+tradeNet(tr)[i]; },0)), netRank=[...T].sort((a,b)=>allNet[b]-allNet[a]).indexOf(o)+1;
  const cnt=T.map(t=>TRADES.filter(tr=>tr[3].some(s=>s[0]===t)).length), cntRank=[...T].sort((a,b)=>cnt[b]-cnt[a]).indexOf(o)+1;
  const eff=T.map(t=>AT[t].opt?AT[t].pts/AT[t].opt:0), effRank=[...T].sort((a,b)=>eff[b]-eff[a]).indexOf(o)+1;
  const rec=SEA.rec, games=t=>rec[t].w+rec[t].l+rec[t].t, apx=t=>{ const ap=rec[t].ap; return ap[0]+ap[1]?ap[0]/(ap[0]+ap[1])*games(t):0; };
  const luck=T.map(t=>rec[t].w+rec[t].t/2-apx(t)), luckRank=[...T].sort((a,b)=>luck[b]-luck[a]).indexOf(o)+1;
  const bench=T.map(t=>rec[t].opt-rec[t].act), benchRank=[...T].sort((a,b)=>bench[b]-bench[a]).indexOf(o)+1;
  const paRank=[...T].sort((a,b)=>rec[b].pa-rec[a].pa).indexOf(o)+1;
  const h2h=S.owners.map((_,j)=>j).filter(j=>j!==o&&H2H[o]&&H2H[o][j]&&(H2H[o][j][0]+H2H[o][j][1])>0).map(j=>({j,w:H2H[o][j][0],l:H2H[o][j][1]}));
  const owns=[...h2h].filter(x=>x.w+x.l>=4).sort((a,b)=>(b.w-b.l)-(a.w-a.l)||b.w-a.w)[0], ownedBy=[...h2h].filter(x=>x.w+x.l>=4).sort((a,b)=>(a.w-a.l)-(b.w-b.l)||b.l-a.l)[0];
  const seasons=[...S.hist].sort((a,b)=>a.s-b.s).map(h=>{ const st=h.st.find(r=>+r[0]===o); if(!st) return null; const order=[...h.st].sort((a,b)=>b[1]-a[1]||b[3]-a[3]); const rk=order.findIndex(r=>+r[0]===o)+1;
    const po=(h.po||[]).map(Number), fin=+h.champ===o&&h.champ!=null?'Champion':+h.ru===o&&h.ru!=null?'Runner-up':+h.third===o&&h.third!=null?'Third':po.includes(o)?'Playoffs':(+h.s===C.season&&!+h.done&&!S.champ&&BASE&&cur&&BASE[o].po>0.01)?'In the hunt':'Missed';
    if(+h.s===C.season&&cur){ const r=SEA.rec[o], f2_=S.champ===o?'Champion':S.runner===o?'Runner-up':BASE&&BASE[o].po>=.99?'Playoffs':BASE&&BASE[o].po>.01?'In the hunt':'Missed'; return {s:+h.s,w:r.w,l:r.l,pf:r.pf,rk:STAND.indexOf(o)+1,fin:f2_,n:N}; }
    return {s:+h.s,w:st[1],l:st[2],pf:st[3],rk,fin,n:h.st.length}; }).filter(Boolean);
  const grade=DR&&DR.grades?DR.grades.find(g=>g[0]===o):null;
  const quotes=trades.flatMap(x=>(LORE&&LORE.tradeChat&&LORE.tradeChat[String(x.t[2])])||[]).slice(0,3);
  return {trades,net,won,partners,netRank,cnt:cnt[o],cntRank,eff:eff[o],effRank,luck:luck[o],luckRank,bench:bench[o],benchRank,paRank,h2h,owns,ownedBy,seasons,grade,quotes}; }
function verdict(o,f){ const w=windowOf(o), k=KT[o], at=AT[o], sd=o+C.season; const bits=[];
  bits.push({Contend:`Built to win now and later. Annoyingly well run.`,'All-in':`Pushed every chip in for a title run. The bill comes due eventually.`,Bubble:`Stuck in the middle: not good enough to win, not bad enough to rebuild.`,Retool:`Good roster, bad season. A couple of moves from scary.`,Rebuild:`Cooked. The future is the only thing left to sell.`}[w]);
  if(f.netRank===1) bits.push(`Best trader in the league, so stop sending them offers.`); else if(f.netRank>=9) bits.push(pick([`Bleeds value in trades like it's a hobby.`,`Every trade they make is a charity donation.`],sd));
  if(f.effRank>=9) bits.push(`Sets lineups like they're picking names out of a hat.`); else if(f.effRank===1) bits.push(`Never leaves points on the bench, which is somehow annoying.`);
  if(at&&at.titles===0&&at.seasons>=4) bits.push(pick([`Still no ring.`,`${at.seasons} seasons, zero titles.`],sd)); else if(at&&at.titles>=2) bits.push(`${at.titles} titles. Act accordingly.`);
  return bits.slice(0,3).join(' '); }
R.teams=function(el){ const off=mode()==='off', rec=SEA.rec;
  el.innerHTML=`<div class="h-row"><div><div class="kicker">Scouting reports</div><h2>Teams</h2></div></div>
  <div class="tgrid">${[...Array(N).keys()].sort((a,b)=>KT[a].rank-KT[b].rank).map(o=>{ const at=AT[o]; return `<a class="tcard" href="#team-${o}">
    <div class="h-row" style="align-items:flex-start"><span class="tshort"><span class="badge">${abbr(o)}</span><span style="display:grid"><b>${esc(NAME(o))}</b><small class="muted">${esc(HANDLE(o))}</small></span></span>${pillOf(windowOf(o))}</div>
    <div class="tmini"><div><b>${rec[o].w}-${rec[o].l}</b><span>${C.season}</span></div><div><b>${KT[o].rank}</b><span>Dynasty rank</span></div><div><b>${at?at.titles:0}</b><span>Titles</span></div></div></a>`; }).join("")}</div>`; };
R.team=function(el){ const o=TEAM_SEL; if(!(o>=0&&o<S.owners.length)){ el.innerHTML='<div class="notice">No such team.</div>'; return; }
  if(!DR){ j('data/drafts.json').then(d=>{DR=d; if(current()==='team') show();}).catch(()=>{DR={}}); }
  const cur=o<N, f=teamFacts(o), at=AT[o], rec=cur?SEA.rec[o]:null, k=cur?KT[o]:null, rank=cur?STAND.indexOf(o)+1:null;
  if(cur&&!FUT) setTimeout(()=>{ if(!FUT){ FUT=computeFuture(); if(current()==='team') show(); } },60);
  const st=(v,l)=>`<div class="stat"><b>${v}</b><span>${l}</span></div>`, sec=(t,b)=>`<div class="card"><h3 style="margin-bottom:10px">${t}</h3>${b}</div>`;
  const tline=x=>x?`<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="note">${new Date(x.t[2]*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})} · <b class="${x.net>=0?'up':'down'}">${sgn(x.net)} KTC</b></div><div style="font-size:14px"><span class="muted">Got</span> ${esc(x.got||'—')}<br><span class="muted">Gave</span> ${esc(x.gave||'—')}</div><button class="btn sm" style="margin-top:6px" data-open-trade="${x.t[2]}">Open in ledger</button></div>`:'';
  const best=[...f.trades].sort((a,b)=>b.net-a.net)[0], worst=[...f.trades].sort((a,b)=>a.net-b.net)[0];
  const fu=FUT&&cur?FUT.teams.find(t=>t.o===o):null;
  const finCls={Champion:'p-contend',['Runner-up']:'p-allin',Third:'p-bubble',Playoffs:'p-bubble','In the hunt':'p-bubble',Missed:'p-rebuild'};
  el.innerHTML=`<div><a class="note" href="#teams">← All teams</a></div>
  <div class="thero"><span class="badge big">${abbr(o)}</span><div><div class="kicker">${esc(HANDLE(o))}${cur?' · '+pillOf(windowOf(o)):' · former team'}</div><h2 style="margin:2px 0 6px">${esc(NAME(o))}</h2>${cur?`<p class="lead" style="margin:0">${esc(verdict(o,f))}</p>`:''}</div></div>
  <div class="stats">${cur?st(`${rec.w}-${rec.l}${rec.t?'-'+rec.t:''}`,`${C.season} · ${ordinal(rank)}`)+st(f0(k.value),`Team value · ${ordinal(k.rank)}`):''}${at?st(`${at.w}-${at.l}`,'All-time record')+st(at.titles?'🏆'.repeat(at.titles):'0','Titles')+st(at.po,'Playoff trips'):''}${st(sgn(f.net),`Trade KTC · ${ordinal(f.netRank)}`)}</div>
  <div class="grid2">
  ${sec('Season by season',`<div class="tw"><table><thead><tr><th>Year</th><th class="r">Record</th><th class="r">PF</th><th class="r">Reg. finish</th><th>Result</th></tr></thead><tbody>${[...f.seasons].reverse().map(x=>`<tr><td class="num">${x.s}</td><td class="r num">${x.w}-${x.l}</td><td class="r num">${f0(x.pf)}</td><td class="r num">${ordinal(x.rk)}</td><td><span class="pill ${finCls[x.fin]||''}">${x.fin}</span></td></tr>`).join("")}</tbody></table></div>`)}
  ${sec('Rivalries',`${f.owns?`<p style="margin:0 0 4px"><b>Owns:</b> ${esc(short(f.owns.j))} (${f.owns.w}-${f.owns.l})</p>`:''}${f.ownedBy&&f.ownedBy.l>f.ownedBy.w?`<p style="margin:0 0 10px"><b>Owned by:</b> ${esc(short(f.ownedBy.j))} (${f.ownedBy.w}-${f.ownedBy.l})</p>`:''}
    <div class="tw"><table><thead><tr><th>Opponent</th><th class="r">W-L</th><th>Edge</th></tr></thead><tbody>${[...f.h2h].sort((a,b)=>(b.w-b.l)-(a.w-a.l)).map(x=>`<tr><td>${teamCell(x.j,null,true)}</td><td class="r num">${x.w}-${x.l}</td><td>${bar(x.w/(x.w+x.l),x.w>=x.l?'':'amber')}</td></tr>`).join("")}</tbody></table></div>`)}
  </div>
  <div class="grid2">
  ${sec('Trading',`<div class="stats">${st(f.trades.length,`Trades · ${ordinal(f.cntRank)} most`)}${st(`${f.won}-${f.trades.length-f.won}`,'Won-lost')}${st(sgn(f.net),'Net KTC')}</div>
    ${best&&best.net>0?`<h4 style="margin:12px 0 0">Best trade</h4>${tline(best)}`:''}${worst&&worst.net<0?`<h4 style="margin:12px 0 0">Worst trade</h4>${tline(worst)}`:''}
    <h4 style="margin:12px 0 4px">By partner</h4><div class="tw"><table><thead><tr><th>Partner</th><th class="r">Trades</th><th class="r">Net KTC</th></tr></thead><tbody>${Object.entries(f.partners).sort((a,b)=>b[1].n-a[1].n).map(([j,p])=>`<tr><td>${teamCell(+j,null,true)}</td><td class="r num">${p.n}</td><td class="r num ${p.d>=0?'up':'down'}">${sgn(p.d)}</td></tr>`).join("")}</tbody></table></div>
    <div style="margin-top:8px"><a href="#trades" data-tp-trades="${o}">Every ${esc(short(o))} trade →</a></div>`)}
  <div style="display:grid;gap:16px">
  ${cur?sec('Manager habits',`<div class="habits">
    <div><b>${(f.eff*100).toFixed(1)}%</b><span>All-time lineup efficiency · ${ordinal(f.effRank)} of ${N}</span></div>
    <div><b>${f0(f.bench)}</b><span>Points left on the bench in ${C.season} · ${ordinal(f.benchRank)} most</span></div>
    <div><b>${f.luck>=0?'+':''}${f1(f.luck)}</b><span>Wins vs. what their scoring earned in ${C.season} · ${f.luckRank<=3?'lucky':f.luckRank>=8?'unlucky':'about fair'}</span></div>
    <div><b>${ordinal(f.paRank)}</b><span>Most points scored against them in ${C.season}</span></div>
    <div><b>${f.cnt}</b><span>Trades all-time · ${ordinal(f.cntRank)} most active</span></div></div>`):''}
  ${f.grade?sec('Rookie drafting',`<div class="stats">${st(f.grade[4],'Draft grade')}${st(f.grade[3],'Hit rate')}${st(`${f.grade[2]} of ${f.grade[1]}`,'Hits')}</div><p class="note" style="margin:8px 0 0">${esc(f.grade[5])}</p><div style="margin-top:6px"><a class="note" href="#drafts">Draft history →</a></div>`):''}
  ${f.quotes.length?sec('From the chat',f.quotes.map(q=>`<blockquote style="margin:6px 0;padding:6px 10px;border-left:3px solid var(--amber);background:var(--sunk);border-radius:4px">${esc(q)}</blockquote>`).join("")):''}
  </div></div>
  ${cur?teamLedgerHTML(o,sec,st):''}
  ${cur?`<div class="grid2">${sec('Roster core',`<div class="tw"><table><thead><tr><th>Player</th><th>Pos</th><th class="r">Age</th><th class="r">KTC</th></tr></thead><tbody>${rosterTop(o).map(p=>`<tr><td><b>${esc(p[0])}</b></td><td><span class="chip">${p[1]}</span></td><td class="r num">${p[2]||''}</td><td class="r num">${f0(p[3])}</td></tr>`).join("")}</tbody></table></div>
    <div class="stats" style="margin-top:10px">${['QB','RB','WR','TE','PICK'].map(p=>st(ordinal(PR[p][o]),`${p==='PICK'?'Picks':p} room`)).join("")}</div>`)}
    ${sec('Picks & outlook',`<div style="display:grid;gap:4px;font-size:14px">${Object.keys(S.fut).map(y=>`<div><span class="muted num">${y}</span> ${picksHeld(o,y)}</div>`).join("")}</div>
    ${fu?`<h4 style="margin:14px 0 6px">Next ${FUT.yrs.length} years (simulated)</h4><div class="tw"><table><thead><tr><th>Year</th><th class="r">Avg finish</th><th class="r">Top 3</th><th class="r">Title</th></tr></thead><tbody>${FUT.yrs.map((y,i)=>`<tr><td class="num">${y}</td><td class="r num">${ordinal(Math.round(fu.avgRank[i]))}</td><td class="r num">${pctS(fu.top3[i])}</td><td class="r num">${pctS(fu.title[i])}</td></tr>`).join("")}</tbody></table></div><div style="margin-top:6px"><a class="note" href="#future">How this works →</a></div>`:'<p class="note">Simulating the next four years…</p>'}`)}</div>`:''}`; };
function teamLedgerHTML(o,sec,st){ if(!LEDGER) return ''; const og=origins(o), dr=draftRows(o), trees=allTrees().filter(t=>t.o===o);
  const tot=og?Object.values(og).reduce((x,b)=>x+b.v,0):0, lab={draft:'Drafted',trade:'Traded for',wire:'Waivers & free agency',original:'Original 2020 roster'};
  const built=og?`<div class="built">${['draft','trade','wire','original'].filter(k=>og[k].n).map(k=>`<div><div class="h-row"><b>${lab[k]}</b><span class="num">${tot?Math.round(og[k].v/tot*100):0}% of value · ${og[k].n}</span></div><div class="pct"><i style="width:${tot?og[k].v/tot*100:0}%"></i></div><div class="note">${esc(og[k].p.slice(0,4).map(p=>p.n+(k==='trade'&&p.from!=null?` (from ${short(p.from)})`:k==='draft'&&p.season?` (${p.season})`:'')).join(', '))}</div></div>`).join("")}</div>`:'';
  const hits=[...dr].sort((a,b)=>b.v-a.v), early=dr.filter(d=>d.r<=2), bust=[...early].sort((a,b)=>a.v-b.v||a.no-b.no)[0], stealP=[...dr].filter(d=>d.r>=2).sort((a,b)=>b.v-a.v)[0];
  const drafted=dr.length?`<div class="stats">${st(dr.length,'Rookie picks made')}${st(f0(dr.reduce((x,d)=>x+d.v,0)),'KTC of draftees today')}${st(dr.filter(d=>d.held).length,'Still on the roster')}</div>
    <div class="tw" style="margin-top:10px"><table><thead><tr><th>Year</th><th>Pick</th><th>Player</th><th class="r">KTC now</th><th></th></tr></thead><tbody>${hits.slice(0,8).map(d=>`<tr><td class="num">${d.y}</td><td class="num">${pickLabel(d.r,d.no)}</td><td><b>${esc(d.n)}</b> <span class="muted">${d.pos}</span></td><td class="r num">${f0(d.v)}</td><td>${d.held?'':'<span class="muted" style="font-size:12px">gone</span>'}</td></tr>`).join("")}</tbody></table></div>
    ${bust?`<p class="note" style="margin:8px 0 0"><b>Biggest miss:</b> ${esc(bust.n)} at ${pickLabel(bust.r,bust.no)} in ${bust.y} (worth ${f0(bust.v)} now).${stealP&&stealP.v>2500?` <b>Best late pick:</b> ${esc(stealP.n)} at ${pickLabel(stealP.r,stealP.no)} in ${stealP.y}.`:''}</p>`:''}`:'<p class="note">No rookie picks made.</p>';
  const tb=uniqTrees([...trees].filter(t=>t.chain.length>=1).sort((a,b)=>b.now-a.now),3);
  return `<div class="grid2">${sec('How this roster was built',built+'<p class="note" style="margin:8px 0 0">Share of current KTC value by how each player arrived.</p>')}${sec('Rookie draft results',drafted)}</div>
  ${tb.length?sec('Best trade trees',tb.map((t,i)=>treeHTML(t,i===0)).join("")):''}`; }
function rosterTop(o){ if(!(KTCV&&PLAYERS&&S.rosters)) return []; return (S.rosters[o]||[]).map(id=>{ const p=PLAYERS[id]; if(!p||!['QB','RB','WR','TE'].includes(p[1])) return null; const k=KTCV.byName[norm(p[0])]; return [p[0],p[1],k?Math.floor(k[1]):p[3],k?k[0]:0]; }).filter(Boolean).sort((a,b)=>b[3]-a[3]).slice(0,10); }

/* ---------------- OFFSEASON ---------------- */
R.offseason=function(el){ const rec=SEA.rec, c=S.champ, ru=S.runner, f27=S.fut[C.season+1]||S.fut[String(C.season+1)], final=c!=null;
  const recent=TRADES.slice(0,6);
  el.innerHTML=`<div class="h-row"><div><div class="kicker">${final?`${C.season} is in the books`:`Looking ahead to ${C.season+1}`}</div><h2>Offseason</h2></div></div>
  <p class="lead">${final?`<b>${esc(NAME(c))}</b> won the ${C.season} title${ru!=null?` over ${esc(NAME(ru))}`:''}. `:`The ${C.season} title game hasn't been played yet, so the draft order below is still projected. `}Everything here now points at ${C.season+1}: the rookie draft, trades and where each roster is headed.</p>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:8px">${C.season} regular-season standings</h3><div class="tw"><table><thead><tr><th>#</th><th>Team</th><th class="r">Record</th><th class="r">PF</th><th>Finish</th></tr></thead><tbody>
    ${STAND.map((t,i)=>`<tr class="${t===MY_TEAM?'me':''}"><td class="num muted">${i+1}</td><td>${teamCell(t)}</td><td class="r num">${rec[t].w}-${rec[t].l}${rec[t].t?'-'+rec[t].t:''}</td><td class="r num">${f0(rec[t].pf)}</td><td>${t===c?'<span class="pill p-contend">Champion</span>':t===ru?'<span class="chip">Runner-up</span>':''}</td></tr>`).join("")}</tbody></table></div></div>
  <div class="card"><h3 style="margin-bottom:8px">${C.season+1} draft order${final?'':' (projected)'}</h3><p class="note" style="margin:0 0 8px">SPDL rules: non-playoff teams by lowest max PF, then playoff teams by how far they went. Amber chips are picks that changed hands.</p><div class="tw"><table><thead><tr><th>Pick</th><th>Original team</th><th>1st owner</th><th>2nd owner</th></tr></thead><tbody>
    ${DORDER.map((t,i)=>{ const o1=f27?f27[1][t]:t, o2=f27?f27[2][t]:t; return `<tr class="${(o1===MY_TEAM||o2===MY_TEAM)?'me':''}"><td class="num"><b>${i+1}</b></td><td>${teamCell(t,null,true)}</td><td>${o1===t?'<span class="muted">Own</span>':`<span class="chip from">${esc(short(o1))}</span>`}</td><td>${o2===t?'<span class="muted">Own</span>':`<span class="chip from">${esc(short(o2))}</span>`}</td></tr>`; }).join("")}</tbody></table></div></div></div>
  ${mockCard(f27)}
  <div class="grid2"><div class="card"><h3 style="margin-bottom:8px">Dynasty rankings</h3><div class="tw"><table><thead><tr><th>#</th><th>Team</th><th>Window</th><th class="r">Value</th></tr></thead><tbody>
    ${[...S.tv].sort((a,b)=>a.rank-b.rank).map(k=>`<tr class="${k.o===MY_TEAM?'me':''}"><td class="num muted">${k.rank}</td><td>${teamCell(k.o)}</td><td>${pillOf(windowOf(k.o))}</td><td class="r num">${f0(k.value)}</td></tr>`).join("")}</tbody></table></div><p class="note" style="margin:8px 0 0"><a href="#dynasty">Full dynasty breakdown</a> · <a href="#future">Next 4 Years</a></p></div>
  <div class="card"><h3 style="margin-bottom:8px">Latest trades</h3>${recent.length?recent.map(t=>`<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="note">${new Date(t[2]*1000).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</div><div>${t[3].map(sd=>`<b>${esc(short(sd[0]))}</b> <span class="muted">gets</span> ${esc(sd[2]||'—')}`).join('<br>')}</div><button class="btn" style="margin-top:6px;padding:4px 10px;font-size:13px" data-open-trade="${t[2]}">Open in ledger</button></div>`).join(""):'<div class="empty">No trades yet.</div>'}
    <p class="note" style="margin:8px 0 0"><a href="#block">See who's on the trade block</a></p></div></div>`; };

/* ---------------- THIS WEEK ---------------- */
R.week=function(el){ const rec=SEA.rec; let html=`<div class="h-row"><div><div class="kicker">${NEXTW?`Week ${NEXTW} · ${C.season}`:'Regular season complete'}</div><h2>This Week</h2></div></div>`;
  if(NEXTW){ const gs=REMAIN.filter(g=>g.w===NEXTW);
    html+=`<div class="grid2">${gs.map(g=>{const p=winProb(g.a,g.b); return `<div class="card"><div class="mu">
      <div class="side">${teamCell(g.a,`${rec[g.a].w}-${rec[g.a].l} · ${pctS(BASE[g.a].po)} playoffs`,true)}</div><div class="vs">VS</div>
      <div class="side r">${teamCell(g.b,`${rec[g.b].w}-${rec[g.b].l} · ${pctS(BASE[g.b].po)} playoffs`,true)}</div></div>
      <div class="wp"><i style="width:${p*100}%"></i><i style="width:${(1-p)*100}%"></i></div>
      <div class="wp-l"><span>${pctS(p)} · proj ${f1(MODEL.mu[g.a])}</span><span>proj ${f1(MODEL.mu[g.b])} · ${pctS(1-p)}</span></div>
      <div class="note" style="margin-top:6px" data-pk="${g.key}"></div></div>`}).join("")}</div>
      <p class="note">Win chances come from each team's scoring this season, pulled toward the league average early on. <a href="#pickem">Make your picks</a> before Thursday kickoff.</p>`; }
  const lw=C.lastW, gl=SEA.games.filter(g=>g.w===lw);
  if(gl.length){ const sc=C.weeks[lw-1].filter(x=>x[1]!=null&&x[0]<N);
    const hi=sc.reduce((a,b)=>b[1]>a[1]?b:a), lo=sc.reduce((a,b)=>b[1]<a[1]?b:a);
    const marg=gl.map(g=>({...g,mg:Math.abs(g.as-g.bs)})); const blow=marg.reduce((a,b)=>b.mg>a.mg?b:a), close=marg.reduce((a,b)=>b.mg<a.mg?b:a);
    const bench=sc.filter(x=>x[2]!=null).map(x=>[x[0],x[2]-x[1]]).sort((a,b)=>b[1]-a[1])[0];
    const Wn=g=>g.as>g.bs?[g.a,g.b,g.as,g.bs]:[g.b,g.a,g.bs,g.as]; const bw=Wn(blow), cw=Wn(close);
    html+=`<div class="h-row"><h3>Week ${lw} in review</h3></div><div class="grid3">${award("Top score",hi[0],f2(hi[1])+" points")}${award("Low score",lo[0],f2(lo[1])+" points")}${award("Biggest blowout",bw[0],`${f2(bw[2])}–${f2(bw[3])} over ${short(bw[1])}`)}${award("Closest game",cw[0],`${f2(cw[2])}–${f2(cw[3])} over ${short(cw[1])}`)}${bench?award("Left on the bench",bench[0],f2(bench[1])+" points short of the best lineup"):""}</div>
    <div class="card"><div class="tw"><table><thead><tr><th>Week ${lw} results</th><th class="r">Score</th><th></th><th>Opponent</th><th class="r">Score</th></tr></thead><tbody>${gl.map(g=>{const [w,l,ws,ls]=Wn(g);return `<tr><td>${teamCell(w)}</td><td class="r num"><b>${f2(ws)}</b></td><td class="muted">def.</td><td>${teamCell(l)}</td><td class="r num">${f2(ls)}</td></tr>`}).join("")}</tbody></table></div></div>`; }
  html+=`<div class="h-row"><h3>Standings</h3><a class="note" href="#odds">Full playoff odds →</a></div><div class="card tw">${standingsTable()}</div>`;
  el.innerHTML=html; fillPickCounts(el); };
function award(t,i,d){return `<div class="card"><div class="kicker" style="font-size:12px">${t}</div><div style="margin-top:6px">${teamCell(i)}</div><div class="note" style="margin-top:6px">${esc(d)}</div></div>`;}
function standingsTable(){ const rec=SEA.rec;
  return `<table><thead><tr><th>#</th><th>Team</th><th class="r">W-L</th><th class="r">PF</th><th class="r">PA</th><th class="r">Playoffs</th></tr></thead><tbody>
  ${STAND.map((t,i)=>{const r=rec[t],b=BASE[t]; return `<tr class="${i===PT-1?'cut':''} ${t===MY_TEAM?'me':''}"><td class="num muted">${i+1}</td><td>${teamCell(t,HANDLE(t))}</td><td class="r num"><b>${r.w}-${r.l}${r.t?'-'+r.t:''}</b></td><td class="r num">${f2(r.pf)}</td><td class="r num muted">${f2(r.pa)}</td><td class="r">${bar(b.po)}</td></tr>`}).join("")}</tbody></table>`; }

/* ---------------- PLAYOFF ODDS ---------------- */
let FORCED={};
R.odds=function(el){
  el.innerHTML=`<div class="h-row"><div><div class="kicker">${REMAIN.length} games left · top ${PT} make it, top 2 get byes</div><h2>Playoff Odds</h2></div><button class="btn" id="wif-reset" ${Object.keys(FORCED).length?'':'disabled'}>Clear my picks</button></div>
    <p class="lead">Every remaining regular-season game is simulated 12,000 times. Pick winners below to see how the race changes.</p>
    <div class="card tw" id="odds-table"></div><div class="h-row"><h3>What if…</h3><span class="note">Tap a team to make them win that game. Tap again to undo.</span></div><div class="card"><div class="wif" id="wif"></div></div>`;
  const draw=()=>{ const has=Object.keys(FORCED).length; const res=has?simulate(FORCED,8000):BASE; const rec=SEA.rec;
    const ord=[...Array(N).keys()].sort((a,b)=>res[b].po-res[a].po||res[b].wins-res[a].wins);
    $('odds-table').innerHTML=`<table><thead><tr><th>Team</th><th class="r">Now</th><th class="r">Proj W</th><th class="r">Playoffs</th>${has?'<th class="r">Change</th>':''}<th class="r">Bye</th><th class="r">No. 1 seed</th><th class="r">Last place</th></tr></thead><tbody>${ord.map(t=>{const r=res[t],b=BASE[t],d=r.po-b.po;return `<tr class="${t===MY_TEAM?'me':''}"><td>${teamCell(t,`${f1(MODEL.mu[t])} proj pts/wk`)}</td><td class="r num">${rec[t].w}-${rec[t].l}</td><td class="r num">${f1(r.wins)}</td><td class="r">${bar(r.po)}</td>${has?`<td class="r num ${d>0.005?'up':d<-0.005?'down':'muted'}">${Math.abs(d)<0.005?'—':(d>0?'+':'−')+Math.round(Math.abs(d)*100)}</td>`:''}<td class="r">${bar(r.bye,'amber')}</td><td class="r num">${pctS(r.top)}</td><td class="r num muted">${pctS(r.last)}</td></tr>`}).join("")}</tbody></table>`;
    $('wif-reset').disabled=!has; };
  const wk={}; REMAIN.forEach(g=>(wk[g.w]=wk[g.w]||[]).push(g));
  $('wif').innerHTML=Object.keys(wk).length?Object.entries(wk).map(([w,gs])=>`<div class="wk"><h4>Week ${w}</h4>${gs.map(g=>{const p=winProb(g.a,g.b);return `<div class="g"><button data-k="${g.key}" data-t="${g.a}" aria-pressed="${FORCED[g.key]===g.a}"><span>${esc(short(g.a))}</span><small>${pctS(p)}</small></button><button data-k="${g.key}" data-t="${g.b}" aria-pressed="${FORCED[g.key]===g.b}"><span>${esc(short(g.b))}</span><small>${pctS(1-p)}</small></button></div>`}).join("")}</div>`).join(""):'<div class="empty">The regular season is over.</div>';
  let tmr=null;
  $('wif').addEventListener('click',e=>{const b=e.target.closest('button'); if(!b) return; const k=b.dataset.k, t=+b.dataset.t; if(FORCED[k]===t) delete FORCED[k]; else FORCED[k]=t;
    b.parentElement.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(FORCED[k]===+x.dataset.t))); clearTimeout(tmr); tmr=setTimeout(draw,60); });
  $('wif-reset').addEventListener('click',()=>{FORCED={}; R.odds(el);}); draw(); };

/* ---------------- LUCK ---------------- */
R.luck=function(el){ const rec=SEA.rec;
  const rows=[...Array(N).keys()].map(t=>{const r=rec[t]; const apg=r.ap[0]+r.ap[1]; const exp=apg?r.ap[0]/apg*(r.w+r.l+r.t):0; return {t,r,exp,luck:(r.w+r.t/2)-exp,eff:r.opt?r.act/r.opt:null,lost:r.opt-r.act};});
  const byLuck=[...rows].sort((a,b)=>b.luck-a.luck); const maxL=Math.max(...rows.map(x=>Math.abs(x.luck)),1);
  const worst=[]; rec.forEach((r,t)=>r.weeks.forEach(([w,p,op])=>{if(op!=null)worst.push([t,w,op-p,p,op])})); worst.sort((a,b)=>b[2]-a[2]);
  const at=AT.map((a,i)=>({i,eff:a.opt?a.pts/a.opt:0,a})).filter(x=>x.i<N).sort((a,b)=>b.eff-a.eff);
  el.innerHTML=`<div class="h-row"><div><div class="kicker">Weeks 1–${C.lastW}</div><h2>Luck &amp; Lineups</h2></div></div>
  <p class="lead">Expected wins treat every week as if you played all nine other teams. The gap between that and your real record is schedule luck. Lineup efficiency compares the points you started with the best lineup you could have set.</p>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:10px">Schedule luck</h3>
    ${byLuck.map(x=>{const w=Math.abs(x.luck)/maxL*50;return `<div style="display:grid;grid-template-columns:minmax(0,1fr) 120px 52px;gap:10px;align-items:center;padding:5px 0;border-bottom:1px solid var(--line)"><div>${teamCell(x.t,`${x.r.w}-${x.r.l} actual · ${f1(x.exp)} expected · all-play ${x.r.ap[0]}-${x.r.ap[1]}`)}</div>
      <div style="position:relative;height:14px;background:var(--sunk);border-radius:3px"><span style="position:absolute;top:0;bottom:0;${x.luck>=0?`left:50%;width:${w}%;background:var(--good)`:`right:50%;width:${w}%;background:var(--bad)`};border-radius:2px;opacity:.85"></span><span style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--ink)"></span></div>
      <div class="num ${x.luck>=0?'up':'down'}" style="text-align:right;font-weight:600">${x.luck>=0?'+':'−'}${f1(Math.abs(x.luck))}</div></div>`}).join("")}<p class="note" style="margin-top:8px">Green = more wins than the scoring earned. Red = fewer.</p></div>
  <div class="card"><h3 style="margin-bottom:10px">Lineup grades</h3><div class="tw"><table><thead><tr><th>Team</th><th class="r">Efficiency</th><th class="r">Bench pts lost</th><th class="r">Perfect weeks</th></tr></thead><tbody>
    ${[...rows].sort((a,b)=>(b.eff||0)-(a.eff||0)).map(x=>{const perfect=x.r.weeks.filter(([w,p,op])=>op!=null&&op-p<0.5).length;return `<tr class="${x.t===MY_TEAM?'me':''}"><td>${teamCell(x.t)}</td><td class="r">${x.eff==null?'<span class="muted">—</span>':bar(x.eff,'amber')}</td><td class="r num">${f1(x.lost)}</td><td class="r num">${perfect}</td></tr>`}).join("")}</tbody></table></div></div></div>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:10px">Worst lineup calls this season</h3><div class="tw"><table><thead><tr><th>Team</th><th class="r">Week</th><th class="r">Scored</th><th class="r">Best possible</th><th class="r">Left</th></tr></thead><tbody>
    ${worst.slice(0,8).map(([t,w,d,p,op])=>`<tr><td>${teamCell(t)}</td><td class="r num">${w}</td><td class="r num">${f2(p)}</td><td class="r num">${f2(op)}</td><td class="r num down">${f1(d)}</td></tr>`).join("")}</tbody></table></div></div>
  <div class="card"><h3 style="margin-bottom:10px">All-time lineup efficiency</h3><div class="tw"><table><thead><tr><th>Manager</th><th class="r">Seasons</th><th class="r">Efficiency</th></tr></thead><tbody>
    ${at.map(x=>`<tr><td>${teamCell(x.i,HANDLE(x.i))}</td><td class="r num">${x.a.seasons}</td><td class="r">${bar(x.eff,'amber')}</td></tr>`).join("")}</tbody></table></div><p class="note">Regular-season weeks, 2020 through Week ${C.lastW} of ${C.season}.</p></div></div>`; };

/* ---------------- TRADES ---------------- */
let TF={season:"all",team:"all",pos:"all",fmt:"all",sort:"new",q:"",n:30};
let LORE=null;
function valueAt(it,ts,oneQB){ // KTC value on the day of the trade
  if(!KHIST) return null; const key=oneQB?'q':'sf', tN=yymmdd(new Date(ts*1000));
  const at=ser=>{ if(!ser||!ser.length) return null; const p=ser.find(x=>x[0]>=tN); return p?p[1]:ser[ser.length-1][1]; };
  let m=it.match(/^(\d{4}) R(\d) → (.+) \([A-Z]+\)$/);
  if(m) return pickSlotVal(+m[1],+m[2],m[3],oneQB)||null;
  m=it.match(/^(\d{4}) R(\d) \(/); if(m){ const h=KHIST.picks[`${m[1]} Mid ${ROUNDS[+m[2]-1]}`]; return h?at(h[key]):null; }
  m=it.match(/^(.+) \([A-Z?]+\)$/); if(m){ const h=KHIST.players[m[1]]; return h?at(h[key]):null; }
  return null; }
const posOfItem=it=>{ if(/^\d{4} R\d \(/.test(it)) return 'PICK'; const m=it.match(/\(([A-Z]+)\)$/); return /→/.test(it)?'PICK':(m?m[1]:''); };
function tradeMatches(t){
  if(TF.season!=="all"&&t[0]!=+TF.season) return false;
  if(TF.team!=="all"&&!t[3].some(s=>s[0]==+TF.team)) return false;
  if(TF.fmt==="1qb"&&!oneQBAt(t[2])) return false; if(TF.fmt==="sf"&&oneQBAt(t[2])) return false;
  const items=t[3].flatMap(s=>(s[2]||'').split('; '));
  if(TF.pos!=="all"&&!items.some(it=>posOfItem(it)===TF.pos)) return false;
  if(TF.q){ const q=TF.q.toLowerCase(); if(!items.some(it=>it.toLowerCase().includes(q))&&!t[3].some(s=>NAME(s[0]).toLowerCase().includes(q)||HANDLE(s[0]).toLowerCase().includes(q))) return false; }
  return true; }
const gap=t=>{const n=tradeNet(t); return Math.max(...n);};
function uniqTrees(list,n){ const seen=new Set(), out=[]; for(const t of list){ const k=t.leaves.filter(l=>l.held).map(l=>l.a).sort().join('|')||('x'+t.ts+t.o); if(seen.has(k)) continue; seen.add(k); out.push(t); if(out.length>=n) break; } return out; }
function treesCard(){ const T=allTrees(); if(!T.length) return ''; const flipped=T.filter(t=>t.chain.length>=2);
  const best=uniqTrees([...flipped].sort((a,b)=>b.now-a.now),5), long=uniqTrees([...T].sort((a,b)=>b.chain.length-a.chain.length||b.now-a.now),3), dust=uniqTrees([...flipped].filter(t=>t.start>3000).sort((a,b)=>(a.now/a.start)-(b.now/b.start)),3);
  return `<div class="card"><h3>Trade trees</h3><p class="note" style="margin:4px 0 10px">What a team got in one deal, followed through every later trade where they flipped it. Draft picks turn into the player taken. Open one to see each step.</p>
  <h4 style="margin:8px 0 4px">Grew into the most</h4>${best.map(t=>treeHTML(t)).join("")}
  <h4 style="margin:14px 0 4px">Longest chains</h4>${long.map(t=>treeHTML(t)).join("")}
  <h4 style="margin:14px 0 4px">Turned to dust</h4>${dust.map(t=>treeHTML(t)).join("")}</div>`; }
R.trades=function(el){ const seasons=[...new Set(TRADES.map(t=>t[0]))].sort((a,b)=>b-a); const owners=[...Array(S.owners.length).keys()];
  el.innerHTML=`<div class="h-row"><div><div class="kicker">${TRADES.length} trades since 2020</div><h2>Trade Ledger</h2></div></div>
  <p class="lead">Who won every trade, judged on each asset's <b>KeepTradeCut value from the day of the deal to today, weighted toward the time of the trade</b>. Tap any trade for the full breakdown.</p>
  ${treesCard()}
  <details class="card"><summary style="cursor:pointer;font-weight:600">How trades are graded</summary><ul style="margin:10px 0 0;padding-left:18px;display:grid;gap:6px">
    <li>Every player and pick is valued at its KTC value from the trade date to today, with each week counting a little less than the one before: a week one year after the deal counts half as much as the week of the deal, two years after counts a quarter. A deal is judged mostly on what it looked like when it happened and the season after, while what happened years later still counts, just less. A player who was a star when traded and fell off later doesn't wipe out the deal, and neither does a pick or prospect that only got valuable years down the road.</li>
    <li>Picks are graded as picks: KTC's current value for that slot (early, mid or late in the round, based on where it landed). A pick never turns into the player taken, so nobody gets credit or blame for a draft that happened after the deal. How each pick turned out shows in the trade details, the trade trees and the draft results.</li>
    <li>Trades before the league voted in superflex (June 1, 2021) use KTC's 1QB values.</li>
    <li>Two-team trades get KTC's own trade-calculator value adjustment: the side that got the best player is credited for consolidating, so a pile of depth pieces doesn't win automatically. KTC has no adjustment for 3+ team deals, so those compare each side with the average of the others.</li>
    <li>Joke trades and quick do-overs are left out and listed at the bottom.</li></ul></details>
  <div class="card filters" style="display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));align-items:end">
    <label style="grid-column:1/-1">Search players, picks or teams<input type="search" id="tf-q" placeholder="e.g. Jefferson, 2023 R1, Karl" value="${esc(TF.q)}" autocomplete="off"></label>
    <label>Season<select id="tf-s"><option value="all">All seasons</option>${seasons.map(s=>`<option ${TF.season==s?'selected':''}>${s}</option>`).join("")}</select></label>
    <label>Team<select id="tf-t"><option value="all">All teams</option>${owners.map(i=>`<option value="${i}" ${TF.team==i?'selected':''}>${esc(short(i))}</option>`).join("")}</select></label>
    <label>Includes<select id="tf-p">${[['all','Anything'],['QB','A QB'],['RB','An RB'],['WR','A WR'],['TE','A TE'],['PICK','A draft pick']].map(([v,l])=>`<option value="${v}" ${TF.pos===v?'selected':''}>${l}</option>`).join("")}</select></label>
    <label>Format<select id="tf-f">${[['all','Both'],['1qb','1QB era'],['sf','Superflex']].map(([v,l])=>`<option value="${v}" ${TF.fmt===v?'selected':''}>${l}</option>`).join("")}</select></label>
    <label>Sort<select id="tf-o">${[['new','Newest first'],['old','Oldest first'],['gap','Most lopsided'],['close','Closest'],['big','Most pieces']].map(([v,l])=>`<option value="${v}" ${TF.sort===v?'selected':''}>${l}</option>`).join("")}</select></label>
    <div style="display:flex;align-items:end"><button class="btn" id="tf-x">Clear filters</button></div></div>
  <div id="tl-stats"></div><div id="tl-count" class="note" aria-live="polite"></div>
  <div id="tl" style="display:grid;gap:12px"></div>
  <div style="text-align:center"><button class="btn" id="tl-more" hidden>Show more trades</button></div>
  <details class="card"><summary style="cursor:pointer"><h3 style="display:inline">Joke trades and do-overs (${S.tradedBack.length})</h3> <span class="note">Undone or redone within the hour. Not counted anywhere above.</span></summary>
  <div class="tw" style="margin-top:10px"><table><thead><tr><th>Date</th><th>Team</th><th>Got</th><th>Team</th><th>Got</th><th class="r">Undone after</th></tr></thead><tbody>${S.tradedBack.map(r=>`<tr><td class="muted" style="white-space:nowrap">${r[0]}</td><td>${teamCell(r[1],HANDLE(r[1]),true)}</td><td style="font-size:13px">${esc(r[2])}</td><td>${teamCell(r[3],HANDLE(r[3]),true)}</td><td style="font-size:13px">${esc(r[4])}${r[6]?`<div class="note">${esc(r[6])}</div>`:''}</td><td class="r num">${r[5]}</td></tr>`).join("")}</tbody></table></div></details>`;
  const draw=()=>{ const list=TRADES.filter(tradeMatches);
    const sorters={new:(a,b)=>b[2]-a[2],old:(a,b)=>a[2]-b[2],gap:(a,b)=>gap(b)-gap(a),close:(a,b)=>gap(a)-gap(b),big:(a,b)=>b[3].reduce((s,x)=>s+(x[2]||'').split('; ').length,0)-a[3].reduce((s,x)=>s+(x[2]||'').split('; ').length,0)};
    list.sort(sorters[TF.sort]||sorters.new);
    const tot=owners.map(()=>({net:0,n:0,won:0})); list.forEach(t=>{const nets=tradeNet(t); t[3].forEach((s,i)=>{tot[s[0]].net+=nets[i];tot[s[0]].n++; if(nets[i]>0)tot[s[0]].won++;});});
    const board=owners.filter(i=>tot[i].n).sort((a,b)=>tot[b].net-tot[a].net);
    const heists=list.map(t=>{const n=tradeNet(t);const i=n.indexOf(Math.max(...n));return {t,i,v:n[i]}}).sort((a,b)=>b.v-a.v).slice(0,3);
    const filtered=TF.season!=='all'||TF.team!=='all'||TF.pos!=='all'||TF.fmt!=='all'||TF.q;
    $('tl-stats').innerHTML=list.length?`<div class="grid2"><div class="card"><h3 style="margin-bottom:10px">Best traders${filtered?' (these trades)':' all-time'}</h3><div class="tw"><table class="sortable"><thead><tr><th>Manager</th><th class="r">Trades</th><th class="r">Won</th><th class="r">Net KTC</th></tr></thead><tbody>
      ${board.map(i=>`<tr class="${i===MY_TEAM?'me':''}"><td>${teamCell(i,HANDLE(i))}</td><td class="r num">${tot[i].n}</td><td class="r num">${tot[i].won}</td><td class="r num ${tot[i].net>=0?'up':'down'}" data-v="${Math.round(tot[i].net)}"><b>${sgn(tot[i].net)}</b></td></tr>`).join("")}</tbody></table></div></div>
      <div class="card"><h3 style="margin-bottom:10px">Biggest heists${filtered?' (these trades)':''}</h3>${heists.map(h=>{const it=(h.t[3][h.i][2]||'nothing').split('; ');return `<button class="heist" data-ts="${h.t[2]}" style="all:unset;display:block;cursor:pointer;padding:8px 0;border-bottom:1px solid var(--line);width:100%">${teamCell(h.t[3][h.i][0],`${new Date(h.t[2]*1000).toLocaleDateString('en-US',{month:'short',year:'numeric'})}${oneQBAt(h.t[2])?' · 1QB era':''} · ${sgn(h.v)} KTC`)}<div class="note" style="margin-top:4px">Got ${esc(it.slice(0,4).join('; '))}${it.length>4?` and ${it.length-4} more`:''}</div></button>`}).join("")}</div></div>`:'';
    $('tl-count').textContent=`${list.length} trade${list.length===1?'':'s'}${filtered?' match these filters':''}`;
    $('tl').innerHTML=list.length?list.slice(0,TF.n).map(tradeCard).join(""):'<div class="empty">No trades match these filters.</div>';
    $('tl-more').hidden=!(list.length>TF.n); };
  let tmr=null;
  $('tf-q').oninput=e=>{ clearTimeout(tmr); tmr=setTimeout(()=>{TF.q=e.target.value.trim(); TF.n=30; draw();},180); };
  [['tf-s','season'],['tf-t','team'],['tf-p','pos'],['tf-f','fmt'],['tf-o','sort']].forEach(([id,k])=>$(id).onchange=e=>{TF[k]=e.target.value; TF.n=30; draw();});
  $('tf-x').onclick=()=>{TF={season:"all",team:"all",pos:"all",fmt:"all",sort:"new",q:"",n:30}; R.trades(el);};
  $('tl-more').onclick=()=>{TF.n+=30; draw();};
  el.addEventListener('click',e=>{ const h=e.target.closest('.heist'); if(h){ const ts=+h.dataset.ts; TF={season:"all",team:"all",pos:"all",fmt:"all",sort:"new",q:"",n:999}; R.trades(el); const c=document.querySelector(`.trade[data-ts="${ts}"]`); if(c){ c.querySelector('details').open=true; c.scrollIntoView({behavior:'smooth',block:'start'}); } } });
  draw(); if(PENDING_TRADE){ const ts=PENDING_TRADE; PENDING_TRADE=null; setTimeout(()=>{ const c=document.querySelector(`.trade[data-ts="${ts}"]`); if(c){ c.querySelector('details').open=true; c.scrollIntoView({behavior:'smooth',block:'start'}); } },50); } };
function tradeCard(t){ const nets=tradeNet(t); const best=Math.max(...nets); const d=new Date(t[2]*1000); const q1=oneQBAt(t[2]);
  const chat=LORE&&LORE.tradeChat&&LORE.tradeChat[String(t[2])];
  return `<div class="card trade" data-ts="${t[2]}"><div class="meta"><span>${d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})} · ${t[0]} season${t[1]>1?`, Week ${t[1]}`:''}${chat?' · <span title="The league talked about this one">💬</span>':''}</span><span>${t[3].length}-team trade · ${q1?'1QB':'Superflex'}</span></div>
  <div class="sides">${t[3].map((s,i)=>`<div class="side ${nets[i]===best&&best>0?'won':''}">${teamCell(s[0])}<div class="note">received</div><ul>${s[2]?s[2].split('; ').map(x=>`<li>${esc(x)}</li>`).join(""):'<li class="muted">Nothing listed</li>'}</ul><div class="val"><span>Avg KTC${q1?' (1QB)':''} <b>${f0(s[1])}</b>${s[4]>0?` <span class="muted">+${f0(s[4])} adj.</span>`:''}</span><b class="${nets[i]>0?'up':nets[i]<0?'down':'muted'}">${sgn(nets[i])}</b></div></div>`).join("")}</div>
  <details class="tdet"><summary>Breakdown${chat?' and what the league said':''}</summary><div class="tdet-body" data-ts="${t[2]}"></div></details></div>`; }
function tradeDetail(ts){ const t=TRADES.find(x=>x[2]===ts); if(!t) return ''; const q1=oneQBAt(ts); const nets=tradeNet(t);
  const chat=LORE&&LORE.tradeChat&&LORE.tradeChat[String(ts)];
  const rows=t[3].map((s,i)=>{ const items=s[2]?s[2].split('; '):[];
    return `<tr><th colspan="4" style="text-align:left;padding-top:10px">${esc(short(s[0]))} received <span class="${nets[i]>0?'up':nets[i]<0?'down':'muted'}" style="font-weight:700">${sgn(nets[i])}</span></th></tr>`+
      items.map(it=>{ const then=valueAt(it,ts,q1), avg=avgItem(it,ts,q1), now=itemValue(it,q1); const bm=it.match(/^\d{4} R\d → (.+) \([A-Z?]+\)$/), became=bm?ktcValue(bm[1]):null; return `<tr><td>${esc(it)}${bm?`<div class="note" style="font-size:12px">Graded as the pick. In hindsight he's worth ${f0(became||0)} today.</div>`:''}</td><td class="r num">${then==null?'—':f0(then)}</td><td class="r num"><b>${f0(avg)}</b></td><td class="r num">${f0(now)}</td></tr>`; }).join("")+
      `<tr><td class="note">Total${s[4]>0?` + KTC adjustment ${f0(s[4])}`:''}</td><td></td><td class="r num"><b>${f0(s[1]+(s[4]||0))}</b></td><td></td></tr>`; }).join("");
  return `<div class="tw"><table><thead><tr><th>Asset</th><th class="r">At trade</th><th class="r">Weighted</th><th class="r">Today</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="note" style="margin:8px 0 0">${q1?'KTC 1QB values (made before the superflex switch).':'KTC superflex values.'} "Weighted" is what the grade uses, leaning toward the value near the trade date. Picks are graded as picks: KTC's value for that slot (early, mid or late in the round), not the player they turned into.</p>
  ${chat?`<div style="margin-top:10px"><div class="kicker" style="font-size:12px;margin-bottom:4px">From the league chat</div>${chat.map(c=>`<blockquote style="margin:6px 0;padding:6px 10px;border-left:3px solid var(--amber);background:var(--sunk);border-radius:4px">${esc(c)}</blockquote>`).join("")}</div>`:''}`; }
document.addEventListener('toggle',e=>{ const d=e.target; if(!(d instanceof HTMLDetailsElement)||!d.classList.contains('tdet')||!d.open) return; const b=d.querySelector('.tdet-body'); if(b&&!b.dataset.done){ b.innerHTML=tradeDetail(+b.dataset.ts); b.dataset.done=1; } },true);

/* ---------------- DYNASTY ---------------- */
R.dynasty=function(el){ const rec=SEA.rec; const ppg=t=>rec[t].pts.length?mean(rec[t].pts):0; const rows=[...S.tv].sort((a,b)=>a.rank-b.rank);
  const rk=n=>`<span class="num ${n<=3?'up':n>=8?'down':''}" style="font-weight:600">${n}</span>`; const f27=S.fut[C.season+1]||S.fut[String(C.season+1)];
  el.innerHTML=`<div class="h-row"><div><div class="kicker">KeepTradeCut superflex values</div><h2>Dynasty</h2></div></div>
  <p class="lead">${rows[0].src==='live'?'Team value uses KeepTradeCut\'s own power-rankings formula: every player and pick is compared with the league\'s average asset at the same depth, so stars count far more than depth. It should match KTC\'s SPDL power rankings.':'Team value is KTC\'s adjusted total for each roster plus its picks.'} Positional columns rank each room against the league (1 is best). Windows combine this season and the long run: <b>Contend</b> = 75%+ playoff odds with a top-five, young roster; <b>All-in</b> = 75%+ playoff odds but an older or thinner roster; <b>Bubble</b> = 25–75% playoff odds; <b>Retool</b> = under 25% odds but a top-five roster by value; <b>Rebuild</b> = under 25% odds and a bottom-half roster.</p>
  <div class="card tw"><table><thead><tr><th>#</th><th>Team</th><th>Window</th><th class="r">Value</th><th class="r">QB</th><th class="r">RB</th><th class="r">WR</th><th class="r">TE</th><th class="r">Picks</th><th class="r">Avg age</th><th>Young core</th></tr></thead><tbody>
  ${rows.map(k=>`<tr class="${k.o===MY_TEAM?'me':''}"><td class="num muted">${k.rank}</td><td class="tc">${teamCell(k.o)}</td><td>${pillOf(windowOf(k.o))}</td><td class="r num"><b>${f0(k.value)}</b></td><td class="r">${rk(PR.QB[k.o])}</td><td class="r">${rk(PR.RB[k.o])}</td><td class="r">${rk(PR.WR[k.o])}</td><td class="r">${rk(PR.TE[k.o])}</td><td class="r">${rk(PR.PICK[k.o])}</td><td class="r num">${(+k.age).toFixed(1)}</td><td style="font-size:13px;min-width:220px">${k.young.map(y=>`<span class="chip">${esc(y[0])} <span class="muted">${y[1]} ${y[2]}</span></span>`).join("")}</td></tr>`).join("")}</tbody></table></div>
  <div class="card"><h3>Now vs. later</h3><p class="note" style="margin:4px 0 8px">${C.season} points per game against team value. Top right is strong now and later.</p><div class="lg">${['Contend','All-in','Bubble','Retool','Rebuild'].map(w=>`<span><i style="background:${WCOL[w]}"></i>${w}</span>`).join("")}</div>${scatter(ppg)}</div>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:8px">Pick ownership</h3><p class="note" style="margin:0 0 8px">First- and second-round picks each team holds. Amber chips came from another team.</p><div class="tw"><table><thead><tr><th>Team</th>${Object.keys(S.fut).map(y=>`<th>${y}</th>`).join("")}</tr></thead><tbody>
    ${[...Array(N).keys()].sort((a,b)=>KT[a].rank-KT[b].rank).map(t=>`<tr class="${t===MY_TEAM?'me':''}"><td><span class="tshort"><span class="badge">${abbr(t)}</span>${esc(short(t))}</span></td>${Object.keys(S.fut).map(y=>`<td style="min-width:120px">${picksHeld(t,y)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></div>
  <div class="card"><h3 style="margin-bottom:8px">Projected ${C.season+1} order</h3><p class="note" style="margin:0 0 8px">SPDL rules: the four non-playoff teams pick 1–4 by lowest max PF, then first-round playoff losers, then semifinal losers (each pair by max PF), then the runner-up, then the champion. Simulated through the playoffs 12,000 times.</p><div class="tw"><table><thead><tr><th>Proj.</th><th>Original team</th><th class="r">Avg slot</th><th class="r">Top 4</th><th class="r">1.01</th><th>1st owner</th><th>2nd owner</th></tr></thead><tbody>
    ${DORDER.map((t,i)=>{const b=BASE[t]; const top4=b.slots.slice(0,4).reduce((a,x)=>a+x,0); const o1=f27?f27[1][t]:t, o2=f27?f27[2][t]:t; return `<tr class="${(o1===MY_TEAM||o2===MY_TEAM)?'me':''}"><td class="num"><b>1.${String(i+1).padStart(2,'0')}</b></td><td>${teamCell(t,null,true)}</td><td class="r num">${b.avg.toFixed(1)}</td><td class="r num">${pctS(top4)}</td><td class="r num">${pctS(b.slots[0])}</td><td>${o1===t?'<span class="muted">Own</span>':`<span class="chip from">${esc(short(o1))}</span>`}</td><td>${o2===t?'<span class="muted">Own</span>':`<span class="chip from">${esc(short(o2))}</span>`}</td></tr>`}).join("")}</tbody></table></div></div></div>
  ${mockCard(f27)}`; };
const NEED_K={QB:[1,.85,.3],RB:[1,.8,.45],WR:[1,.85,.7,.4],TE:[1,.3]}; // superflex starters + flex depth
function proj2(p){ let v=p.v,a=p.age; for(let i=0;i<2;i++){ let g=AGE_CURVE[p.pos](a); if(g>0) g*=.5; v*=1+g; a++; } return v; } // value two seasons out
function prospectV(i){ return 7000*Math.exp(-.055*i); }
function buildMock(f27){ const bd=S.board; if(!bd||!DORDER) return null;
  const live=!!(KTCV&&PLAYERS&&S.rosters); const POS=['QB','RB','WR','TE'];
  const rooms=[...Array(N).keys()].map(o=>{ const r={QB:[],RB:[],WR:[],TE:[]}; if(live) (S.rosters[o]||[]).forEach(id=>{ const p=PLAYERS[id]; if(!p||!r[p[1]]) return; const k=KTCV.byName[norm(p[0])]; if(k&&k[0]>0) r[p[1]].push(proj2({pos:p[1],age:+k[1]||+p[3]||25,v:k[0]})); }); return r; });
  const score=(o,pos)=>{ const a=[...rooms[o][pos]].sort((x,y)=>y-x); return NEED_K[pos].reduce((s,w,i)=>s+w*(a[i]||0),0); };
  const need=(o,pos)=>{ if(!live) return {m:1,rk:0}; const all=[...Array(N).keys()].map(t=>score(t,pos)), avg=mean(all), mine=all[o];
    const rk=all.filter(v=>v>mine).length+1; return {m:Math.max(.8,Math.min(1.3,1+.4*(1-mine/avg))),rk}; };
  const avail=bd.players.map((p,i)=>({n:p[0],pos:p[1],sch:p[2],note:p[3],i,v:p[4]||prospectV(i)})); const out=[];
  [1,2].forEach(r=>DORDER.forEach((orig,k)=>{ const o=f27?f27[r][orig]:orig; let best=null;
    avail.forEach(p=>{ const nd=need(o,p.pos), sc=p.v*nd.m; if(!best||sc>best.sc) best={p,sc,nd}; });
    if(!best) return; avail.splice(avail.indexOf(best.p),1); rooms[o][best.p.pos].push(best.p.v*.8);
    const pk=r*N-N+k+1, d=best.p.i+1-pk; const why=!live?'':best.nd.m>=1.1?`Need: ${best.p.pos} room ${ordinal(best.nd.rk)} of ${N}`:d<=-3?`Value: #${best.p.i+1} on the board`:d>=3?`Reach for need (#${best.p.i+1} on the board)`:'Best available';
    out.push({pk:`${r}.${String(k+1).padStart(2,'0')}`,o,via:o===orig?'':'via '+short(orig),p:best.p,why}); }));
  return {out,live}; }
function mockCard(f27){ const m=buildMock(f27); if(!m) return ''; const bd=S.board;
  return `<div class="card"><h3>${C.season+1} rookie mock draft</h3><p class="note" style="margin:4px 0 10px">Updates with the site: the projected order and pick owners above, plus each roster's needs from live Sleeper rosters and KTC values. Each pick weighs the prospect's spot on a consensus superflex board against how weak that team's room at the position will be in two years (aging is factored in), so a team will reach a few spots to fill a hole. ${m.live?'':'Rosters are still loading, so this version follows the board only. '}Board as of ${esc(bd.asof)}, from ${esc(bd.src)}.</p><div class="tw"><table><thead><tr><th>Pick</th><th>Team</th><th>Player</th><th>Pos</th><th>School</th><th>Why</th></tr></thead><tbody>
    ${m.out.map(x=>`<tr class="${x.o===MY_TEAM?'me':''}"><td class="num"><b>${x.pk}</b></td><td>${teamCell(x.o,x.via)}</td><td><b>${esc(x.p.n)}</b>${x.p.note?` <span class="muted" style="font-size:12px">${esc(x.p.note)}</span>`:''}</td><td><span class="chip">${x.p.pos}</span></td><td class="muted">${esc(x.p.sch)}</td><td class="muted" style="font-size:13px">${esc(x.why)}</td></tr>`).join("")}</tbody></table></div></div>`; }
function picksHeld(t,y){ const out=[]; [1,2].forEach(r=>{ S.fut[y][r].forEach((own,orig)=>{ if(own===t) out.push(`<span class="chip ${orig===t?'':'from'}">R${r}${orig===t?'':' · '+esc(abbr(orig))}</span>`); }); }); return out.join("")||'<span class="muted">—</span>'; }
function scatter(ppg){ const W=720,H=360,l=60,r=700,tp=20,b=310; const xs=[...Array(N).keys()].map(ppg), ys=S.tv.map(k=>k.value/1000);
  const xmin=Math.floor((Math.min(...xs)-8)/10)*10, xmax=Math.ceil((Math.max(...xs)+8)/10)*10, ymin=Math.floor(Math.min(...ys)-1), ymax=Math.ceil(Math.max(...ys)+1);
  const X=v=>l+(v-xmin)/(xmax-xmin)*(r-l), Y=v=>b-(v-ymin)/(ymax-ymin)*(b-tp); const step=Math.max(1,Math.round((ymax-ymin)/7));
  const mx=X(mean(xs)), my=Y(mean(ys)); let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Points per game against team value"><rect x="${mx}" y="${tp}" width="${r-mx}" height="${my-tp}" style="fill:var(--good-bg)"/>`;
  for(let v=Math.ceil(ymin);v<=ymax;v+=step) s+=`<line x1="${l}" x2="${r}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:var(--line)"/><text x="${l-8}" y="${Y(v)+4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${v}k</text>`;
  for(let v=xmin;v<=xmax;v+=10) s+=`<text x="${X(v)}" y="${b+18}" text-anchor="middle" font-size="11" style="fill:var(--muted)">${v}</text>`;
  s+=`<line x1="${mx}" x2="${mx}" y1="${tp}" y2="${b}" style="stroke:var(--muted)" stroke-dasharray="4 4"/><line x1="${l}" x2="${r}" y1="${my}" y2="${my}" style="stroke:var(--muted)" stroke-dasharray="4 4"/><text x="${(l+r)/2}" y="${b+40}" text-anchor="middle" font-size="12" style="fill:var(--muted)">Points per game →</text><text transform="translate(16 ${(tp+b)/2}) rotate(-90)" text-anchor="middle" font-size="12" style="fill:var(--muted)">Team value →</text>`;
  const pts=S.tv.map(k=>({t:k.o,x:X(ppg(k.o)),y:Y(k.value/1000)})); const placed=[];
  pts.sort((a,b)=>a.y-b.y).forEach(p=>{ let dy=4, anchor='start', dx=11; const label=short(p.t); const wpx=label.length*6.6; if(p.x+dx+wpx>r){anchor='end';dx=-11;}
    for(let k=0;k<6;k++){ const box=[anchor==='start'?p.x+dx:p.x+dx-wpx, p.y+dy-11, wpx, 14]; if(!placed.some(q=>!(box[0]+box[2]<q[0]||q[0]+q[2]<box[0]||box[1]+box[3]<q[1]||q[1]+q[3]<box[1]))){placed.push(box);break;} dy+=(k%2?-1:1)*(14*(k+1)); }
    s+=`<circle cx="${p.x}" cy="${p.y}" r="7" style="fill:${WCOL[windowOf(p.t)]};stroke:var(--surface)" stroke-width="2"><title>${esc(NAME(p.t))}: ${f1(ppg(p.t))} PPG, ${f0(KT[p.t].value)} value</title></circle><text x="${p.x+dx}" y="${p.y+dy}" text-anchor="${anchor}" font-size="12" font-weight="${p.t===MY_TEAM?700:500}" style="fill:var(--ink)">${esc(label)}</text>`; });
  return s+`</svg>`; }

/* ---------------- HISTORY ---------------- */
const BADNAME=/fag|fuck/i;
R.history=function(el){
  if(!DR){ j('data/drafts.json').then(d=>{DR=d; if(current()==='history') R.history(el);}).catch(()=>{DR={ones:[]}; if(current()==='history') R.history(el);}); }
  const seasons=[...S.hist].sort((a,b)=>a.s-b.s); const nm=(h,i)=>{const n=h.names[i]; return n&&!BADNAME.test(n)?n:HANDLE(i);};
  const seasonOf=d=>{ const y=+d.slice(0,4), m=+d.slice(5,7); return m<=1?y-1:y; };
  const ev=y=>(LORE&&LORE.timeline?LORE.timeline:[]).filter(x=>seasonOf(x[0])===y);
  const chap=y=>(LORE&&LORE.chapters&&LORE.chapters[String(y)])||[`${y}`,''];
  const dateS=(d,y)=>new Date(d+'T12:00:00Z').toLocaleDateString('en-US',+d.slice(0,4)!==y?{month:'short',day:'numeric',year:'numeric'}:{month:'short',day:'numeric'});
  const espn=LORE&&LORE.espn2020;
  const chapter=h=>{ const y=h.s, [title,intro]=chap(y), w=S.whatif.find(x=>x.s===y), st=[...h.st].sort((a,b)=>b[1]-a[1]||b[3]-a[3]);
    const fin=w&&w.games.find(g=>g[0]===2); const one=DR&&DR.ones?DR.ones.find(o=>o[0]===y):null;
    const yt=TRADES.filter(t=>t[0]===y).map(t=>{const n=tradeNet(t);const i=n.indexOf(Math.max(...n));return {t,i,v:n[i]};}).sort((a,b)=>b.v-a.v)[0];
    const talked=TRADES.filter(t=>t[0]===y&&LORE&&LORE.tradeChat&&LORE.tradeChat[String(t[2])]);
    const fav=w&&w.eq&&w.eq.length?w.eq[0]:null; const champOdds=w&&w.eq?(w.eq.find(e=>e[0]===h.champ)||[0,0])[1]:0;
    return `<section class="card story" id="y${y}" style="display:grid;gap:14px">
      <div><div class="kicker">${y} season</div><h3 style="font-size:28px;margin:2px 0 6px">${esc(title)}</h3>${intro?`<p style="margin:0;max-width:70ch">${esc(intro)}</p>`:''}</div>
      ${y===2020&&espn?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">The ESPN startup draft · Sept. 2, 2020 · ${espn.rounds} rounds</div><div class="tw"><table><thead><tr><th class="r">Pick</th><th>ESPN team</th><th>Manager</th><th>Player</th></tr></thead><tbody>${espn.round1.map(r=>`<tr><td class="r num">1.${String(r[0]).padStart(2,'0')}</td><td>${esc(r[1])}</td><td>${esc(HANDLE(espn.owners[r[1]]))}</td><td><b>${esc(r[2])}</b> <span class="muted">${r[3]}</span></td></tr>`).join("")}</tbody></table></div>
        <p class="note" style="margin:8px 0 0">Later bargains: ${espn.steals.map(s=>`${esc(s[2])} at ${s[0]} (${esc(HANDLE(espn.owners[s[1]]))})`).join(' · ')}.</p></div>`:''}
      ${ev(y).length?`<div><div class="kicker" style="font-size:12px;margin-bottom:2px">What happened</div>${ev(y).map(x=>`<div class="tl-item"><div class="d">${dateS(x[0],y)}</div><div><b>${esc(x[2])}</b><span class="note">${esc(x[3])}</span></div></div>`).join("")}</div>`:''}
      ${one?`<div class="grid2" style="gap:12px"><div><div class="kicker" style="font-size:12px;margin-bottom:6px">Rookie draft 1.01</div><b>${esc(one[1])}</b> · ${teamCell(one[2],HANDLE(one[2]),true)}<div class="note" style="margin-top:4px">${esc(one[3])}</div></div>`:'<div class="grid2" style="gap:12px">'}
      ${yt&&yt.v>0?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">Trade of the year</div>${teamCell(yt.t[3][yt.i][0],`${new Date(yt.t[2]*1000).toLocaleDateString('en-US',{month:'short',day:'numeric'})} · ${sgn(yt.v)} KTC`)}<div class="note" style="margin-top:4px">Got ${esc((yt.t[3][yt.i][2]||'').split('; ').slice(0,4).join('; '))}${(yt.t[3][yt.i][2]||'').split('; ').length>4?'…':''}</div><button class="btn" style="margin-top:6px" data-open-trade="${yt.t[2]}">See the trade</button></div>`:''}</div>
      ${talked.length?`<div><div class="kicker" style="font-size:12px;margin-bottom:4px">Trades the league argued about</div>${talked.map(t=>`<button class="btn" style="margin:4px 6px 0 0" data-open-trade="${t[2]}">${new Date(t[2]*1000).toLocaleDateString('en-US',{month:'short',day:'numeric'})}: ${esc(t[3].map(s=>short(s[0])).join(' ↔ '))}</button>`).join("")}</div>`:''}
      ${h.done?`<div class="champline" style="background:var(--good-bg);border-radius:10px;padding:12px 14px"><div class="kicker" style="font-size:12px">Champion</div><div style="font-size:20px;font-weight:700;margin:2px 0">🏆 ${esc(nm(h,h.champ))} <span class="muted" style="font-size:14px;font-weight:500">${esc(HANDLE(h.champ))}</span></div>
        <div class="note">Beat ${esc(nm(h,h.ru))} (${esc(HANDLE(h.ru))})${fin?` ${f2(fin[3])}–${f2(fin[4])}`:''} in the final${w?` as the No. ${w.seeds.indexOf(h.champ)+1} seed`:''}.${fav&&y!==2020?(fav[0]===h.champ?` Entered the playoffs as the favorite at ${pctS(fav[1])}.`:` ${esc(short(fav[0]))} was the playoff favorite at ${pctS(fav[1])}; the champion started at ${pctS(champOdds)}.`):''} <a href="#whatif">What ifs →</a></div></div>`
      :`<div class="notice">In progress: ${esc(nm(h,STAND[0]))} leads at ${SEA.rec[STAND[0]].w}-${SEA.rec[STAND[0]].l}. <a href="#odds">Playoff odds →</a></div>`}
      <details><summary style="cursor:pointer;font-weight:600">${y} standings</summary><div class="tw" style="margin-top:8px"><table><thead><tr><th>#</th><th>Team that year</th><th class="r">W-L</th><th class="r">PF</th><th class="r">PA</th><th>Finish</th></tr></thead><tbody>${st.map((r,i)=>{const o=r[0]; const f=h.champ===o?'🏆 Champion':h.ru===o?'Runner-up':h.third===o?'Third':(h.po||[]).includes(o)?'Playoffs':''; return `<tr><td class="num muted">${i+1}</td><td>${teamCell(o,`${nm(h,o)} · ${HANDLE(o)}`)}</td><td class="r num">${r[1]}-${r[2]}</td><td class="r num">${f1(r[3])}</td><td class="r num muted">${f1(r[4])}</td><td>${f}</td></tr>`}).join("")}</tbody></table></div>${y===2020?'<p class="note">2020 covers only the weeks played on Sleeper.</p>':''}</details>
    </section>`; };
  const at=AT.map((a,i)=>({i,...a})).sort((a,b)=>b.titles-a.titles||b.finals-a.finals||(b.w/(b.w+b.l))-(a.w/(a.w+a.l))); const rc=S.records; const order=[...Array(S.at.length).keys()];
  el.innerHTML=`<div class="h-row"><div><div class="kicker">2020 to today</div><h2>The SPDL Story</h2></div></div>
  <p class="lead">Every season in order: how the league changed, the rookie draft, the trades everyone talked about and who won it all. The record book is at the bottom.</p>
  <nav class="tl-chips" aria-label="Jump to season" style="position:sticky;top:0;z-index:5;background:var(--bg);padding:8px 0">${seasons.map(h=>`<button data-jump="y${h.s}">${h.s}</button>`).join("")}<button data-jump="records">Record book</button></nav>
  ${seasons.map(chapter).join("")}
  <h2 id="records" style="margin-top:12px">Record book</h2>
  <div class="card tw"><h3 style="margin-bottom:8px">All-time standings</h3><table><thead><tr><th>Manager</th><th class="r">Seasons</th><th class="r">W-L</th><th class="r">Win %</th><th class="r">Points</th><th class="r">Playoffs</th><th class="r">Finals</th><th class="r">Titles</th></tr></thead><tbody>
    ${at.map(a=>`<tr class="${a.i===MY_TEAM?'me':''}"><td>${teamCell(a.i,HANDLE(a.i))}</td><td class="r num">${a.seasons}</td><td class="r num">${a.w}-${a.l}</td><td class="r num">${(a.w/(a.w+a.l)*100).toFixed(1)}%</td><td class="r num">${f0(a.pf)}</td><td class="r num">${a.po}</td><td class="r num">${a.finals}</td><td class="r num" data-v="${a.titles}"><b>${a.titles?'🏆'.repeat(a.titles):'—'}</b></td></tr>`).join("")}</tbody></table>
    <p class="note">Sleeper seasons, 2020 through Week ${C.lastW} of ${C.season}. Playoff, finals and title counts are completed seasons only.</p></div>
  <div class="card"><h3 style="margin-bottom:6px">Head-to-head</h3><p class="note" style="margin:0 0 8px">All-time record of the row manager against the column manager, regular season and playoffs.</p><div class="tw"><table class="h2h"><thead><tr><th></th>${order.map(j=>`<th title="${esc(HANDLE(j))}">${abbr(j)}</th>`).join("")}</tr></thead><tbody>
    ${order.map(i=>`<tr><th style="text-align:left">${esc(HANDLE(i))}</th>${order.map(k=>{ if(i===k) return '<td class="self"></td>'; const [w,l]=H2H[i][k]; if(!w&&!l) return '<td class="muted">—</td>'; const p=w/(w+l); const c=p>=0.5?`color-mix(in srgb, var(--good) ${Math.round((p-0.5)*120)}%, transparent)`:`color-mix(in srgb, var(--bad) ${Math.round((0.5-p)*120)}%, transparent)`; return `<td style="background:${c}">${w}-${l}</td>`}).join("")}</tr>`).join("")}</tbody></table></div></div>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:8px">Highest scores</h3><table><tbody>${rc.high.map(([o,s,w,p])=>`<tr><td>${teamCell(o,HANDLE(o))}</td><td class="muted">${s} · Wk ${w}</td><td class="r num"><b>${f2(p)}</b></td></tr>`).join("")}</tbody></table></div>
  <div class="card"><h3 style="margin-bottom:8px">Closest games</h3><table><tbody>${rc.close.map(([wn,ln,s,w,m,ws,ls])=>`<tr><td>${esc(HANDLE(wn))} <span class="muted">over</span> ${esc(HANDLE(ln))}</td><td class="muted">${s} · Wk ${w}</td><td class="r num">${f2(ws)}–${f2(ls)}</td><td class="r num"><b>${f2(m)}</b></td></tr>`).join("")}</tbody></table></div>
  <div class="card"><h3 style="margin-bottom:8px">Biggest blowouts</h3><table><tbody>${rc.blow.map(([wn,ln,s,w,m,ws,ls])=>`<tr><td>${esc(HANDLE(wn))} <span class="muted">over</span> ${esc(HANDLE(ln))}</td><td class="muted">${s} · Wk ${w}</td><td class="r num">${f2(ws)}–${f2(ls)}</td><td class="r num"><b>${f1(m)}</b></td></tr>`).join("")}</tbody></table></div>
  <div class="card"><h3 style="margin-bottom:8px">Most points left on the bench</h3><table><tbody>${rc.bench.map(([o,s,w,p])=>`<tr><td>${teamCell(o,HANDLE(o))}</td><td class="muted">${s} · Wk ${w}</td><td class="r num"><b>${f1(p)}</b></td></tr>`).join("")}</tbody></table></div></div>`;
  el.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{ const t=document.getElementById(b.dataset.jump); if(t) t.scrollIntoView({behavior:'smooth',block:'start'}); }); };
let PENDING_TRADE=null;
document.addEventListener('click',e=>{ const b=e.target.closest('[data-open-trade]'); if(!b) return; PENDING_TRADE=+b.dataset.openTrade; TF={season:"all",team:"all",pos:"all",fmt:"all",sort:"new",q:"",n:999}; if(current()==='trades') show(); else location.hash='trades'; });



/* ---------------- DRAFTS ---------------- */
let DR=null;
R.drafts=function(el){
  if(!DR){ el.innerHTML='<div class="empty">Loading draft history…</div>'; j('data/drafts.json').then(d=>{DR=d; if(current()==='drafts') R.drafts(el);}).catch(()=>{el.innerHTML='<div class="notice">Couldn\'t load draft history. Refresh to try again.</div>';}); return; }
  const D=DR, who=i=>i==null?'':teamCell(i,HANDLE(i),true), fmt=n=>(+n).toLocaleString('en-US');
  const mx=Math.max(...D.rounds.map(r=>r[1]/r[2]));
  const gcol=g=>g[0]==='A'?'var(--good)':g[0]==='B'?'var(--amber)':g[0]==='C'?'var(--bad)':'var(--muted)';
  el.innerHTML=`<div class="h-row"><div><div class="kicker">Rookie drafts 2021–2026 · 240 picks</div><h2>Draft History</h2></div></div>
  <p class="lead">Six rookie drafts, four rounds each. The 2020 startup draft and the joke 2024 expansion draft are left out. Values are KeepTradeCut superflex as of ${esc(D.asOf)}; points are full-PPR NFL career points since being drafted. A hit is at least one top-24 RB/WR or top-12 QB/TE season.</p>
  <div class="notice"><b>Format note:</b> the 2021 rookie draft was 1QB; the league voted in a superflex spot a month later (June 1, 2021). So 2021 QB picks (and the lack of them in round 1) aren't comparable to later years, and 2022 was the first superflex draft. 2021–23 were snake drafts, 2024–26 linear; 2025–26 grades will move.</div>
  <div class="grid3">${D.facts.map(f=>`<div class="card"><div style="font-family:var(--f-display);font-size:40px;font-weight:800;line-height:1">${esc(f[0])}</div><div class="note" style="margin-top:6px">${esc(f[1])}</div></div>`).join("")}</div>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:10px">Hit rate by round</h3><p class="note" style="margin:0 0 8px">2021–24 classes, which have had time to develop.</p>
    <table><thead><tr><th>Round</th><th>Hit rate</th><th class="r">Hits</th><th class="r">Elite</th></tr></thead><tbody>${D.rounds.map(r=>`<tr><td><b>${r[0]}</b></td><td style="min-width:90px">${bar(r[1]/r[2],'amber')}</td><td class="r num">${r[1]} of ${r[2]}</td><td class="r num">${r[3]}</td></tr>`).join("")}</tbody></table>
    <p class="note">Elite = top-12 RB/WR or top-6 QB/TE.</p></div>
  <div class="card"><h3 style="margin-bottom:10px">Every 1.01</h3><table><tbody>${D.ones.map(o=>`<tr><td class="num muted">${o[0]}${o[0]===2021?'<div style="font-size:11px">1QB</div>':''}</td><td><b>${esc(o[1])}</b><div class="note">${esc(o[3])}</div></td><td>${who(o[2])}</td></tr>`).join("")}</tbody></table></div></div>
  <div class="card"><h3 style="margin-bottom:6px">Redraft: each class by today's KTC</h3><p class="note" style="margin:0 0 8px">Original pick in parentheses where it's notable.</p><div class="tw"><table><thead><tr><th>Class</th><th>Top 5 today</th><th>Note</th></tr></thead><tbody>${D.redraft.map(r=>`<tr><td class="num"><b>${r[0]}</b> <span class="chip ${r[1]==='1QB'?'from':''}">${r[1]}</span></td><td>${esc(r[2])}</td><td class="note">${esc(r[3])}</td></tr>`).join("")}</tbody></table></div></div>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:10px">Best pick in each round</h3>${D.best.map(b=>`<div style="padding:8px 0;border-bottom:1px solid var(--line)"><div class="kicker" style="font-size:12px">${b[0]} round</div><div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap;margin-top:4px"><b>${esc(b[1])}</b>${who(b[2])}</div><div class="note" style="margin-top:4px">${esc(b[3])}</div></div>`).join("")}</div>
  <div class="card"><h3 style="margin-bottom:10px">Biggest 1st-round busts</h3><table><tbody>${D.busts.map(b=>`<tr><td><b>${esc(b[0])}</b> <span class="muted num">${b[1]} · ${b[3]}</span>${b[4]?`<div class="note">${esc(b[4])}</div>`:''}</td><td>${who(b[2])}</td></tr>`).join("")}</tbody></table></div></div>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:6px">Most career points</h3><p style="margin:0">${esc(D.points)}</p><h3 style="margin:14px 0 6px">Best single seasons</h3><p style="margin:0">${esc(D.seasons)}</p></div>
  <div class="card"><h3 style="margin-bottom:10px">Best single draft classes</h3><table><tbody>${D.classes.map(c=>`<tr><td>${who(c[0])}</td><td class="num muted">${c[1]}</td><td class="r num"><b>${fmt(c[2])}</b></td></tr><tr><td colspan="3" class="note" style="padding-top:0">${esc(c[3])}</td></tr>`).join("")}</tbody></table><p class="note">${esc(D.classesMore)}</p></div></div>
  <div class="card tw"><h3 style="margin-bottom:10px">Manager report cards</h3><table><thead><tr><th>Manager</th><th class="r">Picks</th><th class="r">1sts</th><th class="r">Hit rate</th><th class="r">Grade</th><th>Summary</th></tr></thead><tbody>${D.grades.map(g=>`<tr class="${g[0]===MY_TEAM?'me':''}"><td>${who(g[0])}</td><td class="r num">${g[1]}</td><td class="r num">${g[2]}</td><td class="r num">${g[3]}</td><td class="r"><b style="font-family:var(--f-display);font-size:22px;color:${gcol(g[4])}">${g[4]}</b></td><td style="min-width:260px;font-size:14px">${esc(g[5])}</td></tr>`).join("")}</tbody></table></div>
  <div class="card"><h3 style="margin-bottom:8px">A few more facts</h3><ul style="margin:0;padding-left:18px;display:grid;gap:6px">${D.more.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></div>`; };


/* ---------------- SORTABLE TABLES (every table with 3+ plain rows) ---------------- */
function cellVal(td){ if(!td) return -Infinity; if(td.dataset&&td.dataset.v!=null) return +td.dataset.v;
  const t=td.textContent.replace(/🏆/g,'').trim(); if(!t||t==='—') return -Infinity;
  let m=t.match(/^(\d+)-(\d+)(?:-(\d+))?$/); if(m){ const w=+m[1],l=+m[2],ti=+(m[3]||0); return (w+ti/2)/Math.max(1,w+l+ti)+w*1e-4; }
  const n=t.replace(/[<>,%+]/g,'').replace('−','-').match(/^-?\d+(\.\d+)?/); if(n&&/^[<>]?[+−-]?[\d.,]+%?(\s|$)/.test(t)) return parseFloat(n[0]);
  return t.toLowerCase(); }
function enhanceTables(root){ (root||document).querySelectorAll('#main table').forEach(tb=>{ if(tb.dataset.sorted) return; const head=tb.tHead, body=tb.tBodies[0]; if(!head||!body) return;
  const rows=[...body.rows]; if(rows.length<3||rows.some(r=>r.querySelector('th[colspan],td[colspan]'))||tb.classList.contains('h2h')) return;
  const ths=[...head.rows[head.rows.length-1].cells]; if(ths.length<2) return; tb.dataset.sorted=1;
  ths.forEach((th,ci)=>{ if(!th.textContent.trim()) return; th.classList.add('sortable-th'); th.tabIndex=0; th.setAttribute('role','button'); th.title='Sort by '+th.textContent.trim();
    const go=()=>{ const dir=th.getAttribute('aria-sort')==='descending'?'ascending':'descending'; ths.forEach(x=>x.removeAttribute('aria-sort')); th.setAttribute('aria-sort',dir);
      const rs=[...body.rows]; rs.sort((a,b)=>{ const x=cellVal(a.cells[ci]), y=cellVal(b.cells[ci]); const c=(typeof x==='string'||typeof y==='string')?String(x).localeCompare(String(y)):(x-y); return dir==='ascending'?c:-c; }); rs.forEach(r=>body.appendChild(r)); };
    th.onclick=go; th.onkeydown=e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); go(); } }; }); }); }
let _enh=null; new MutationObserver(()=>{ clearTimeout(_enh); _enh=setTimeout(()=>enhanceTables(),60); }).observe(document.getElementById('main'),{childList:true,subtree:true});

/* ---------------- TEAM PROFILE ---------------- */
function teamProfile(o){ const cur=o<N; const rec=cur?SEA.rec[o]:null, b=cur?BASE[o]:null, k=cur?KT[o]:null, at=AT[o];
  const trades=TRADES.map(t=>{ const i=t[3].findIndex(s=>s[0]===o); return i<0?null:{t,net:tradeNet(t)[i],got:t[3][i][2]}; }).filter(Boolean);
  const net=trades.reduce((s,x)=>s+x.net,0), won=trades.filter(x=>x.net>0).length; const bestT=[...trades].sort((a,b)=>b.net-a.net)[0], worstT=[...trades].sort((a,b)=>a.net-b.net)[0];
  const partners={}; trades.forEach(x=>x.t[3].forEach(s=>{ if(s[0]!==o) partners[s[0]]=(partners[s[0]]||0)+1; })); const tp=Object.entries(partners).sort((a,b)=>b[1]-a[1])[0];
  const grade=DR&&DR.grades?DR.grades.find(g=>g[0]===o):null; const rank=cur?STAND.indexOf(o)+1:null;
  const st=(v,l)=>`<div class="stat"><b>${v}</b><span>${l}</span></div>`; const tline=x=>x?`<div class="note">${new Date(x.t[2]*1000).toLocaleDateString('en-US',{month:'short',year:'numeric'})} · <b class="${x.net>=0?'up':'down'}">${sgn(x.net)}</b> · got ${esc((x.got||'').split('; ').slice(0,3).join('; '))}${(x.got||'').split('; ').length>3?'…':''}</div>`:'';
  const fut=cur?Object.keys(S.fut).map(y=>`<div><span class="muted num">${y}</span> ${picksHeld(o,y)}</div>`).join(""):'';
  return `<div class="h-row"><div>${teamCell(o,HANDLE(o)).replace(' data-o="'+o+'"','')}</div><button class="btn" id="tp-x" aria-label="Close">Close</button></div>
  ${cur?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">${C.season} season ${pillOf(windowOf(o))}</div><div class="stats">${st(`${rec.w}-${rec.l}${rec.t?'-'+rec.t:''}`,`Record · ${rank}${['st','nd','rd'][rank-1]||'th'} place`)}${st(f1(rec.pf),'Points for')}${st(f1(rec.pa),'Points against')}${st(f1(OPT0[o]),'Max PF')}${st(pctS(b.po),'Playoff odds')}${st(pctS(b.bye),'Bye odds')}${st(b.avg.toFixed(1),'Avg projected draft slot')}</div></div>
  <div><div class="kicker" style="font-size:12px;margin-bottom:6px">Dynasty</div><div class="stats">${st(f0(k.value),`Team value · ${k.rank} of ${N}`)}${st((+k.age).toFixed(1),'Avg age of top 20')}${['QB','RB','WR','TE','PICK'].map(p=>st(PR[p][o],`${p==='PICK'?'Picks':p} room rank`)).join("")}</div>
  <div style="margin-top:8px;font-size:13px">${k.young.map(y=>`<span class="chip">${esc(y[0])} <span class="muted">${y[1]} ${y[2]}</span></span>`).join("")}</div><div style="margin-top:8px;display:grid;gap:4px;font-size:13px">${fut}</div></div>`:''}
  ${at?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">All-time</div><div class="stats">${st(`${at.w}-${at.l}`,'Regular-season record')}${st(at.titles?'🏆'.repeat(at.titles):'0','Titles')}${st(at.finals,'Finals')}${st(at.po,'Playoff trips')}${st(at.seasons,'Seasons')}</div></div>`:''}
  <div><div class="kicker" style="font-size:12px;margin-bottom:6px">Trading</div><div class="stats">${st(trades.length,'Trades')}${st(won,'Won')}${st(sgn(net),'Net KTC')}${tp?st(esc(short(+tp[0])),`Top partner (${tp[1]} trades)`):''}</div>
  ${bestT?`<div style="margin-top:8px"><b style="font-size:13px">Best trade</b>${tline(bestT)}</div>`:''}${worstT&&worstT!==bestT?`<div style="margin-top:6px"><b style="font-size:13px">Worst trade</b>${tline(worstT)}</div>`:''}
  <div style="margin-top:8px"><a href="#trades" data-tp-trades="${o}">See all of ${esc(short(o))}'s trades →</a></div></div>
  ${grade?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">Rookie drafts</div><div class="stats">${st(grade[4],'Draft grade')}${st(grade[1],'Picks made')}${st(grade[3],'Hit rate')}</div><p class="note" style="margin:8px 0 0">${esc(grade[5])}</p></div>`:''}`; }
function openTeam(o){ if(!DR){ j('data/drafts.json').then(d=>{DR=d; if(document.querySelector('.tp-back')) openTeam(o);}).catch(()=>{}); }
  let bk=document.querySelector('.tp-back'); const last=document.activeElement; if(!bk){ bk=document.createElement('div'); bk.className='tp-back'; document.body.appendChild(bk); }
  bk.innerHTML=`<div class="tp" role="dialog" aria-modal="true" aria-label="${esc(NAME(o))}">${teamProfile(o)}</div>`; document.body.style.overflow='hidden';
  const close=()=>{ bk.remove(); document.body.style.overflow=''; document.removeEventListener('keydown',esc_); if(last&&last.focus) last.focus(); };
  const esc_=e=>{ if(e.key==='Escape') close(); }; document.addEventListener('keydown',esc_);
  bk.onclick=e=>{ if(e.target===bk||e.target.id==='tp-x') close(); const a=e.target.closest('[data-tp-trades]'); if(a){ TF={season:"all",team:a.dataset.tpTrades,pos:"all",fmt:"all",sort:"new",q:"",n:30}; close(); if(current()==='trades') show(); } };
  bk.querySelector('#tp-x').focus(); }
const goTeam=o=>{ location.hash='team-'+o; };
document.addEventListener('click',e=>{ const a=e.target.closest('#main [data-tp-trades]'); if(!a) return; TF={season:"all",team:a.dataset.tpTrades,pos:"all",fmt:"all",sort:"new",q:"",n:30}; });
document.addEventListener('click',e=>{ const t=e.target.closest('#main .team[data-o]'); if(!t||e.target.closest('button,a,.wif,label')) return; goTeam(+t.dataset.o); });
document.addEventListener('keydown',e=>{ if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('#main .team[data-o]')){ e.preventDefault(); goTeam(+e.target.dataset.o); } });

/* ---------------- LEAGUE TIMELINE (History tab) ---------------- */
let TLF='all';
function timelineCard(){ if(!LORE||!LORE.timeline) return ''; const types=[['all','Everything'],['format','Format changes'],['vote','Votes'],['trade','Trades'],['draft','Drafts'],['tradition','Traditions']];
  const items=LORE.timeline.filter(x=>TLF==='all'||x[1]===TLF);
  return `<div class="card" id="timeline"><div class="h-row" style="margin-bottom:8px"><h3>League timeline</h3><span class="note">${esc(LORE.note)}</span></div>
  <div class="tl-chips" role="group" aria-label="Filter timeline">${types.map(([v,l])=>`<button data-tl="${v}" aria-pressed="${TLF===v}">${l}</button>`).join("")}</div>
  <div>${items.map(x=>`<div class="tl-item"><div class="d">${new Date(x[0]+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})}</div><div><b>${esc(x[2])}</b><span class="note">${esc(x[3])}</span></div></div>`).join("")}</div></div>`; }
document.addEventListener('click',e=>{ const b=e.target.closest('[data-tl]'); if(!b) return; TLF=b.dataset.tl; const c=document.getElementById('timeline'); if(c) c.outerHTML=timelineCard(); });


/* ---------------- NEXT 4 YEARS ----------------
   Each roster is rolled forward a season at a time: players move along position age curves, picks turn into rookies
   in their draft year, and every team gets its own picks for years nobody has traded yet. Team strength each year uses
   KTC's power-rankings formula, run 600 times with random player outcomes (more spread the further out). */
const AGE_CURVE={ // yearly change in value at a given age
  QB:a=>a<=24?.08:a<=27?.03:a<=31?0:a<=33?-.07:a<=35?-.14:-.28,
  RB:a=>a<=23?.08:a<=24?.03:a<=25?-.04:a<=26?-.11:a<=27?-.18:a<=28?-.25:-.32,
  WR:a=>a<=23?.10:a<=25?.05:a<=26?0:a<=27?-.04:a<=28?-.09:a<=29?-.15:-.23,
  TE:a=>a<=24?.10:a<=26?.05:a<=27?0:a<=28?-.06:a<=29?-.12:-.22,
  ROOK:a=>a<=22?.06:a<=23?.03:0 };
const FUT_YEARS=4, FUT_SIMS=600; let FUT=null;
function pickTierValue(y,r){ const tiers={}; Object.entries(KTCV.picks).forEach(([n,v])=>{ const yy=n.slice(0,4); (tiers[yy]=tiers[yy]||[]).push(v); });
  Object.values(tiers).forEach(a=>a.sort((x,z)=>z-x)); const ys=Object.keys(tiers).sort(); const a=tiers[String(y)]||tiers[ys[ys.length-1]]; if(!a) return 0;
  return a[Math.floor((N*(r-1)+Math.min(N,Math.ceil(N*.5)))/4)]||0; }
function futureBase(){ // per team: players [name,pos,age,value] and picks [year,round,origOwner]
  const lastPickYear=Math.max(...Object.keys(S.fut).map(Number));
  return [...Array(N).keys()].map(o=>{ const players=(S.rosters[o]||[]).map(id=>{ const p=PLAYERS[id]; if(!p||!['QB','RB','WR','TE'].includes(p[1])) return null; const k=KTCV.byName[norm(p[0])]; return k&&k[0]>0?{n:p[0],pos:p[1],age:+k[1]||+p[3]||25,v:k[0]}:null; }).filter(Boolean);
    const picks=[]; Object.keys(S.fut).forEach(y=>[1,2,3,4].forEach(r=>S.fut[y][r].forEach((own,orig)=>{ if(own===o) picks.push({y:+y,r,orig}); })));
    for(let y=lastPickYear+1;y<=C.season+FUT_YEARS;y++) [1,2,3,4].forEach(r=>picks.push({y,r,orig:o,gen:true}));
    return {o,players,picks}; }); }
function futScore(teams){ // KTC power-rankings formula across the league for one projected year
  const big=Math.max(...teams.map(t=>t.length)), avg=[]; for(let i=0;i<big;i++){ const vs=teams.map(t=>t[i]).filter(v=>v>0); avg.push(vs.length?mean(vs):0); }
  return teams.map(t=>t.reduce((s,v,i)=>s+ktcPrAdj(v,avg[i]),0)); }
function computeFuture(){
  const base=futureBase(), yrs=[...Array(FUT_YEARS)].map((_,k)=>C.season+1+k);
  const rankCnt=yrs.map(()=>Array.from({length:N},()=>new Array(N).fill(0))), title=yrs.map(()=>new Array(N).fill(0)), str=yrs.map(()=>new Array(N).fill(0));
  const play=(a,b,S_)=>{ const pa=Math.pow(S_[a],4), pb=Math.pow(S_[b],4); return Math.random()<pa/(pa+pb)?[a,b]:[b,a]; };
  for(let s=0;s<FUT_SIMS;s++){
    const st=base.map(t=>({players:t.players.map(p=>({...p})),picks:t.picks.map(p=>({...p}))}));
    yrs.forEach((Y,k)=>{
      st.forEach(t=>{ // age everyone one season, with randomness
        t.players.forEach(p=>{ let g=(p.rook&&p.age<24?AGE_CURVE.ROOK:AGE_CURVE[p.pos])(p.age); if(g>0) g*=.5; const sd=p.rook?.32:.17; p.v=Math.max(0,p.v*(1+g)*Math.exp(sd*gauss()-sd*sd/2)); p.age+=1; });
        t.picks.filter(p=>p.y===Y).forEach(p=>{ const v=pickTierValue(Y,p.r); t.players.push({n:`${Y} R${p.r} pick`,pos:'WR',age:21.5,v:Math.max(0,v*Math.exp(.45*gauss()-.1)),rook:true}); });
        t.picks=t.picks.filter(p=>p.y>Y); t.players.sort((a,b)=>b.v-a.v); if(t.players.length>30) t.players.length=30; });
      const vals=st.map(t=>[...t.players.map(p=>p.v),...t.picks.map(p=>pickTierValue(p.y,p.r))].sort((a,b)=>b-a));
      const sc=futScore(vals); const order=[...Array(N).keys()].sort((a,b)=>sc[b]-sc[a]);
      const avgSc=mean(sc); order.forEach((o,i)=>{ rankCnt[k][o][i]++; str[k][o]+=sc[o]/avgSc*100; });
      const sd=order.slice(0,6); const r1=[play(sd[3],sd[4],sc),play(sd[2],sd[5],sc)]; const f=[play(sd[0],r1[0][0],sc),play(sd[1],r1[1][0],sc)]; title[k][play(f[0][0],f[1][0],sc)[0]]++;
    }); }
  const now=S.tv.reduce((m,k)=>(m[k.o]=k.value,m),{});
  const teams=[...Array(N).keys()].map(o=>{ const b=base[o];
    const vets=b.players.filter(p=>(p.pos==='RB'&&p.age>=27)||(p.pos==='WR'&&p.age>=29)||(p.pos==='TE'&&p.age>=29)||(p.pos==='QB'&&p.age>=33)).reduce((s,p)=>s+p.v,0);
    const tot=b.players.reduce((s,p)=>s+p.v,0); const young=b.players.filter(p=>p.age<=24).sort((a,c)=>c.v-a.v).slice(0,3);
    const firsts=b.picks.filter(p=>!p.gen&&p.r===1).length;
    return {o,now:now[o]||0,str:yrs.map((_,k)=>str[k][o]/FUT_SIMS),avgRank:yrs.map((_,k)=>rankCnt[k][o].reduce((s,c,i)=>s+c*(i+1),0)/FUT_SIMS),top3:yrs.map((_,k)=>rankCnt[k][o].slice(0,3).reduce((s,c)=>s+c,0)/FUT_SIMS),title:yrs.map((_,k)=>title[k][o]/FUT_SIMS),agingShare:tot?vets/tot:0,young,firsts}; });
  return {yrs,teams}; }
const ordinal=n=>n+(['th','st','nd','rd'][(n%100>10&&n%100<14)?0:n%10]||'th');
R.future=function(el){
  if(!(KTCV&&PLAYERS&&S.rosters)){ el.innerHTML=`<div class="h-row"><div><div class="kicker">2027–2030</div><h2>Next 4 Years</h2></div></div><div class="notice">This tab needs live rosters from Sleeper. Refresh in a moment.</div>`; return; }
  if(!FUT){ el.innerHTML='<div class="empty">Running 600 simulations of the next four seasons…</div>'; setTimeout(()=>{ FUT=computeFuture(); if(current()==='future') R.future(el); },30); return; }
  const {yrs,teams}=FUT; const byNow=[...teams].sort((a,b)=>a.avgRank[0]-b.avgRank[0]);
  const peak=t=>{ const i=t.str.indexOf(Math.max(...t.str)); return yrs[i]; };
  const delta=t=>Math.round(t.avgRank[0]-t.avgRank[yrs.length-1]); // positive = rising
  const risers=[...teams].sort((a,b)=>delta(b)-delta(a));
  const cell=(t,k)=>{ const r=t.avgRank[k]; const c=r<=3?'var(--good-bg)':r>=8?'var(--bad-bg)':'transparent'; return `<td class="r num" data-v="${(-r).toFixed(2)}" style="background:${c}"><b>${r.toFixed(1)}</b><div class="note" style="font-size:11px">${pctS(t.title[k])} title</div></td>`; };
  el.innerHTML=`<div class="h-row"><div><div class="kicker">${yrs[0]}–${yrs[yrs.length-1]} · ${FUT_SIMS} simulations</div><h2>Next 4 Years</h2></div></div>
  <p class="lead">Where every roster is headed. Each season, players move along position age curves, picks become rookies, and team strength is scored with the same KeepTradeCut power-rankings formula as the Dynasty tab. Every season is simulated ${FUT_SIMS} times with random breakouts and busts, which grow the further out you look.</p>
  <div class="card tw"><h3 style="margin-bottom:6px">Projected power rank</h3><p class="note" style="margin:0 0 8px">Average finish in the dynasty power rankings each season (1 is best), with title odds from a simulated six-team playoff. Click a column to sort.</p>
  <table><thead><tr><th>Team</th><th class="r">Now</th>${yrs.map(y=>`<th class="r">${y}</th>`).join("")}<th class="r">Peak year</th><th class="r">Trend</th></tr></thead><tbody>
  ${byNow.map(t=>`<tr class="${t.o===MY_TEAM?'me':''}"><td>${teamCell(t.o,HANDLE(t.o))}</td><td class="r num" data-v="${-KT[t.o].rank}">${KT[t.o].rank}</td>${yrs.map((_,k)=>cell(t,k)).join("")}<td class="r num">${peak(t)}</td><td class="r num ${delta(t)>0?'up':delta(t)<0?'down':'muted'}" data-v="${delta(t)}">${delta(t)>0?'▲ '+delta(t):delta(t)<0?'▼ '+(-delta(t)):'—'}</td></tr>`).join("")}</tbody></table></div>
  <div class="card"><h3>Team strength by season</h3><p class="note" style="margin:4px 0 8px">Projected KTC power score compared with that season's league average (100 = average, dashed line).</p>${futureChart(teams,yrs)}</div>
  <div class="grid2"><div class="card"><h3 style="margin-bottom:8px">Title favorites</h3><div class="tw"><table><thead><tr><th>Season</th><th>Favorite</th><th class="r">Odds</th><th>Next</th></tr></thead><tbody>
    ${yrs.map((y,k)=>{ const o=[...teams].sort((a,b)=>b.title[k]-a.title[k]); return `<tr><td class="num"><b>${y}</b></td><td>${teamCell(o[0].o,null,true)}</td><td class="r num">${pctS(o[0].title[k])}</td><td class="note">${esc(short(o[1].o))} ${pctS(o[1].title[k])}, ${esc(short(o[2].o))} ${pctS(o[2].title[k])}</td></tr>`; }).join("")}</tbody></table></div></div>
  <div class="card"><h3 style="margin-bottom:8px">Rising and falling</h3>
    ${risers.slice(0,3).map(t=>`<div style="padding:6px 0;border-bottom:1px solid var(--line)">${teamCell(t.o,`From ${ordinal(Math.round(t.avgRank[0]))} in ${yrs[0]} to ${ordinal(Math.round(t.avgRank[yrs.length-1]))} by ${yrs[yrs.length-1]}`)}</div>`).join("")}
    <div class="kicker" style="font-size:12px;margin:10px 0 4px">Headed down</div>
    ${risers.slice(-3).reverse().map(t=>`<div style="padding:6px 0;border-bottom:1px solid var(--line)">${teamCell(t.o,`From ${ordinal(Math.round(t.avgRank[0]))} in ${yrs[0]} to ${ordinal(Math.round(t.avgRank[yrs.length-1]))} by ${yrs[yrs.length-1]}`)}</div>`).join("")}</div></div>
  <div class="card tw"><h3 style="margin-bottom:6px">What's driving it</h3><table><thead><tr><th>Team</th><th class="r">Value in aging players</th><th class="r">Own future 1sts held</th><th>Young core (24 and under)</th></tr></thead><tbody>
    ${byNow.map(t=>`<tr class="${t.o===MY_TEAM?'me':''}"><td>${teamCell(t.o,null,true)}</td><td class="r">${bar(t.agingShare,'amber')}</td><td class="r num">${t.firsts}</td><td style="font-size:13px;min-width:220px">${t.young.map(p=>`<span class="chip">${esc(p.n)} <span class="muted">${p.pos} ${(+p.age).toFixed(0)}</span></span>`).join("")||'<span class="muted">—</span>'}</td></tr>`).join("")}</tbody></table>
    <p class="note">Aging players = RBs 27+, WRs and TEs 29+, QBs 33+. "1sts held" counts traded-for and own 1sts in ${Object.keys(S.fut).join(', ')}.</p></div>
  <details class="card"><summary style="cursor:pointer;font-weight:600">How the projection works</summary><ul style="margin:10px 0 0;padding-left:18px;display:grid;gap:6px">
    <li>Starts from today's rosters and KeepTradeCut superflex values.</li>
    <li>Each season, every player's value moves along an age curve for his position. RBs start falling at 25 and drop fast after 27; WRs peak around 25–26 and fade after 28; TEs peak a bit later; QBs hold value into their early 30s.</li>
    <li>Young players' growth is cut in half because KTC values already price most of it in. Rosters are trimmed to their 30 most valuable players each year.</li>
    <li>Picks turn into a rookie in their draft year, valued like KTC values that pick, with a wide range of outcomes. Every team gets its own picks for years no one has traded yet.</li>
    <li>Each simulated player gets a random breakout or decline every year (about ±17% for veterans, ±32% for young players), so far-off seasons are less certain.</li>
    <li>Team strength uses KTC's power-rankings formula (stars count far more than depth). Title odds come from a six-team playoff where stronger rosters win more often.</li>
    <li>It doesn't know about future trades, waiver pickups, injuries or the actual draft board, so treat it as where each roster is headed if nobody makes a move.</li></ul></details>`; };
function futureChart(teams,yrs){ const W=720,H=340,l=56,r=600,tp=16,b=300; const xs=[0,...yrs.map((_,k)=>k+1)], labels=[C.season,...yrs];
  const nowAvg=mean(S.tv.map(k=>k.value)); const series=teams.map(t=>({o:t.o,v:[S.tv.find(k=>k.o===t.o).value/nowAvg*100,...t.str]})); const all=series.flatMap(s=>s.v);
  const mn=Math.floor(Math.min(...all)/5)*5, mx=Math.ceil(Math.max(...all)/5)*5; const X=i=>l+i*(r-l)/(xs.length-1), Y=v=>b-(v-mn)/(mx-mn)*(b-tp);
  const pal=['#1f77b4','#d62728','#2ca02c','#9467bd','#ff7f0e','#17becf','#8c564b','#e377c2','#7f7f7f','#bcbd22'];
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Projected team strength by season">`;
  for(let v=mn;v<=mx;v+=5) s+=`<line x1="${l}" x2="${r}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:${v===100?'var(--muted)':'var(--line)'}" ${v===100?'stroke-dasharray="4 4"':''}/><text x="${l-8}" y="${Y(v)+4}" text-anchor="end" font-size="11" style="fill:var(--muted)">${v}</text>`;
  labels.forEach((y,i)=>s+=`<text x="${X(i)}" y="${b+20}" text-anchor="middle" font-size="12" style="fill:var(--muted)">${i===0?'Now':y}</text>`);
  const ends=series.map((se,i)=>({i,y:Y(se.v[se.v.length-1])})).sort((a,c)=>a.y-c.y); for(let k=1;k<ends.length;k++) if(ends[k].y-ends[k-1].y<13) ends[k].y=ends[k-1].y+13;
  series.forEach((se,i)=>{ const c=pal[i%pal.length]; const me=se.o===MY_TEAM; s+=`<polyline fill="none" stroke="${c}" stroke-width="${me?3.5:2}" points="${se.v.map((v,k)=>`${X(k)},${Y(v)}`).join(' ')}"><title>${esc(NAME(se.o))}</title></polyline>`;
    se.v.forEach((v,k)=>s+=`<circle cx="${X(k)}" cy="${Y(v)}" r="3" fill="${c}"><title>${esc(short(se.o))} ${labels[k]}: ${f0(v)}</title></circle>`);
    const e=ends.find(x=>x.i===i); s+=`<text x="${r+8}" y="${e.y+4}" font-size="12" font-weight="${me?700:500}" fill="${c}">${esc(short(se.o))}</text>`; });
  return s+`</svg>`; }

/* ---------------- WHAT IFS ---------------- */
const RND=["Quarterfinal","Semifinal","Final"];
R.whatif=function(el){ const WI=S.whatif; const altPaths={};
  const scenarios=w=>{ if(w.s===2020) return []; return [
      {k:"Everyone sets their best lineup all season",c:w.perfect.champ,d:`Regular season replayed with every team's best possible lineup each week.${w.perfect.seeds[0]!==w.seeds[0]?` ${short(w.perfect.seeds[0])} takes the No. 1 seed.`:''}`},
      {k:"Seeds set by total points",c:w.byPF.champ,d:`Same playoff scores, seeded by points for. No. 1 seed: ${short(w.byPF.seeds[0])}.`},
      {k:"Seeds set by all-play record",c:w.allplay.champ,d:`Everyone plays everyone every week. ${short(w.allplay.seeds[0])} has the best all-play record (${w.allplay.ap[w.allplay.seeds[0]]} wins).`},
      {k:"Seeds set by max PF",c:w.byMax.champ,d:`Seeded by best-possible-lineup points, the same stat that sets draft order. No. 1 seed: ${short(w.byMax.seeds[0])}.`}]; };
  WI.forEach(w=>{ const add=t=>{ if(t==null||t===w.champ) return; (altPaths[t]=altPaths[t]||new Set()).add(w.s); }; scenarios(w).forEach(x=>add(x.c)); w.ppl.forEach(add); w.sched.forEach(x=>add(x[0])); });
  const realT={}; WI.forEach(w=>realT[w.champ]=(realT[w.champ]||0)+1);
  const multi=[...Array(S.at.length).keys()].filter(i=>realT[i]||altPaths[i]).sort((a,b)=>((realT[b]||0)+(altPaths[b]?altPaths[b].size:0))-((realT[a]||0)+(altPaths[a]?altPaths[a].size:0)));
  el.innerHTML=`<div class="h-row"><div><div class="kicker">2020–2025 replayed</div><h2>What Ifs</h2></div></div>
  <p class="lead">Every past title replayed under different rules and luck, using the real weekly scores and each team's best possible lineup. The bracket model reproduces all six actual champions exactly, so any change below comes from the what-if alone.</p>
  <div class="card tw"><h3 style="margin-bottom:8px">The multiverse title count</h3><table><thead><tr><th>Manager</th><th class="r">Real titles</th><th class="r">Other seasons they win somewhere</th><th>Which ones</th></tr></thead><tbody>
    ${multi.map(i=>`<tr class="${i===MY_TEAM?'me':''}"><td>${teamCell(i,HANDLE(i))}</td><td class="r num">${realT[i]?'🏆'.repeat(realT[i]):'—'}</td><td class="r num"><b>${altPaths[i]?altPaths[i].size:0}</b></td><td class="muted">${altPaths[i]?[...altPaths[i]].sort().join(', '):'—'}</td></tr>`).join("")}</tbody></table><p class="note">Counts a season when at least one what-if on this page hands that manager the title.</p></div>
  ${WI.map(w=>{ const fin=w.games.find(g=>g[0]===2); const sc=scenarios(w); const partial=w.s===2020; const eqC=w.eq.find(e=>e[0]===w.champ), fav=w.eq[0];
    return `<div class="card" style="display:grid;gap:12px">
      <div class="h-row"><div><div class="kicker">${w.s} season</div><h3 style="font-size:28px">${esc(HANDLE(w.champ))} won it</h3><div class="note">Beat ${esc(HANDLE(w.ru))} ${f2(fin[3])}–${f2(fin[4])} in the final · seeds: ${w.seeds.map((t,i)=>`${i+1}. ${short(t)}`).join(' · ')}</div></div>${teamCell(w.champ,'Champion')}</div>
      ${partial?'<div class="notice">Sleeper is missing most 2020 regular-season scores (the startup year), so only the playoff what-ifs run for this season.</div>':''}
      ${!partial?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">Title odds going into the playoffs</div><div style="display:grid;gap:6px">${w.eq.map(([t,p])=>`<div style="display:grid;grid-template-columns:minmax(0,180px) 1fr;gap:10px;align-items:center"><span class="tshort"><span class="badge">${abbr(t)}</span>${esc(short(t))}${t===w.champ?' 🏆':''}</span>${bar(p,t===w.champ?'':'amber')}</div>`).join("")}</div>
        <p class="note" style="margin-top:6px">${fav[0]===w.champ?`The favorite held up: ${short(w.champ)} entered at ${pctS(fav[1])}.`:`${short(fav[0])} was the favorite at ${pctS(fav[1])}. ${short(w.champ)} won it from ${pctS(eqC?eqC[1]:0)}.`} Based on each team's regular-season scoring, 20,000 brackets.</p></div>`:''}
      ${sc.length?`<div class="tw"><table><thead><tr><th>What if…</th><th>Champion</th><th>How</th></tr></thead><tbody>${sc.map(x=>`<tr><td><b>${x.k}</b></td><td>${x.c===w.champ?`<span class="muted">Same: ${esc(short(x.c))}</span>`:`<span class="chip from">${esc(short(x.c))}</span>`}</td><td class="note">${esc(x.d)}</td></tr>`).join("")}</tbody></table></div>`:''}
      ${w.ppl.length?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">One perfect playoff run away</div>${w.ppl.map(t=>`<div style="padding:4px 0">${teamCell(t,'Wins the title by starting its best lineup in every playoff game, with everyone else unchanged')}</div>`).join("")}</div>`:''}
      ${w.sched.length?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">Wrong schedule</div>${w.sched.map(([t,ys,real])=>`<div style="padding:4px 0">${teamCell(t,`Went ${real} wins. Wins the title with ${ys.map(([y,wn])=>`${short(y)}'s schedule (${wn} wins)`).join(', ')}`)}</div>`).join("")}</div>`:''}
      ${w.regret.length?`<div><div class="kicker" style="font-size:12px;margin-bottom:6px">Left it on the bench</div><div class="tw"><table><thead><tr><th>Round</th><th>Lost</th><th class="r">Scored</th><th class="r">Best lineup</th><th>To</th><th class="r">Their score</th></tr></thead><tbody>${w.regret.map(([r,l,wn,lopt,ws,ls])=>`<tr><td>${RND[r]}</td><td>${teamCell(l,null,true)}</td><td class="r num">${f2(ls)}</td><td class="r num up"><b>${f2(lopt)}</b></td><td>${esc(short(wn))}</td><td class="r num">${f2(ws)}</td></tr>`).join("")}</tbody></table></div><p class="note">Playoff losses where the loser's best possible lineup would have outscored the winner.</p></div>`:''}
    </div>`}).join("")}`; };

/* ---------------- FIREBASE (sign-in + shared state) ---------------- */
const ST={on:false,ready:false,user:null,uid:null,admin:false,members:{},claims:{},weeks:{},votes:{},polls:[],block:[],posts:[],err:null};
let FB=null;
function initFirebase(){
  if(!window.FIREBASE_CONFIG||!window.firebase){ ST.ready=true; renderAuth(); return; }
  try{ firebase.initializeApp(window.FIREBASE_CONFIG); FB={auth:firebase.auth(),db:firebase.firestore()}; ST.on=true; }catch(e){ ST.err=e.message; ST.ready=true; renderAuth(); return; }
  const db=FB.db, err=e=>{ console.warn(e); ST.err=e&&e.message; };
  FB.auth.getRedirectResult().catch(err);
  FB.auth.onAuthStateChanged(async u=>{ ST.user=u; ST.uid=u?u.uid:null; ST.admin=false;
    if(u){ try{ ST.admin=(await db.doc('admins/'+u.uid).get()).exists; }catch(e){}
      if(ST.admin){ const L={}; Object.entries(S.locks).forEach(([w,t])=>L[w]=t); db.doc('config/locks').set(L,{merge:true}).catch(err); } }
    ST.ready=true; MY_TEAM=ST.uid&&ST.members[ST.uid]?ST.members[ST.uid].team:null; renderAuth(); show(); });
  db.collection('members').onSnapshot(s=>{ const m={}; s.docs.forEach(d=>m[d.id]=d.data()); ST.members=m; MY_TEAM=ST.uid&&m[ST.uid]?m[ST.uid].team:null; show(); },err);
  db.collection('claims').onSnapshot(s=>{ const m={}; s.docs.forEach(d=>m[d.id]=d.data().uid); ST.claims=m; rerender(); },err);
  db.collectionGroup('weeks').onSnapshot(s=>{ const m={}; s.docs.forEach(d=>{ const uid=d.ref.parent.parent.id; (m[uid]=m[uid]||{})[d.id]=(d.data().picks||{}); }); ST.weeks=m; rerender(); },err);
  db.collection('votes').onSnapshot(s=>{ const m={}; s.docs.forEach(d=>m[d.id]=d.data()); ST.votes=m; rerender(); },err);
  db.collection('polls').onSnapshot(s=>{ ST.polls=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.ts||0)-(a.ts||0)); rerender(); },err);
  db.collection('block').onSnapshot(s=>{ ST.block=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.ts||0)-(a.ts||0)); rerender(); },err);
  db.collection('posts').onSnapshot(s=>{ ST.posts=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.ts||0)-(a.ts||0)); rerender(); },err);
}
function rerender(){ const c=current(); if(['pickem','polls','block','commish','week'].includes(c)) show(); }
function signIn(){ const p=new firebase.auth.GoogleAuthProvider(); FB.auth.signInWithPopup(p).catch(e=>{ if(e&&/popup/.test(e.code||'')) FB.auth.signInWithRedirect(p); else { ST.err=e.message; renderAuth(); } }); }
function renderAuth(){ const a=$('auth'); if(!a) return; if(!ST.on){ a.innerHTML=''; return; }
  if(!ST.user){ a.innerHTML=`<button class="btn" id="si">Sign in with Google</button>`; $('si').onclick=signIn; return; }
  const t=ST.members[ST.uid]; a.innerHTML=`${ST.user.photoURL?`<img src="${esc(ST.user.photoURL)}" alt="">`:''}<span style="font-size:13px">${esc(t&&t.team!=null?short(t.team):(ST.user.displayName||'Signed in'))}</span><button class="btn" id="so">Sign out</button>`; $('so').onclick=()=>FB.auth.signOut(); }
const isMember=()=>ST.uid&&ST.members[ST.uid]&&ST.members[ST.uid].team!=null;
function gate(){ if(!ST.on) return `<div class="notice">Sign-in isn't set up yet. The commissioner is turning it on soon.</div>`;
  if(!ST.user) return `<div class="notice">Sign in with Google at the top of the page and claim your team to make picks, vote and post on the trade block.</div>`;
  if(!isMember()) return claimBox(true); return ""; }
function claimBox(first){ if(!ST.user) return ""; const mine=ST.members[ST.uid]&&ST.members[ST.uid].team;
  return `<div class="card" style="display:flex;gap:12px;align-items:end;flex-wrap:wrap"><label>${first?'Claim your team to get started':'Your team'}<select id="claim"><option value="">Choose your team</option>${[...Array(N).keys()].map(i=>{const taken=ST.claims[i]&&ST.claims[i]!==ST.uid;return `<option value="${i}" ${mine===i?'selected':''} ${taken?'disabled':''}>${esc(NAME(i))}${taken?' (claimed)':''}</option>`}).join("")}</select></label><span class="note">Each team can be claimed once. Picked the wrong one? Ask the commissioner to free it up.</span></div>`; }
function bindClaim(){ const s=$('claim'); if(!s) return; s.onchange=async()=>{ const v=s.value===""?null:+s.value; const db=FB.db, uid=ST.uid, old=ST.members[uid]&&ST.members[uid].team; const b=db.batch();
  if(old!=null&&old!==v) b.delete(db.doc('claims/'+old)); if(v!=null) b.set(db.doc('claims/'+v),{uid});
  b.set(db.doc('members/'+uid),{team:v,name:ST.user.displayName||'',photo:ST.user.photoURL||'',ts:Date.now()});
  try{ await b.commit(); }catch(e){ alertBox("That team is already claimed. Pick another or ask the commissioner."); } }; }
function alertBox(msg){ const n=document.createElement('div'); n.className='notice'; n.style.cssText='position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:50;max-width:90vw'; n.textContent=msg; document.body.appendChild(n); setTimeout(()=>n.remove(),4000); }
const who=uid=>{ const m=ST.members[uid]; return m?(m.team!=null?`${m.name||'Someone'} · ${short(m.team)}`:(m.name||'Someone')):'Someone'; };
function fillPickCounts(el){ if(!NEXTW) return; el.querySelectorAll('[data-pk]').forEach(n=>{ const k=n.dataset.pk; const m=k.split('-')[1]; let a=0,b=0; const g=REMAIN.find(x=>x.key===k);
  Object.values(ST.weeks).forEach(d=>{const p=d[String(NEXTW)]; if(p&&p[m]!=null){ if(p[m]===g.a)a++; else if(p[m]===g.b)b++; }}); if(a+b) n.textContent=`Pick'em: ${a} picked ${short(g.a)}, ${b} picked ${short(g.b)}`; }); }

/* ---------------- PICK'EM ---------------- */
let PW=null;
function resultsFor(w){ const r={}; SEA.games.filter(x=>x.w===w).forEach(x=>{ r[x.m]= x.as>x.bs?x.a:x.bs>x.as?x.b:-1; }); return r; }
R.pickem=function(el){ if(PW==null) PW=NEXTW||C.lastW; const weeks=[]; for(let w=1;w<=REG;w++) weeks.push(w);
  const games=(C.weeks[PW-1]||[]); const by={}; games.forEach(([o,p,op,m])=>(by[m]=by[m]||[]).push(o)); const pairs=Object.entries(by).filter(([m,p])=>p.length===2);
  const locked=Date.now()>=lockTime(PW); const res=PW<=C.lastW?resultsFor(PW):null; const myW=(ST.uid&&ST.weeks[ST.uid]&&ST.weeks[ST.uid][String(PW)])||{};
  const lb=Object.entries(ST.weeks).filter(([uid])=>ST.members[uid]&&ST.members[uid].team!=null).map(([uid,d])=>{ let c=0,n=0; for(let w=1;w<=C.lastW;w++){ const p=d[String(w)]; if(!p) continue; const r=resultsFor(w); Object.entries(p).forEach(([m,t])=>{ if(r[m]!=null){ n++; if(r[m]===t) c++; } }); } return {uid,c,n}; }).sort((a,b)=>b.c-a.c||a.n-b.n);
  const can=isMember()&&!locked;
  el.innerHTML=`<div class="h-row"><div><div class="kicker">Weekly picks · locks Thursday 8:15 p.m. ET</div><h2>Pick'em</h2></div><label>Week<select id="pw">${weeks.map(w=>`<option value="${w}" ${w===PW?'selected':''}>Week ${w}${w===NEXTW?' (next)':''}</option>`).join("")}</select></label></div>
  ${gate()}${isMember()?claimBox(false):''}
  <div class="card"><div class="h-row" style="margin-bottom:10px"><h3>Week ${PW}</h3><span class="note">${res?'Final':locked?'Locked':`Open until ${new Date(lockTime(PW)).toLocaleString('en-US',{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}`}</span></div>
    <div style="display:grid;gap:10px">${pairs.map(([m,[a,b]])=>{ const pa=winProb(a,b); const picked=myW[m]; const cls=t=>(!res||picked!==t)?'':(res[m]===t?'right':'wrong');
      const sc=t=>{const x=games.find(g=>g[0]===t); return x&&x[1]!=null?f2(x[1]):pctS(t===a?pa:1-pa)+' to win';};
      return `<div class="pick">${[a,b].map(t=>`<button data-m="${m}" data-t="${t}" aria-pressed="${picked===t}" class="${cls(t)}" ${can?'':'disabled'}><b>${esc(short(t))}</b><small>${sc(t)}${res&&res[m]===t?' · W':''}</small></button>`).join("")}</div>`}).join("")}</div>
    ${can?'<p class="note" style="margin-top:8px">Tap a team to pick it. Picks save as you tap.</p>':''}</div>
  <div class="card"><h3 style="margin-bottom:8px">Leaderboard</h3>${lb.length?`<table><thead><tr><th>#</th><th>Player</th><th class="r">Correct</th><th class="r">Graded</th><th class="r">Hit rate</th></tr></thead><tbody>${lb.map((x,i)=>`<tr class="${x.uid===ST.uid?'me':''}"><td class="num muted">${i+1}</td><td>${esc(who(x.uid))}</td><td class="r num"><b>${x.c}</b></td><td class="r num">${x.n}</td><td class="r num">${x.n?Math.round(x.c/x.n*100)+'%':'—'}</td></tr>`).join("")}</tbody></table>`:'<div class="empty">No picks yet. The first correct pick takes the lead.</div>'}</div>`;
  $('pw').onchange=e=>{PW=+e.target.value; R.pickem(el)}; bindClaim();
  el.querySelectorAll('.pick button').forEach(btn=>btn.onclick=async()=>{ const m=btn.dataset.m, t=+btn.dataset.t; const all={...(ST.weeks[ST.uid]||{})}; const wk={...(all[String(PW)]||{})};
    if(wk[m]===t) delete wk[m]; else wk[m]=t; all[String(PW)]=wk; ST.weeks[ST.uid]=all; R.pickem(el);
    try{ await FB.db.doc(`pickem/${ST.uid}/weeks/${PW}`).set({picks:wk,ts:Date.now()}); }catch(e){ alertBox("Couldn't save that pick. Picks lock at Thursday kickoff."); } }); };

/* ---------------- POLLS ---------------- */
R.polls=function(el){ const tally=pid=>{ const c={}; Object.entries(ST.votes).forEach(([uid,v])=>{ if(v[pid]!=null&&ST.members[uid]&&ST.members[uid].team!=null) c[v[pid]]=(c[v[pid]]||0)+1; }); return c; };
  const mine=(ST.uid&&ST.votes[ST.uid])||{}; const can=isMember();
  el.innerHTML=`<div class="h-row"><div><div class="kicker">One vote per team · change it any time while a poll is open</div><h2>Polls</h2></div></div>${gate()}
  ${ST.admin?`<details class="card"><summary style="cursor:pointer;font-weight:600">New poll (commissioner)</summary><div style="display:grid;gap:10px;margin-top:10px"><label>Question<input type="text" id="np-q" placeholder="Who wins the SPDL title?"></label><label>Options, one per line<textarea id="np-o"></textarea></label><div><button class="btn primary" id="np-go">Post poll</button></div></div></details>`:""}
  ${ST.polls.length?ST.polls.map(p=>{ const c=tally(p.id); const tot=Object.values(c).reduce((s,x)=>s+x,0); const open=p.open!==false;
    return `<div class="card poll"><div class="h-row" style="margin-bottom:10px"><h3>${esc(p.q)}</h3><span class="note">${tot} vote${tot===1?'':'s'}${open?'':' · Closed'}</span></div><div class="opts">${(p.options||[]).map((o,i)=>{const n=c[i]||0;const w=tot?n/tot*100:0;return `<button class="opt" data-p="${esc(p.id)}" data-i="${i}" aria-pressed="${mine[p.id]===i}" ${(!open||!can)?'disabled':''}><span class="bar" style="width:${w}%"></span><span>${esc(o)}</span><span class="num">${n} · ${Math.round(w)}%</span></button>`}).join("")}</div>
    ${ST.admin?`<div style="margin-top:10px;display:flex;gap:8px"><button class="btn" data-close="${esc(p.id)}">${open?'Close poll':'Reopen poll'}</button><button class="btn" data-delpoll="${esc(p.id)}">Delete</button></div>`:''}</div>`}).join(""):`<div class="empty">No polls yet${ST.admin?'. Post the first one above.':'. The commissioner posts them here.'}</div>`}`;
  el.querySelectorAll('.opt').forEach(b=>b.onclick=async()=>{ const pid=b.dataset.p, i=+b.dataset.i; const cur={...(ST.votes[ST.uid]||{})}; if(cur[pid]===i) delete cur[pid]; else cur[pid]=i; ST.votes[ST.uid]=cur; R.polls(el); try{ await FB.db.doc('votes/'+ST.uid).set(cur); }catch(e){ alertBox("Couldn't save your vote."); } });
  el.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{ const p=ST.polls.find(x=>x.id===b.dataset.close); FB.db.doc('polls/'+p.id).update({open:p.open===false}); });
  el.querySelectorAll('[data-delpoll]').forEach(b=>b.onclick=()=>{ if(b.dataset.c!=='1'){b.dataset.c='1';b.textContent='Tap again to delete';return;} FB.db.doc('polls/'+b.dataset.delpoll).delete(); });
  const go=$('np-go'); if(go) go.onclick=async()=>{ const q=$('np-q').value.trim(); const o=$('np-o').value.split('\n').map(s=>s.trim()).filter(Boolean); if(!q||o.length<2) return; go.disabled=true; await FB.db.collection('polls').add({q,options:o.slice(0,12),open:true,ts:Date.now()}); }; };

/* ---------------- TRADE BLOCK ---------------- */
R.block=function(el){ const mine=ST.block.find(b=>b.id===ST.uid); const can=isMember();
  el.innerHTML=`<div class="h-row"><div><div class="kicker">Who's buying, who's selling</div><h2>Trade Block</h2></div></div><p class="lead">Post what you're shopping and what you want back. One listing per team; update it whenever your plans change.</p>${gate()}
  ${can?`<div class="card" style="display:grid;gap:10px"><h3>${mine?'Your listing':'Post a listing'}</h3><label>Shopping<textarea id="bk-o" placeholder="Players or picks you'd move">${esc(mine?mine.offering:'')}</textarea></label><label>Looking for<textarea id="bk-s" placeholder="What you want back">${esc(mine?mine.seeking:'')}</textarea></label><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" id="bk-go">${mine?'Update listing':'Post listing'}</button>${mine?'<button class="btn" id="bk-del">Take it down</button>':''}</div></div>`:""}
  <div style="display:grid;gap:12px">${ST.block.length?ST.block.map(b=>{ const t=ST.members[b.id]&&ST.members[b.id].team; return `<div class="card" style="display:grid;gap:8px"><div class="h-row">${t!=null?teamCell(t,(ST.members[b.id]||{}).name||''):`<b>${esc(who(b.id))}</b>`}<span class="note">${new Date(b.ts||0).toLocaleDateString('en-US',{month:'short',day:'numeric'})}</span></div>
      <div class="grid2" style="gap:10px"><div><div class="kicker" style="font-size:12px">Shopping</div><div style="white-space:pre-wrap">${esc(b.offering||'—')}</div></div><div><div class="kicker" style="font-size:12px">Looking for</div><div style="white-space:pre-wrap">${esc(b.seeking||'—')}</div></div></div>
      ${t!=null&&KT[t]?`<div class="note">Value ${f0(KT[t].value)} · ${windowOf(t)} · picks rank ${PR.PICK[t]} of 10</div>`:''}${ST.admin&&b.id!==ST.uid?`<div><button class="btn" data-rm="${esc(b.id)}">Remove listing</button></div>`:''}</div>`}).join(""):'<div class="empty">The block is empty. Post the first listing.</div>'}</div>`;
  const go=$('bk-go'); if(go) go.onclick=async()=>{ const o=$('bk-o').value.trim(), s=$('bk-s').value.trim(); if(!o&&!s) return; go.disabled=true; try{ await FB.db.doc('block/'+ST.uid).set({offering:o.slice(0,600),seeking:s.slice(0,600),team:ST.members[ST.uid].team,ts:Date.now()}); }catch(e){ alertBox("Couldn't save your listing."); go.disabled=false; } };
  const del=$('bk-del'); if(del) del.onclick=()=>FB.db.doc('block/'+ST.uid).delete();
  el.querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>FB.db.doc('block/'+b.dataset.rm).delete()); };

/* ---------------- COMMISH ---------------- */
R.commish=function(el){
  el.innerHTML=`<div class="h-row"><div><div class="kicker">From the commissioner</div><h2>Commish Corner</h2></div></div>
  ${ST.admin?`<details class="card"><summary style="cursor:pointer;font-weight:600">Write a post</summary><div style="display:grid;gap:10px;margin-top:10px"><label>Headline<input type="text" id="cp-t" placeholder="Week 8 recap"></label><label>Post<textarea id="cp-b" style="min-height:160px"></textarea></label><div><button class="btn primary" id="cp-go">Publish post</button></div></div></details>`:""}
  ${ST.posts.length?ST.posts.map(p=>`<article class="card post"><div class="note">${new Date(p.ts||0).toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric'})}</div><h4>${esc(p.title)}</h4><div class="body">${esc(p.body)}</div>${ST.admin?`<div><button class="btn" data-del="${esc(p.id)}">Delete post</button></div>`:''}</article>`).join(""):`<div class="empty">No posts yet.</div>`}
  ${ST.admin?`<div class="card"><h3 style="margin-bottom:8px">Team claims</h3><p class="note" style="margin:0 0 8px">Free up a team if someone claimed the wrong one.</p><table><tbody>${[...Array(N).keys()].map(i=>{const uid=ST.claims[i]; return `<tr><td>${teamCell(i)}</td><td>${uid?esc(who(uid)):'<span class="muted">Unclaimed</span>'}</td><td class="r">${uid?`<button class="btn" data-free="${i}">Free up</button>`:''}</td></tr>`}).join("")}</tbody></table></div>`:""}
  <div class="card"><h3 style="margin-bottom:6px">League rules at a glance</h3><ul style="margin:0;padding-left:18px"><li>10 teams, superflex, full PPR. Starters: QB, 2 RB, 3 WR, TE, 2 FLEX, 1 SUPER FLEX.</li><li>Regular season Weeks 1–${REG}. Top ${PT} make the playoffs starting Week ${C.pws}; top 2 seeds get a bye. Ties broken by points for.</li><li>Rookie draft: 4 rounds, linear. Non-playoff teams pick 1–4 by lowest max PF, then first-round losers, then semifinal losers (each by max PF), runner-up 9th, champion 10th.</li></ul></div>
  ${ST.user&&!ST.admin?`<p class="note">Commissioner setup: your account ID is <span class="uid">${esc(ST.uid)}</span></p>`:''}`;
  const go=$('cp-go'); if(go) go.onclick=async()=>{ const t=$('cp-t').value.trim(), b=$('cp-b').value.trim(); if(!t||!b) return; go.disabled=true; await FB.db.collection('posts').add({title:t.slice(0,140),body:b.slice(0,8000),ts:Date.now()}); };
  el.querySelectorAll('[data-del]').forEach(btn=>btn.onclick=()=>{ if(btn.dataset.c!=='1'){btn.dataset.c='1';btn.textContent='Tap again to delete';return;} FB.db.doc('posts/'+btn.dataset.del).delete(); });
  el.querySelectorAll('[data-free]').forEach(btn=>btn.onclick=async()=>{ const i=btn.dataset.free, uid=ST.claims[i]; const b=FB.db.batch(); b.delete(FB.db.doc('claims/'+i)); if(uid) b.set(FB.db.doc('members/'+uid),{team:null},{merge:true}); await b.commit(); }); };

/* ---------------- boot ---------------- */
(async function boot(){
  try{ S=await j('data/static.json'); }catch(e){ $('main').innerHTML='<div class="notice">Couldn\'t load league data. Refresh to try again.</div>'; return; }
  const [kt,pl,kh,lo,lgr]=await Promise.all([j('data/ktc.json').catch(()=>null), j('data/players.json').catch(()=>null), j('data/ktc_hist.json').catch(()=>null), j('data/lore.json').catch(()=>null), j('data/ledger.json').catch(()=>null)]);
  if(lgr&&lgr.trades) LEDGER=lgr;
  if(lo) LORE=lo;
  if(kh&&kh.players) KHIST=kh;
  if(kt&&kt.players){ KTCV={gen:kt.gen,picks:kt.picks||{},picks1:kt.picks1qb||kt.picks||{},map:{},map1:{},byName:{},top:0,top1:0}; kt.players.forEach(p=>{ const k=norm(p[0]), v1=p[5]!=null?p[5]:p[4]; KTCV.map[k]=Math.max(KTCV.map[k]||0,p[4]); KTCV.map1[k]=Math.max(KTCV.map1[k]||0,v1); KTCV.byName[k]=[p[4],p[3]]; KTCV.top=Math.max(KTCV.top,p[4]); KTCV.top1=Math.max(KTCV.top1,v1); }); }
  if(pl&&pl.players) PLAYERS=pl.players;
  compute(); header(); show(); initFirebase();
  try{ await live(); compute(); FUT=null; header(); show(); }catch(e){ console.warn(e); LIVE_ERR=e.message; header(); }
})();
})();
