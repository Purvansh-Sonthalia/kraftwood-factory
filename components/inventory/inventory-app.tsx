"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { errorMessage, inv, movementNames, platformIsAdmin, removeInventoryFiles, type OrgAccess, type Voucher } from "@/lib/inventory/client";
import { ReportEditor } from "./reports";
import { MasterScreen } from "./masters";
import { VoucherScreen, VoucherList } from "./vouchers";
import { confirmInventoryLeave, ErrorText, Field, href, InventoryConfigureContext, InventoryOrganization, today, useRead, WorksheetHeading, type InventoryUiConfiguration } from "./shared";
import { advanceInventoryForm, InventoryShortcuts, InventoryShortcutSlot, inventoryOverlayOpen, ShortcutKey } from "./shortcuts";
import { InventoryMenu } from "./inventory-menu";
import { ConfigureScreen, inventoryConfigScope, inventoryConfigureScreens } from "./configuration";

const navigation = [
  ["","Gateway"],["masters","Masters"],["transactions","Transactions"],["reports","Reports"],["activity","Activity"],["configure","Configure"],["settings","Settings"],
] as const;

export function InventoryApp() {
  const query=useSearchParams();
  const selected=query.get("org")??"";
  const { user,signOut }=useAuth();
  const router=useRouter();
  const [access,setAccess]=useState<OrgAccess[]>();
  const [hyperadmin,setHyperadmin]=useState(false);
  const [failure,setFailure]=useState("");
  const [goTo,setGoTo]=useState("");
  const [jump,setJump]=useState(false);
  const [focus,setFocus]=useState(0);
  const [shortcutSlot,setShortcutSlot]=useState<HTMLDivElement|null>(null);
  const [configureOpen,setConfigureOpen]=useState(false);
  const [localConfiguration,setLocalConfiguration]=useState<{org:string;value:InventoryUiConfiguration}>();
  const path=useInventoryPath();
  const switcher=useRef<HTMLInputElement>(null);
  const jumpDialog=useRef<HTMLDialogElement>(null);
  const organization=useRef<HTMLSelectElement>(null);
  const actionPanel=useRef<HTMLDetailsElement>(null);
  const shortcutPanel=useRef<HTMLDetailsElement>(null);
  const configureDialog=useRef<HTMLDialogElement>(null);
  const check=useCallback(async()=>{
    try {const result=await inv<OrgAccess[]>("access");setAccess(result);setFailure("");}
    catch(e){setAccess([]);setFailure(errorMessage(e));}
  },[]);
  useEffect(()=>{
    const poll=()=>{if(!document.hidden&&navigator.onLine)void check();};
    const timer=window.setInterval(poll,30000);
    queueMicrotask(()=>void check());
    document.addEventListener("visibilitychange",poll);
    window.addEventListener("online",poll);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",poll);window.removeEventListener("online",poll);};
  },[check,user?.id]);
  useEffect(()=>{
    let live=true;
    void platformIsAdmin().then(value=>{if(live)setHyperadmin(value);}).catch(()=>{if(live)setHyperadmin(false);});
    return ()=>{live=false;};
  },[user?.id]);
  const org=selected ? access?.find(o=>o.id===selected) : access?.find(o=>o.operator||o.managing)??access?.[0];
  const orgId=org?.id;
  useEffect(()=>{
    if(!orgId)return;
    const desktop=window.matchMedia("(min-width: 761px)");
    function sizePanels(){
      if(actionPanel.current)actionPanel.current.open=desktop.matches;
      if(shortcutPanel.current)shortcutPanel.current.open=desktop.matches;
    }
    sizePanels();
    desktop.addEventListener("change",sizePanels);
    return ()=>desktop.removeEventListener("change",sizePanels);
  },[orgId]);
  const section=path[0]??"";
  const parent=section==="masters"&&path[2]&&query.get("via")!=="directory"?"masters/"+path[1]:section==="masters"&&path[1]?"masters":
    section==="transactions"&&path[1]?"transactions":section==="reports"&&path[1]?"reports":"";
  const backMode=section==="masters"&&path[2]&&query.get("mode")==="display"?{mode:"display"}:undefined;
  const backHref=org?(section?href(org.id,parent,backMode):"/?org="+org.id):"";
  const navigateBack=useCallback(()=>{
    if(backHref&&confirmInventoryLeave())router.push(backHref);
  },[backHref,router]);
  const canOperate=!!org&&(org.operator||org.managing);
  const launchReports=useRead<SavedLink[]>("report_views",{org:org?.id},canOperate);
  const configurationRead=useRead<InventoryUiConfiguration>("configuration",{org:org?.id},canOperate);
  const configuration=localConfiguration&&localConfiguration.org===org?.id?localConfiguration.value:configurationRead.data??{revision:0,screens:{}};
  const configurationLoaded=!!localConfiguration&&localConfiguration.org===org?.id||!!configurationRead.data;
  const configScope=inventoryConfigScope(path);
  useEffect(()=>{
    if(!configureOpen)return;
    const dialog=configureDialog.current;
    dialog?.showModal();
    return ()=>dialog?.close();
  },[configureOpen]);
  useEffect(()=>{
    if(!jump)return;
    const dialog=jumpDialog.current;
    dialog?.showModal();
    switcher.current?.focus();
    return ()=>dialog?.close();
  },[jump]);
  useEffect(()=>{
    if(!org)return;
    const go=(event:KeyboardEvent)=>{
      if(event.isComposing||event.defaultPrevented||event.repeat)return;
      if(event.key==="F12"&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&
        !document.querySelector('.inventory dialog[open], .inventory [role="dialog"]')){
        event.preventDefault();setConfigureOpen(true);return;
      }
      if(inventoryOverlayOpen())return;
      if(event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&event.key.toLowerCase()==="g"){
        event.preventDefault();setJump(true);setFocus(0);
      }
      if(event.key==="F3"&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey){
        event.preventDefault();organization.current?.focus();
      }
      if(!event.altKey&&!event.metaKey&&!event.shiftKey&&
        ((!event.ctrlKey&&event.key==="Escape")||(event.ctrlKey&&event.key.toLowerCase()==="q"))){
        event.preventDefault();navigateBack();
      }
    };
    window.addEventListener("keydown",go);
    return ()=>window.removeEventListener("keydown",go);
  },[org,navigateBack]);
  if(!access)return <main className="inventory inv-empty">Checking Inventory access…</main>;
  if(!org)return <main className="inventory inv-empty"><BrandLogo/><h1>Inventory access required</h1>
    <ErrorText>{failure||"Choose an organization where you have Inventory access."}</ErrorText>
    <div className="inv-row">{access.map(o=><Link key={o.id} href={href(o.id)}>{o.name}</Link>)}<Link href="/">Factory</Link><button onClick={signOut}>Sign out</button></div>
  </main>;

  const page=section;
  const visible=navigation.filter(([id])=>id==="settings"?org.managing||hyperadmin:canOperate);
  const options: [string,string][] = visible.map(([section,label])=>[href(org.id,section),label]);
  if(canOperate){
    options.push([href(org.id,"transactions/new",{kind:"receipt"}),"Receive stock"],
      [href(org.id,"transactions/new",{kind:"issue"}),"Issue to production"],
      [href(org.id,"reports",{source:"costs"}),"Material costs"],
      ...(launchReports.data??[]).map((report):[string,string]=>[href(org.id,"reports/"+report.id),report.name]));
  }
  const choices=options.filter(([,label])=>label.toLowerCase().includes(goTo.trim().toLowerCase()));
  return <InventoryConfigureContext.Provider value={{scope:configScope,screens:configuration.screens}}><div className="inventory">
    <header className="inv-top">
      <Link href={href(org.id)} className="inv-brand"><BrandLogo/> <strong>Inventory</strong></Link>
      <div className="inv-row">
        <select ref={organization} aria-label="Organization" value={org.id} onChange={e=>{
          if(confirmInventoryLeave())router.push(href(e.target.value));
        }}>
          {access.map(o=><option value={o.id} key={o.id}>{o.name}</option>)}
        </select>
        <span className="inv-header-date">{today()}</span><ThemeToggle/><Link href={"/?org="+org.id}>Factory</Link><button onClick={()=>{if(confirmInventoryLeave())void signOut();}}>Sign out</button>
      </div>
    </header>
    <InventoryShortcutSlot.Provider value={shortcutSlot}>
    <InventoryOrganization.Provider value={org.name}>
    <div className="inv-layout" key={org.id}>
      <main>
        {page&&<nav className="inv-breadcrumb" aria-label="Breadcrumb">
          <Link href={href(org.id)}>Gateway</Link><span aria-hidden="true">/</span>
          {path[1]?<Link href={href(org.id,page)}>{visible.find(([id])=>id===page)?.[1]??"Inventory"}</Link>:
            <span aria-current="page">{visible.find(([id])=>id===page)?.[1]??"Inventory"}</span>}
        </nav>}
        <ErrorText>{failure}</ErrorText>
          {page==="settings"?<Settings org={org} hyperadmin={hyperadmin}/>:
          !canOperate?<section className="inv-panel"><h1>Inventory access required</h1><p>Supervisor access is managed in Factory Access.</p>
            <Link href={"/factory-access?org="+org.id}>Factory Access</Link></section>:
          page==="configure"?<section className="inv-stack">
            {configurationLoaded?<ConfigureScreen org={org.id} configuration={configuration} initialScope="masters.variant"
              onSaved={value=>{setLocalConfiguration({org:org.id,value});configurationRead.refresh();}}/>:
              configurationRead.error?<ErrorText>{configurationRead.error}</ErrorText>:<p role="status">Loading Inventory configuration…</p>}
          </section>:
          page==="masters"?<MasterScreen key={path.join("/")} org={org.id} kind={path[1]} id={path[2]}/>:
          page==="transactions" ? path[1]?<VoucherScreen key={path.join("/")} org={org.id} id={path[1]}/>:<VoucherList org={org.id}/>:
          page==="reports"||page==="activity"?<ReportEditor key={path.join("/")} org={org.id} savedId={path[1]} activity={page==="activity"}/>:
          page===""?<Gateway org={org.id}/>:<section className="inv-panel"><h1>Page not found</h1><Link href={href(org.id)}>Back to Inventory</Link></section>}
      </main>
      <aside className="inv-actions" aria-label="Inventory actions">
        <details ref={actionPanel}><summary>Inventory actions</summary><nav>
          {visible.map(([id,label])=><Link key={id} aria-current={page===id?"page":undefined} href={href(org.id,id)}>{label}</Link>)}
          {page==="transactions"&&canOperate&&<Link href={href(org.id,"transactions/new")}>New voucher</Link>}
        </nav></details>
        <details ref={shortcutPanel} className="inv-shortcuts">
          <summary>Keyboard controls</summary>
          <div className="inv-shortcut-list">
            <button type="button" aria-keyshortcuts="Alt+G" onClick={()=>{setJump(true);setFocus(0);}}>
              <ShortcutKey>Alt+G</ShortcutKey><span>Go To</span>
            </button>
            <button type="button" aria-keyshortcuts="F3" onClick={()=>organization.current?.focus()}>
              <ShortcutKey>F3</ShortcutKey><span>Organization</span>
            </button>
            {canOperate&&<button type="button" aria-keyshortcuts="F12" onClick={()=>setConfigureOpen(true)}>
              <ShortcutKey>F12</ShortcutKey><span>Configure</span>
            </button>}
            <div className="inv-shortcut-list" ref={setShortcutSlot}/>
          </div>
        </details>
      </aside>
    </div>
    </InventoryOrganization.Provider>
    </InventoryShortcutSlot.Provider>
    <footer className="inv-command-bar">
      <button type="button" aria-keyshortcuts="Escape Control+Q" onClick={navigateBack}><ShortcutKey>Esc</ShortcutKey> {page?"Back":"Return to Factory"}</button>
      <button type="button" aria-keyshortcuts="Alt+G" onClick={()=>{setJump(true);setFocus(0);}}><ShortcutKey>Alt+G</ShortcutKey> Navigate</button>
    </footer>
    {jump&&<dialog ref={jumpDialog} aria-label="Go To" className="inv-panel inv-jump"
        onCancel={e=>{e.preventDefault();setJump(false);}}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing||e.defaultPrevented||e.target!==switcher.current)return;
          if(e.key==="ArrowDown"){e.preventDefault();setFocus(i=>Math.max(0,Math.min(i+1,choices.length-1)));}
          if(e.key==="ArrowUp"){e.preventDefault();setFocus(i=>Math.max(i-1,0));}
          if(e.key==="Enter"&&choices[focus]){
            e.preventDefault();
            if(confirmInventoryLeave()){
              router.push(choices[focus][0]);setJump(false);
            }
          }
        }}>
        <div className="inv-heading"><h2>Go To</h2><button onClick={()=>setJump(false)}>Close</button></div>
        <input ref={switcher} type="search" aria-label="Find an Inventory screen" value={goTo} placeholder="Find an Inventory screen" onChange={e=>{setGoTo(e.target.value);setFocus(0);}}/>
        <p className="inv-key-hint"><ShortcutKey>↑ / ↓</ShortcutKey> Move <ShortcutKey>Enter</ShortcutKey> Open <ShortcutKey>Esc</ShortcutKey> Close</p>
        <nav>{choices.map(([url,label],i)=><Link key={url} className={focus===i?"inv-highlight":undefined} href={url} onClick={()=>setJump(false)}>{label}</Link>)}</nav>
    </dialog>}
    {configureOpen&&<dialog ref={configureDialog} className="inv-configure-dialog" aria-label="Configure Inventory"
      onCancel={event=>{event.preventDefault();if(confirmInventoryLeave(configureDialog.current??document))setConfigureOpen(false);}}>
      <div className="inv-heading"><h2>Configure · {inventoryConfigureScreens.find(item=>item.id===configScope)?.label??configScope}</h2>
        <button type="button" onClick={()=>{if(confirmInventoryLeave(configureDialog.current??document))setConfigureOpen(false);}}>Close</button></div>
      {configurationLoaded?<ConfigureScreen org={org.id} configuration={configuration} initialScope={configScope}
       onSaved={value=>{setLocalConfiguration({org:org.id,value});configurationRead.refresh();}}/>
       :configurationRead.error?<ErrorText>{configurationRead.error}</ErrorText>:<p role="status">Loading Inventory configuration…</p>}
    </dialog>}
  </div></InventoryConfigureContext.Provider>;
}
function useInventoryPath(){return usePathname().split("/").slice(2).filter(Boolean);}
type SavedLink={id:string;name:string;pinned:boolean};
function Gateway({org}:{org:string}){
 const gateway=useRead<{drafts:Voucher[];draft_count:number;low_count:number}>("gateway",{org});
 const reports=useRead<SavedLink[]>("report_views",{org});
 return <>
  <WorksheetHeading title="Gateway of Inventory"/>
  <div className="inv-gateway-workspace">
   <InventoryMenu label="Inventory Gateway menu" groups={[
    {label:"Masters",entries:[
      {label:"Inventory masters",href:href(org,"masters")},
    ]},
    {label:"Transactions",entries:[
      {label:"Receive stock",href:href(org,"transactions/new",{kind:"receipt"})},
      {label:"Issue to production",href:href(org,"transactions/new",{kind:"issue"})},
      {label:"Stock journal",href:href(org,"transactions/new",{kind:"transfer"})},
      {label:"Voucher register",href:href(org,"transactions")},
    ]},
    {label:"Reports",entries:[
      {label:"Stock summary",href:href(org,"reports",{source:"stock"})},
      {label:gateway.data?.low_count===undefined?"Low stock":"Low stock · "+gateway.data.low_count,href:href(org,"reports",{source:"reorder"})},
      {label:"Stock with no recent usage",href:href(org,"reports",{source:"stock",view:"no-usage"})},
      {label:"Material costs",href:href(org,"reports",{source:"costs"})},
      {label:"Report builder",href:href(org,"reports",{source:"stock",view:"builder"})},
    ]},
    {label:"Configuration",entries:[
      {label:"Configure Inventory",href:href(org,"configure")},
    ]},
   ]}/>
   <div className="inv-gateway-context">
    <section className="inv-panel"><h2>Recent drafts {gateway.data?.draft_count??""}</h2><ErrorText>{gateway.error}</ErrorText>
     <nav>{gateway.data?.drafts?.slice(0,6).map(v=><Link key={v.id} href={href(org,"transactions/"+v.id)}>{movementNames[v.kind]} · {v.reference||"Draft"}</Link>)}</nav>
     {!gateway.data&&!gateway.error&&<p role="status">Loading drafts…</p>}
     {gateway.data?.draft_count===0&&<p>No open drafts.</p>}</section>
    {!!reports.data?.some(r=>r.pinned)&&<section className="inv-panel"><h2>Pinned reports</h2><nav>{reports.data.filter(r=>r.pinned).map(r=><Link key={r.id} href={href(org,"reports/"+r.id)}>{r.name}</Link>)}</nav></section>}
   </div>
  </div>
 </>;
}
function Settings({org,hyperadmin}:{org:OrgAccess;hyperadmin:boolean}){
 const [failure,setFailure]=useState("");
 const [busy,setBusy]=useState(false);
 const [closed,setClosed]=useState("");
 const [reason,setReason]=useState("");
 const [notice,setNotice]=useState("");
 const [resetName,setResetName]=useState("");
 const [resetBusy,setResetBusy]=useState(false);
 const form=useRef<HTMLFormElement>(null);
 async function savePeriod(){
  setBusy(true);setFailure("");setNotice("");
  try{await inv("period",{org:org.id,close_date:closed||null,close_opening:false,reason});setNotice("Saved.");}
  catch(e){setFailure(errorMessage(e));}finally{setBusy(false);}
 }
 async function resetInventory(){
  if(resetName!==org.name)return;
  setResetBusy(true);setFailure("");setNotice("");
  try{
   const removed=await inv<{vouchers:number;masters:number;reports:number;evidence:number}>("reset",{org:org.id,confirmation:resetName});
   setResetName("");
   try{
    const files=await removeInventoryFiles(org.id);
    setNotice(`Inventory reset complete. Removed ${removed.vouchers} vouchers, ${removed.masters} masters, ${removed.reports} saved reports, ${removed.evidence} evidence records, and ${files} stored files. Default Main Store and Sheet masters were restored.`);
   }catch(e){
    setNotice(`Inventory records reset. Removed ${removed.vouchers} vouchers and ${removed.masters} masters. Default Main Store and Sheet masters were restored.`);
    setFailure(`Storage file cleanup failed. Type the organization name and run the reset again to retry cleanup. ${errorMessage(e)}`);
   }
  }catch(e){setFailure(errorMessage(e));}finally{setResetBusy(false);}
 }
 return <>
  <WorksheetHeading title={hyperadmin&&!org.managing?"Inventory reset":"Inventory period settings"}/><ErrorText>{failure}</ErrorText>{notice&&<p role="status">{notice}</p>}
  {org.managing&&<>
   <InventoryShortcuts commands={[{keys:["Ctrl+A"],label:"Save period settings",disabled:busy,run:()=>form.current?.requestSubmit()}]}/>
   <section className="inv-panel">
    <form ref={form} className="inv-form" onKeyDown={advanceInventoryForm} onSubmit={e=>{e.preventDefault();void savePeriod();}}>
     <Field label="Close through (blank reopens posting)"><input type="date" max={today()} value={closed} onChange={e=>setClosed(e.target.value)}/></Field>
     <Field label="Reason"><input required value={reason} onChange={e=>setReason(e.target.value)}/></Field>
     <button className="inv-primary" disabled={busy}>Save period settings</button>
    </form>
   </section>
  </>}
  {hyperadmin&&<section className="inv-panel inv-stack">
   <h2>Reset all Inventory data</h2>
   <p>This permanently removes this organization’s vouchers, masters, saved reports, activity history, and attached evidence. Inventory operator grants and screen configuration stay in place. Main Store and Sheet are recreated as the starting masters.</p>
   <Field label={`Type “${org.name}” to confirm`}><input value={resetName} onChange={e=>setResetName(e.target.value)} autoComplete="off"/></Field>
   <button className="inv-danger" disabled={resetBusy||resetName!==org.name} onClick={()=>void resetInventory()}>{resetBusy?"Resetting Inventory…":"Reset all Inventory data"}</button>
  </section>}
 </>;
}
