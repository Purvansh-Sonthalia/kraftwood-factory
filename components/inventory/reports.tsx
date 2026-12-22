"use client";

import Link from "next/link";
import { Capacitor } from "@capacitor/core";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { errorMessage, inv, inventoryRequest } from "@/lib/inventory/client";
import { canConvert, catalog, defaultReport, fieldLabel, isNumeric, isReportDisplayField, reportSchema, resolvePeriod, sourceLabels, sources, validateReport, type Report, type ReportFields, type ReportResult, type Source } from "@/lib/inventory/report";
import { ErrorText, Field, href, InventoryCheck, useRead, WorksheetHeading } from "./shared";
import { advanceInventoryForm, InventoryShortcuts, ShortcutKey } from "./shortcuts";

type Saved = {id:string;name:string;shared:boolean;pinned:boolean;version:number;definition:Report};
type Definition = Report & { title?:string };
const operations = ["contains","eq","neq","gte","lte","gt","lt","empty","in"] as const;
function readableReport(definition:Report):Report{
 const filters=definition.filters.filter(f=>isReportDisplayField(f.field));
 const scopedFilters=definition.filters.filter(f=>!isReportDisplayField(f.field));
 const filterGroups=definition.filterGroups.map(group=>({...group,filters:group.filters.filter(f=>isReportDisplayField(f.field))})).filter(group=>group.filters.length>0);
 const columns=definition.columns.filter(column=>isReportDisplayField(column.field));
 const drillFilters=definition.filterMode==="all"&&definition.drillFilters.length+scopedFilters.length<=6
  ?[...definition.drillFilters,...scopedFilters]:definition.drillFilters;
 return {...definition,columns:columns.length?columns:defaultReport(definition.source).columns,
  groupBy:definition.groupBy.filter(isReportDisplayField),filters,filterGroups,drillFilters,totalFilters:definition.totalFilters.filter(f=>isReportDisplayField(f.field)),
  sortBy:definition.sortBy&&isReportDisplayField(definition.sortBy)?definition.sortBy:undefined};
}
export async function saveDownload(blob: Blob,filename: string) {
  filename=filename.replace(/[\\/\u0000-\u001f]/g,"_");
  if(Capacitor.isNativePlatform()){
    const [{Filesystem,Directory},{Share}]=await Promise.all([import("@capacitor/filesystem"),import("@capacitor/share")]);
    const encoded=await new Promise<string>((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result).split(",")[1]);
      reader.onerror=()=>reject(reader.error);
      reader.readAsDataURL(blob);
    });
    const file=await Filesystem.writeFile({path:"inventory/"+crypto.randomUUID()+"/"+filename,data:encoded,directory:Directory.Cache,recursive:true});
    await Share.share({title:filename,files:[file.uri]});
    return;
  }
  const url=URL.createObjectURL(blob);
  const anchor=document.createElement("a");
  anchor.href=url;anchor.download=filename;document.body.append(anchor);anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),2000);
}

