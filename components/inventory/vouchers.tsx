"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { entryMovement, entryMovements, errorMessage, inv, inventoryRequest, movementNames, type Master, type Target, type Voucher } from "@/lib/inventory/client";
import { QuickMaster } from "./masters";
import { ErrorText, Field, InventoryCheck, InventorySelectField, MasterPicker, href, today, useInventoryLeaveWarning, useRead, WorksheetHeading } from "./shared";
import { advanceInventoryForm, InventoryShortcuts, inventoryTableRowFocus, inventoryTableRowKey, ShortcutKey } from "./shortcuts";

type Line = {
  key:string; variant_id:string; source_id:string; destination_id:string; quantity:string; unit:string;
  amount:string; rate:string; received_on:string; lot_label:string; item_id:string; site_id:string; reason:string;
  linked_voucher_id:string; linked_line_no:string; count_version?:number; freight_share:string;
};
type Draft = { kind:string; document_date:string; supplier_id:string; reference:string; reason:string; notes:string; series:string;
  freight:string; allocation:string; confirm_duplicate:boolean; require_reference:boolean; show_lot:boolean; preset_id:string; lines:Line[] };
type Evidence={id:string;filename:string;removed_at?:string};
const s=(v:unknown)=>String(v??"");
function line(values:Record<string,unknown>={}):Line{
 return {key:crypto.randomUUID(),variant_id:s(values.variant_id),source_id:s(values.source_id),destination_id:s(values.destination_id),
  quantity:s(values.quantity),unit:s(values.unit??values.entered_unit),amount:s(values.amount),rate:s(values.rate),received_on:s(values.received_on),
  lot_label:s(values.lot_label),item_id:s(values.item_id),site_id:s(values.site_id),reason:s(values.reason),
  linked_voucher_id:s(values.linked_voucher_id),linked_line_no:s(values.linked_line_no),freight_share:s(values.freight_share),
  count_version:typeof values.count_version==="number"?values.count_version:undefined};
}
function formState(voucher?:Voucher,requested?:string):Draft{
 const details=voucher?.details??{};
 return {kind:entryMovement(voucher?.kind??requested),
  document_date:voucher?.document_date??today(),supplier_id:voucher?.supplier_id??"",reference:voucher?.reference??"",reason:voucher?.reason??"",
  notes:voucher?.notes??"",series:voucher?.series??"",freight:s(details.freight),allocation:s(details.allocation)||"value",
  confirm_duplicate:details.confirm_duplicate===true,require_reference:details.require_reference===true,show_lot:details.show_lot===true,preset_id:s(details.preset_id),
  lines:voucher?.lines?.length?voucher.lines.map(line):[line()]};
}
export function VoucherList({org}:{org:string}){
 const router=useRouter();
 const [state,setState]=useState("");
 const [extra,setExtra]=useState<Voucher[]>([]);
 const [finished,setFinished]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,fail]=useState("");
 const vouchers=useRead<Voucher[]>("vouchers_page",{org,state_filter:state});
 const rows=[...(vouchers.data??[]),...extra];
 async function more(){
  const last=rows.at(-1);if(!last||busy)return;
  setBusy(true);fail("");
  try{
   const result=await inv<Voucher[]>("vouchers_page",{org,state_filter:state,before_created:last.sort_time,before_id:last.id});
   setExtra(prior=>[...prior,...result]);setFinished(result.length<50);
  }catch(e){fail(errorMessage(e));}finally{setBusy(false);}
 }
 return <>
  <InventoryShortcuts commands={[{keys:["Alt+N"],label:"New voucher",run:()=>router.push(href(org,"transactions/new"))}]}/>
  <WorksheetHeading title="Voucher register"><Link className="inv-primary" href={href(org,"transactions/new")}>New voucher <span aria-hidden="true">(Alt+N)</span></Link></WorksheetHeading>
  <section className="inv-panel inv-stack"><InventorySelectField label="Voucher state" value={state} onChange={e=>{setState(e.target.value);setExtra([]);setFinished(false);}}>
   <option value="">Any state</option><option value="draft">Draft</option><option value="posted">Posted</option><option value="cancelled">Cancelled</option>
  </InventorySelectField><ErrorText>{error||vouchers.error}</ErrorText><div className="inv-table"><table><thead><tr><th>Voucher</th><th>Movement</th><th>Date</th><th>Reference</th><th>State</th></tr></thead>
   <tbody>{rows.map((v,index)=><tr key={v.id} data-inventory-keyboard-row tabIndex={index===0?0:-1} onFocus={inventoryTableRowFocus} onKeyDown={inventoryTableRowKey}>
    <td><Link tabIndex={-1} href={href(org,"transactions/"+v.id)}>{v.number??"Draft"}</Link></td><td>{movementNames[v.kind]}</td><td>{v.posting_day??v.document_date}</td><td>{v.reference}</td><td>{v.state}</td></tr>)}</tbody>
  </table></div>{vouchers.data?.length===0&&<p>No vouchers found.</p>}
  {!finished&&vouchers.data?.length===50&&<button disabled={busy} onClick={()=>void more()}>Load more</button>}</section>
 </>;
}

