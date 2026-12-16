import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {getCompletedLogSegments,normalizePlayerName} from '../shared/statEngine/csgoLogParser.js';
const hash=text=>createHash('sha256').update(text).digest('hex');
export class RawLogArchive {
  constructor(db){
    this.db=db;
    db.exec(`CREATE TABLE IF NOT EXISTS raw_log_archives (id TEXT PRIMARY KEY, metadata TEXT NOT NULL, content BLOB NOT NULL);
      CREATE INDEX IF NOT EXISTS idx_raw_logs_roster ON raw_log_archives(json_extract(metadata,'$.players'));`);
  }
  archive(text,fileName,source='companion'){
    if(typeof text!=='string' || !text.length)return 0;
    const endPattern=/^.*Game Over:.*(?:\r?\n|$)/gm;
    let start=0,added=0;
    for(const ending of text.matchAll(endPattern)){
      const end=ending.index+ending[0].length;
      const segment=text.slice(start,end);start=end;
      const id=hash(segment);if(this.db.prepare('SELECT 1 FROM raw_log_archives WHERE id=?').get(id))continue;
      const played=getCompletedLogSegments(segment).at(-1) || segment;
      const names=new Set();
      for(const line of played.split(/\r?\n/))if(line.includes(' killed ') || line.includes(' attacked '))
        for(const p of line.matchAll(/"([^"\n]+)<\d+><[^>]*><(?:CT|TERRORIST)>"/g))names.add(normalizePlayerName(p[1]));
      const content=gzipSync(Buffer.from(segment),{level:6});
      const metadata={id,fileName:String(fileName || 'recovered.log').split(/[\\/]/).at(-1),source,
        recordedAt:new Date().toISOString(),logEnd:ending[0].trim(),players:[...names].sort(),rawBytes:Buffer.byteLength(segment),compressedBytes:content.length};
      this.db.prepare('INSERT OR IGNORE INTO raw_log_archives(id,metadata,content) VALUES(?,?,?)').run(id,JSON.stringify(metadata),content);added++;
    }
    return added;
  }
  list({search='',players=null,limit=100,offset=0}={}){
    const wanted=players?.map(p=>normalizePlayerName(p.name)).sort();
    const roster=wanted ? JSON.stringify(wanted) : null;
    return this.db.prepare(`SELECT metadata FROM raw_log_archives
      WHERE (?='' OR lower(json_extract(metadata,'$.fileName') || ' ' || json_extract(metadata,'$.logEnd')) LIKE '%' || ? || '%')
        AND (? IS NULL OR json_extract(metadata,'$.players')=?)
      ORDER BY rowid DESC LIMIT ? OFFSET ?`)
      .all(search,search.toLowerCase(),roster,roster,Math.min(100,Math.max(1,Number(limit)||100)),Math.max(0,Number(offset)||0))
      .map(r=>JSON.parse(r.metadata));
  }
  get(id){
    const row=this.db.prepare('SELECT metadata,content FROM raw_log_archives WHERE id=?').get(String(id));
    if(!row)return null;
    const text=gunzipSync(row.content,{maxOutputLength:50*1024*1024}).toString('utf8');
    if(hash(text)!==id)throw new Error('Archived log checksum mismatch.');
    return {...JSON.parse(row.metadata),text};
  }
  *exportRecords(){for(const r of this.db.prepare('SELECT id,metadata,content FROM raw_log_archives ORDER BY rowid').iterate())yield{id:r.id,metadata:JSON.parse(r.metadata),gzip:Buffer.from(r.content).toString('base64')};}
  importRecord(row){
    if(!row?.gzip || !row?.id)throw new Error('Invalid raw log archive record.');
    const content=Buffer.from(row.gzip,'base64'),text=gunzipSync(content,{maxOutputLength:50*1024*1024}).toString('utf8');
    if(hash(text)!==row.id)throw new Error('Raw log archive checksum mismatch.');
    this.db.prepare('INSERT OR IGNORE INTO raw_log_archives(id,metadata,content) VALUES(?,?,?)').run(row.id,JSON.stringify({...row.metadata,id:row.id,rawBytes:Buffer.byteLength(text),compressedBytes:content.length}),content);
  }
  stats(){return this.db.prepare('SELECT COUNT(*) AS count,COALESCE(SUM(LENGTH(content)),0) AS compressedBytes FROM raw_log_archives').get();}
}
