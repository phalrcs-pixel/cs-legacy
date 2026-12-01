import {useState} from 'react';
import {restoreQuarantinedLog} from '../services/backendClient.js';
function RecoveryItem({issue}){
  const [file,setFile]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function restore(){
    if(!file || busy)return;
    setBusy(true);setError('');
    try{await restoreQuarantinedLog(issue.id,await file.text(),file.name);window.location.reload();}
    catch(e){setError(e.message);setBusy(false);}
  }
  return <div style={{marginTop:12}}><p>{issue.matchName}: {issue.message}{issue.confirmedWinner ? ` Bracket-confirmed winner: ${issue.confirmedWinner}.` : ''}</p>
    <label>Original log for {issue.map || 'this map'} <input type="file" accept=".log,.txt,text/plain" disabled={busy} onChange={e=>{setFile(e.target.files?.[0]||null);setError('');}} /></label>
    <button type="button" disabled={!file||busy} onClick={restore}>{busy?'Restoring match and updating results…':'Restore from log'}</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
export default function MatchDataRecovery({issues=[]}){
  if(!issues.length)return null;
  return <aside className="season-note" role="status" style={{padding:16,border:'1px solid #997333',borderRadius:8,marginBottom:16}}><strong>Match data under review</strong>{issues.map(issue=><RecoveryItem key={issue.id} issue={issue}/>)}</aside>;
}