export function VoucherScreen({org,id}:{org:string;id:string}){
 const query=useSearchParams();
 const copied=query.get("copy")??"";
 const current=useRead<Voucher>("voucher",{org,target:id==="new"?copied:id},id!=="new"||!!copied);
 const voucher=current.data;
 if(current.error)return <ErrorText>{current.error}</ErrorText>;
 if((id!=="new"||copied)&&!voucher)return <p>Loading voucher…</p>;
 const draft=id==="new"&&voucher?{...voucher,id:"",reference:"",document_date:today(),state:"draft",details:{...voucher.details,confirm_duplicate:false}}:voucher;
 return id!=="new"&&voucher?.state!=="draft"
  ? <PostedVoucher org={org} voucher={voucher!}/>
  : <VoucherEditor key={(draft?.id||"new")+":"+s(draft?.version)} org={org} initial={draft} requested={query.get("kind")??undefined} onPosted={current.refresh}/>;
}

function VoucherEditor({org,initial,requested,onPosted}:{org:string;initial?:Voucher;requested?:string;onPosted:()=>void}){
 const router=useRouter();
 const [draft,setDraft]=useState(()=>formState(initial,requested));
 const [stored,setStored]=useState<Voucher|undefined>(initial?.id?initial:undefined);
 const [dirty,setDirty]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,fail]=useState("");
 const [notice,setNotice]=useState("");
 const [preview,setPreview]=useState<Record<string,unknown>>();
 const [previewRequest,setPreviewRequest]=useState<string>();
 const [quick,setQuick]=useState<{key:string;existing?:string}>();
 const form=useRef<HTMLFormElement>(null);
 const documentDate=useRef<HTMLInputElement>(null);
 const reviewHeading=useRef<HTMLHeadingElement>(null);
 const lastLine=useRef<string>(null);
 const focusLine=useRef<string|undefined>(undefined);
 const presets=useRead<Master[]>("masters_page",{org,category:"preset"});
 const reasons=useRead<Master[]>("masters_page",{org,category:"reason"});
 const numbering=useRead<Master[]>("masters_page",{org,category:"series"});
 const target=(v:Voucher)=>href(org,"transactions/"+v.id);
 useEffect(()=>{
  if(initial?.id)return;
  form.current?.querySelector<HTMLElement>("select:not([hidden]),[role=combobox],input:not([type=hidden])")?.focus({preventScroll:true});
 },[initial?.id]);
 useEffect(()=>{if(preview)reviewHeading.current?.focus();},[preview]);
 useLayoutEffect(()=>{
  if(!focusLine.current)return;
  const key=focusLine.current;
  const section=Array.from(form.current?.querySelectorAll<HTMLElement>("[data-voucher-line]")??[])
   .find(row=>row.dataset.voucherLine===key);
  const control=section?.querySelector<HTMLElement>("[role=combobox],input:not([type=hidden]),select,button");
  if(control){control.focus();focusLine.current=undefined;}
 },[draft.lines]);
 function change(patch:Partial<Draft>){
   setDraft(previous=>({...previous,...patch}));setDirty(true);setPreview(undefined);setPreviewRequest(undefined);setNotice("");
 }
 function update(key:string,patch:Partial<Line>){change({lines:draft.lines.map(row=>row.key===key?{...row,...patch}:row)});}
 const activeLine=()=>draft.lines.find(row=>row.key===lastLine.current)??draft.lines[0];
 function addLine(){
  const next=line({source_id:draft.lines.at(-1)?.source_id,destination_id:draft.lines.at(-1)?.destination_id});
  focusLine.current=next.key;
  change({lines:[...draft.lines,next]});
 }
 useInventoryLeaveWarning(dirty);
 function payload(){
   if(draft.require_reference&&!draft.reference.trim())throw new Error("This preset requires a document reference.");
   return {...draft,lines:draft.lines.map(row=>Object.fromEntries(Object.entries(row).filter(([name])=>name!=="key")))};
 }
 async function save(force=false){
   if(!force&&!dirty&&stored)return stored;
   const result=await inv<Voucher>("save_draft",{org,target:stored?.id??null,expected:stored?.version??null,body:payload()});
   setStored(result);setDirty(false);return result;
 }
 async function action(operation:"save"|"preview"|"post"|"cancel"){
   if(busy)return;
   setBusy(true);fail("");setNotice("");
   try{
    if(operation==="cancel"){
     if(stored&&confirm("Cancel this unposted draft?")){
      await inv("cancel",{org,target:stored.id,expected:stored.version});router.replace(href(org,"transactions"));
     }
     return;
    }
    if(operation==="post"){
      if(!stored||!preview||!previewRequest||dirty)throw new Error("Preview and review the current voucher first.");
      const result=await inv<Voucher>("post",{org,target:stored.id,expected:stored.version,request_id:previewRequest,reviewed_preview:preview.review_token});
      setPreview(undefined);setPreviewRequest(undefined);
      if(initial?.id===result.id)onPosted();else router.replace(target(result));
      return;
    }
    const v=await save(operation==="save"&&!stored);
    if(operation==="save"){setNotice("Draft saved.");if(!initial?.id)router.replace(target(v));}
    else{
      const result=await inv<Record<string,unknown>>("preview",{org,target:v.id,expected:v.version});
      setPreview(result);setPreviewRequest(crypto.randomUUID());
    }
   }catch(e){fail(errorMessage(e));}finally{setBusy(false);}
 }
 function applyPreset(id:string){
  const p=presets.data?.find(x=>x.id===id)?.properties;
  if(!p)return;
  change({kind:entryMovement(s(p.movement)||draft.kind),reason:s(p.reason),series:s(p.series),require_reference:p.require_reference===true,show_lot:p.show_lot===true,preset_id:id,
   lines:draft.lines.map(row=>({...row,source_id:s(p.source_id)||row.source_id,destination_id:s(p.destination_id)||row.destination_id}))});
 }
 return <>
  <InventoryShortcuts commands={[
    {keys:["F2"],label:"Document date",run:()=>documentDate.current?.focus()},
    {keys:["Alt+C"],label:"Create stock item",disabled:busy,run:()=>setQuick({key:activeLine().key})},
    {keys:["Ctrl+Enter"],label:"Alter selected stock item",disabled:busy||!draft.lines.some(line=>line.variant_id),run:()=>{
      const row=activeLine();if(row.variant_id)setQuick({key:row.key,existing:row.variant_id});
    }},
    {keys:["Alt+S"],label:"Stock Query",disabled:!draft.lines.some(line=>line.variant_id),run:()=>{
      const row=activeLine();
      Array.from(form.current?.querySelectorAll<HTMLElement>("[data-voucher-line]")??[])
        .find(section=>section.dataset.voucherLine===row.key)?.querySelector<HTMLButtonElement>("[data-stock-query]")?.click();
    }},
    {keys:["Ctrl+D"],label:"Remove current line",disabled:busy||draft.lines.length<2,run:()=>change({lines:draft.lines.filter(row=>row.key!==activeLine().key)})},
    {keys:["Alt+N"],label:"Add voucher line",disabled:busy||draft.lines.length>=100,run:addLine},
    {keys:["Ctrl+S"],label:"Save draft",disabled:busy,run:()=>void action("save")},
    {keys:["Alt+X"],label:"Cancel draft",disabled:busy||!stored,run:()=>void action("cancel")},
    {keys:["Ctrl+A"],label:"Review posting",disabled:busy,run:()=>form.current?.requestSubmit()},
  ]} hint="Enter moves forward; Backspace on an empty field moves back. Use Shift+Enter for a new line in notes. Use Ctrl+A to review, then Enter on Confirm and post."/>
  <WorksheetHeading title={stored?"Voucher draft":"New voucher"} detail={draft.kind==="transfer"?"Stock journal":movementNames[draft.kind]}>
    <Link href={href(org,"transactions")}>Voucher register</Link>
  </WorksheetHeading>
  <form ref={form} className="inv-form" data-inventory-dirty={dirty||undefined} onSubmit={e=>{e.preventDefault();void action("preview");}}
   onFocusCapture={e=>{
    const row=(e.target as HTMLElement).closest<HTMLElement>("[data-voucher-line]");
    if(row?.dataset.voucherLine)lastLine.current=row.dataset.voucherLine;
   }}
   onKeyDown={advanceInventoryForm}>
   <div className="inv-panel inv-sheet-columns">
    <section className="inv-sheet-section" aria-label="Voucher details">
    <h3>Voucher details</h3>
    <Field label="Movement"><select value={draft.kind} onChange={e=>change({kind:e.target.value,lines:[line()],preset_id:"",series:"",require_reference:false})}>
      {entryMovements.map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></Field>
    <Field label="Preset"><select value={draft.preset_id} onChange={e=>e.target.value?applyPreset(e.target.value):change({preset_id:"",require_reference:false,series:""})}>
      <option value="">Choose a preset</option>{presets.data?.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select></Field>
    <Field label="Document date"><input ref={documentDate} aria-keyshortcuts="F2" type="date" value={draft.document_date} onChange={e=>change({document_date:e.target.value})}/></Field>
    {["receipt","supplier_return"].includes(draft.kind)&&<MasterPicker org={org} kind="supplier" label="Supplier (optional)" value={draft.supplier_id} change={supplier_id=>change({supplier_id})}/>}
    <Field label="Document reference"><input value={draft.reference} required={draft.require_reference} onChange={e=>change({reference:e.target.value})}/></Field>
    </section>
    <section className="inv-sheet-section" aria-label="References and costs">
    <h3>{draft.kind==="receipt"?"References and costs":"References"}</h3>
    <Field label="Voucher number series"><select value={draft.series} onChange={e=>change({series:e.target.value})}>
      <option value="">Default for this movement</option>
      {numbering.data?.filter(p=>p.active&&p.code).map(p=><option key={p.id} value={p.code!}>{p.name} · {p.code}</option>)}
    </select></Field>
    <Field label="Reason or purpose"><input list="inventory-reasons" value={draft.reason} onChange={e=>change({reason:e.target.value})}/></Field>
    <datalist id="inventory-reasons">{reasons.data?.filter(row=>row.active).map(row=><option key={row.id} value={row.name}/>)}</datalist>
    <Field label="Notes"><textarea value={draft.notes} onChange={e=>change({notes:e.target.value})}/></Field>
    {draft.kind==="receipt"&&<>
      <Field label="Additional purchase cost (INR)"><input type="number" min="0" step="any" value={draft.freight} onChange={e=>change({freight:e.target.value})}/></Field>
      <Field label="Cost allocation"><select value={draft.allocation} onChange={e=>change({allocation:e.target.value})}><option value="value">By material value</option><option value="quantity">By quantity (same unit)</option><option value="manual">Manual shares</option></select></Field>
      <InventoryCheck label="Allow an additional receipt for this supplier reference" checked={draft.confirm_duplicate} onChange={e=>change({confirm_duplicate:e.target.checked})}/>
    </>}
    </section>
   </div>
   {draft.lines.map((row,index)=><VoucherLine key={row.key} org={org} index={index} row={row} kind={draft.kind} manual={draft.allocation==="manual"&&Number(draft.freight)>0}
      showLot={draft.show_lot} patch={patch=>update(row.key,patch)} create={()=>setQuick({key:row.key})} remove={draft.lines.length>1?()=>{
        const neighbor=draft.lines[index+1]??draft.lines[index-1];
        focusLine.current=neighbor?.key;
        change({lines:draft.lines.filter(x=>x.key!==row.key)});
      }:undefined}/>)}
   <div className="inv-controls">
    <button type="button" aria-keyshortcuts="Alt+N" disabled={busy||draft.lines.length>=100} onClick={addLine}>Add line <ShortcutKey>Alt+N</ShortcutKey></button>
    <button type="button" aria-keyshortcuts="Control+S" disabled={busy} onClick={()=>void action("save")}>Save draft <ShortcutKey>Ctrl+S</ShortcutKey></button>
    {stored&&<button type="button" aria-keyshortcuts="Alt+X" disabled={busy} onClick={()=>void action("cancel")}>Cancel draft <ShortcutKey>Alt+X</ShortcutKey></button>}
    <button type="submit" aria-keyshortcuts="Control+A" className="inv-primary" disabled={busy}>Preview posting <ShortcutKey>Ctrl+A</ShortcutKey></button>
   </div>
   <ErrorText>{error}</ErrorText>{notice&&<p role="status">{notice}</p>}
  </form>
  {quick&&<QuickMaster org={org} kind="variant" initialId={quick.existing} onClose={()=>setQuick(undefined)} onPick={id=>update(quick.key,{variant_id:id,unit:"",count_version:undefined})}/>}
  {stored&&<EvidenceView org={org} id={stored.id}/>}
  {preview&&<section className="inv-panel inv-stack" aria-label="Posting preview">
    <h2 ref={reviewHeading} tabIndex={-1}>Review posting</h2><p>Factory material cost: INR {s(preview.value)}</p>
    {(preview.warnings as string[]|undefined)?.map(w=><p key={w}>{w}</p>)}
    <MovementTable movements={(preview.movements as Voucher["movements"])??[]}/>
    <button className="inv-primary" disabled={busy} onClick={()=>void action("post")}>Confirm and post</button>
  </section>}
 </>;
}
function VoucherLine({org,index,row,kind,manual,showLot,patch,create,remove}:{org:string;index:number;row:Line;kind:string;manual:boolean;showLot:boolean;
 patch:(patch:Partial<Line>)=>void;create:()=>void;remove?:()=>void;}){
 const usesLink=["job_return","supplier_return"].includes(kind)||(kind==="waste"&&!!row.linked_voucher_id);
 const incoming=["receipt","transfer","job_return"].includes(kind);
 const outgoing=["issue","transfer","supplier_return","count"].includes(kind)||(kind==="waste"&&!usesLink);
 const rates=["receipt","count"].includes(kind);
 const [find,setFind]=useState("");
 const [referenceSearch,setReferenceSearch]=useState("");
 const [wasteLinked,setWasteLinked]=useState(kind==="waste"&&!!row.linked_voucher_id);
 const [stockQuery,setStockQuery]=useState(false);
 const item=useRead<Master>("get_master",{org,target:row.variant_id},!!row.variant_id);
 const units=useRead<Master>("get_master",{org,target:item.data?.properties.unit},!!item.data?.properties.unit);
 const linked=useRead<Voucher>("voucher",{org,target:row.linked_voucher_id},!!row.linked_voucher_id);
 const expectedKind=kind==="supplier_return"?"receipt":"issue";
 const recent=useRead<Voucher[]>("vouchers_page",{org,state_filter:"posted",movement_filter:expectedKind,search:referenceSearch},usesLink||wasteLinked);
 const targets=useRead<Target[]>("targets",{org,search:find},kind==="issue"||(kind==="waste"&&!wasteLinked));
 const balance=useRead<{quantity:string;value:string;version:number}>("balance",{org,variant:row.variant_id,location:row.source_id},
   !!row.variant_id&&!!row.source_id&&outgoing);
 const layers=useRead<{id:string;label?:string;received_on?:string;number:string;quantity:string}[]>("count_layers",
   {org,variant:row.variant_id,location:row.source_id},kind==="count"&&!!row.variant_id&&!!row.source_id);
 const sourceChoices=recent.data??[];
 const variantPicker=<MasterPicker org={org} kind="variant" label="Stock variant" value={row.variant_id}
  change={variant_id=>patch({variant_id,unit:"",count_version:undefined,lot_label:""})} required inline={create}/>;
 const sourcePicker=<MasterPicker org={org} kind="location" label="Source location" value={row.source_id}
  change={source_id=>patch({source_id,count_version:undefined,...(kind==="count"?{lot_label:""}:{})})} required accept={x=>x.properties.posting===true}/>;
 const destinationPicker=<MasterPicker org={org} kind="location" label="Destination location" value={row.destination_id}
  change={destination_id=>patch({destination_id})} required accept={x=>x.properties.posting===true}/>;
 return <fieldset className="inv-line" data-voucher-line={row.key}>
  <legend>Line {index+1}</legend>
  <div className="inv-fields">
   {kind==="waste"&&<InventoryCheck label="Already issued to this job" checked={wasteLinked} onChange={e=>{setWasteLinked(e.target.checked);if(!e.target.checked)patch({linked_voucher_id:"",linked_line_no:""});}}/>}
   {(usesLink||wasteLinked)&&<>
    <Field label="Find a posted voucher"><input type="search" value={referenceSearch} onChange={e=>setReferenceSearch(e.target.value)} placeholder="Voucher number or reference"/></Field>
    <InventorySelectField label="Posted voucher" value={row.linked_voucher_id} onChange={e=>patch({linked_voucher_id:e.target.value,linked_line_no:""})}>
     <option value="">Choose a voucher</option>{linked.data&&!sourceChoices.some(v=>v.id===linked.data?.id)&&<option value={linked.data.id}>{linked.data.number}</option>}
     {sourceChoices.map(v=><option key={v.id} value={v.id}>{v.number} · {v.reference||v.posting_day}</option>)}
    </InventorySelectField>
    <InventorySelectField label="Original line" value={row.linked_line_no} onChange={e=>{
     const selected=linked.data?.lines?.find(l=>s(l.line_no)===e.target.value);
     patch({linked_line_no:e.target.value,variant_id:s(selected?.variant_id),unit:""});
    }}><option value="">Choose a line</option>{linked.data?.lines?.map(l=><option key={s(l.line_no)} value={s(l.line_no)}>Line {s(l.line_no)} · {s(l.base_quantity)} {s(l.entered_unit)}</option>)}</InventorySelectField>
   </>}
   {kind==="transfer"?<>
    <div className="inv-journal">
     <section aria-label="Stock journal source"><h3>Source</h3>{variantPicker}{sourcePicker}
      {balance.data&&<p>{balance.data.quantity} {units.data?.code||units.data?.name} on hand</p>}</section>
     <section aria-label="Stock journal destination"><h3>Destination</h3>{destinationPicker}
      <dl className="inv-journal-incoming"><dt>Stock variant received</dt><dd>{item.data?.name??"Choose a source variant"}</dd>
       <dt>Quantity received</dt><dd>{row.quantity||"—"} {row.unit||units.data?.code||units.data?.name}</dd></dl></section>
    </div>
   </>:<>
    {variantPicker}
    {outgoing&&!(kind==="waste"&&wasteLinked)&&sourcePicker}
    {incoming&&destinationPicker}
   </>}
   <Field label={kind==="count"?"Counted quantity":"Quantity"}><input type="number" step="any" min={kind==="count"?0:0.000001} required value={row.quantity} onChange={e=>patch({quantity:e.target.value})}/></Field>
   {kind==="count"&&<InventorySelectField label="Apply shortage to a stock layer" value={row.lot_label} onChange={e=>patch({lot_label:e.target.value})}>
    <option value="">Oldest available layers (FIFO)</option>
    {layers.data?.map(lot=><option key={lot.id} value={lot.id}>{lot.number}{lot.label?" · "+lot.label:""} · {lot.quantity} on hand</option>)}
   </InventorySelectField>}
   {kind!=="count"&&<Field label="Unit"><select value={row.unit} onChange={e=>patch({unit:e.target.value})}>
    <option value="">{units.data?.code||units.data?.name||"Base unit"}</option>
    {Object.keys((item.data?.properties.conversions??{}) as object).map(unit=><option key={unit}>{unit}</option>)}
   </select></Field>}
   {rates&&<><Field label={kind==="count"?"Approved unit rate for positive adjustment (INR)":"Unit rate (INR)"}>
    <input type="number" min="0" step="any" value={row.rate} onChange={e=>patch({rate:e.target.value,amount:""})}/>
   </Field>{kind!=="count"&&<Field label="Or total material cost (INR)"><input type="number" min="0" step="any" value={row.amount} onChange={e=>patch({amount:e.target.value,rate:""})}/></Field>}</>}
   {manual&&<Field label="Additional cost allocated to this line"><input type="number" min="0" step="any" value={row.freight_share} onChange={e=>patch({freight_share:e.target.value})}/></Field>}
   {(showLot||kind==="receipt")&&<>
    <Field label="Lot reference"><input value={row.lot_label} onChange={e=>patch({lot_label:e.target.value})}/></Field>
    <Field label="Original receipt date (if known)"><input type="date" max={today()} value={row.received_on} onChange={e=>patch({received_on:e.target.value})}/></Field>
   </>}
   {(kind==="issue"||(kind==="waste"&&!wasteLinked))&&<div className="inv-picker">
     <Field label="Find Factory target"><input type="search" placeholder="Find Factory item or site" value={find} onChange={e=>setFind(e.target.value)}/></Field>
     <InventorySelectField label="Charge to" value={row.item_id||row.site_id} onChange={e=>{
      const selected=targets.data?.find(x=>x.id===e.target.value);
      patch({item_id:selected?.kind==="item"?selected.id:"",site_id:selected?.site_id??""});
     }}><option value="">Non-job purpose</option>{targets.data?.map(t=><option key={t.id} value={t.id}>{t.kind==="site"?"Site · ":t.site_name+" · "}{t.name}{t.quantity!=null?" × "+t.quantity:""}</option>)}</InventorySelectField>
   </div>}
   <Field label="Line reason (optional)"><input value={row.reason} onChange={e=>patch({reason:e.target.value})}/></Field>
  </div>
  <ErrorText>{linked.error||balance.error||targets.error||layers.error}</ErrorText>
  <div className="inv-controls">
   {balance.data&&kind!=="transfer"&&<span className="inv-muted">Source on hand: {balance.data.quantity} {units.data?.code}</span>}
   {row.variant_id&&<button type="button" data-stock-query aria-keyshortcuts="Alt+S" onClick={()=>setStockQuery(!stockQuery)} aria-expanded={stockQuery}>Stock Query <ShortcutKey>Alt+S</ShortcutKey></button>}
   {kind==="count"&&balance.data&&<button type="button" onClick={()=>patch({count_version:balance.data!.version})}>
    {row.count_version===balance.data.version?"Book balance reviewed":"Confirm reviewed book balance"}
   </button>}
   {remove&&<button type="button" aria-keyshortcuts="Control+D" onClick={remove}>Remove line <ShortcutKey>Ctrl+D</ShortcutKey></button>}
  </div>
  {stockQuery&&<StockQuery org={org} variant={row.variant_id}/>}
 </fieldset>;
}

function StockQuery({org,variant}:{org:string;variant:string}) {
 const [data,setData]=useState<{rows:Record<string,string>[];error?:string}>({rows:[]});
 useEffect(()=>{
  let active=true;
  const run=async()=>{
    try {
      const response=await inventoryRequest("/api/inventory/report",{org,report:{source:"layers",
        columns:["location","lot","date","quantity","amount"].map(field=>({field})),drillFilters:[{field:"variant_id",op:"eq",value:variant}]}});
      if(active)setData(await response.json());
    } catch(error){if(active)setData({rows:[],error:errorMessage(error)});}
  };
  void run();
  return ()=>{active=false;};
 },[org,variant]);
 return <section className="inv-panel"><h3>Available stock layers</h3><ErrorText>{data.error}</ErrorText>
   {data.rows.length?<div className="inv-table"><table><thead><tr><th>Location</th><th>Lot</th><th>Received</th><th>On hand</th><th>FIFO value</th></tr></thead>
    <tbody>{data.rows.map((row,i)=><tr key={i} data-inventory-keyboard-row tabIndex={i===0?0:-1} onFocus={inventoryTableRowFocus} onKeyDown={inventoryTableRowKey}><td>{row.location}</td><td>{row.lot}</td><td>{row.date}</td><td>{row.quantity}</td><td>{row.amount}</td></tr>)}</tbody></table></div>:<p>Stock layers appear once loaded.</p>}
 </section>;
}

function MovementTable({movements}:{movements:NonNullable<Voucher["movements"]>}){
 return <div className="inv-table"><table><thead><tr><th>Line</th><th>Stock layer</th><th>Location</th><th>Quantity</th><th>FIFO value (INR)</th></tr></thead>
 <tbody>{movements.map((m,i)=><tr key={i} data-inventory-keyboard-row tabIndex={i===0?0:-1} onFocus={inventoryTableRowFocus} onKeyDown={inventoryTableRowKey}><td>{s(m.line_no)}</td>
 <td>{s(m.stock_layer)||"Unlabeled layer"}</td>
 <td>{[s(m.location_name),s(m.location_code)].filter(Boolean).join(" · ")||"Unknown location"}</td>
 <td className="inv-numeric">{s(m.quantity)}</td><td className="inv-numeric">{s(m.value)}</td></tr>)}</tbody></table></div>;
}
function PostedVoucher({org,voucher}:{org:string;voucher:Voucher}){
 const router=useRouter();
 const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);
 const [failure,fail]=useState("");
 const [request,setRequest]=useState(()=>crypto.randomUUID());
 async function reverse(){
   if(!reason.trim()||!confirm("Post a linked reversal?"))return;
   setBusy(true);fail("");
   try{
    const result=await inv<Voucher>("reverse",{org,target:voucher.id,reason,request_id:request});
    router.replace(href(org,"transactions/"+result.id));
   }catch(e){fail(errorMessage(e));}finally{setBusy(false);}
 }
 return <>
  <WorksheetHeading title={voucher.number??"Cancelled draft"} detail={movementNames[voucher.kind]}>
    <Link href={href(org,"activity",{entity:voucher.id})}>History</Link><Link href={href(org,"transactions")}>Voucher register</Link>
  </WorksheetHeading>
  <section className="inv-panel inv-stack"><h2>{movementNames[voucher.kind]} · {voucher.state}{voucher.reversed?" · reversed":""}</h2>
    <p>{[voucher.posting_day,voucher.reference,voucher.reason,voucher.notes].filter(Boolean).join(" · ")}</p>
    <div className="inv-table"><table><thead><tr><th>Line</th><th>Stock item</th><th>Entered quantity</th><th>Material value</th></tr></thead>
     <tbody>{voucher.lines?.map((l,index)=><tr key={s(l.line_no)} data-inventory-keyboard-row tabIndex={index===0?0:-1} onFocus={inventoryTableRowFocus} onKeyDown={inventoryTableRowKey}>
      <td>{s(l.line_no)}</td><td><Link tabIndex={-1} href={href(org,"masters/variant/"+l.variant_id)}>{s(l.variant_name)||"Stock item unavailable"}</Link></td><td>{s(l.quantity)} {s(l.entered_unit)}</td><td>{s(l.landed_amount)}</td></tr>)}</tbody></table></div>
    <MovementTable movements={voucher.movements??[]}/>
    {voucher.kind!=="reversal"&&<Link href={href(org,"transactions/new",{copy:voucher.id})}>Copy to new draft</Link>}
    {voucher.state==="posted"&&voucher.kind!=="reversal"&&!voucher.reversed&&<form className="inv-row" onKeyDown={advanceInventoryForm} onSubmit={event=>{event.preventDefault();void reverse();}}><Field label="Reversal reason">
     <input value={reason} onChange={e=>{setReason(e.target.value);setRequest(crypto.randomUUID());}}/></Field>
     <button type="submit" disabled={busy||!reason.trim()}>Post reversal</button></form>}
    <ErrorText>{failure}</ErrorText>
  </section>
  {voucher.state!=="cancelled"&&<EvidenceView org={org} id={voucher.id}/>}
 </>;
}
function EvidenceView({org,id}:{org:string;id:string}){
 const documents=useRead<Evidence[]>("evidence_list",{org,target:id});
 const [busy,setBusy]=useState(false);
 const [failure,fail]=useState("");
 const [preview,setPreview]=useState<{url:string;name:string}>();
 const dialog=useRef<HTMLDialogElement>(null);
 const filePicker=useRef<HTMLInputElement>(null);
 const replacement=useRef("");
 useEffect(()=>{
  if(!preview)return;
  const overlay=dialog.current;
  overlay?.showModal();
  return ()=>{URL.revokeObjectURL(preview.url);overlay?.close();};
 },[preview]);
 async function request(file?:File,document?:Evidence,open=false,replace?:string){
  setBusy(true);fail("");
  try{
   const {getSupabaseClient}=await import("@/lib/supabase/client");
   const {data}=await getSupabaseClient().auth.getSession();
   if(!data.session)throw new Error("Sign in again.");
   const body=new FormData();if(file)body.set("file",file);
   const query=new URLSearchParams({org,target:document?.id??id});if(document)query.set("download","1");
   if(replace)query.set("replace",replace);
   const result=await fetch("/api/inventory/evidence?"+query,{method:"POST",headers:{Authorization:"Bearer "+data.session.access_token},body});
   if(!result.ok)throw new Error(await result.text());
   if(document){
    const contents=await result.blob();
    if(open)setPreview({url:URL.createObjectURL(contents),name:document.filename});
    else {
     const {saveDownload}=await import("./reports");
     await saveDownload(contents,document.filename);
    }
   }else documents.refresh();
  }catch(e){fail(errorMessage(e));}finally{setBusy(false);}
 }
 async function remove(target:string){
  if(!confirm("Remove this evidence from the voucher? Its history will be retained."))return;
  try{await inv("evidence_remove",{org,target});documents.refresh();}catch(e){fail(errorMessage(e));}
 }
 return <section className="inv-panel inv-stack"><h2>Evidence</h2><ErrorText>{failure||documents.error}</ErrorText>
  <Field label="Attach evidence"><input type="file" disabled={busy} accept=".pdf,image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void request(file);e.target.value="";}}/></Field>
  <input ref={filePicker} type="file" hidden tabIndex={-1} accept=".pdf,image/png,image/jpeg,image/webp" onChange={e=>{
   const file=e.target.files?.[0];if(file&&replacement.current)void request(file,undefined,false,replacement.current);
   replacement.current="";e.target.value="";
  }}/>
  {documents.data?.map(d=><div className="inv-row" key={d.id}>
   <span>{d.filename}{d.removed_at?" · removed":""}</span>
   {!d.removed_at&&<><button disabled={busy} onClick={()=>void request(undefined,d,true)}>Preview</button>
   <button disabled={busy} onClick={()=>void request(undefined,d)}>Download</button>
   <button disabled={busy} onClick={()=>{replacement.current=d.id;filePicker.current?.click();}}>Replace</button>
   <button disabled={busy} onClick={()=>void remove(d.id)}>Remove</button></>}
  </div>)}
  {preview&&<dialog ref={dialog} className="inv-pdf" aria-label="Evidence preview" onCancel={e=>{e.preventDefault();setPreview(undefined);}}>
   <div className="inv-heading"><h2>{preview.name}</h2><button type="button" onClick={()=>setPreview(undefined)}>Close</button></div>
   <iframe title={preview.name} src={preview.url} sandbox="allow-same-origin"/>
  </dialog>}
 </section>;
}
