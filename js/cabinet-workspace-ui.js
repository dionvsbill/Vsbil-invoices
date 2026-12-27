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
 const production=document.querySelector(".summary");
 const actions=document.querySelector(".sheet-visualization .cp-actions");
 if(production&&actions){const wrap=document.createElement("div");wrap.className="cw-production-actions";wrap.appendChild(actions);production.insertBefore(wrap,production.firstChild);}
 let saved="design";try{saved=sessionStorage.getItem("vsbil-cabinet-workspace")||"design";}catch(_){}
 activate(tabs.some(t=>t[0]===saved)?saved:"design");
});
})();