"use client";

import { useState, type ChangeEvent } from "react";
import { errorMessage, inv, type Master } from "@/lib/inventory/client";
import { ErrorText, WorksheetHeading } from "./shared";

type CsvRow = { line:number; values:Record<string,string>; error:string; status:string };

function parseCsv(source:string){
 const rows:string[][]=[];
 let row:string[]=[];
 let value="";
 let quoted=false;
 for(let index=0;index<source.length;index++){
  const character=source[index];
  if(quoted){
   if(character==='"'&&source[index+1]==='"'){value+='"';index++;}
   else if(character==='"')quoted=false;
   else value+=character;
  }else if(character==='"')quoted=true;
  else if(character===","){row.push(value);value="";}
  else if(character==="\n") {row.push(value);rows.push(row);row=[];value="";}
  else if(character!=="\r")value+=character;
 }
 if(quoted)throw new Error("The CSV has an unclosed quoted field.");
 if(value!==""||row.length){row.push(value);rows.push(row);}
 const headers=(rows.shift()??[]).map((header,index)=>(index===0?header.replace(/^\uFEFF/,""):header).trim().toLowerCase().replace(/[ _-]+/g,"_"));
 if(!headers.includes("name")||!headers.includes("family")||!headers.includes("base_unit"))
  throw new Error("CSV headers must include Name, Family and Base unit.");
 return rows.filter(values=>values.some(cell=>cell.trim())).map((cells,index)=>({
  line:index+2,values:Object.fromEntries(headers.map((header,column)=>[header,(cells[column]??"").trim()])),error:"",status:"Ready",
 }));
}

async function allMasters(org:string,category:string){
 const result:Master[]=[];
 let after_name:string|undefined;
 let after_id:string|undefined;
 while(true){
  const page=await inv<Master[]>("masters_page",{org,category,after_name,after_id});
  result.push(...page);
  if(page.length<100)return result;
  const last=page.at(-1)!;
  after_name=last.name;after_id=last.id;
 }
}

const findMaster=(masters:Master[],value:string)=>masters.find(item=>item.active&&
 item.name.toLowerCase()===value.toLowerCase()||item.active&&item.code?.toLowerCase()===value.toLowerCase());
const numberValue=(value:string,label:string)=>{
 if(!value)return undefined;
 const number=Number(value);
 if(!Number.isFinite(number)||number<=0)throw new Error(`${label} must be a positive number.`);
 return number;
};

