import {useState} from 'react';
import {restoreQuarantinedLog,getArchivedLogs,restoreArchivedLog} from '../services/backendClient.js';
function RecoveryItem({issue}){
  const [file,setFile]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [archives,setArchives]=useState(null),[selected,setSelected]=useState('');
  async function findArchives(){
    setBusy(true);setError('');
    try{const data=await getArchivedLogs({matchId:issue.id});setArchives(data.logs);setSelected(data.logs.length===1?data.logs[0].id:'');}
    catch(e){setError(e.message);}finally{setBusy(false);}
  }
  async function restoreSaved(){
    if(!selected || busy)return;
    setBusy(true);setError('');
    try{await restoreArchivedLog(issue.id,selected);window.location.reload();}catch(e){setError(e.message);setBusy(false);}
  }
  async function restore(){
    if(!file || busy)return;
    setBusy(true);setError('');
    try{await restoreQuarantinedLog(issue.id,await file.text(),file.name);window.location.reload();}
    catch(e){setError(e.message);setBusy(false);}
  }
  return <div style={{marginTop:12}}><p>{issue.matchName}: {issue.message}{issue.confirmedWinner ? ` Bracket-confirmed winner: ${issue.confirmedWinner}.` : ''}</p>
    <button type="button" disabled={busy} onClick={findArchives}>Find saved logs</button>
    {archives && (!archives.length ? <p>No archived log matches this lineup yet.</p> : <div>
      <label>Saved log <select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Choose a match section…</option>{archives.map(a=><option key={a.id} value={a.id}>{a.fileName} — {a.logEnd}</option>)}</select></label>
      <button type="button" disabled={busy||!selected} onClick={restoreSaved}>Restore saved log</button>
    </div>)}
    <label>Original log for {issue.map || 'this map'} <input type="file" accept=".log,.txt,text/plain" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setError('');}} /></label>
    <button type="button" disabled={!file||busy} onClick={restore}>{busy?'Restoring match and updating results…':'Restore from log'}</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
export default function MatchDataRecovery({issues=[]}){
  if(!issues.length)return null;
  return <aside className="season-note" role="status" style={{padding:16,border:'1px solid #997333',borderRadius:8,marginBottom:16}}><strong>Match data under review</strong>{issues.map(issue=><RecoveryItem key={issue.id} issue={issue}/>)}</aside>;
}
