import { useEffect, useState } from 'react';
import { freshness, metricValue, incidentSamples, STALE_MS } from './model.js';
import './monitor.css';

const actions='https://github.com/yogapian/yogapian/actions/workflows/recovery.yml';
const formatTime=v=>v?new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'기록 없음';
const labels={ok:'정상',down:'접속 실패',stale:'감시 기록 지연',empty:'첫 기록 대기'};
const logLabels={timeout:'쿼리 시간 초과',shutdown:'종료 명령 / 종료 중',out_of_memory:'메모리 할당 실패',connections:'연결 한도',disk:'디스크 오류',recovery:'DB 복구'};
const errorLabels={monitor_password_not_configured:'관리자 비밀번호 설정이 필요합니다. Vercel에 MONITOR_PASSWORD를 등록해주세요.',github_not_configured:'기록 저장소 연결이 필요합니다. Vercel에 MONITOR_GITHUB_TOKEN을 등록해주세요.',github_http_401:'GitHub 토큰이 만료되었거나 유효하지 않습니다.',github_http_403:'GitHub 기록을 읽을 권한이 없습니다. Actions 읽기 권한을 확인해주세요.',invalid_password:'비밀번호가 올바르지 않습니다.',unauthorized:'로그인이 필요합니다.'};
function download(data,name) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Chart({samples,metric,color='#409a85'}) {
  const points=samples.map((s,i)=>({t:Date.parse(s.at),v:metricValue(s,samples[i-1],metric)}));
  const valid=points.filter(p=>Number.isFinite(p.v));
  if(!valid.length) return <div className="chart-empty">수집된 지표 없음</div>;
  const min=points[0].t,max=points.at(-1).t,ceiling=Math.max(metric==='ram'||metric==='cpu'||metric==='iowait'?100:1,...valid.map(p=>p.v));
  const x=t=>8+(t-min)/Math.max(1,max-min)*304,y=v=>76-v/ceiling*62;
  let path='',last=null;
  for(const p of points){if(!Number.isFinite(p.v)){last=null;continue;}path+=`${!last||p.t-last.t>STALE_MS?'M':'L'}${x(p.t)},${y(p.v)} `;last=p;}
  return <svg className="chart" viewBox="0 0 320 88" role="img" aria-label={`${metric} 추이, 빈 구간은 미수집`}><path d="M8 76 H312 M8 14 H312" stroke="#e5ebe9" strokeDasharray="3 4"/><path d={path} fill="none" stroke={color} strokeWidth="2.5"/>{valid.length===1&&<circle cx={x(valid[0].t)} cy={y(valid[0].v)} r="3" fill={color}/>}</svg>;
}
function Metric({title,metric,unit,samples,note}) {
  const value=metricValue(samples.at(-1),samples.at(-2),metric);
  return <section className="metric"><h3>{title}</h3><div className="metric-value">{Number.isFinite(value)?value.toFixed(metric==='connections'?0:1):'—'} <small>{unit}</small></div><Chart samples={samples} metric={metric}/><p>{note}</p></section>;
}
export default function MonitorPage() {
  const [history,setHistory]=useState(null),[password,setPassword]=useState(''),[login,setLogin]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[hours,setHours]=useState(24),[selected,setSelected]=useState(null),[now,setNow]=useState(Date.now());
  useEffect(()=>{document.title='요가피안 · 서버 상태';load();const t=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(t);},[]);
  async function load() {
    setBusy(true);setError('');
    try {const response=await fetch('/api/monitor',{cache:'no-store'});const data=await response.json();
      if(response.status===401){setLogin(true);setHistory(null);return;}
      if(!response.ok)throw Error(data.error||'history_unavailable');
      setHistory(data);setLogin(false);setNow(Date.now());
    }catch(e){setError(errorLabels[e.message]||'기록을 불러오지 못했습니다. 잠시 후 다시 시도해주세요.');}
    finally{setBusy(false);}
  }
  async function signIn(event) {
    event.preventDefault();setBusy(true);setError('');
    try {const r=await fetch('/api/monitor',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'login',password})});const body=await r.json();if(!r.ok)throw Error(body.error);setPassword('');await load();}
    catch(e){setError(errorLabels[e.message]||'로그인에 실패했습니다.');}finally{setBusy(false);}
  }
  async function signOut(){await fetch('/api/monitor',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:'logout'})});setHistory(null);setLogin(true);}
  const latest=history?.samples.at(-1),status=freshness(latest,now);
  const samples=(history?.samples||[]).filter(s=>Date.parse(s.at)>=now-hours*3600000);
  const incidents=[...(history?.incidents||[])].reverse(), chosen=incidents.find(i=>i.id===selected);
  const details=chosen?incidentSamples(history,chosen):[];
  return <div className="monitor"><header className="monitor-header"><a href="/" className="brand">YOGAPIAN <span>서버 상태</span></a><div className="header-actions"><span className="private-tag">관리자 전용</span>{history&&<button onClick={signOut}>로그아웃</button>}</div></header>
    <main><div className="page-heading"><div className="eyebrow">운영 모니터링</div><h1>장애의 시작부터 복구까지.</h1><p>접속 상태와 장애 전후 기록을 한곳에서 확인합니다. 모든 시각은 한국 시간입니다.</p></div>
      {error&&<div role="alert" className="message error">{error}</div>}
      {login?<form className="login-card" onSubmit={signIn}><h2>관리자 로그인</h2><p>회원 앱 PIN과 별도의 모니터링 비밀번호를 사용합니다.</p><label htmlFor="monitor-password">모니터링 비밀번호</label><input id="monitor-password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/><button className="primary" disabled={busy}>{busy?'확인 중…':'로그인'}</button></form>:<>
      <section className={`overview ${status}`}><div><div className="eyebrow">마지막 관측 상태</div><h2><span className="status-dot"/>{labels[status]}</h2><p>{latest?`마지막 수집 ${formatTime(latest.at)}`:'첫 감시 기록이 저장되면 여기에 표시됩니다.'}</p></div><div className="overview-actions"><button className="primary" onClick={load} disabled={busy}>{busy?'불러오는 중…':'기록 새로고침'}</button><button disabled={!history} onClick={()=>download(history,'yogapian-monitor-history.json')}>진단 자료 다운로드</button></div></section>
      {(status==='stale'||status==='empty')&&<div className="message">{status==='stale'?'15분 넘게 새 기록이 없습니다. 현재 정상 여부를 판단할 수 없습니다.':'아직 수집된 기록이 없습니다. 감시 실행 및 초기 설정을 확인해주세요.'} <a href={actions} target="_blank" rel="noreferrer">감시 실행 이력 보기</a></div>}
      <div className="checks">{[['사이트 접속',latest?.site],['DB 연결',latest?.database]].map(([title,check])=><section key={title}><h3>{title}</h3><strong className={check?.ok?'text-good':'text-bad'}>{check?(check.ok?'정상 응답':'접속 실패'):'미수집'}</strong><p>{check?`${check.httpStatus?`HTTP ${check.httpStatus}`:check.error} · ${(check.latencyMs/1000).toFixed(2)}초`:'기록 대기 중'}</p></section>)}<section><h3>Supabase 서비스</h3><strong>{latest?.diagnostics?.dbStatus||'미수집'}</strong><p>{latest?.diagnostics?.projectStatus||latest?.diagnosticsError||'플랫폼 상태 기록 대기'}</p></section></div>
      <div className="section-heading"><div><h2>자원 사용 추이</h2><p>페이지 새로고침은 저장된 기록만 읽습니다.</p></div><label>조회 기간 <select value={hours} onChange={e=>setHours(Number(e.target.value))}><option value={1}>최근 1시간</option><option value={24}>최근 24시간</option><option value={168}>최근 7일</option></select></label></div>
      <div className="metrics"><Metric title="메모리 사용" metric="ram" unit="%" samples={samples} note="사용 가능 메모리를 제외한 RAM 비율"/><Metric title="Swap 사용" metric="swap" unit="MB" samples={samples} note="디스크에 보관 중인 메모리 · 활동량과는 다름"/><Metric title="메모리 할당 약속" metric="commit" unit="%" samples={samples} note="Commit limit 대비 비율 · 실제 RAM 사용률 아님"/><Metric title="CPU 사용" metric="cpu" unit="%" samples={samples} note="관측 간 평균 · I/O 대기 포함"/><Metric title="I/O 대기" metric="iowait" unit="%" samples={samples} note="CPU 시간 중 I/O 응답을 기다린 비율"/><Metric title="DB 연결" metric="connections" unit="개" samples={samples} note="수집 시점의 데이터베이스 연결 수"/></div>
      <div className="message subtle">수집할 수 없는 지표는 ‘—’로 표시합니다. Disk I/O 잔여 예산은 현재 수집 API에서 보장되지 않아 <a href="https://supabase.com/dashboard/project/bgrgmrxlahtrpgrnigid/settings/infrastructure" target="_blank" rel="noreferrer">Supabase에서 확인</a>합니다.{latest?.diagnostics?.metricsError&&` 지표 수집 상태: ${latest.diagnostics.metricsError}`}</div>
      <div className="section-heading"><div><h2>장애 기록 <span className="count">{incidents.length}</span></h2><p>감지·복구 시각은 관측 시각입니다. 실제 시작·종료 시각과 차이가 날 수 있습니다.</p></div></div>
      <section className="incidents">{incidents.length?incidents.map(incident=><button className={`incident-row ${selected===incident.id?'selected':''}`} key={incident.id} onClick={()=>setSelected(selected===incident.id?null:incident.id)}><span className={`badge ${incident.recoveredAt?'resolved':'failed'}`}>{incident.recoveredAt?'복구 관측':'복구 미확인'}</span><span><strong>{formatTime(incident.detectedAt)}</strong><small>{incident.recoveredAt?`복구 ${formatTime(incident.recoveredAt)}`:'마지막 기록 이후 상태를 확인해주세요.'}</small></span><span>{incident.recoveredAt?`약 ${Math.max(1,Math.round((Date.parse(incident.recoveredAt)-Date.parse(incident.detectedAt))/60000))}분`:'진행 기록'}{incident.hasMonitoringGap&&<small>감시 공백 포함</small>}</span><span>상세 보기</span></button>):<div className="empty-state">{history?.samples.length?'저장된 관측에서 접속 실패가 발견되지 않았습니다.':'수집이 시작되면 장애 이력이 여기에 쌓입니다.'}</div>}</section>
      {chosen&&<section className="detail"><div className="section-heading"><h2>장애 전후 30분 기록</h2><button onClick={()=>download({incident:chosen,samples:details,notes:history.notes||[]},`yogapian-incident-${chosen.id.replace(/[:.]/g,'-')}.json`)}>이 장애 다운로드</button></div><p>직전 정상 관측: {formatTime(chosen.lastHealthyAt)} · 관측 {chosen.observations}회</p><div className="table-scroll"><table><thead><tr><th>시각(KST)</th><th>사이트 / DB</th><th>Swap</th><th>오류 분류</th></tr></thead><tbody>{details.map(s=><tr key={s.at}><td>{formatTime(s.at)}</td><td>{s.site.httpStatus??s.site.error} / {s.database.httpStatus??s.database.error}</td><td>{s.diagnostics?.metrics?.swapUsedBytes!=null?`${(s.diagnostics.metrics.swapUsedBytes/1048576).toFixed(0)}MB`:'—'}</td><td>{[...new Set((s.diagnostics?.logEvents||[]).map(e=>logLabels[e.category]||e.category))].join(', ')||s.diagnostics?.logsError||s.diagnosticsError||'분류된 오류 없음'}</td></tr>)}</tbody></table></div></section>}
      <section className="restart-section"><div><h2>재부팅 기록</h2><p>이 페이지와 감시 작업은 서버를 재부팅하지 않습니다.</p><p>직접 재부팅했다면 GitHub의 <b>Run workflow</b>에서 <code>manual_restart_at</code>에 시각을 입력해 기록할 수 있습니다.</p><small>입력 예: 2026-12-03T08:09:00+09:00</small></div><a className="button" href={actions} target="_blank" rel="noreferrer">재부팅 시각 기록하기</a>{(history?.notes||[]).map((n,i)=><div className="note" key={`${n.at}-${i}`}>{formatTime(n.at)} · 수동 재부팅 (관리자 입력)</div>)}</section>
      <footer>5분 간격 예약 수집 · GitHub 실행 지연/누락 가능 · 상세 지표 최근 7일 / 장애 요약 최근 90일<br/>기록은 Supabase 밖의 GitHub에 보관합니다. 기존 이메일 알림은 별도로 유지됩니다.</footer>
      </>}
    </main></div>;
}
