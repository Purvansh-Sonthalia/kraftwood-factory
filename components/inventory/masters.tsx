"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { entryMovement, entryMovements, errorMessage, inv, type Master } from "@/lib/inventory/client";
import { confirmInventoryLeave, ErrorText, Field, InventoryCheck, InventoryConfigureScope, MasterPicker, href, useInventoryLeaveWarning, useRead, WorksheetHeading } from "./shared";
import { advanceInventoryForm, InventoryShortcuts, ShortcutKey } from "./shortcuts";
import { InventoryMenu } from "./inventory-menu";
import { StockItemCsvImport } from "./stock-item-csv-import";

const kinds = {
  variant:"Stock items",family:"Material families",group:"Material groups",unit:"Units",
  location:"Locations",supplier:"Suppliers",reason:"Movement reasons",field:"Custom fields",
  threshold:"Reorder rules",preset:"Voucher presets",series:"Number series",
} as const;
type Kind = keyof typeof kinds;

export function MasterScreen({org,kind,id}:{org:string;kind?:string;id?:string}) {
  const selected=(kind && Object.hasOwn(kinds,kind) ? kind : "variant") as Kind;
  const query=useSearchParams();
  const router=useRouter();
  const copy=query.get("copy");
  const display=query.get("mode")==="display";
  const mode=display?{mode:"display"}:undefined;
  const [search,setSearch]=useState("");
  const searchInput=useRef<HTMLInputElement>(null);
  const masterTable=useRef<HTMLDivElement>(null);
  const [activeRow,setActiveRow]=useState(0);
  const [extra,setExtra]=useState<Master[]>([]);
  const [listKey,setListKey]=useState(0);
  const [importOpen,setImportOpen]=useState(false);
  const page=useRead<Master[]>("masters_page",{org,category:selected,search},!!kind&&!id);
  const item=useRead<Master>("get_master",{org,target:id},!!id&&id!=="new");
  const template=useRead<Master>("get_master",{org,target:copy},id==="new"&&!!copy);
  const rows=[...(page.data??[]),...extra];
  const [more,setMore]=useState(true);
  const [loading,setLoading]=useState(false);
  const [failure,setFailure]=useState("");
  useEffect(()=>{
    if(kind&&!id)searchInput.current?.focus({preventScroll:true});
  },[kind,id]);
  function focusMasterRow(index:number){
    const row=masterTable.current?.querySelectorAll<HTMLTableRowElement>("tbody tr")[index];
    if(!row)return;
    setActiveRow(index);
    row.focus({preventScroll:true});
    const container=masterTable.current?.getBoundingClientRect();
    const bounds=row.getBoundingClientRect();
    if(container&&bounds.top<container.top)masterTable.current!.scrollTop-=container.top-bounds.top;
    else if(container&&bounds.bottom>container.bottom)masterTable.current!.scrollTop+=bounds.bottom-container.bottom;
  }
  function masterListKey(event:ReactKeyboardEvent<HTMLTableRowElement>){
    if(event.target!==event.currentTarget)return;
    if(event.key==="Enter"){
      event.preventDefault();
      event.currentTarget.querySelector<HTMLAnchorElement>("a[href]")?.click();
      return;
    }
    if(!["ArrowDown","ArrowUp","Home","End"].includes(event.key))return;
    const count=masterTable.current?.querySelectorAll("tbody tr").length??0;
    if(!count)return;
    event.preventDefault();
    const current=Array.from(masterTable.current?.querySelectorAll("tbody tr")??[]).indexOf(event.currentTarget);
    const next=event.key==="Home"?0:event.key==="End"?count-1:
      Math.max(0,Math.min(current+(event.key==="ArrowDown"?1:-1),count-1));
    focusMasterRow(next);
  }
  async function next(){
    const last=rows.at(-1);
    if(!last||loading)return;
    setLoading(true);setFailure("");
    try{
      const items=await inv<Master[]>("masters_page",{org,category:selected,search,after_name:last.name,after_id:last.id});
      setExtra(existing=>[...existing,...items]);setMore(items.length===100);
    }catch(e){setFailure(errorMessage(e));}finally{setLoading(false);}
  }
  if(!kind)return <>
    <WorksheetHeading title="Inventory masters"/>
    <InventoryMenu label="Inventory masters menu" autoFocus groups={[
      {label:"Stock items",entries:[
        {label:"Create",href:href(org,"masters/variant/new",{via:"directory"})},
        {label:"Display",href:href(org,"masters/variant",{mode:"display"})},
        {label:"Alter",href:href(org,"masters/variant")},
      ]},
      {label:"Other masters",entries:Object.entries(kinds).filter(([key])=>key!=="variant")
        .map(([key,label])=>({label,href:href(org,"masters/"+key)}))},
    ]}/>
  </>;
  return <>
    {!id&&<InventoryShortcuts commands={[
      {keys:["Alt+F"],label:"Find master",run:()=>searchInput.current?.focus()},
      ...(!display?[{keys:["Alt+C"],label:"Create master",run:()=>router.push(href(org,"masters/"+selected+"/new"))}]:[]),
    ]}/>}
    <WorksheetHeading title={id==="new"&&selected==="variant"?"Stock item creation":kinds[selected]+(display?" · Display":"")}>
      {selected==="variant"&&!id&&!display&&<button type="button" onClick={()=>setImportOpen(open=>!open)}>{importOpen?"Close CSV import":"Import CSV"}</button>}
      {!id&&!display&&<Link className="inv-primary" href={href(org,"masters/"+selected+"/new")}>Create <span aria-hidden="true">(Alt+C)</span></Link>}
      {!id&&display&&<Link href={href(org,"masters/"+selected)}>Alter items</Link>}
    </WorksheetHeading>
    {id ? <><div className="inv-controls"><Link href={href(org,"masters/"+selected,mode)}>Back to list</Link>
      {display&&item.data&&<Link href={href(org,"masters/"+selected+"/"+id)}>Alter</Link>}
      {item.data&&<Link href={href(org,"activity",{entity:item.data.id})}>History</Link>}</div><ErrorText>{item.error}</ErrorText>
      <ErrorText>{template.error}</ErrorText>
      {((id==="new" && (!copy||template.data)) || item.data)&&<MasterEditor key={id+":"+listKey} org={org} kind={selected} existing={item.data}
        readOnly={display&&id!=="new"} template={template.data?.kind===selected?template.data:undefined} onSaved={record=>{
          if(id==="new")router.push(href(org,"masters/"+selected));
          else{item.refresh();setListKey(k=>k+1);}
        }}/>}
    </>: <>{importOpen&&selected==="variant"&&<StockItemCsvImport org={org} onClose={()=>setImportOpen(false)} onComplete={()=>page.refresh()}/>}<section className="inv-panel inv-stack"><Field label={"Search "+kinds[selected].toLowerCase()}><input ref={searchInput} type="search" placeholder="Search name, code or specification" value={search}
      onChange={e=>{setSearch(e.target.value);setActiveRow(0);setExtra([]);setMore(true);}}
      onKeyDown={event=>{
        if(["ArrowDown","ArrowUp"].includes(event.key)){
          event.preventDefault();
          if(rows.length)focusMasterRow(event.key==="ArrowDown"?0:rows.length-1);
        }else if(event.key==="Enter"){
          event.preventDefault();
          if(rows.length)focusMasterRow(Math.min(activeRow,rows.length-1));
        }
      }}/>
      </Field>
      <ErrorText>{failure||page.error}</ErrorText><div className="inv-table" ref={masterTable}><table><thead><tr><th>Name</th><th>Code</th><th>Status</th></tr></thead>
      <tbody>{rows.map((row,index)=><tr key={row.id} tabIndex={activeRow===index?0:-1} onFocus={()=>setActiveRow(index)} onKeyDown={masterListKey}>
        <td><Link tabIndex={-1} href={href(org,"masters/"+selected+"/"+row.id,mode)}>{row.name}</Link></td><td>{row.code}</td><td>{row.active?"Active":"Inactive"}</td></tr>)}</tbody></table></div>
      {page.data?.length===0&&<p>No matching masters.</p>}
      {more&&page.data?.length===100&&<button disabled={loading} onClick={()=>void next()}>Load more</button>}
    </section></>}
  </>;
}
function flag(value:unknown){return value===true;}
const text=(value:unknown)=>value===null||value===undefined?"":String(value);

