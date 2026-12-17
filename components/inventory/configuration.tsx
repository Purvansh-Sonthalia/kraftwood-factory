"use client";

import { useEffect, useState } from "react";
import { inv, errorMessage } from "@/lib/inventory/client";
import { Field, inventoryFieldKey, type InventoryFieldSetting, type InventoryUiConfiguration, ErrorText, useInventoryLeaveWarning, WorksheetHeading } from "./shared";
import { advanceInventoryForm, ShortcutKey } from "./shortcuts";

type ConfigureField={key:string;label:string;locked?:boolean;group:string};
type ConfigureScreenDefinition={id:string;label:string;fields:ConfigureField[]};
const field=(label:string,locked=false,group="Entry fields"):ConfigureField=>({key:inventoryFieldKey(label),label,locked,group});
export const inventoryConfigureScreens:ConfigureScreenDefinition[]=[
 {id:"gateway",label:"Gateway",fields:[]},
 {id:"masters.variant",label:"Stock item creation",fields:[
  field("Name",true,"Identification"),field("Code",false,"Identification"),field("Alias",false,"Identification"),field("family",true,"Identification"),field("Base unit",true,"Identification"),
  field("length",true,"Stock specifications"),field("width",true,"Stock specifications"),field("thickness",true,"Stock specifications"),
  field("Measurement unit",false,"Stock specifications"),field("grade",false,"Stock specifications"),field("finish",false,"Stock specifications"),
  field("supplier sku",false,"Stock specifications"),field("barcode",false,"Stock specifications"),field("Quantity decimal places",false,"Stock specifications"),
  field("Alternate units (e.g. carton=24)",false,"Stock specifications"),
 ]},
 ...["family","group","unit","location","supplier","reason","field","threshold","preset","series"].map(kind=>({
  id:"masters."+kind,label:"Master · "+kind,fields:(kind==="supplier"?[field("Name",true,"Identification"),field("Code",false,"Identification"),field("Contact"),field("Reference"),field("Active",false,"Options")]:
   kind==="location"?[field("Name",true,"Identification"),field("Code",false,"Identification"),field("Parent (optional)"),field("Posting location",false,"Options"),field("Unavailable for issues",false,"Options"),field("Active",false,"Options")]:
   kind==="family"?[field("Name",true,"Identification"),field("Code",false,"Identification"),field("Require sheet dimensions",false,"Options"),field("Length and width interchangeable",false,"Options"),field("Active",false,"Options")]:
   kind==="unit"?[field("Name",true,"Identification"),field("Code",false,"Identification"),field("Decimal places"),field("Active",false,"Options")]:
   kind==="threshold"?[field("Stock variant",true),field("Location (blank for all)"),field("min",true),field("target",true),field("Minimum order"),field("Active",false,"Options")]:
   kind==="preset"?[field("Name",true,"Identification"),field("Code",false,"Identification"),field("Movement"),field("Default reason"),field("Default source"),field("Default destination"),field("Numbering series"),field("require reference",false,"Options"),field("show lot",false,"Options"),field("Active",false,"Options")]:
   kind==="field"?[field("Name",true,"Identification"),field("Code",false,"Identification"),field("family",true,"Identification"),field("Field type"),field("Choices, one per line"),field("required",false,"Options"),field("searchable",false,"Options"),field("reportable",false,"Options"),field("identifying",false,"Options"),field("Active",false,"Options")]:
   kind==="series"?[field("Name",true,"Identification"),field("Series code (uppercase)",true,"Identification"),field("Active",false,"Options")]:
   [field("Name",true,"Identification"),field("Code",false,"Identification"),field("Active",false,"Options")]).map(f=>({...f,locked:f.locked||false})),
 })),
 {id:"transactions",label:"Voucher entry",fields:[
  field("Movement",true,"Voucher details"),field("Preset",false,"Voucher details"),field("Document date",true,"Voucher details"),field("Supplier (optional)",false,"Voucher details"),field("Document reference",false,"Voucher details"),
  field("Voucher number series",false,"References and costs"),field("Reason or purpose",false,"References and costs"),field("Notes",false,"References and costs"),field("Additional purchase cost (INR)",false,"References and costs"),field("Cost allocation",false,"References and costs"),
  field("Allow an additional receipt for this supplier reference",false,"References and costs"),field("Stock variant",true,"Voucher line"),field("Source location",true,"Voucher line"),
  field("Destination location",true,"Voucher line"),field("Quantity",true,"Voucher line"),field("Counted quantity",true,"Voucher line"),field("Unit",true,"Voucher line"),field("Unit rate (INR)",false,"Voucher line"),field("Approved unit rate for positive adjustment (INR)",false,"Voucher line"),field("Or total material cost (INR)",false,"Voucher line"),
  field("Apply shortage to a stock layer",false,"Voucher line"),field("Additional cost allocated to this line",false,"Voucher line"),field("Lot reference",false,"Voucher line"),field("Original receipt date (if known)",false,"Voucher line"),
  field("Find a posted voucher",false,"Voucher line"),field("Posted voucher",false,"Voucher line"),field("Original line",false,"Voucher line"),field("Find Factory target",false,"Voucher line"),field("Charge to",false,"Voucher line"),field("Line reason (optional)",false,"Voucher line"),field("Already issued to this job",false,"Voucher line"),field("Voucher state",false,"Voucher register"),
 ]},
 {id:"reports",label:"Reports",fields:[field("Report source",true,"Report filters"),field("Saved reports",false,"Report filters"),field("Period",true,"Report filters"),field("From",false,"Report filters"),field("Through",false,"Report filters"),field("Date basis",false,"Report filters"),field("Title",false,"Report options"),field("Sort column",false,"Report options"),field("Compare columns",false,"Report options"),field("Number precision",false,"Report options"),field("PDF layout",false,"Report options"),field("Descending",false,"Report flags"),field("Match any source filter",false,"Report flags"),field("Group subtotals",false,"Report flags"),field("Share with Inventory operators",false,"Report flags"),field("Pin to Gateway",false,"Report flags"),field("Band label",false,"Age bands"),field("Through how many days",false,"Age bands"),field("Filter column",false,"Source filters"),field("Filter operator",false,"Source filters"),field("Match value",false,"Source filters"),field("Column title",false,"Columns"),field("Aggregate",false,"Columns"),field("Column decimal places",false,"Columns"),field("Column output unit",false,"Columns"),field("Add column",false,"Columns"),field("Add grouping",false,"Grouping and subtotals"),field("Match within group",false,"Grouped source conditions"),field("Grouped filter column",false,"Grouped source conditions"),field("Grouped filter operator",false,"Grouped source conditions"),field("Grouped match value",false,"Grouped source conditions"),field("left operand",false,"Calculated columns"),field("right operand",false,"Calculated columns"),field("Formula title",false,"Calculated columns"),field("Arithmetic operator",false,"Calculated columns")]},
 {id:"activity",label:"Activity",fields:[field("Report source",true,"Report filters"),field("Saved reports",false,"Report filters"),field("Period",true,"Report filters"),field("From",false,"Report filters"),field("Through",false,"Report filters"),field("Date basis",false,"Report filters"),field("Title",false,"Report options"),field("Sort column",false,"Report options"),field("Compare columns",false,"Report options"),field("Number precision",false,"Report options"),field("PDF layout",false,"Report options"),field("Descending",false,"Report flags"),field("Match any source filter",false,"Report flags"),field("Group subtotals",false,"Report flags"),field("Filter column",false,"Source filters"),field("Filter operator",false,"Source filters"),field("Match value",false,"Source filters"),field("Column title",false,"Columns"),field("Aggregate",false,"Columns"),field("Column decimal places",false,"Columns"),field("Column output unit",false,"Columns"),field("Add column",false,"Columns"),field("Add grouping",false,"Grouping and subtotals"),field("Match within group",false,"Grouped source conditions"),field("Grouped filter column",false,"Grouped source conditions"),field("Grouped filter operator",false,"Grouped source conditions"),field("Grouped match value",false,"Grouped source conditions"),field("left operand",false,"Calculated columns"),field("right operand",false,"Calculated columns"),field("Formula title",false,"Calculated columns"),field("Arithmetic operator",false,"Calculated columns"),field("Actor",false,"Activity filters"),field("Action",false,"Activity filters"),field("Entity",false,"Activity filters")]},
 {id:"settings",label:"Period settings",fields:[field("Close through (blank reopens posting)"),field("Reason",true)]},
];

