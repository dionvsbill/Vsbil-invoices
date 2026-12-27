/* Professional workspace navigation and progressive disclosure for the Vsbil cabinet designer. */
(function(){
"use strict";
document.addEventListener("DOMContentLoaded",()=>{
 const root=document.querySelector(".container"),app=document.querySelector(".app-container");
 if(!root||!app||document.getElementById("cw-workspace-nav"))return;
 const nav=document.createElement("nav");nav.id="cw-workspace-nav";nav.className="cw-workspace-nav";nav.setAttribute("aria-label","Cabinet design workspace");
 const tabs=[["design","Design & 3D"],["cutting","Cut list & sheets"],["production","Estimate & assembly"]];
 const activate=mode=>{
  root.classList.remove("cw-mode-design","cw-mode-cutting","cw-mode-production");
  root.classList.add("cw-mode-"+mode);
  nav.querySelectorAll("button").forEach(b=>{const active=b.dataset.mode===mode;b.classList.toggle("active",active);b.setAttribute("aria-current",active?"page":"false");});
  try{sessionStorage.setItem("vsbil-cabinet-workspace",mode);}catch(_){}
  if(mode==="design")window.dispatchEvent(new Event("resize"));
 };
 tabs.forEach(([mode,label])=>{const b=document.createElement("button");b.type="button";b.className="cw-tab";b.dataset.mode=mode;b.textContent=label;b.addEventListener("click",()=>activate(mode));nav.appendChild(b);});
 app.before(nav);
 document.querySelectorAll(".wardrobe-config .config-section").forEach((section,index)=>{
  const heading=section.querySelector("h3");if(!heading)return;
  if(index>0)section.classList.add("cw-collapsed");
  heading.setAttribute("role","button");heading.setAttribute("tabindex","0");heading.setAttribute("aria-expanded",index===0?"true":"false");
  const toggle=()=>{section.classList.toggle("cw-collapsed");heading.setAttribute("aria-expanded",section.classList.contains("cw-collapsed")?"false":"true");};
  heading.addEventListener("click",toggle);heading.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();toggle();}});
 });
 const wardrobeCanvas=document.getElementById("wardrobe-canvas");
 if(wardrobeCanvas&&!wardrobeCanvas.dataset.openControls){
  wardrobeCanvas.dataset.openControls="1";
  const hint=document.createElement("div");hint.className="cw-canvas-hint";hint.textContent="Select a door or drawer in the 3D model to open or close it";document.getElementById("wardrobe-canvas-container")?.appendChild(hint);
  const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
  let down=null;
  wardrobeCanvas.addEventListener("pointerdown",e=>{down={x:e.clientX,y:e.clientY};});
  wardrobeCanvas.addEventListener("pointerup",e=>{
   if(!down||Math.hypot(e.clientX-down.x,e.clientY-down.y)>6){down=null;return;}down=null;
   const runtime=window.vsCabinetRuntime;if(!runtime?.wardrobeGroup||!runtime.camera)return;
   const rect=wardrobeCanvas.getBoundingClientRect();pointer.x=((e.clientX-rect.left)/rect.width)*2-1;pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;
   raycaster.setFromCamera(pointer,runtime.camera);
   const hit=raycaster.intersectObjects(runtime.wardrobeGroup.children,true).find(x=>["door","drawer_front"].includes(x.object.userData?.type));
   if(!hit)return;
   const mesh=hit.object,data=mesh.userData;data.basePosition=data.basePosition||mesh.position.clone();data.baseRotation=data.baseRotation||mesh.rotation.clone();data.isOpen=!data.isOpen;
   const isDrawer=data.type==="drawer_front",targetPos=data.basePosition.clone(),targetRot=data.baseRotation.clone();
   if(isDrawer)targetPos.z+=data.isOpen?Math.max(100,(data.drawerDepth||runtime.wardrobeGroup.userData.depth||500)*.82):0;
   else targetRot.y+=(data.isOpen?(String(data.partId||"").endsWith("0")?-1:1)*1.15:0);
   const fromPos=mesh.position.clone(),fromRot=mesh.rotation.clone(),start=performance.now(),duration=260;
   const tray=isDrawer?runtime.wardrobeGroup.children.find(x=>x.userData?.type==="drawer_tray"&&x.userData.partId===String(data.partId||"").replace("drawer-front","drawer-tray")):null;
   const trayFrom=tray?.position.clone(),trayTo=tray?tray.userData.basePosition.clone().setZ(tray.userData.basePosition.z+(data.isOpen?Math.max(100,(data.drawerDepth||500)*.82):0)):null;
   const animate=now=>{const t=Math.min(1,(now-start)/duration),ease=1-Math.pow(1-t,3);mesh.position.lerpVectors(fromPos,targetPos,ease);mesh.rotation.set(fromRot.x+(targetRot.x-fromRot.x)*ease,fromRot.y+(targetRot.y-fromRot.y)*ease,fromRot.z+(targetRot.z-fromRot.z)*ease);if(tray&&trayFrom&&trayTo)tray.position.lerpVectors(trayFrom,trayTo,ease);if(t<1)requestAnimationFrame(animate);};
   requestAnimationFrame(animate);
  });
 }
 const production=document.querySelector(".summary");
 const actions=document.querySelector(".sheet-visualization .cp-actions");
 if(production&&actions){const wrap=document.createElement("div");wrap.className="cw-production-actions";wrap.appendChild(actions);production.insertBefore(wrap,production.firstChild);}
 let saved="design";try{saved=sessionStorage.getItem("vsbil-cabinet-workspace")||"design";}catch(_){}
 activate(tabs.some(t=>t[0]===saved)?saved:"design");
});
})();