export function StockItemCsvImport({org,onClose,onComplete}:{org:string;onClose:()=>void;onComplete:()=>void}){
 const [rows,setRows]=useState<CsvRow[]>([]);
 const [failure,setFailure]=useState("");
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 async function load(event:ChangeEvent<HTMLInputElement>){
  const file=event.target.files?.[0];
  event.target.value="";
  if(!file)return;
  setFailure("");setNotice("");setRows([]);
  try{
   if(file.size>5_000_000)throw new Error("Choose a CSV smaller than 5 MB.");
   const parsed=parseCsv(await file.text());
   if(parsed.length>5000)throw new Error("Import up to 5,000 stock items at a time.");
   setRows(parsed);
  }catch(error){setFailure(errorMessage(error));}
 }
 async function importRows(){
  if(busy||!rows.length)return;
  setBusy(true);setFailure("");setNotice("");
  try{
   const [families,units,existing,customFields]=await Promise.all([
    allMasters(org,"family"),allMasters(org,"unit"),allMasters(org,"variant"),allMasters(org,"field"),
   ]);
   const usedCodes=new Set<string>();
   const prepared=rows.map(row=>{
    try{
     const name=row.values.name?.trim();
     if(!name)throw new Error("Name is required.");
     const family=findMaster(families,row.values.family??"");
     if(!family)throw new Error(`Active family not found: ${row.values.family||"(blank)"}.`);
     const unit=findMaster(units,row.values.base_unit??"");
     if(!unit)throw new Error(`Active base unit not found: ${row.values.base_unit||"(blank)"}.`);
     const length=numberValue(row.values.length??"","Length");
     const width=numberValue(row.values.width??"","Width");
     const thickness=numberValue(row.values.thickness??"","Thickness");
     if(family.properties.sheet===true&&(!length||!width||!thickness))throw new Error("This family requires length, width and thickness.");
     const precision=row.values.precision?Number(row.values.precision):0;
     if(!Number.isInteger(precision)||precision<0||precision>6)throw new Error("Precision must be a whole number from 0 to 6.");
     const code=row.values.code||`ITEM-${name.normalize("NFKD").replace(/[×*]/g,"x").replace(/[^a-zA-Z0-9]+/g,"-").replace(/^-|-$/g,"").toUpperCase()}`;
     const already=existing.find(item=>item.code?.toLowerCase()===code.toLowerCase());
     if(already){
      if(already.name!==name)throw new Error(`Code ${code} already belongs to a different stock item.`);
     }
     if(usedCodes.has(code.toLowerCase()))throw new Error(`Code already exists: ${code}.`);
     usedCodes.add(code.toLowerCase());
     const dimensionUnit=row.values.dimension_unit||"mm";
     if(!["mm","cm","m","in"].includes(dimensionUnit))throw new Error(`Unsupported measurement unit: ${dimensionUnit}.`);
     const attributes:Record<string,unknown>={};
     for(const field of customFields.filter(item=>item.active&&item.parent_id===family.id)){
      const key=field.name.toLowerCase().replace(/[ _-]+/g,"_");
      let value=row.values[key]??row.values[field.code?.toLowerCase()??""]??"";
      if(!value&&key.includes("brand"))value=row.values.brand??row.values.grade??"";
      if(!value&&key.includes("product_line"))value=row.values.product_line??row.values.brand??row.values.grade??"";
      if(!value&&flag(field.properties.required))throw new Error(`${field.name} is required for ${family.name}.`);
      if(!value)continue;
      const type=String(field.properties.type??"text");
      if(["number","measurement"].includes(type)){
       const parsed=Number(value);if(!Number.isFinite(parsed))throw new Error(`${field.name} must be numeric.`);attributes[field.id]=parsed;
      }else if(type==="boolean"){
       if(!["true","false"].includes(value.toLowerCase()))throw new Error(`${field.name} must be true or false.`);
       attributes[field.id]=value.toLowerCase()==="true";
      }else if(type==="choice"){
       if(!((field.properties.choices as string[]|undefined)??[]).includes(value))throw new Error(`${field.name} must match one of its configured choices.`);
       attributes[field.id]=value;
      }else attributes[field.id]=value;
     }
     return {row,name,code,family,unit,existing:already,fields:{unit:unit.id,length,width,thickness,dimension_unit:dimensionUnit,
      grade:row.values.grade||undefined,finish:row.values.finish||undefined,supplier_sku:row.values.supplier_sku||undefined,
      barcode:row.values.barcode||undefined,precision,aliases:row.values.aliases||undefined,
      conversions:Object.fromEntries((row.values.conversions??"").split(";").filter(Boolean).map(entry=>{
       const [key,factor]=entry.split("=").map(part=>part.trim());
       if(!key||!factor||!Number.isFinite(Number(factor))||Number(factor)<=0)throw new Error("Conversions must use unit=positive-number, separated by semicolons.");
       return [key,factor];
      })),attributes}};
    }catch(error){return {row,error:errorMessage(error)};}
   });
   const invalid=prepared.filter(item=>"error" in item);
   if(invalid.length){
    setRows(current=>current.map(row=>{
     const result=invalid.find(item=>item.row===row);
     return result?{...row,error:result.error??"Invalid row.",status:"Fix CSV"}:row;
    }));
    throw new Error(`${invalid.length} row(s) need correction. Fix the CSV and choose it again.`);
   }
   let created=0;
   let updated=0;
   const results:CsvRow[]=[];
   for(const item of prepared){
    if("error" in item)continue;
    try{
     await inv<Master>("save_master",{org,target:item.existing?.id??null,expected:item.existing?.version??null,category:"variant",label:item.name,code:item.code,
      parent:item.family.id,enabled:true,fields:item.fields});
     if(item.existing){updated++;results.push({...item.row,status:"Updated"});}
     else{created++;results.push({...item.row,status:"Imported"});}
    }catch(error){
     const message=errorMessage(error);
     const detail=message.includes("inventory_variant_identity")
      ?"This family and identifying specification already exist. Check dimensions, grade, finish and identifying custom fields."
      :message;
     results.push({...item.row,error:detail,status:"Failed"});
    }
   }
   setRows(results);
   const skipped=results.filter(row=>row.status==="Already exists").length;
   const failed=results.filter(row=>row.status==="Failed").length;
   setNotice(`${created} stock item(s) imported, ${updated} updated, ${skipped} already existed${failed?`, and ${failed} failed. Correct failed rows in the CSV and upload it again.`:"."}`);
   if(created)onComplete();
  }catch(error){setFailure(errorMessage(error));}finally{setBusy(false);}
 }
 return <section className="inv-panel inv-stack" aria-label="Import stock items from CSV">
  <WorksheetHeading title="Import stock items from CSV"><button type="button" onClick={onClose}>Close</button></WorksheetHeading>
  <p>Required columns are Name, Family and Base unit. Code is optional and is generated from Name when blank. Optional standard columns are Length, Width, Thickness, Measurement unit, Grade, Finish, Supplier SKU, Barcode, Precision, Aliases and Conversions. Custom field columns can use the field name or code configured for that family.</p>
  <p>Use family and base unit names or codes exactly as they appear in Inventory. Conversions use <code>carton=24;box=12</code>.</p>
  <input type="file" accept=".csv,text/csv" onChange={event=>void load(event)}/>
  <ErrorText>{failure}</ErrorText>{notice&&<p role="status">{notice}</p>}
  {rows.length>0&&<>
   <p>{rows.length} CSV row(s) loaded. Import runs only when every row validates.</p>
   <div className="inv-table"><table><thead><tr><th>CSV row</th><th>Name</th><th>Family</th><th>Base unit</th><th>Status</th><th>Details</th></tr></thead>
    <tbody>{rows.map(row=><tr key={row.line}><td>{row.line}</td><td>{row.values.name}</td><td>{row.values.family}</td><td>{row.values.base_unit}</td><td>{row.status}</td><td>{row.error}</td></tr>)}</tbody></table></div>
   <button type="button" className="inv-primary" disabled={busy} onClick={()=>void importRows()}>{busy?"Importing…":"Validate and import"}</button>
  </>}
 </section>;
}

function flag(value:unknown){return value===true;}
