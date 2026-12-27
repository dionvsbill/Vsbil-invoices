/* Vsbil sheet nesting and offcut tracker. Dimensions are millimetres. */
(function(){
"use strict";
const $=id=>document.getElementById(id), num=v=>Number(v)||0;
const esc=s=>String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let report=null,aiSuggestion=null;
function expandParts(){
 const out=[];
 (window.getCabinetParts?window.getCabinetParts():[]).forEach(p=>{
  for(let i=0;i<Math.max(0,Math.floor(num(p.quantity)));i++)out.push({id:p.id+"-"+(i+1),name:p.name,type:p.type,width:num(p.width),height:num(p.height),thickness:num(p.thickness),color:p.color||"#b9c6d3",canRotate:p.canRotate!==false});
 });
 return out;
}
function fitsInside(a,b){return a.x>=b.x-1e-7&&a.y>=b.y-1e-7&&a.x+a.w<=b.x+b.w+1e-7&&a.y+a.h<=b.y+b.h+1e-7;}
function prune(rects){
 const clean=rects.filter(r=>r.w>0.5&&r.h>0.5);
 for(let i=clean.length-1;i>=0;i--){
  for(let j=0;j<clean.length;j++){
   if(i!==j&&fitsInside(clean[i],clean[j])){clean.splice(i,1);break;}
  }
 }
 return clean;
}
function scoreFit(f,w,h){
 const dw=f.w-w,dh=f.h-h;
 return [Math.min(dw,dh),Math.max(dw,dh),f.w*f.h-w*h,f.y,f.x];
}
function compareScore(a,b){
 for(let i=0;i<a.length;i++){if(Math.abs(a[i]-b[i])>1e-7)return a[i]-b[i];}
 return 0;
}
function splitFreeRect(f,used){
 const right={x:used.x+used.w,y:f.y,w:f.x+f.w-(used.x+used.w),h:f.h};
 const bottom={x:f.x,y:used.y+used.h,w:used.w,h:f.y+f.h-(used.y+used.h)};
 const below={x:f.x,y:used.y+used.h,w:f.w,h:f.y+f.h-(used.y+used.h)};
 const side={x:used.x+used.w,y:f.y,w:f.x+f.w-(used.x+used.w),h:used.h};
 // Choose the guillotine split that leaves the larger minimum usable remnant dimension.
 const vertical=[right,bottom],horizontal=[side,below];
 const quality=list=>list.reduce((sum,r)=>sum+(r.w>0&&r.h>0?Math.min(r.w,r.h)**2:0),0);
 return quality(vertical)>=quality(horizontal)?vertical:horizontal;
}
function place(part,bin,kerf){
 let best=null;
 const orientations=[{w:part.width,h:part.height,rot:false}];
 if(part.canRotate&&part.width!==part.height)orientations.push({w:part.height,h:part.width,rot:true});
 bin.free.forEach((free,freeIndex)=>orientations.forEach(o=>{
  const packW=o.w+kerf,packH=o.h+kerf;
  if(packW>free.w+1e-7||packH>free.h+1e-7)return;
  const score=scoreFit(free,packW,packH);
  if(!best||compareScore(score,best.score)<0)best={free,freeIndex,o,packW,packH,score};
 }));
 if(!best)return false;
 const used={x:best.free.x,y:best.free.y,w:best.packW,h:best.packH};
 const remaining=[];
 bin.free.forEach((free,index)=>{
  if(index!==best.freeIndex){remaining.push(free);return;}
  remaining.push(...splitFreeRect(free,used));
 });
 bin.free=prune(remaining);
 Object.assign(part,{x:used.x,y:used.y,placedWidth:best.o.w,placedHeight:best.o.h,rotated:best.o.rot,sheetId:bin.id,packed:true,kerfAllowance:kerf});
 bin.parts.push(part);
 return true;
}
function usableOffcut(r){
 return r.w>=100&&r.h>=100&&(r.w*r.h)>=20000;
}
function optimize(){
 const sw=num($("sheet-width")?.value),sh=num($("sheet-height")?.value),kerf=Math.max(0,num($("kerf-width")?.value)),blade=Math.max(0,num($("blade-thickness")?.value));
 if(sw<=0||sh<=0)throw Error("Enter valid sheet dimensions in millimetres.");
 const all=expandParts();if(!all.length)throw Error("Generate wardrobe parts first.");
 const invalid=all.filter(p=>p.width<=0||p.height<=0||p.thickness<=0);
 if(invalid.length)throw Error("Invalid part dimensions: "+invalid.map(p=>p.name).join(", "));
 const rotateAllowed=$("cabinet-allow-rotation")?.checked===true;
 all.forEach(p=>p.canRotate=rotateAllowed);
 const groups=new Map();
 all.forEach(p=>{const k=String(p.thickness);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p);});
 const bins=[];let nextId=1,unplaced=[];
 groups.forEach((group,thickness)=>{
  group.sort((a,b)=>Math.max(b.width,b.height)-Math.max(a.width,a.height)||(b.width*b.height)-(a.width*a.height));
  group.forEach(part=>{
   let packed=false;
   // Try every previously opened sheet first, so small components use available remnants.
   for(const bin of bins){
    if(String(bin.thickness)===thickness&&place(part,bin,kerf)){packed=true;break;}
   }
   if(!packed){
    const bin={id:nextId++,thickness:Number(thickness),width:sw,height:sh,parts:[],free:[{x:0,y:0,w:sw,h:sh}]};
    if(place(part,bin,kerf)){bins.push(bin);packed=true;}
   }
   if(!packed)unplaced.push(part);
  });
 });
 const sheets=bins.map(bin=>{
  const offcuts=bin.free.map((r,i)=>({id:"S"+bin.id+"-R"+(i+1),x:r.x,y:r.y,width:r.w,height:r.h,area:r.w*r.h,reusable:usableOffcut(r)})).sort((a,b)=>b.area-a.area);
  const usedArea=bin.parts.reduce((sum,p)=>sum+p.width*p.height,0);
  const offcutArea=offcuts.filter(o=>o.reusable).reduce((sum,o)=>sum+o.area,0);
  const scrapArea=offcuts.filter(o=>!o.reusable).reduce((sum,o)=>sum+o.area,0);
  return {...bin,usedArea,offcuts,offcutArea,scrapArea,efficiency:usedArea/(sw*sh)*100,wasteArea:sw*sh-usedArea};
 });
 // Hard validation: no component can overlap another component on the same sheet.
 sheets.forEach(s=>{
  for(let i=0;i<s.parts.length;i++)for(let j=i+1;j<s.parts.length;j++){
   const a=s.parts[i],b=s.parts[j];
   const overlap=a.x<b.x+b.placedWidth-1e-7&&a.x+a.placedWidth>b.x+1e-7&&a.y<b.y+b.placedHeight-1e-7&&a.y+a.placedHeight>b.y+1e-7;
   if(overlap)throw Error("Cut plan validation failed: parts overlap on sheet "+s.id+".");
  }
 });
 report={sheets,unplaced,totalParts:all.length,placed:all.length-unplaced.length,sheetWidth:sw,sheetHeight:sh,kerf,blade,rotationAllowed,offcuts:sheets.flatMap(s=>s.offcuts.map(o=>({...o,sheetId:s.id,thickness:s.thickness})))};
 window.cutLayouts=sheets;window.vsCabinetPackingReport=report;return report;
}
function draw(sheet){
 const canvas=document.querySelector('.sheet-canvas[data-sheet-id="'+sheet.id+'"]');if(!canvas)return;
 const ctx=canvas.getContext("2d"),cw=canvas.width,ch=canvas.height,pad=55,scale=Math.min((cw-2*pad)/sheet.width,(ch-2*pad)/sheet.height),ox=(cw-sheet.width*scale)/2,oy=(ch-sheet.height*scale)/2;
 ctx.clearRect(0,0,cw,ch);ctx.fillStyle="#eadfcf";ctx.fillRect(ox,oy,sheet.width*scale,sheet.height*scale);ctx.strokeStyle="#263746";ctx.lineWidth=2;ctx.strokeRect(ox,oy,sheet.width*scale,sheet.height*scale);
 sheet.parts.forEach((p,i)=>{
  const x=ox+p.x*scale,y=oy+p.y*scale,w=p.placedWidth*scale,h=p.placedHeight*scale;
  ctx.fillStyle=p.color;ctx.fillRect(x,y,w,h);ctx.strokeStyle="#25384a";ctx.lineWidth=1.4;ctx.strokeRect(x,y,w,h);
  if(w>76&&h>34){ctx.save();ctx.beginPath();ctx.rect(x+2,y+2,w-4,h-4);ctx.clip();ctx.fillStyle="#17212b";ctx.textAlign="center";ctx.font="bold 12px Arial";ctx.fillText(p.name,x+w/2,y+h/2-4);ctx.font="10px Arial";ctx.fillText(p.placedWidth+" × "+p.placedHeight+" mm",x+w/2,y+h/2+11);ctx.restore();}
  else{ctx.fillStyle="#111";ctx.font="10px Arial";ctx.fillText(String(i+1),x+3,y+12);}
 });
 sheet.offcuts.forEach(o=>{
  const x=ox+o.x*scale,y=oy+o.y*scale,w=o.width*scale,h=o.height*scale;
  if(w<2||h<2)return;
  ctx.save();ctx.setLineDash([5,4]);ctx.strokeStyle=o.reusable?"#147d64":"#9b6b43";ctx.lineWidth=2;ctx.strokeRect(x+1,y+1,Math.max(0,w-2),Math.max(0,h-2));ctx.setLineDash([]);
  if(w>72&&h>25){ctx.fillStyle=o.reusable?"#075e4b":"#76543a";ctx.textAlign="center";ctx.font="bold 10px Arial";ctx.fillText((o.reusable?"OFFCUT ":"SCRAP ")+Math.round(o.width)+" × "+Math.round(o.height),x+w/2,y+h/2);}
  ctx.restore();
 });
 ctx.fillStyle="#172535";ctx.textAlign="center";ctx.font="bold 12px Arial";ctx.fillText("SHEET "+sheet.id+" · "+sheet.thickness+" mm board",cw/2,17);ctx.font="10px Arial";ctx.fillText(sheet.width+" × "+sheet.height+" mm",cw/2,ch-10);
}
function render(r){
 const root=$("sheets-container");root.innerHTML="";
 r.sheets.forEach(s=>{
  const card=document.createElement("div");card.className="sheet-canvas-container";
  card.innerHTML="<h4>Sheet "+s.id+" · "+s.thickness+" mm board <span>"+s.efficiency.toFixed(1)+"% part-area use</span></h4><canvas class='sheet-canvas' data-sheet-id='"+s.id+"' width='1100' height='720'></canvas><div class='sheet-stats'><div class='sheet-stat'><span>Parts placed</span><b>"+s.parts.length+"</b></div><div class='sheet-stat'><span>Reusable offcuts</span><b>"+s.offcuts.filter(o=>o.reusable).length+"</b></div><div class='sheet-stat'><span>Reusable area</span><b>"+(s.offcutArea/1e6).toFixed(3)+" m²</b></div><div class='sheet-stat'><span>Scrap area</span><b>"+(s.scrapArea/1e6).toFixed(3)+" m²</b></div></div>";
  root.appendChild(card);draw(s);
 });
 if(r.unplaced.length){const warning=document.createElement("div");warning.className="config-section";warning.style.border="2px solid #d97706";warning.innerHTML="<h3>Not placed ("+r.unplaced.length+")</h3>"+r.unplaced.map(p=>esc(p.name)+" — "+p.width+" × "+p.height+" mm").join("<br>")+"<p>These parts do not fit any available full sheet or remnant. They are excluded from the placed count.</p>";root.prepend(warning);}
 const totalArea=r.sheets.reduce((a,s)=>a+s.width*s.height,0),used=r.sheets.reduce((a,s)=>a+s.usedArea,0),offcuts=r.offcuts.filter(o=>o.reusable),offcutArea=offcuts.reduce((a,o)=>a+o.area,0),scrap=r.sheets.reduce((a,s)=>a+s.scrapArea,0),avg=r.sheets.length?r.sheets.reduce((a,s)=>a+s.efficiency,0)/r.sheets.length:0;
 const price=$("cabinet-sheet-cost")?num($("cabinet-sheet-cost").value):0,currency=$("cabinet-cost-currency")?.value||"GHS";
 $("summary-results").innerHTML="<div class='summary-item'><div class='summary-value'>"+r.sheets.length+"</div><div class='summary-label'>Full sheets required</div></div><div class='summary-item'><div class='summary-value'>"+r.placed+"/"+r.totalParts+"</div><div class='summary-label'>Parts placed</div></div><div class='summary-item'><div class='summary-value'>"+offcuts.length+"</div><div class='summary-label'>Reusable offcuts</div></div><div class='summary-item'><div class='summary-value'>"+avg.toFixed(1)+"%</div><div class='summary-label'>Part-area efficiency</div></div><div class='summary-item'><div class='summary-value'>"+(price?currency+" "+(price*r.sheets.length).toFixed(2):"Not set")+"</div><div class='summary-label'>Sheet purchase estimate</div></div><div class='summary-item'><div class='summary-value'>"+(offcutArea/1e6).toFixed(2)+" m²</div><div class='summary-label'>Reusable offcut area</div></div><div class='summary-item'><div class='summary-value'>"+(scrap/1e6).toFixed(2)+" m²</div><div class='summary-label'>Small scrap area</div></div><p style='grid-column:1/-1'>Kerf allowance: "+r.kerf+" mm. Blade thickness "+r.blade+" mm is recorded for reference; kerf is the material-loss setting. Reusable offcuts are shown separately from small scrap.</p>";
 const list=$("cut-list");if(list){
  const source=window.getCabinetParts?window.getCabinetParts():[];
  const placements=r.sheets.flatMap(sh=>sh.parts);
  list.innerHTML="<h3 class='card-title'>Editable component schedule</h3><p class='cw-table-note'>Change a component's dimensions or quantity and the sheet plan will recalculate. Add custom panels that are not part of the automatic wardrobe structure.</p><div class='cw-table-wrap'><table class='cw-cut-table'><thead><tr><th>Component</th><th>Width (mm)</th><th>Height (mm)</th><th>Thickness (mm)</th><th>Qty</th><th>Placement</th><th></th></tr></thead><tbody id='cw-cut-rows'>"+source.map(p=>{
   const placed=placements.filter(x=>x.id.startsWith(p.id+"-"));
   const sheetLabel=placed.length?[...new Set(placed.map(x=>"S"+x.sheetId))].join(", "):"Not placed";
   return "<tr data-part-row='"+esc(p.id)+"'><td><input data-field='name' value='"+esc(p.name)+"' aria-label='Component name'></td><td><input data-field='width' type='number' min='1' step='1' value='"+num(p.width)+"'></td><td><input data-field='height' type='number' min='1' step='1' value='"+num(p.height)+"'></td><td><input data-field='thickness' type='number' min='1' step='1' value='"+num(p.thickness)+"'></td><td><input data-field='quantity' type='number' min='1' step='1' value='"+Math.max(1,Math.floor(num(p.quantity)||1))+"'></td><td class='cw-placement'>"+sheetLabel+"</td><td><button type='button' data-remove-part='"+esc(p.id)+"' aria-label='Remove component'>×</button></td></tr>";
  }).join("")+"</tbody></table></div><button type='button' class='cw-add-part' id='cw-add-part'>+ Add custom component</button>";
  list.querySelectorAll("[data-part-row] input").forEach(input=>input.addEventListener("change",()=>{
   const row=input.closest("[data-part-row]"),part=source.find(p=>String(p.id)===row.dataset.partRow);if(!part)return;
   const field=input.dataset.field;
   if(field==="name")part.name=input.value.trim()||"Custom component";
   else if(field==="quantity")part.quantity=Math.max(1,Math.floor(num(input.value)));
   else part[field]=Math.max(1,num(input.value));
   calculateCuts();
  }));
  list.querySelectorAll("[data-remove-part]").forEach(button=>button.addEventListener("click",()=>{
   const next=source.filter(p=>String(p.id)!==button.dataset.removePart);window.setCabinetParts?.(next);calculateCuts();
  }));
  $("cw-add-part")?.addEventListener("click",()=>{
   const next=[...source,{id:"custom-"+Date.now(),name:"Custom panel",type:"custom",width:600,height:400,thickness:16,quantity:1,color:"#64748b",canRotate:true}];
   window.setCabinetParts?.(next);calculateCuts();
  });
  list.innerHTML+="<h3 class='card-title' style='margin-top:22px'>Reusable offcut inventory</h3>"+(offcuts.length?offcuts.map(o=>"<div class='cut-item'><b>Sheet "+o.sheetId+" · "+Math.round(o.width)+" × "+Math.round(o.height)+" mm</b><span class='cut-from'>"+o.thickness+" mm board · "+(o.area/1e6).toFixed(3)+" m² · "+o.id+"</span></div>").join(""):"<p>No offcuts meet the current reusable-size threshold.</p>");
 }
}
function calculateCuts(){
 try{$("viz-loading")?.classList.add("active");const r=optimize();render(r);$("viz-loading")?.classList.remove("active");const msg=r.unplaced.length?r.placed+" of "+r.totalParts+" parts placed; "+r.unplaced.length+" need attention.":"Validated: "+r.placed+" parts placed across "+r.sheets.length+" sheets with "+r.offcuts.filter(o=>o.reusable).length+" reusable offcuts.";window.showNotification?window.showNotification(msg,r.unplaced.length?"error":"success"):alert(msg);}
 catch(e){$("viz-loading")?.classList.remove("active");window.showNotification?window.showNotification(e.message,"error"):alert(e.message);}
}
function addAI(){
 if($("cabinet-ai-panel"))return;const panel=document.createElement("section");panel.id="cabinet-ai-panel";panel.className="card";panel.style.marginTop="24px";
 panel.innerHTML="<h2 class='card-title'>AI Cabinet Design Assistant</h2><label style='display:flex;gap:8px;align-items:center;margin:12px 0'><input id='cabinet-allow-rotation' type='checkbox'> Allow 90° rotation (only when board grain direction permits)</label><p>Ask AI to review the dimensions, shelf layout, material use and cut plan. AI advice is advisory; the measured cutting engine validates placement.</p><textarea id='cabinet-ai-prompt' rows='3' style='width:100%;padding:12px;border:1px solid #cbd5e1;border-radius:8px' placeholder='Describe the changes or ask for a design review…'></textarea><div class='controls'><button id='cabinet-ai-review' class='btn btn-primary' type='button'>Review design with AI</button><button id='cabinet-ai-apply' class='btn' type='button' disabled>Apply suggested dimensions</button></div><div id='cabinet-ai-result' style='white-space:pre-wrap;padding:14px;background:#f8fafc;border-radius:8px;margin-top:12px'>AI review not started.</div><div class='config-grid' style='margin-top:12px'><div class='config-group'><label>Supplier price per sheet</label><input id='cabinet-sheet-cost' type='number' min='0' step='.01' placeholder='Enter actual price'></div><div class='config-group'><label>Currency</label><select id='cabinet-cost-currency'><option>GHS</option><option>USD</option><option>NGN</option><option>GBP</option></select></div></div>";
 $("summary")?.after(panel);if(!$("summary"))$("summary-results")?.parentElement?.after(panel);
 $("cabinet-ai-review").onclick=reviewAI;$("cabinet-ai-apply").onclick=applyAI;$("cabinet-sheet-cost").oninput=()=>{if(report)render(report);};
}
async function reviewAI(){
 const btn=$("cabinet-ai-review"),out=$("cabinet-ai-result"),client=window.supabase;if(!client?.functions?.invoke){out.textContent="AI is not connected. The measured calculator remains available.";return;}
 const config={width:num($("wardrobe-width").value),height:num($("wardrobe-height").value),depth:num($("wardrobe-depth").value),boardThickness:num($("material-thickness").value),shelfCount:num($("shelf-count").value),shelfPositions:$("shelf-positions").value,dividerCount:num($("divider-count").value),dividerPositions:$("divider-positions").value,doorStyle:$("door-style").value,backPanel:$("back-panel-type").value,material:window.getWardrobeConfig?.().materialType,sheetWidth:num($("sheet-width").value),sheetHeight:num($("sheet-height").value),kerf:num($("kerf-width").value),parts:expandParts().map(p=>({name:p.name,width:p.width,height:p.height,thickness:p.thickness}))};
 btn.disabled=true;out.textContent="AI is analysing the cabinet specification and cut layout…";
 try{const result=await client.functions.invoke("cabinet-design-assistant",{body:{task:"review",prompt:$("cabinet-ai-prompt").value,configuration:config,packing:report?{sheetCount:report.sheets.length,efficiency:report.sheets.map(s=>s.efficiency),unplaced:report.unplaced.map(p=>p.name)}:null}});if(result.error)throw result.error;const d=result.data||{};if(d.error)throw Error(d.error);aiSuggestion=d;out.textContent=d.review||d.message||"AI returned no review text.";$("cabinet-ai-apply").disabled=!d.suggestedConfiguration;}catch(e){out.textContent="AI review could not run: "+(e.message||"Service unavailable")+". The measured cut optimizer remains usable.";}finally{btn.disabled=false;}
}
function applyAI(){
 const c=aiSuggestion?.suggestedConfiguration;if(!c)return;const fields={width:"wardrobe-width",height:"wardrobe-height",depth:"wardrobe-depth",shelfCount:"shelf-count",dividerCount:"divider-count"};
 Object.keys(fields).forEach(k=>{if(Number.isFinite(Number(c[k]))&&Number(c[k])>0)$(fields[k]).value=String((k==="width"||k==="height"||k==="depth")&&window.toCurrentUnit?window.toCurrentUnit(Number(c[k])):Number(c[k]));});
 if(window.generateWardrobe)window.generateWardrobe();calculateCuts();$("cabinet-ai-result").textContent+="\n\nSuggested values applied. Verify every measurement before cutting.";
}
function exportPlans(){
 if(!report){alert("Calculate cuts first.");return;}
 const sheets=report.sheets.map(s=>"<section><h2>Sheet "+s.id+" — "+s.width+" × "+s.height+" mm · "+s.thickness+" mm board</h2><svg viewBox='0 0 "+s.width+" "+s.height+"'><rect width='"+s.width+"' height='"+s.height+"' fill='#f4ecdf' stroke='#111' stroke-width='3'/>"+s.parts.map(p=>"<g><rect x='"+p.x+"' y='"+p.y+"' width='"+p.placedWidth+"' height='"+p.placedHeight+"' fill='"+p.color+"' fill-opacity='.7' stroke='#111' stroke-width='2'/><text x='"+(p.x+p.placedWidth/2)+"' y='"+(p.y+p.placedHeight/2)+"' font-size='24' text-anchor='middle'>"+esc(p.name)+"</text></g>").join("")+s.offcuts.map(o=>"<g><rect x='"+o.x+"' y='"+o.y+"' width='"+o.width+"' height='"+o.height+"' fill='none' stroke='"+(o.reusable?"#147d64":"#9b6b43")+"' stroke-dasharray='12 8' stroke-width='3'/><text x='"+(o.x+o.width/2)+"' y='"+(o.y+o.height/2)+"' font-size='20' text-anchor='middle'>"+(o.reusable?"OFFCUT ":"SCRAP ")+Math.round(o.width)+" × "+Math.round(o.height)+"</text></g>").join("")+"</svg><p>Parts: "+s.parts.length+" · Reusable offcuts: "+s.offcuts.filter(o=>o.reusable).length+" · Part-area efficiency: "+s.efficiency.toFixed(1)+"%</p></section>").join("");
 const w=window.open("","_blank");if(!w){alert("Allow pop-ups to print the sheet drawings.");return;}
 w.document.write("<!doctype html><html><head><title>Vsbil measured cutting plan</title><style>body{font:14px Arial;margin:20px}section{page-break-after:always}svg{width:100%;height:auto;border:1px solid #aaa}@media print{body{margin:10mm}}</style></head><body><h1>Measured plywood cutting plan</h1><p>All dimensions in mm. Green dashed regions are reusable offcuts; brown dashed regions are small scrap. Confirm grain direction, saw kerf, edge treatment and site measurements before cutting.</p>"+sheets+"</body></html>");w.document.close();w.print();
}
document.addEventListener("DOMContentLoaded",function(){
 addAI();const b=document.createElement("button");b.type="button";b.className="btn btn-success";b.textContent="Print / Export measured sheet plans";b.onclick=exportPlans;$("sheets-container")?.parentElement?.appendChild(b);
 window.calculateCuts=calculateCuts;
 const cutButton=$("calculate-cuts-btn");
 cutButton?.addEventListener("click",event=>{event.preventDefault();event.stopImmediatePropagation();calculateCuts();},true);
});
})();