export function inventoryConfigScope(path:string[]){
 if(path[0]==="masters")return "masters."+(path[1]||"variant");
 if(path[0]==="transactions")return "transactions";
 if(path[0]==="reports")return "reports";
 if(path[0]==="activity")return "activity";
 if(path[0]==="settings")return "settings";
 return "gateway";
}

export function ConfigureScreen({org,configuration,initialScope,onSaved}:{org:string;configuration:InventoryUiConfiguration;
 initialScope:string;onSaved:(configuration:InventoryUiConfiguration)=>void}){
 const [scope,setScope]=useState(initialScope);
 const [draft,setDraft]=useState(configuration.screens);
 const [dirty,setDirty]=useState(false);
 const [busy,setBusy]=useState(false);
 const [failure,setFailure]=useState("");
 const [notice,setNotice]=useState("");
 const [discovered,setDiscovered]=useState<Record<string,ConfigureField[]>>({});
 const screen=inventoryConfigureScreens.find(item=>item.id===scope)??inventoryConfigureScreens[0];
 useInventoryLeaveWarning(dirty);
 useEffect(()=>{
  const found:Record<string,ConfigureField[]>={};
  for(const element of Array.from(document.querySelectorAll<HTMLElement>("[data-inventory-config-screen][data-inventory-config-field]"))){
   if(element.closest(".inv-configure"))continue;
   const screenId=element.dataset.inventoryConfigScreen??"";
   const key=element.dataset.inventoryConfigField??"";
   if(!screenId||!key||found[screenId]?.some(item=>item.key===key))continue;
   const section=element.closest<HTMLElement>(".inv-sheet-section,.inv-line");
   const group=section?.querySelector("h3,legend")?.textContent?.trim()||"Entry fields";
   const label=element.querySelector("span")?.textContent?.trim()||key.replaceAll("-"," ");
   const locked=!!element.querySelector("[required]");
   (found[screenId]??=[]).push({key,label,locked,group});
  }
  const frame=requestAnimationFrame(()=>setDiscovered(found));
  return ()=>cancelAnimationFrame(frame);
 },[scope]);
 const discoveredFields=discovered[scope]??[];
 const fields=[...screen.fields.map(item=>({...item,locked:item.locked||discoveredFields.some(found=>found.key===item.key&&found.locked)})),
  ...discoveredFields.filter(item=>!screen.fields.some(known=>known.key===item.key))];
 const groups=[...new Set(fields.map(item=>item.group))];
 function grouped(group:string){
  return fields.filter(item=>item.group===group).sort((a,b)=>
   (draft[scope]?.[a.key]?.order??fields.filter(item=>item.group===group).indexOf(a))-
   (draft[scope]?.[b.key]?.order??fields.filter(item=>item.group===group).indexOf(b)));
 }
 function update(key:string,patch:Partial<InventoryFieldSetting>){
  setDraft(previous=>({...previous,[scope]:{...previous[scope],[key]:{...previous[scope]?.[key],...patch}}}));
  setDirty(true);
  setNotice("");
 }
 function move(key:string,step:number,group:string){
  const keys=grouped(group).map(item=>item.key),index=keys.indexOf(key),next=index+step;
  if(next<0||next>=keys.length)return;
  [keys[index],keys[next]]=[keys[next],keys[index]];
  setDraft(previous=>({...previous,[scope]:{...previous[scope],...Object.fromEntries(keys.map((id,order)=>[id,{...previous[scope]?.[id],order}]))}}));
  setDirty(true);
 }
 function reset(){
  setDraft(previous=>{const copy={...previous};delete copy[scope];return copy;});
  setDirty(true);
  setNotice("Defaults restored for this screen. Save to apply.");
 }
 async function save(){
  setBusy(true);setFailure("");setNotice("");
  try{
   const result=await inv<InventoryUiConfiguration>("save_configuration",{org,expected_revision:configuration.revision,new_screens:draft});
   onSaved(result);setDirty(false);setNotice("Configuration saved for this organization.");
  }catch(error){setFailure(errorMessage(error));}finally{setBusy(false);}
 }
 return <section className="inv-configure inv-stack">
  <WorksheetHeading title="Configure Inventory" detail="Display and entry preferences"/>
  <p>Configure field captions, visibility and order across Inventory screens. Required stock identity fields stay available; posting and access rules cannot be changed here.</p>
  <form className="inv-panel inv-stack" data-inventory-dirty={dirty||undefined} data-inventory-warning="Leave without saving Inventory configuration?" onSubmit={event=>{event.preventDefault();void save();}}
   onKeyDown={event=>{
    if(!event.defaultPrevented&&!event.nativeEvent.isComposing&&!event.repeat&&event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.shiftKey&&event.key.toLowerCase()==="a"){
     event.preventDefault();event.currentTarget.requestSubmit();
    }else advanceInventoryForm(event);
   }}>
   <Field label="Screen"><select value={scope} onChange={event=>{setScope(event.target.value);setNotice("");}}>
    {inventoryConfigureScreens.map(item=><option value={item.id} key={item.id}>{item.label}</option>)}
   </select></Field>
   {fields.length===0?<p>This screen has no entry fields to configure.</p>:<div className="inv-config-list">
    {groups.map(group=><section className="inv-config-group" key={group}><h3>{group}</h3>{grouped(group).map((item,index)=>{
     const setting=draft[scope]?.[item.key]??{};
     return <div className="inv-config-row" key={item.key}>
      <label className="inv-check"><input type="checkbox" checked={setting.visible!==false} disabled={item.locked}
       onChange={event=>update(item.key,{visible:event.target.checked})}/><span>Show</span></label>
      <label className="inv-config-caption"><span>{item.label}{item.locked?" · required":""}</span>
       <input value={setting.label??item.label} maxLength={80} aria-label={item.label+" caption"}
        onChange={event=>update(item.key,{label:event.target.value===item.label?undefined:event.target.value})}/>
      </label>
      <div className="inv-row"><button type="button" disabled={index===0} aria-label={"Move "+item.label+" up"} onClick={()=>move(item.key,-1,group)}>Move up</button>
       <button type="button" disabled={index===grouped(group).length-1} aria-label={"Move "+item.label+" down"} onClick={()=>move(item.key,1,group)}>Move down</button></div>
     </div>;
    })}</section>)}
   </div>}
   <ErrorText>{failure}</ErrorText>{notice&&<p role="status">{notice}</p>}
   <div className="inv-controls"><button type="button" onClick={reset}>Restore screen defaults</button>
    <button type="submit" aria-keyshortcuts="Control+A" className="inv-primary" disabled={busy}>{busy?"Saving…":"Save configuration"} <ShortcutKey>Ctrl+A</ShortcutKey></button></div>
  </form>
 </section>;
}
