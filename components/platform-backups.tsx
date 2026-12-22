"use client";

import { useState, type ChangeEvent } from "react";
import { getPublicEnv } from "@/lib/env";
import { getSupabaseClient } from "@/lib/supabase/client";
import { createZip, readZip } from "@/lib/platform-backup-archive";

type TableEntry = { schema:string; table:string; rows:number };
type BucketEntry = { id:string; name:string; public:boolean; file_size_limit:number|null; allowed_mime_types:string[]|null; versioning_status?:"DISABLED"|"ENABLED"|"SUSPENDED"; created_at?:string; updated_at?:string };
type StoredObject = { bucket_id:string; name:string; metadata:Record<string,unknown>|null; created_at?:string; updated_at?:string };
type StorageManifest = { buckets:BucketEntry[]; objects:StoredObject[] };
type ArchiveManifest = {
 format:"kraftwood-application-backup"; version:1; project_url:string; created_at:string;
 tables:TableEntry[]; buckets:BucketEntry[]; objects:Array<StoredObject&{entry:string}>;
};

async function rpc<T>(name:string,args:Record<string,unknown>={}):Promise<T>{
 const {data,error}=await getSupabaseClient().rpc(name,args);
 if(error)throw new Error(error.message);
 return data as T;
}
function message(error:unknown){return error instanceof Error?error.message:"The backup operation could not be completed.";}
function key(bucket:string,name:string){return `${bucket}\0${name}`;}
function parseRows(text:string):string[]{
 if(!text)return [];
 const lines=text.split("\n");
 if(lines.at(-1)==="")lines.pop();
 for(const line of lines){
  const row=JSON.parse(line) as unknown;
  if(!row||typeof row!=="object"||Array.isArray(row))throw new Error("A backup table contains an invalid row.");
 }
 return lines;
}
async function readStorageManifest():Promise<StorageManifest>{
 const buckets:BucketEntry[]=[];const objects:StoredObject[]=[];
 let offset=0;
 while(true){
  const page=await rpc<StorageManifest>("platform_backup_storage_manifest",{p_offset:offset,p_limit:500});
  if(offset===0)buckets.push(...(page.buckets??[]));
  objects.push(...(page.objects??[]));
  if((page.objects??[]).length<500)break;
  offset+=page.objects.length;
 }
 return {buckets,objects};
}

