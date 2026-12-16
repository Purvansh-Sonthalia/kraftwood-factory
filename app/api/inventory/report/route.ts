import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { z } from "zod";
import { inventoryServerClient } from "@/lib/inventory/server";
import { inventoryDesktopMessage, isMobileInventoryRequest } from "@/lib/inventory/device";
import { buildReport, resolvePeriod, validateReport, type Fact, type ReportResult } from "@/lib/inventory/report";

export const runtime = "nodejs";
const inputs = z.object({ org:z.string().uuid(), report:z.unknown(), format:z.enum(["json","csv","xlsx","pdf","pdf-preview"]).default("json"),
  offset:z.number().int().min(0).max(20000).default(0) });
function safeText(value: string) {
  return /^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? "'" + value : value;
}
function csvCell(value: string) {
  return '"' + value.replaceAll('"','""') + '"';
}
function renderCsv(result: ReportResult) {
  return "\uFEFF" + [
    result.columns.map((c)=>csvCell(safeText(c.title))).join(","),
    ...[...result.rows,result.totals].map(row=>result.columns.map(c=>csvCell(c.numeric ? row[c.field] ?? "" : safeText(row[c.field] ?? ""))).join(",")),
  ].join("\r\n");
}
async function renderExcel(result: ReportResult) {
  const book=new ExcelJS.Workbook();
  const sheet=book.addWorksheet("Inventory report",{views:[{state:"frozen",ySplit:1}]});
  sheet.columns=result.columns.map((c)=>({header:c.title,key:c.field,width:Math.max(16,Math.min(40,c.title.length+3))}));
  sheet.getRow(1).font={bold:true};
  for (const row of [...result.rows,result.totals]) {
    const output=sheet.addRow(result.columns.map(c=>{
      const value=row[c.field] ?? "";
      return c.numeric && value && Number.isFinite(Number(value)) ? Number(value) : value;
    }));
    output.eachCell((cell,index)=>{
      if(typeof cell.value!=="number")return;
      const fraction=(row[result.columns[index-1].field]??"").split(".")[1];
      cell.numFmt=fraction?"0."+"0".repeat(fraction.length):"0";
    });
  }
  sheet.lastRow!.font={bold:true};
  return new Uint8Array(await book.xlsx.writeBuffer());
}
async function renderPdf(result: ReportResult,title: string,landscape: boolean) {
  if(result.rows.length>5000) throw new Error("PDF supports up to 5,000 detail rows. Narrow the period or export as Excel or CSV.");
  const doc=new PDFDocument({size:"A4",layout:landscape?"landscape":"portrait",margin:30,autoFirstPage:true});
  const chunks: Uint8Array[]=[];
  const done=new Promise<Uint8Array>((resolve,reject)=>{
    doc.on("data",(part:Uint8Array)=>chunks.push(part));
    doc.on("end",()=>resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error",reject);
  });
  doc.font("Helvetica-Bold").fontSize(14).text(title,{width:doc.page.width-60});
  const perPanel=landscape?12:8;
  doc.fontSize(8);
  for(let start=0;start<result.columns.length;start+=perPanel) {
    if(start) doc.addPage();
    const columns=result.columns.slice(start,start+perPanel);
    const width=(doc.page.width-60)/columns.length;
    function draw(cells:string[],header=false) {
      doc.font(header?"Helvetica-Bold":"Helvetica");
      const y=doc.y;
      const height=Math.min(58,Math.max(16,...cells.map(cell=>doc.heightOfString(cell,{width:width-6})+6)));
      for(const [i,value] of cells.entries())
        doc.text(value,32+i*width,y+3,{width:width-6,height:height-4,ellipsis:true});
      doc.x=30;doc.y=y+height;
      doc.strokeColor("#dddddd").moveTo(30,doc.y).lineTo(doc.page.width-30,doc.y).stroke();
    }
    const headers=columns.map(c=>c.title);
    draw(headers,true);
    for(const row of [...result.rows,result.totals]) {
      if(doc.y+60>doc.page.maxY()){doc.addPage();draw(headers,true);}
      const values=columns.map(c=>row[c.field]??"");
      if(row===result.totals && !values[0]) values[0]="Total";
      draw(values,row===result.totals);
    }
  }
  doc.end();
  return done;
}

export async function POST(request: Request) {
  if(isMobileInventoryRequest(request.headers))return new Response(inventoryDesktopMessage,{status:403});
  const client=inventoryServerClient(request);
  if (!client) return new Response("Sign in required.",{status:401});
  try {
    const {org,report:input,format,offset}=inputs.parse(await request.json());
    const meta=await client.rpc("inventory_report_fields",{org});
    if(meta.error) return new Response(meta.error.message,{status:meta.error.code==="42501"?403:400});
    const report=validateReport(input,meta.data??{});
    const period=resolvePeriod(report);
    const candidates=[...(report.filterMode==="all"?report.filters:[]),...report.drillFilters];
    const scope=Object.fromEntries(candidates.filter(f=>f.op==="eq"&&["voucher_id","variant_id","location_id","site_id","item_id"].includes(f.field)
      &&z.string().uuid().safeParse(f.value).success).map(f=>[f.field,f.value]));
    const response=await client.rpc("inventory_report_facts",{org,source:report.source,from_day:period.from??null,to_day:period.to??null,basis:report.basis,scope});
    if(response.error) return new Response(response.error.message,{status:response.error.code==="42501"?403:400});
    const result=buildReport(report,(response.data??[]) as Fact[],meta.data??{});
    if(format==="json") return Response.json({...result,rows:result.rows.slice(offset,offset+100),details:result.details.slice(offset,offset+100)},
      {headers:{"Cache-Control":"private, no-store"}});
    const filename="kraftwood-inventory-"+report.source+"."+(format==="pdf-preview"?"pdf":format);
    const body=format==="csv" ? renderCsv(result) : format==="xlsx" ? await renderExcel(result)
      : await renderPdf(result,report.title || "Kraftwood Inventory · " + report.source,report.orientation==="landscape");
    if(format==="pdf-preview")return new Response(Uint8Array.from(body as Uint8Array),{
      headers:{"Content-Type":"application/pdf","Content-Disposition":'inline; filename="'+filename+'"',"Cache-Control":"private, no-store"},
    });
    const log=await client.rpc("inventory_note_export",{org,format,source:report.source,row_count:result.count});
    if(log.error) throw new Error(log.error.message);
    const mime={csv:"text/csv; charset=utf-8",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",pdf:"application/pdf"}[format];
    return new Response(typeof body==="string" ? body : Uint8Array.from(body),{
      headers:{"Content-Type":mime,"Content-Disposition":'attachment; filename="'+filename+'"',"Cache-Control":"private, no-store"},
    });
  } catch(e) {
    return new Response(e instanceof Error ? e.message : "Report could not be generated.",{status:400});
  }
}
