export const STALE_MS=15*60_000;
export function freshness(sample,now=Date.now()) {
  if(!sample) return 'empty';
  if(now-Date.parse(sample.at)>STALE_MS) return 'stale';
  return sample.status==='ok'?'ok':'down';
}
export function metricValue(sample, previous, metric) {
  const current=sample?.diagnostics?.metrics, before=previous?.diagnostics?.metrics;
  if(!current) return null;
  if(metric==='ram') return current.ramTotalBytes>0 && current.ramUsedBytes!=null?100*current.ramUsedBytes/current.ramTotalBytes:null;
  if(metric==='swap') return current.swapUsedBytes==null?null:current.swapUsedBytes/1024/1024;
  if(metric==='commit') return current.commitLimitBytes>0 && current.committedBytes!=null?100*current.committedBytes/current.commitLimitBytes:null;
  if(metric==='connections') return current.connections;
  if(metric==='ioBalance') return current.diskIoBalancePercent;
  if(metric==='cpu' || metric==='iowait') {
    if(!before?.cpuSeconds || !current.cpuSeconds || Date.parse(sample.at)-Date.parse(previous.at)>STALE_MS) return null;
    const keys=Object.keys(before.cpuSeconds);
    if(keys.some(k=>current.cpuSeconds[k]==null || current.cpuSeconds[k]<before.cpuSeconds[k])) return null;
    const delta=k=>(current.cpuSeconds[k]??0)-(before.cpuSeconds[k]??0);
    const total=keys.reduce((sum,k)=>sum+delta(k),0);
    return total>0?100*(metric==='cpu'?total-delta('idle'):delta('iowait'))/total:null;
  }
  return null;
}
export function incidentSamples(history,incident) {
  const start=Date.parse(incident.detectedAt)-30*60_000;
  const end=incident.recoveredAt?Date.parse(incident.recoveredAt)+30*60_000:Infinity;
  return history.samples.filter(s=>Date.parse(s.at)>=start && Date.parse(s.at)<=end);
}