export function ReportEditor({org,savedId,activity=false}:{org:string;savedId?:string;activity?:boolean}){
  const query=useSearchParams();
  const candidate=query.get("source");
  const source=activity?"activity":sources.find(key=>key===candidate)??"stock";
  const sharedLayout=query.get("layout");
  const stockView=query.get("view");
  const saved=useRead<Saved[]>("report_views",{org});
  const fields=useRead<ReportFields>("report_fields",{org});
  const entry=saved.data?.find(r=>r.id===savedId);
  if(savedId&&!entry) return saved.data?<ErrorText>Saved report unavailable.</ErrorText>:<p>Loading reports…</p>;
  return <ReportWorkspace key={JSON.stringify([entry?.id??source,query.get("site"),query.get("item"),query.get("voucher"),query.get("entity"),sharedLayout,stockView])} org={org}
    source={source} entry={entry} entries={saved.data??[]} fields={fields.data??{}} site={query.get("site")} item={query.get("item")}
    voucher={query.get("voucher")} entity={query.get("entity")} sharedLayout={sharedLayout} stockView={stockView} refresh={saved.refresh}/>;
}
function initialReport(source:Source,entry?:Saved,site?:string|null,item?:string|null,voucher?:string|null,entity?:string|null,layout?:string|null,stockView?:string|null){
  if(layout&&layout.length<=6500){
    try {const parsed=reportSchema.safeParse(JSON.parse(layout));if(parsed.success&&parsed.data.source===source)return readableReport(parsed.data);} catch { /* Keep the standard source for malformed links. */ }
  }
  if(entry){const parsed=reportSchema.safeParse(entry.definition);if(parsed.success)return readableReport(parsed.data);}
  const definition=defaultReport(source);
  if(source==="stock"&&stockView==="no-usage"){
    definition.title="Stock with no usage in the last 30 days";
    definition.columns=["material","dimensions","location","unit","quantity","amount","recent_usage"].map(field=>({field}));
    definition.filters.push({field:"quantity",op:"gt",value:"0"},{field:"recent_usage",op:"eq",value:"0"});
  }
  if(source==="costs"){
    if(site)definition.drillFilters.push({field:"site_id",op:"eq",value:site});
    if(item)definition.drillFilters.push({field:"item_id",op:"eq",value:item});
  }
  if(voucher&&catalog[source].includes("voucher_id"))definition.drillFilters.push({field:"voucher_id",op:"eq",value:voucher});
  if(entity&&source==="activity")definition.drillFilters.push({field:"entity_id",op:"eq",value:entity});
  return definition;
}
function ReportWorkspace({org,source,entry,entries,fields,site,item,voucher,entity,sharedLayout,stockView,refresh}:{
 org:string;source:Source;entry?:Saved;entries:Saved[];fields:ReportFields;site:string|null;item:string|null;voucher:string|null;entity:string|null;sharedLayout:string|null;stockView:string|null;refresh:()=>void;
}){
 const router=useRouter();
 const [report,setReport]=useState<Definition>(()=>initialReport(source,entry,site,item,voucher,entity,sharedLayout,stockView));
 const [applied,apply]=useState<Definition>(()=>initialReport(source,entry,site,item,voucher,entity,sharedLayout,stockView));
 const [offset,setOffset]=useState(0);
 const [result,setResult]=useState<ReportResult>();
 const [busy,setBusy]=useState(false);
 const [pending,setPending]=useState(true);
 const [pdfPreview,setPdfPreview]=useState("");
 const [failure,fail]=useState("");
 const [notice,setNotice]=useState("");
 const [title,setTitle]=useState(report.title??entry?.name??sourceLabels[source]);
 const [shared,share]=useState(entry?.shared??false);
 const [pinned,pin]=useState(entry?.pinned??false);
 const [saved,save]=useState(entry);
 const [expanded,expand]=useState(stockView==="builder");
 const [activeRow,setActiveRow]=useState(0);
 const marker=useRef(0);
 const previewDialog=useRef<HTMLDialogElement>(null);
 const reportPeriod=useRef<HTMLSelectElement>(null);
 const exportFirst=useRef<HTMLButtonElement>(null);
 const configureTitle=useRef<HTMLInputElement>(null);
 const addColumn=useRef<HTMLSelectElement>(null);
 const period=resolvePeriod(applied);
 const periodLabel=period.from&&period.to?period.from+" to "+period.to:period.from?"From "+period.from:period.to?"Through "+period.to:"All dates";
 const summary=useMemo(()=>JSON.stringify(applied),[applied]);
 const inventoryFields=useMemo(()=>{
  const base=catalog[report.source];
  const readable=base.filter(isReportDisplayField);
  return base.includes("variant_id")?[...readable,"length","width","thickness","grade","finish",...Object.keys(fields)]:readable;
 },[report.source,fields]);
 const label=(key:string)=>fields[key]?.label??fieldLabel(key);
 useEffect(()=>{
  let live=true;
  const timer=setTimeout(()=>{
   const id=++marker.current;
   setPending(true);fail("");
   void inventoryRequest("/api/inventory/report",{org,report:JSON.parse(summary),offset,format:"json"})
    .then(r=>r.json()).then((data:ReportResult)=>{if(live&&id===marker.current)setResult(data);})
    .catch(e=>{if(live&&id===marker.current){setResult(undefined);fail(errorMessage(e));}})
    .finally(()=>{if(live&&id===marker.current)setPending(false);});
  },0);
  return ()=>{live=false;clearTimeout(timer);};
 },[org,summary,offset]);
 useEffect(()=>{
  if(!pdfPreview)return;
  const dialog=previewDialog.current;
  dialog?.showModal();
  return ()=>{URL.revokeObjectURL(pdfPreview);dialog?.close();};
 },[pdfPreview]);
 useEffect(()=>{if(expanded)configureTitle.current?.focus();},[expanded]);
 function switchSource(value:Source){router.push(href(org,"reports",{source:value}));}
 function run(){setOffset(0);apply({...report,title});}
 async function copyLink(){
  const path=href(org,applied.source==="activity"?"activity":"reports",{source:applied.source,layout:JSON.stringify({...applied,title})});
  if(path.length>6500){fail("Save this layout as a shared report to use a shorter link.");return;}
  try{await navigator.clipboard.writeText(new URL(path,window.location.origin).href);setNotice("Report link copied.");}
  catch(e){fail(errorMessage(e));}
 }
 async function download(format:"csv"|"xlsx"|"pdf"|"pdf-preview"){
  setBusy(true);fail("");
  try{
   const response=await inventoryRequest("/api/inventory/report",{org,report:{...applied,title},format});
   const file=await response.blob();
   if(format==="pdf-preview")setPdfPreview(URL.createObjectURL(file));
   else await saveDownload(file,"kraftwood-"+applied.source+"."+format);
  }catch(e){fail(errorMessage(e));}finally{setBusy(false);}
 }
 async function store(copy:boolean){
  setBusy(true);fail("");
  try{
   const definition=validateReport({...report,title},fields);
   const candidate=copy?undefined:saved;
   const next=await inv<Saved>("save_report",{org,target:candidate?.id??null,expected:candidate?.version??null,title,shared,pinned,definition});
   save(next);refresh();if(!candidate)router.replace(href(org,"reports/"+next.id));
  }catch(e){fail(errorMessage(e));}finally{setBusy(false);}
 }
 function reorder(index:number,direction:number){
  const list=[...report.columns];const target=index+direction;
  if(target<0||target>=list.length)return;
  [list[index],list[target]]=[list[target],list[index]];
  setReport({...report,columns:list});
 }
 function filterEditor(kind:"filters"|"totalFilters"){
  const list=report[kind];
  const choices=kind==="filters"?inventoryFields:[...report.columns.map(c=>c.field),...report.formulas.map((_,i)=>"formula:"+i)];
  return <fieldset className="inv-line"><legend>{kind==="filters"?"Source filters":"Total filters"}</legend>
   {list.map((f,i)=><div className="inv-controls" key={i}>
    <Field label="Filter column"><select value={f.field} onChange={e=>setReport({...report,[kind]:list.map((r,j)=>j===i?{...r,field:e.target.value}:r)})}>
     {choices.map(key=><option key={key} value={key}>{label(key)}</option>)}</select></Field>
    <Field label="Filter operator"><select value={f.op} onChange={e=>setReport({...report,[kind]:list.map((r,j)=>j===i?{...r,op:e.target.value as typeof f.op}:r)})}>
     {operations.map(op=><option key={op}>{op}</option>)}</select></Field>
    <Field label="Match value"><input value={f.value} onChange={e=>setReport({...report,[kind]:list.map((r,j)=>j===i?{...r,value:e.target.value}:r)})}/></Field>
    <button onClick={()=>setReport({...report,[kind]:list.filter((_,j)=>j!==i)})}>Remove</button>
   </div>)}
   <button onClick={()=>setReport({...report,[kind]:[...list,{field:choices[0],op:"contains",value:""}]})}>Add {kind==="filters"?"source filter":"total filter"}</button>
  </fieldset>;
 }
 function activityFilter(field:string,value:string){
  const filters=report.drillFilters.filter(f=>f.field!==field);
  if(value)filters.push({field,op:"contains",value});
  setReport({...report,drillFilters:filters});
 }
 function clearLinkedScope(){
  const next={...report,drillFilters:report.drillFilters.filter(f=>isReportDisplayField(f.field))};
  setReport(next);apply(next);setOffset(0);
 }
 return <div className="inv-report-editor" onKeyDown={advanceInventoryForm}>
  <InventoryShortcuts commands={[
    {keys:["F2","Alt+F2"],label:"Period",run:()=>reportPeriod.current?.focus()},
    ...(expanded?[{keys:["Alt+C"],label:"Add report column",run:()=>addColumn.current?.focus()}]:[]),
    {keys:["Alt+E","Ctrl+E"],label:"Export options",disabled:busy||pending||!result,run:()=>exportFirst.current?.focus()},
    {keys:["Ctrl+A"],label:"Apply report",disabled:pending,run},
  ]}/>
  <WorksheetHeading title={title} detail={periodLabel}>
    <button onClick={()=>expand(!expanded)} aria-expanded={expanded}>Report options</button>
    <button disabled={!result} onClick={()=>void copyLink()}>Copy report link</button>
    {(["csv","xlsx","pdf"] as const).map(format=><button ref={format==="csv"?exportFirst:undefined}
      disabled={busy||pending||!result} key={format} onClick={()=>void download(format)}>{format.toUpperCase()}</button>)}
    {!Capacitor.isNativePlatform()&&<button disabled={busy||pending||!result} onClick={()=>void download("pdf-preview")}>Preview PDF</button>}
  </WorksheetHeading>
  <section className="inv-panel inv-controls">
   <Field label="Report source"><select value={report.source} onChange={e=>switchSource(e.target.value as Source)}>
    {sources.map(s=><option value={s} key={s}>{sourceLabels[s]}</option>)}</select></Field>
   <Field label="Saved reports"><select value={entry?.id??""} onChange={e=>router.push(href(org,e.target.value?"reports/"+e.target.value:"reports"))}>
    <option value="">Standard report</option>{entries.map(s=><option key={s.id} value={s.id}>{s.name}{s.pinned?" · pinned":""}</option>)}</select></Field>
   <Field label="Period"><select ref={reportPeriod} aria-keyshortcuts="F2 Alt+F2" value={report.period} onChange={e=>setReport({...report,period:e.target.value as Report["period"]})}>
    <option value="fixed">Fixed / all dates</option><option value="month">Current month</option><option value="last30">Last 30 days</option>
   </select></Field>
   {report.period==="fixed"&&<>
    <Field label="From"><input type="date" value={report.from??""} onChange={e=>setReport({...report,from:e.target.value||undefined})}/></Field>
    <Field label="Through"><input type="date" value={report.to??""} onChange={e=>setReport({...report,to:e.target.value||undefined})}/></Field>
   </>}
   {catalog[report.source].includes("document_date")&&<Field label="Date basis"><select value={report.basis} onChange={e=>setReport({...report,basis:e.target.value as Report["basis"]})}>
    <option value="posting">Posting date</option><option value="document">Document date</option>
   </select></Field>}
   {report.source==="activity"&&["actor","action"].map(field=><Field key={field} label={label(field)}>
    <input type="search" value={report.drillFilters.find(f=>f.field===field)?.value??""} onChange={e=>activityFilter(field,e.target.value)}/>
   </Field>)}
   <button aria-keyshortcuts="Control+A" className="inv-primary" onClick={run}>Run report <ShortcutKey>Ctrl+A</ShortcutKey></button>
  </section>
  {report.drillFilters.some(f=>!isReportDisplayField(f.field))&&<p className="inv-muted">{report.source==="activity"?"Showing activity for the selected record.":"Showing records linked from another Inventory screen."} <button onClick={clearLinkedScope}>Clear linked filter</button></p>}
  {expanded&&<section className="inv-panel inv-stack">
   <div className="inv-fields">
    <Field label="Title"><input ref={configureTitle} value={title} onChange={e=>setTitle(e.target.value)}/></Field>
    <Field label="Sort column"><select value={report.sortBy??""} onChange={e=>setReport({...report,sortBy:e.target.value||undefined})}>
      <option value="">Default</option>{report.columns.map(c=><option key={c.field} value={c.field}>{label(c.field)}</option>)}</select></Field>
    <Field label="Compare columns"><select value={report.compare} onChange={e=>setReport({...report,compare:e.target.value as Report["compare"]})}>
     <option value="none">None</option>{catalog[report.source].includes("date")&&<option value="month">Months</option>}
     {catalog[report.source].includes("location")&&<option value="location">Locations</option>}</select></Field>
    <Field label="Number precision"><input type="number" min={0} max={6} placeholder="Default" value={report.decimals??""}
      onChange={e=>setReport({...report,decimals:e.target.value===""?undefined:Number(e.target.value)})}/></Field>
    <Field label="PDF layout"><select value={report.orientation??"portrait"} onChange={e=>setReport({...report,orientation:e.target.value as Report["orientation"]})}>
     <option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></Field>
   </div>
   <div className="inv-controls">
    <InventoryCheck label="Descending" checked={report.descending} onChange={e=>setReport({...report,descending:e.target.checked})}/>
    <InventoryCheck label="Match any source filter" checked={report.filterMode==="any"} onChange={e=>setReport({...report,filterMode:e.target.checked?"any":"all"})}/>
    <InventoryCheck label="Group subtotals" checked={report.subtotals} onChange={e=>setReport({...report,subtotals:e.target.checked})}/>
    <InventoryCheck label="Share with Inventory operators" checked={shared} onChange={e=>share(e.target.checked)}/>
    <InventoryCheck label="Pin to Gateway" checked={pinned} onChange={e=>pin(e.target.checked)}/>
   </div>
   {report.source==="ageing"&&<fieldset className="inv-line"><legend>Age bands</legend>
    {report.ageBands.map((band,i)=><div className="inv-controls" key={i}>
     <Field label="Band label"><input value={band.label} onChange={e=>setReport({...report,ageBands:report.ageBands.map((b,j)=>i===j?{...b,label:e.target.value}:b)})}/></Field>
     <Field label="Through how many days"><input type="number" min={0} max={36500} value={band.through}
      onChange={e=>setReport({...report,ageBands:report.ageBands.map((b,j)=>i===j?{...b,through:Number(e.target.value)}:b)})}/></Field>
     <button onClick={()=>setReport({...report,ageBands:report.ageBands.filter((_,j)=>i!==j)})}>Remove</button>
    </div>)}
    <button disabled={report.ageBands.length>=12} onClick={()=>setReport({...report,ageBands:[...report.ageBands,
     {label:"New age band",through:(report.ageBands.at(-1)?.through??0)+30}]})}>Add age band</button>
   </fieldset>}
   <fieldset className="inv-line"><legend>Columns</legend>
    {report.columns.map((c,index)=><div className="inv-controls" key={c.field}>
     <strong>{label(c.field)}</strong><Field label="Column title" configKey="column-title"><input aria-label={"Column title: "+label(c.field)} placeholder="Custom heading" value={c.title??""}
       onChange={e=>setReport({...report,columns:report.columns.map(col=>col.field===c.field?{...col,title:e.target.value}:col)})}/>
     </Field><Field label="Aggregate"><select aria-label={"Aggregate "+label(c.field)} value={c.aggregate??""} onChange={e=>{
      const aggregate=(e.target.value||undefined) as typeof c.aggregate;
      setReport({...report,columns:report.columns.map(col=>col.field===c.field?{...col,aggregate,outputUnit:aggregate==="count"?undefined:col.outputUnit}:col)});
     }}>
      <option value="">Default</option><option value="count">Count</option>
    {isNumeric(c.field,fields)&&!["rate","supplier_rate","closing_rate"].includes(c.field)&&<option value="sum">sum</option>}
      {isNumeric(c.field,fields)&&["avg","min","max"].map(op=><option key={op}>{op}</option>)}</select></Field>
     {(isNumeric(c.field,fields)||c.aggregate==="count")&&<Field label="Column decimal places"><input aria-label="Column decimal places" type="number" min={0} max={6}
      value={c.decimals??""} placeholder="Decimals" onChange={e=>setReport({...report,columns:report.columns.map((column,j)=>
       index===j?{...column,decimals:e.target.value===""?undefined:Number(e.target.value)}:column)})}/></Field>}
     {canConvert(report.source,c.field)&&c.aggregate!=="count"&&<Field label="Column output unit"><input aria-label="Column output unit" value={c.outputUnit??""}
      placeholder="Optional unit code" onChange={e=>setReport({...report,columns:report.columns.map((column,j)=>
       index===j?{...column,outputUnit:e.target.value||undefined}:column)})}/></Field>}
     <button aria-label={"Move "+label(c.field)+" up"} disabled={index===0} onClick={()=>reorder(index,-1)}>↑</button>
     <button aria-label={"Move "+label(c.field)+" down"} disabled={index===report.columns.length-1} onClick={()=>reorder(index,1)}>↓</button>
     <button disabled={report.columns.length<2} onClick={()=>setReport({...report,columns:report.columns.filter(a=>a.field!==c.field)})}>Remove</button>
    </div>)}
    <Field label="Add column"><select ref={addColumn} value="" onChange={e=>{if(e.target.value)setReport({...report,columns:[...report.columns,{field:e.target.value}]});}}>
     <option value="">Add column…</option>{inventoryFields.filter(k=>!report.columns.some(c=>c.field===k)).map(k=><option key={k} value={k}>{label(k)}</option>)}</select></Field>
   </fieldset>
   <fieldset className="inv-line"><legend>Grouping and subtotals</legend><div className="inv-controls">
    {report.groupBy.map(k=><button key={k} onClick={()=>setReport({...report,groupBy:report.groupBy.filter(g=>g!==k)})}>{label(k)} ×</button>)}
    <Field label="Add grouping"><select value="" onChange={e=>{if(e.target.value)setReport({...report,groupBy:[...report.groupBy,e.target.value]});}}>
      <option value="">Add grouping…</option>{inventoryFields.filter(k=>!report.groupBy.includes(k)).map(k=><option key={k} value={k}>{label(k)}</option>)}</select></Field>
   </div></fieldset>
   {filterEditor("filters")}{filterEditor("totalFilters")}
   <fieldset className="inv-line"><legend>Grouped source conditions</legend>
    {report.filterGroups.map((group,index)=>{
     const setGroup=(next:typeof group)=>setReport({...report,filterGroups:report.filterGroups.map((g,i)=>i===index?next:g)});
     return <div className="inv-stack" key={index}>
      <div className="inv-controls"><strong>Group {index+1}</strong>
       <Field label="Match within group"><select value={group.mode} onChange={e=>setGroup({...group,mode:e.target.value==="any"?"any":"all"})}>
        <option value="all">Match all</option><option value="any">Match any</option>
       </select></Field>
       <button onClick={()=>setReport({...report,filterGroups:report.filterGroups.filter((_,i)=>i!==index)})}>Remove group</button>
      </div>
      {group.filters.map((filter,i)=>{
       const update=(patch:Partial<typeof filter>)=>setGroup({...group,filters:group.filters.map((f,j)=>i===j?{...f,...patch}:f)});
       return <div className="inv-controls" key={i}>
        <Field label="Grouped filter column"><select value={filter.field} onChange={e=>update({field:e.target.value})}>{inventoryFields.map(k=><option value={k} key={k}>{label(k)}</option>)}</select></Field>
        <Field label="Grouped filter operator"><select value={filter.op} onChange={e=>update({op:e.target.value as typeof filter.op})}>{operations.map(k=><option key={k}>{k}</option>)}</select></Field>
        <Field label="Grouped match value"><input value={filter.value} onChange={e=>update({value:e.target.value})}/></Field>
        <button onClick={()=>setGroup({...group,filters:group.filters.filter((_,j)=>i!==j)})}>Remove</button>
       </div>;
      })}
      <button onClick={()=>setGroup({...group,filters:[...group.filters,{field:inventoryFields[0],op:"contains",value:""}]})}>Add condition</button>
     </div>;
    })}
    <button onClick={()=>setReport({...report,filterGroups:[...report.filterGroups,{mode:"all",filters:[]}]})}>Add filter group</button>
   </fieldset>
   <fieldset className="inv-line"><legend>Calculated columns</legend>
    {report.formulas.map((f,i)=>{
      const select=(side:"left"|"right")=><Field label={side+" operand"}><select value={f[side]} onChange={e=>setReport({...report,formulas:report.formulas.map((a,j)=>j===i?{...a,[side]:e.target.value}:a)})}>
       {report.columns.filter(c=>isNumeric(c.field,fields)||c.aggregate==="count").map(c=><option value={c.field} key={c.field}>{label(c.field)}</option>)}</select></Field>;
      return <div key={i} className="inv-controls"><Field label="Formula title"><input value={f.title} onChange={e=>setReport({...report,formulas:report.formulas.map((a,j)=>j===i?{...a,title:e.target.value}:a)})}/></Field>
       {select("left")}<Field label="Arithmetic operator"><select value={f.op} onChange={e=>setReport({...report,formulas:report.formulas.map((a,j)=>j===i?{...a,op:e.target.value as typeof f.op}:a)})}>
        {["+","-","*","/"].map(op=><option key={op}>{op}</option>)}</select></Field>{select("right")}
       <button onClick={()=>setReport({...report,formulas:report.formulas.filter((_,j)=>j!==i)})}>Remove</button></div>;
    })}
    <button onClick={()=>{
     const first=report.columns.find(c=>isNumeric(c.field,fields)||c.aggregate==="count")?.field;
     if(first)setReport({...report,formulas:[...report.formulas,{title:"Calculation",left:first,right:first,op:"/"}]});
    }}>Add calculation</button>
   </fieldset>
   <div className="inv-controls"><button className="inv-primary" onClick={run}>Apply layout</button><button disabled={busy} onClick={()=>void store(false)}>Save layout</button>
    {saved&&<button disabled={busy} onClick={()=>void store(true)}>Save as copy</button>}</div>
  </section>}
  <ErrorText>{failure}</ErrorText>
  {notice&&<p role="status">{notice}</p>}
  <section className="inv-panel inv-stack" aria-busy={pending}>
   {pending&&<p role="status">Running report…</p>}
   {result&&<>
    <div className="inv-heading inv-report-caption"><p>{result.count} rows</p>
      {!!result.rows.length&&<p><ShortcutKey>↑ / ↓</ShortcutKey> Select row <ShortcutKey>Enter</ShortcutKey> Open details</p>}</div>
    <div className="inv-table inv-ledger"><table><thead><tr>{result.columns.map(c=><th key={c.field} scope="col">{c.title}</th>)}<th scope="col">Details</th></tr></thead>
    <tbody onKeyDown={event=>{
     if(!(event.target instanceof HTMLTableRowElement)||event.altKey||event.metaKey||event.shiftKey)return;
     const row=event.target;
     if(event.ctrlKey&&event.key!=="Enter")return;
     if(["ArrowDown","ArrowUp","Home","End","PageUp","PageDown"].includes(event.key)){
      event.preventDefault();
      const next=event.key==="ArrowDown"?row.nextElementSibling:event.key==="ArrowUp"?row.previousElementSibling:
        ["Home","PageUp"].includes(event.key)?event.currentTarget.firstElementChild:event.currentTarget.lastElementChild;
      if(next instanceof HTMLElement)next.focus();
     }else if(event.key==="Enter"){
      const action=event.ctrlKey?row.querySelector<HTMLElement>("a"):
        row.querySelector<HTMLElement>("[data-drill]")??row.querySelector<HTMLElement>("a");
      if(action){event.preventDefault();action.click();}
     }
    }}>{result.rows.map((row,i)=><tr key={i} tabIndex={i===Math.min(activeRow,result.rows.length-1)?0:-1}
      onFocus={()=>setActiveRow(i)} className={result.details[i]?.subtotal?"inv-subtotal":undefined}>{result.columns.map(c=><td key={c.field} className={c.numeric?"inv-numeric":undefined}>{row[c.field]}</td>)}
     <td><div className="inv-controls">
       {applied.source==="activity"&&result.details[i]?.entity_id&&result.details[i]?.entity_kind==="variant"&&
        <Link href={href(org,"masters/variant/"+result.details[i].entity_id)}>Open stock item</Link>}
       {applied.source==="activity"&&result.details[i]?.entity_id&&["family","group","unit","location","supplier","reason","field","threshold","preset","series"].includes(result.details[i]?.entity_kind??"")&&
        <Link href={href(org,"masters/"+result.details[i].entity_kind+"/"+result.details[i].entity_id)}>Open master</Link>}
       {applied.source==="activity"&&result.details[i]?.entity_id&&result.details[i]?.entity_kind==="voucher"&&
        <Link href={href(org,"transactions/"+result.details[i].entity_id)}>Open voucher</Link>}
       {result.details[i]?.voucher_id&&<Link href={href(org,"transactions/"+result.details[i].voucher_id)}>Voucher</Link>}
       {result.details[i]?.variant_id&&<Link href={href(org,"masters/variant/"+result.details[i].variant_id)}>Material</Link>}
       {result.details[i]?.filters&&!result.details[i]?.subtotal&&<button data-drill onClick={()=>{
         const group=result.details[i].filters??[];
         const detail: Report={...applied,groupBy:[],compare:"none",totalFilters:[],sortBy:undefined,
          drillFilters:group,
          columns:[...applied.columns.map(c=>({...c,aggregate:undefined})),
            ...(catalog[applied.source].includes("number")&&!applied.columns.some(c=>c.field==="number")?[{field:"number"}]:[])],
         };
         setReport(detail);apply(detail);setOffset(0);
       }}>Drill down</button>}
     </div></td></tr>)}</tbody>
    {!!result.rows.length&&<tfoot><tr>{result.columns.map((c,i)=><td key={c.field} className={c.numeric?"inv-numeric":undefined}>{result.totals[c.field]??(i===0?"Total":"")}</td>)}<td/></tr></tfoot>}
    </table></div>
    {!result.rows.length&&<p>No matching records.</p>}
    {(offset>0||result.count>100)&&<div className="inv-controls">
     <button disabled={offset===0||pending} onClick={()=>setOffset(n=>n-100)}>Previous</button>
     <button disabled={offset+100>=result.count||pending} onClick={()=>setOffset(n=>n+100)}>Next</button>
    </div>}
   </>}
  </section>
  {pdfPreview&&<dialog className="inv-pdf" ref={previewDialog} onCancel={e=>{e.preventDefault();setPdfPreview("");}} aria-label="PDF preview">
   <div className="inv-heading"><h2>PDF preview</h2><button type="button" onClick={()=>setPdfPreview("")}>Close</button></div>
   <iframe title="Report PDF" src={pdfPreview} tabIndex={-1}/>
  </dialog>}
 </div>;
}
