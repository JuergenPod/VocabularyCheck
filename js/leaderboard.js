// Leaderboard ueber alle Profile aus dem localStorage.
// Aus index.html ausgelagert — kein Build-Schritt, Reihenfolge siehe dort.

// ═══════════════════════════════════════════════════════════
// LEADERBOARD  (aggregated across all profiles from localStorage)
// ═══════════════════════════════════════════════════════════
function computeLeaderboardData(){
  const profs=[];
  try{JSON.parse(localStorage.getItem('sq_profiles')||'[]').forEach(p=>profs.push(p));}catch(x){}
  // pre-init all known profiles so they appear even with 0 data
  const byProf={};
  profs.forEach(p=>{byProf[p]={maxStreak:0,done:new Set(),totalSec:0};});
  for(let i=0;i<localStorage.length;i++){
    const k=localStorage.key(i);
    if(!k)continue;
    const prof=profs.find(p=>k.startsWith(p+':'));
    if(!prof)continue;
    const rest=k.slice(prof.length+1);
    // profile-level key {profile}:h — streak history (stored via pfxP)
    if(rest==='h'){
      try{JSON.parse(localStorage.getItem(k)||'[]').forEach(h=>{
        const m=+((h&&h.max)||0);
        if(m>byProf[prof].maxStreak)byProf[prof].maxStreak=m;
      });}catch(x){}
      continue;
    }
    // profile-level key {profile}:t — time history
    if(rest==='t'){
      try{JSON.parse(localStorage.getItem(k)||'[]').forEach(e=>byProf[prof].totalSec+=(+e.sec||0));}catch(x){}
      continue;
    }
    // match {profile}:{setId}:{dir}:{key}
    const parts=rest.split(':');
    if(parts.length!==3)continue;
    const[setId,dir,key]=parts;
    if(dir!=='a-b'&&dir!=='b-a')continue;
    if(isTraining(getBuiltinSet(setId)))continue;        // Aufgaben sind keine Wörter
    if(key==='d'){
      try{
        JSON.parse(localStorage.getItem(k)||'[]').forEach(id=>byProf[prof].done.add(`${setId}:${id}`));
      }catch(x){}
    }
  }
  // include current live session for the active profile
  if(activeProfile&&byProf[activeProfile]){
    if(sesMaxStreak>byProf[activeProfile].maxStreak)byProf[activeProfile].maxStreak=sesMaxStreak;
    byProf[activeProfile].totalSec+=Math.round(sesTimerSnapshot()/1000);
  }
  return Object.entries(byProf).map(([name,d])=>({name,maxStreak:d.maxStreak,doneCount:d.done.size,totalSec:d.totalSec}));
}

function renderLeaderboardTable(items,valueKey,valueLabel,elId){
  const el=document.getElementById(elId);
  if(!el)return;
  const sorted=items.slice().sort((a,b)=>b[valueKey]-a[valueKey]);
  if(!sorted.length||sorted.every(i=>i[valueKey]===0)){
    el.innerHTML=`<div class="lb-empty">Noch keine ${valueLabel}.</div>`;
    return;
  }
  el.innerHTML=sorted.map((it,i)=>{
    const rank=i+1;
    const rankCls=rank<=3?` r${rank}`:'';
    const meCls=it.name===activeProfile?' me':'';
    const val=valueKey==='totalSec'?fmtDur(it.totalSec):it[valueKey];
    return`<div class="lb-row${rankCls}${meCls}">
      <div class="lb-rank">${rank}</div>
      <div class="lb-name">${esc(it.name)}</div>
      <div class="lb-val">${val}</div>
    </div>`;
  }).join('');
}

function renderLeaderboard(){
  const data=computeLeaderboardData();
  renderLeaderboardTable(data,'maxStreak','Streaks','lbStreaks');
  renderLeaderboardTable(data,'doneCount','Wörter','lbWords');
  renderLeaderboardTable(data,'totalSec','Lernzeit','lbTime');
}

async function showLeaderboard(){
  closeMenu();
  const msg=document.getElementById('leaderboardMessage');
  if(msg)msg.textContent='';
  renderLeaderboard();                                   // render with local data first
  openSheet('leaderboardOverlay');
  if(ghToken){
    if(msg)msg.textContent='Hole Stände von GitHub…';
    await pullFromGitHub();
    afterPull();
    renderLeaderboard();
    if(msg)msg.textContent=syncError?'GitHub nicht erreichbar, hier steht der Stand dieses Geräts.':'';
  }
}

function hideLeaderboard(){
  closeSheet('leaderboardOverlay');
}

async function refreshLeaderboard(){
  const msg=document.getElementById('leaderboardMessage');
  if(!ghToken){
    if(msg)msg.textContent='GitHub-Sync ist nicht eingerichtet. Hier stehen nur die Profile dieses Geräts.';
    renderLeaderboard();
    return;
  }
  if(msg)msg.textContent='Hole Stände von GitHub…';
  await pullFromGitHub();
  afterPull();
  renderLeaderboard();
  const last=localStorage.getItem('sq_gh_last_sync');
  if(msg)msg.textContent=syncError?'Hat nicht geklappt: '+syncError:`Stand vom ${new Date(last).toLocaleString('de-DE')}`;
}