export function QuickMaster({org,kind,initialId,onClose,onPick}:{org:string;kind:Kind;initialId?:string;onClose:()=>void;onPick:(id:string)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [id,setId]=useState(initialId??"");
  const item=useRead<Master>("get_master",{org,target:id},!!id);
  useEffect(()=>{
    dialog.current?.showModal();
    (dialog.current?.querySelector<HTMLElement>("[role=combobox]")??dialog.current?.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
  },[]);
  function canClose(){return !dialog.current||confirmInventoryLeave(dialog.current);}
  function close(){if(canClose())onClose();}
  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();close();}}><div className="inv-heading">
    <h2>Create or alter stock item</h2><button type="button" onClick={close}>Close</button></div>
    <MasterPicker org={org} kind={kind} label="Existing item (optional)" value={id} change={value=>{if(canClose())setId(value);}}/>
    {(!id||item.data)&&<MasterEditor key={id} org={org} kind={kind} existing={item.data} inline onSaved={record=>{onPick(record.id);onClose();}}/>}
  </dialog>;
}
export function MasterEditor({org,kind,existing,template,onSaved,inline=false,readOnly=false}:{org:string;kind:Kind;existing?:Master;template?:Master;onSaved:(m:Master)=>void;inline?:boolean;readOnly?:boolean}) {
 const current=(existing??template)?.properties??{};
 const [parent,setParent]=useState((existing??template)?.parent_id??"");
 const [unit,setUnit]=useState(text(current.unit));
 const [location,setLocation]=useState(text(current.location));
 const [presetSource,setPresetSource]=useState(text(current.source_id));
 const [presetDestination,setPresetDestination]=useState(text(current.destination_id));
 const [presetSeries,setPresetSeries]=useState(text(current.series_id));
 const [state,setState]=useState<Master|undefined>(existing);
 const [notice,setNotice]=useState("");
 const [failure,setFailure]=useState("");
 const [busy,setBusy]=useState(false);
 const [dirty,setDirty]=useState(false);
 const [optionType,setOptionType]=useState(text(current.type)||"text");
 const form=useRef<HTMLFormElement>(null);
 const fieldDefs=useRead<Master[]>("masters_page",{org,category:"field"},kind==="variant");
 const fields=(fieldDefs.data??[]).filter(f=>f.parent_id===parent&&f.active);
 const attrs=(current.attributes??{}) as Record<string,unknown>;
 const series=useRead<Master[]>("masters_page",{org,category:"series"},kind==="preset");
 const conversions=Object.entries((current.conversions??{}) as Record<string,unknown>).map(([u,f])=>u+"="+f).join("\n");
 useInventoryLeaveWarning(dirty&&!inline);
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(readOnly||busy)return;
  setBusy(true);setNotice("");setFailure("");
  const data=new FormData(e.currentTarget);
  const read=(k:string)=>String(data.get(k)??"").trim();
  const props:Record<string,unknown>={};
  const add=(...keys:string[])=>keys.forEach(key=>{if(read(key))props[key]=read(key);});
  try{
   if(kind==="variant"){
    props.unit=unit;add("length","width","thickness","dimension_unit","grade","finish","precision","supplier_sku","barcode","aliases");
    props.attributes=Object.fromEntries(fields.flatMap(f=>{
     const value=read(f.id);if(!value)return [];
     return [[f.id,["number","measurement"].includes(text(f.properties.type)) ? Number(value) : f.properties.type==="boolean" ? value==="true" : value]];
    }));
    props.conversions=Object.fromEntries(read("conversions").split(/\r?\n/).filter(Boolean).map(line=>{
     const [name,amount]=line.split("=").map(part=>part.trim());
     if(!name||!/^\d{1,12}(\.\d{1,9})?$/.test(amount??"")||Number(amount)<=0)throw new Error("Enter conversions as name=positive decimal, one per line.");
     return [name,amount];
    }));
   }
   if(kind==="family"){props.sheet=data.has("sheet");props.interchangeable=data.has("interchangeable");}
   if(kind==="location"){props.posting=data.has("posting");props.unavailable=data.has("unavailable");}
   if(kind==="unit")add("precision");
   if(kind==="supplier")add("contact","reference");
   if(kind==="threshold"){props.location=location;add("min","target","order");}
   if(kind==="preset"){
    add("movement","reason");props.source_id=presetSource;props.destination_id=presetDestination;props.series_id=presetSeries;
    props.series=series.data?.find(x=>x.id===presetSeries)?.code??null;
    props.require_reference=data.has("require_reference");props.show_lot=data.has("show_lot");
   }
   if(kind==="field"){
    props.type=optionType;props.choices=read("choices").split("\n").map(s=>s.trim()).filter(Boolean);
    for(const name of ["required","searchable","reportable","identifying"])props[name]=data.has(name);
   }
   const saved=await inv<Master>("save_master",{org,target:state?.id??null,expected:state?.version??null,category:kind,
    label:read("label"),code:read("code")||null,parent:parent||null,enabled:data.has("active"),fields:props});
   setState(saved);setDirty(false);setNotice("Master saved.");onSaved(saved);
  }catch(e){setFailure(errorMessage(e));}finally{setBusy(false);}
 }
 const parentKind=kind==="location"?"location":kind==="family"||kind==="group"?"group":kind==="field"||kind==="variant"?"family":kind==="threshold"?"variant":null;
 return <InventoryConfigureScope scope={"masters."+kind}><form ref={form} className="inv-panel inv-form" onSubmit={save} onChange={()=>{if(!readOnly)setDirty(true);}}
  onKeyDown={event=>{
   if(inline&&!busy&&!event.defaultPrevented&&!event.nativeEvent.isComposing&&!event.repeat&&event.ctrlKey&&
     !event.altKey&&!event.metaKey&&!event.shiftKey&&event.key.toLowerCase()==="a"&&
     !event.currentTarget.querySelector('[role="combobox"][aria-expanded="true"]')){
    event.preventDefault();form.current?.requestSubmit();
   }else advanceInventoryForm(event);
  }}
  data-inventory-dirty={dirty||undefined} data-inventory-warning="Leave without saving the Inventory master?">
  {!inline&&!readOnly&&<InventoryShortcuts commands={[
    {keys:["Ctrl+A"],label:"Accept master",disabled:busy,run:()=>form.current?.requestSubmit()},
  ]} hint="Use Enter or Tab to advance and Shift+Tab to go back."/>}
  <h2>{readOnly?"Display":state?"Alter":"Create"} · {kinds[kind]}</h2>
  <fieldset disabled={readOnly} className="inv-master-fields">
  <div className="inv-sheet-columns">
   <section className="inv-sheet-section" aria-label="Identification">
   <h3>Identification</h3>
   <Field label="Name"><input name="label" required maxLength={160} defaultValue={state?.name}/></Field>
   <Field label={kind==="series"?"Series code (uppercase)":"Code"}><input name="code" required={kind==="series"} defaultValue={state?.code??""}/></Field>
   {kind==="variant"&&<Field label="Alias"><input name="aliases" defaultValue={text(current.aliases)}/></Field>}
   {parentKind&&<MasterPicker org={org} kind={parentKind} label={kind==="group"||kind==="location"?"Parent (optional)":parentKind} value={parent} change={setParent} exclude={state?.id} required={["variant","field","threshold"].includes(kind)}/>}
   {kind==="variant"&&<MasterPicker org={org} kind="unit" label="Base unit" value={unit} change={setUnit} required/>}
   </section>
   {(kind!=="group"&&kind!=="family"&&kind!=="location"&&kind!=="series"&&kind!=="reason")&&<section className="inv-sheet-section" aria-label="Master details">
   <h3>{kind==="variant"?"Stock specifications":"Details"}</h3>
   {kind==="variant"&&<>
    {["length","width","thickness"].map(key=><Field key={key} label={key}><input name={key} type="number" min="0.000001" step="any" defaultValue={text(current[key])}/></Field>)}
    <Field label="Measurement unit"><select name="dimension_unit" defaultValue={text(current.dimension_unit)||"mm"}>{["mm","cm","m","in"].map(v=><option key={v}>{v}</option>)}</select></Field>
    {["grade","finish","supplier_sku","barcode"].map(key=><Field key={key} label={key.replaceAll("_"," ")}><input name={key} defaultValue={text(current[key])}/></Field>)}
    <Field label="Quantity decimal places"><input name="precision" type="number" min={0} max={6} defaultValue={text(current.precision)||"0"}/></Field>
    <Field label="Alternate units (e.g. carton=24)"><textarea name="conversions" defaultValue={conversions}/></Field>
    {fields.map(f=><Field key={f.id} label={f.name}>{f.properties.type==="choice" || f.properties.type==="boolean" ?
      <select name={f.id} required={flag(f.properties.required)} defaultValue={text(attrs[f.id])}>
        <option value="">Choose</option>
        {(f.properties.type==="boolean"?["true","false"]:(f.properties.choices as string[]??[])).map(v=><option key={v}>{v}</option>)}
      </select>:<input name={f.id} required={flag(f.properties.required)} defaultValue={text(attrs[f.id])}
        type={["number","measurement"].includes(text(f.properties.type))?"number":f.properties.type==="date"?"date":"text"} step="any"/>}</Field>)}
   </>}
   {kind==="unit"&&<Field label="Decimal places"><input name="precision" type="number" min={0} max={6} defaultValue={text(current.precision)||"0"}/></Field>}
   {kind==="supplier"&&<><Field label="Contact"><input name="contact" defaultValue={text(current.contact)}/></Field><Field label="Reference"><input name="reference" defaultValue={text(current.reference)}/></Field></>}
   {kind==="threshold"&&<>
    <MasterPicker org={org} kind="location" label="Location (blank for all)" value={location} change={setLocation}/>
    {["min","target","order"].map(key=><Field key={key} label={key==="order"?"Minimum order":key}><input name={key} type="number" required={key!=="order"} min={0} step="any" defaultValue={text(current[key])}/></Field>)}
   </>}
   {kind==="preset"&&<>
    <Field label="Movement"><select name="movement" defaultValue={entryMovement(text(current.movement))}>{entryMovements.map(([k,n])=><option key={k} value={k}>{n}</option>)}</select></Field>
    <Field label="Default reason"><input name="reason" defaultValue={text(current.reason)}/></Field>
    <MasterPicker org={org} kind="location" label="Default source" value={presetSource} change={setPresetSource}/>
    <MasterPicker org={org} kind="location" label="Default destination" value={presetDestination} change={setPresetDestination}/>
    <MasterPicker org={org} kind="series" label="Numbering series" value={presetSeries} change={setPresetSeries}/>
   </>}
   {kind==="field"&&<>
    <Field label="Field type"><select value={optionType} onChange={e=>setOptionType(e.target.value)}>{["text","choice","number","measurement","date","boolean"].map(v=><option key={v}>{v}</option>)}</select></Field>
    {optionType==="choice"&&<Field label="Choices, one per line"><textarea name="choices" required defaultValue={((current.choices??[]) as string[]).join("\n")}/></Field>}
   </>}
   </section>}
  </div>
  <div className="inv-controls">
  <InventoryCheck label="Active" name="active" defaultChecked={state?.active??true}/>
   {kind==="family"&&<><InventoryCheck label="Require sheet dimensions" name="sheet" defaultChecked={flag(current.sheet)}/>
    <InventoryCheck label="Length and width interchangeable" name="interchangeable" defaultChecked={flag(current.interchangeable)}/></>}
   {kind==="location"&&<><InventoryCheck label="Posting location" name="posting" defaultChecked={existing?flag(current.posting):true}/>
    <InventoryCheck label="Unavailable for issues" name="unavailable" defaultChecked={flag(current.unavailable)}/></>}
   {kind==="preset"&&["require_reference","show_lot"].map(k=><InventoryCheck key={k} label={k.replaceAll("_"," ")} name={k} defaultChecked={flag(current[k])}/>)}
   {kind==="field"&&["required","searchable","reportable","identifying"].map(k=><InventoryCheck key={k} label={k} name={k} defaultChecked={current[k]===undefined?k==="reportable":flag(current[k])}/>)}
  </div>
  </fieldset>
  <ErrorText>{failure}</ErrorText>{notice&&<p role="status">{notice}</p>}
  {!readOnly&&<div className="inv-controls"><button type="submit" aria-keyshortcuts="Control+A" className="inv-primary" disabled={busy}>{busy?"Saving…":"Accept master"}<ShortcutKey>Ctrl+A</ShortcutKey></button>
   {existing&&kind==="variant"&&<Link href={href(org,"masters/variant/new",{copy:existing.id})}>Create similar</Link>}</div>}
 </form></InventoryConfigureScope>;
}
