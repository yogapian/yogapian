// Retain the three newest completed history snapshots, not 288 duplicate histories/day.
// Runs only after this workflow successfully uploaded its replacement snapshot.
const base='https://api.github.com/repos/yogapian/yogapian/actions/artifacts';
const headers={Authorization:`Bearer ${process.env.GITHUB_TOKEN}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
const request=async(url,method='GET')=>{
  const r=await fetch(url,{method,headers,signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!r.ok)throw Error(`Artifact retention request failed (${r.status})`);
  return method==='GET'?r.json():null;
};
const list=await request(`${base}?name=health-history&per_page=100`);
const histories=list.artifacts.filter(a=>a.name==='health-history'&&!a.expired&&a.workflow_run?.head_branch==='main').sort((a,b)=>b.id-a.id);
// Never prune if the newly uploaded replacement cannot be confirmed in the list.
if(histories.some(a=>String(a.workflow_run?.id)===process.env.GITHUB_RUN_ID)) {
  for(const artifact of histories.slice(3)) await request(`${base}/${artifact.id}`,'DELETE');
  console.log('Retained the three latest monitoring histories.');
} else throw Error('Current history upload not found; retention skipped');
