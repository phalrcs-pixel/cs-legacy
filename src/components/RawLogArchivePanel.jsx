import {useEffect,useState} from 'react';
import {getArchivedLogs,archivedLogDownloadUrl} from '../services/backendClient.js';
export default function RawLogArchivePanel(){
  const [data,setData]=useState(null),[search,setSearch]=useState(''),[error,setError]=useState(''),[offset,setOffset]=useState(0);
  async function load(nextOffset=0){try{setData(await getArchivedLogs({search,offset:nextOffset}));setOffset(nextOffset);setError('');}catch(e){setError(e.message);}}
  useEffect(()=>{load();},[]);
  return <section className="backend-database-panel"><h2>Saved CS:GO logs</h2>
    <p>Completed matches are saved automatically as compressed raw logs. Multiple matches in one file are archived separately. Archives are private and included in full backups.</p>
    <label>Find by filename or log time <input value={search} onChange={e=>setSearch(e.target.value)} /></label>{' '}
    <button type="button" onClick={()=>load()}>Search / Refresh</button>
    {error && <p role="alert">{error}</p>}
    {data && <><p>{data.count} archived match sections · {(data.compressedBytes/1024/1024).toFixed(2)} MB compressed</p>
      {!data.logs.length && <p>No saved logs match this search.</p>}
      <ul>{data.logs.map(log=><li key={log.id}><a href={archivedLogDownloadUrl(log.id)} download>{log.fileName}</a> — {log.logEnd} ({Math.ceil(log.compressedBytes/1024)} KB saved)</li>)}</ul>
      <button type="button" disabled={!offset} onClick={()=>load(Math.max(0,offset-100))}>Previous logs</button>{' '}
      <button type="button" disabled={data.logs.length<100} onClick={()=>load(offset+100)}>Next logs</button></>}
  </section>;
}