export function PlatformBackups(){
 const [busy,setBusy]=useState(false);
 const [progress,setProgress]=useState("");
 const [failure,setFailure]=useState("");
 const [notice,setNotice]=useState("");
 const [archive,setArchive]=useState<File|null>(null);
 const [archiveInfo,setArchiveInfo]=useState<ArchiveManifest|null>(null);
 const [restoreText,setRestoreText]=useState("");

 async function createBackup(){
  if(busy)return;
  setBusy(true);setFailure("");setNotice("");setProgress("Creating a consistent database snapshot…");
  let runId="";
  try{
   const client=getSupabaseClient();
   const {supabaseUrl}=getPublicEnv();
   runId=await rpc<string>("platform_backup_start");
   const tables=await rpc<TableEntry[]>("platform_backup_manifest",{p_run_id:runId});
   const snapshotTime=await rpc<string>("platform_backup_snapshot_time",{p_run_id:runId});
   const storage=await readStorageManifest();
   const snapshotMillis=Date.parse(snapshotTime);
   if(!Number.isFinite(snapshotMillis))throw new Error("The database snapshot has an invalid time.");
   const changedAfterSnapshot=[...storage.buckets,...storage.objects].some(item=>
    [item.created_at,item.updated_at].some(value=>value&&Date.parse(value)>snapshotMillis));
   if(changedAfterSnapshot)throw new Error("A bucket or file changed while the database snapshot was starting. No ZIP was saved; run the backup again.");
   const entries:Array<{name:string;data:Uint8Array|Blob}> = [];
   let finishedTables=0;
   for(const table of tables){
    const rows:string[]=[];
    for(let offset=0;offset<table.rows;offset+=250){
     const page=await rpc<string[]>("platform_backup_page",{p_run_id:runId,p_schema:table.schema,p_table:table.table,p_offset:offset,p_limit:250});
     if(!Array.isArray(page)||page.length===0)throw new Error(`Could not read ${table.schema}.${table.table} from the snapshot.`);
     rows.push(...page);
    }
    if(rows.length!==table.rows)throw new Error(`Snapshot count mismatch for ${table.schema}.${table.table}.`);
    entries.push({name:`database/${table.schema}/${table.table}.jsonl`,data:new TextEncoder().encode(rows.join("\n")+(rows.length?"\n":""))});
    finishedTables++;
    setProgress(`Snapshotting tables: ${finishedTables}/${tables.length}.`);
   }
   const objects:Array<StoredObject&{entry:string}> = [];
   for(const [index,object] of storage.objects.entries()){
    const entry=`storage/${String(index).padStart(8,"0")}.bin`;
    const {data,error}=await client.storage.from(object.bucket_id).download(object.name);
    if(error||!data)throw new Error(`Could not back up ${object.bucket_id}/${object.name}: ${error?.message??"file unavailable"}`);
    entries.push({name:entry,data});
    objects.push({...object,entry});
    setProgress(`Downloading bucket files: ${index+1}/${storage.objects.length}.`);
   }
   const afterStorage=await readStorageManifest();
   if(JSON.stringify(storage.buckets)!==JSON.stringify(afterStorage.buckets)||JSON.stringify(storage.objects)!==JSON.stringify(afterStorage.objects))
    throw new Error("Storage changed while the backup was running. No ZIP was saved; run the backup again.");
   const manifest:ArchiveManifest={format:"kraftwood-application-backup",version:1,project_url:supabaseUrl.replace(/\/$/,""),created_at:snapshotTime,tables,buckets:storage.buckets,objects};
   entries.push({name:"backup-manifest.json",data:new TextEncoder().encode(JSON.stringify(manifest,null,2))});
   setProgress("Packing the ZIP archive…");
   const zip=await createZip(entries);
   const url=URL.createObjectURL(zip);
   const anchor=document.createElement("a");
   anchor.href=url;anchor.download=`kraftwood-backup-${manifest.created_at.replaceAll(":","-")}.zip`;
   document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   setNotice(`Backup downloaded with ${tables.length} application tables and ${objects.length} files from ${storage.buckets.length} buckets.`);
  }catch(error){setFailure(message(error));}
  finally{
   if(runId)try{await rpc<void>("platform_backup_discard",{p_run_id:runId});}catch{}
   setBusy(false);setProgress("");
  }
 }

 async function chooseArchive(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0]??null;event.target.value="";
  setArchive(file);setArchiveInfo(null);setRestoreText("");setFailure("");setNotice("");
  if(!file)return;
  try{
   const entries=await readZip(file);
   const manifestBytes=entries.get("backup-manifest.json");
   if(!manifestBytes)throw new Error("This ZIP has no Kraftwood backup manifest.");
   const manifest=JSON.parse(await manifestBytes.text()) as ArchiveManifest;
   const {supabaseUrl}=getPublicEnv();
   if(manifest.format!=="kraftwood-application-backup"||manifest.version!==1)throw new Error("This backup format is not supported.");
   if(manifest.project_url!==supabaseUrl.replace(/\/$/,""))throw new Error("This backup belongs to a different Supabase project.");
   if(!Array.isArray(manifest.tables)||!Array.isArray(manifest.buckets)||!Array.isArray(manifest.objects))throw new Error("The backup manifest is incomplete.");
   for(const table of manifest.tables){
    if(!table.schema||!table.table||!Number.isSafeInteger(table.rows)||table.rows<0||!entries.has(`database/${table.schema}/${table.table}.jsonl`))
     throw new Error("The backup is missing an application table.");
    const rows=parseRows(await entries.get(`database/${table.schema}/${table.table}.jsonl`)!.text());
    if(rows.length!==table.rows)throw new Error(`The backup table ${table.schema}.${table.table} is incomplete.`);
   }
   for(const object of manifest.objects){
    if(!object.bucket_id||!object.name||!object.entry||!entries.has(object.entry))throw new Error("The backup is missing a Storage file.");
   }
   setArchiveInfo(manifest);
  }catch(error){setFailure(message(error));setArchive(null);}
 }

 async function restoreBackup(){
  if(busy||!archive||!archiveInfo||restoreText!=="RESTORE")return;
  setBusy(true);setFailure("");setNotice("");
  let runId="";
  try{
   const entries=await readZip(archive);
   const client=getSupabaseClient();
   setProgress("Checking the live Storage contents…");
   const currentStorage=await readStorageManifest();
   setProgress("Staging application table data…");
   runId=await rpc<string>("platform_backup_restore_start",{p_tables:archiveInfo.tables});
   for(const table of archiveInfo.tables){
    const bytes=entries.get(`database/${table.schema}/${table.table}.jsonl`);
    if(!bytes)throw new Error(`The backup is missing ${table.schema}.${table.table}.`);
    const rows=parseRows(await bytes.text());
    for(let offset=0;offset<rows.length;offset+=200){
     await rpc<number>("platform_backup_restore_append",{p_run_id:runId,p_schema:table.schema,p_table:table.table,p_offset:offset,p_rows:rows.slice(offset,offset+200)});
    }
   }
   for(const bucket of archiveInfo.buckets){
    const known=currentStorage.buckets.find(item=>item.id===bucket.id);
    if(bucket.versioning_status==="DISABLED"&&known?.versioning_status&&known.versioning_status!=="DISABLED")
     throw new Error(`Bucket ${bucket.id} has versioning enabled now. Storage does not support disabling versioning during restore.`);
   }
   for(const bucket of archiveInfo.buckets){
    const known=currentStorage.buckets.find(item=>item.id===bucket.id);
    if(!known){
     const {error}=await client.storage.createBucket(bucket.id,{public:bucket.public,fileSizeLimit:bucket.file_size_limit??undefined,allowedMimeTypes:bucket.allowed_mime_types??undefined,versioningStatus:bucket.versioning_status==="ENABLED"?"ENABLED":undefined});
     if(error)throw new Error(`Could not recreate bucket ${bucket.id}: ${error.message}`);
    }else{
     const {error}=await client.storage.updateBucket(bucket.id,{public:bucket.public,fileSizeLimit:bucket.file_size_limit??undefined,allowedMimeTypes:bucket.allowed_mime_types??undefined,versioningStatus:bucket.versioning_status&&bucket.versioning_status!=="DISABLED"?bucket.versioning_status:undefined});
     if(error)throw new Error(`Could not restore settings for bucket ${bucket.id}: ${error.message}`);
    }
   }
   for(const [index,object] of archiveInfo.objects.entries()){
    const bytes=entries.get(object.entry)!;
    const mime=String(object.metadata?.mimetype??"application/octet-stream");
    const cacheControl=String(object.metadata?.cacheControl??"3600");
    const {error}=await client.storage.from(object.bucket_id).upload(object.name,bytes,{upsert:true,contentType:mime,cacheControl});
    if(error)throw new Error(`Could not restore ${object.bucket_id}/${object.name}: ${error.message}`);
    setProgress(`Restoring bucket files: ${index+1}/${archiveInfo.objects.length}.`);
   }
   setProgress("Replacing application table data from the backup…");
   await rpc<void>("platform_backup_restore_finish",{p_run_id:runId});runId="";
   const savedKeys=new Set(archiveInfo.objects.map(object=>key(object.bucket_id,object.name)));
   const staleByBucket=new Map<string,string[]>();
   for(const object of currentStorage.objects){
    if(savedKeys.has(key(object.bucket_id,object.name)))continue;
    const paths=staleByBucket.get(object.bucket_id)??[];paths.push(object.name);staleByBucket.set(object.bucket_id,paths);
   }
   for(const [bucket,paths] of staleByBucket){
    for(let offset=0;offset<paths.length;offset+=100){
     const {error}=await client.storage.from(bucket).remove(paths.slice(offset,offset+100));
     if(error)throw new Error(`Database restored, but stale files could not be removed from ${bucket}: ${error.message}`);
    }
   }
   for(const bucket of currentStorage.buckets){
    if(archiveInfo.buckets.some(saved=>saved.id===bucket.id))continue;
    const {error}=await client.storage.deleteBucket(bucket.id);
    if(error)throw new Error(`Data restored, but extra bucket ${bucket.id} could not be removed: ${error.message}`);
   }
   setNotice(`Restored ${archiveInfo.tables.length} application tables and ${archiveInfo.objects.length} Storage files from ${new Date(archiveInfo.created_at).toLocaleString()}.`);
   setRestoreText("");
  }catch(error){setFailure(message(error));}
  finally{
   if(runId)try{await rpc<void>("platform_backup_discard",{p_run_id:runId});}catch{}
   setBusy(false);setProgress("");
  }
 }

 return <section className="panel platform-backups">
  <header><div><h2>Database and Storage backup</h2><small>Download or restore a complete snapshot of application tables and files.</small></div></header>
  <p>This ZIP includes every application table in the public and private app schemas, all files and bucket settings. It does not include database schemas, functions, policies, Supabase Auth credentials, or Supabase-managed internals. The backup captures the live state when you click Create backup; the date is recorded automatically. ZIP archives are limited to 4 GB. Storage versioning status is recorded, but an already enabled bucket cannot be changed back to disabled during restore.</p>
  {failure&&<p className="platform-message error" role="alert">{failure}</p>}
  {notice&&<p className="platform-message success" role="status">{notice}</p>}
  {progress&&<p role="status">{progress}</p>}
  <section className="platform-backup-card">
   <div><h3>Create a full application snapshot</h3><p>Table rows and all Storage bucket files are included in one ZIP archive.</p></div>
   <button className="primary" type="button" disabled={busy} onClick={()=>void createBackup()}>{busy?"Working…":"Download backup ZIP"}</button>
  </section>
  <section className="platform-backup-card restore">
   <div><h3>Restore from a backup ZIP</h3><p>Restore replaces current application table data, restores the archive’s bucket files and settings, and removes extra files and buckets.</p></div>
   <label>Backup ZIP<input type="file" accept=".zip,application/zip" disabled={busy} onChange={event=>void chooseArchive(event)}/></label>
   {archiveInfo&&<>
    <p>Snapshot from {new Date(archiveInfo.created_at).toLocaleString()} · {archiveInfo.tables.length} tables · {archiveInfo.objects.length} files · {archiveInfo.buckets.length} buckets.</p>
    <label>Type RESTORE to replace all current application data<input value={restoreText} onChange={event=>setRestoreText(event.target.value)} autoComplete="off" disabled={busy}/></label>
    <button className="danger" type="button" disabled={busy||restoreText!=="RESTORE"} onClick={()=>void restoreBackup()}>{busy?"Restoring…":"Restore entire application backup"}</button>
   </>}
  </section>
 </section>;
}
