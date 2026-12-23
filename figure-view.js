"use strict";

// Promote the live element to the top layer, never clone or reparent it:
// circuit workbenches and Bloch views retain their parent checks and event handlers.
const FigureView = (() => {
  const entries=new WeakMap();let active=null,pending=false,serial=0;
  const rules=[
    [".board,.cwb,.oc-view,.qmon-complete-diagram","circuit","Circuit workspace"],
    [".sphere-card,.fd-figure,.ns-pair figure,.sl-spheres > section,.sp-sphere","sphere","Bloch sphere"],
    [".mv-reliability","chart","Majority voting error rates"],
    [".hw-problem-picture,.or-work","chart","Problem and selected assignment"],
    [".opt-panel section:has(> .op-plot)","chart","Objective versus iteration"],
    [".dv-figure,.fd-hist,.prob,.qec-histogram,.ns-plot,.sv-bars","chart","Measurement or state distribution"],
    [".sp-figure","chart","Assertion circuit"],
    ["#matrix:has(table),#unitary-view:has(table),.sl-matrices > section,.fd-gate-inspector","matrix","State or gate matrix"]
  ];
  const visible=e=>e.isConnected&&!e.closest("[hidden]")&&e.getClientRects().length>0;
  const inTopLayer=e=>{try{return e.matches(":popover-open");}catch{return false;}};
  function title(host,fallback){
    return (host.querySelector("h2,h3,h4,h5,figcaption")?.textContent||host.getAttribute("aria-label")||fallback).trim();
  }
  function button(text,fn,cls){const b=document.createElement("button");b.type="button";b.className=cls||"";b.textContent=text;b.onclick=e=>{e.preventDefault();e.stopPropagation();fn();};return b;}
  function register(host,kind,fallback){
    if(!(host instanceof HTMLElement)||host.closest(".katex,.qm-math"))return;
    let entry=entries.get(host);
    if(!entry){
      entry={host,kind,fallback};entries.set(host,entry);
      host.dataset.figureKind=kind;
      const launch=document.createElement("div");launch.className="vf-launch";
      entry.button=button("Full screen",()=>open(host),"vf-open-button");
      entry.button.setAttribute("aria-haspopup","dialog");launch.append(entry.button);entry.launch=launch;
    }
    const heading=title(host,fallback);entry.button.setAttribute("aria-label","Full screen: "+heading);
    if(!host.contains(entry.launch)){
      const dock=host.querySelector(":scope > .board-head,:scope > .cwb-head,:scope > .oc-head,:scope > .card-head");
      if(dock)dock.append(entry.launch);else host.prepend(entry.launch);
    }
  }
  function scan(){
    pending=false;
    const root=document.getElementById("workspace");if(!root)return;
    for(const [selector,kind,fallback] of rules)for(const host of root.querySelectorAll(selector))register(host,kind,fallback);
    for(const graphic of root.querySelectorAll("svg[role=img],canvas,.decay-plot,.sp-outcome-chart")){
      if(graphic.closest(".katex,.qm-math,[data-figure-kind]"))continue;
      const host=graphic.matches(".sp-outcome-chart")?graphic:graphic.closest("figure")||graphic.parentElement;
      if(host===root||host.matches("main,body"))continue;
      register(host,graphic.matches(".bp-svg")?"sphere":"chart",graphic.getAttribute("aria-label")||"Scientific figure");
    }
    if(active){
      if(!visible(active.host)){close(false);return;}
      if(!active.host.contains(active.tools))active.host.prepend(active.tools);
      refreshScale();
    }
  }
  function schedule(records){
    // Animation redraws SVG paths frequently; their containing view is already registered.
    if(records?.every(r=>r.target.closest?.("svg,.vf-tools,.vf-launch")||(r.type==="childList"&&[...r.addedNodes,...r.removedNodes].every(n=>n.nodeType!==1||n.matches(".vf-tools,.vf-launch")))))return;
    if(!pending){pending=true;requestAnimationFrame(scan);}
  }
  function scalable(){return active?[...active.host.querySelectorAll(".ke-track,.oc-sheet")]:[];}
  function refreshScale(){
    if(!active)return;
    const nodes=scalable();active.zoomTools.hidden=!nodes.length;
    let scale=active.scale;
    if(active.fit&&nodes.length){
      active.host.style.setProperty("--vf-scale",1);
      scale=Math.min(1,...nodes.map(n=>n.parentElement.clientWidth/Math.max(1,n.scrollWidth)));
      scale=Math.max(.1,scale);
    }
    active.scale=scale;
    for(const n of nodes){n.classList.add("vf-scalable");active.scaled.add(n);}
    active.host.style.setProperty("--vf-scale",String(scale));
    const caption=Math.round(scale*100)+"%"+(active.fit?" · Fit width":"");
    if(active.zoomValue.textContent!==caption)active.zoomValue.textContent=caption;
    active.minus.disabled=scale<=.1;active.plus.disabled=scale>=3;
  }
  function setScale(value,fit=false){
    if(!active)return;active.scale=Math.max(.1,Math.min(3,value));active.fit=fit;refreshScale();
    for(const viewport of active.host.querySelectorAll(".ke-viewport,.oc-viewport"))viewport.scrollLeft=0;
  }
  function saveAttribute(host,key){return [key,host.getAttribute(key)];}
  function open(host){
    if(active?.host===host)return;if(active)close(false);
    const entry=entries.get(host);if(!entry||!visible(host))return;
    const tools=document.createElement("div"),name=document.createElement("strong"),zoomTools=document.createElement("div"),zoomValue=document.createElement("output");
    tools.className="vf-tools";zoomTools.className="vf-zoom-tools";name.textContent=title(host,entry.fallback);name.id="vf-title-"+(++serial);
    const leave=button("Exit full screen",()=>close(),"vf-close-button");leave.title="Exit full screen (Esc)";
    const minus=button("−",()=>setScale(active.scale/1.2)),plus=button("+",()=>setScale(active.scale*1.2));
    minus.setAttribute("aria-label","Zoom out");plus.setAttribute("aria-label","Zoom in");zoomValue.setAttribute("aria-label","Circuit zoom");
    zoomTools.append(minus,zoomValue,plus,button("Fit width",()=>setScale(1,true)),button("100%",()=>setScale(1)));
    const hint=document.createElement("span");hint.textContent="Esc to exit · same live view";hint.className="vf-exit-hint";
    tools.append(name,zoomTools,hint,leave);
    const attributes=["role","aria-modal","aria-labelledby","tabindex","popover"].map(k=>saveAttribute(host,k));
    active={host,entry,tools,zoomTools,zoomValue,minus,plus,leave,attributes,fit:entry.kind==="circuit",scale:1,scaled:new Set(),inert:[],fallback:[],scroll:[window.scrollX,window.scrollY],oldScale:host.style.getPropertyValue("--vf-scale"),focus:document.activeElement};
    host.classList.add("vf-expanded");host.setAttribute("role","dialog");host.setAttribute("aria-modal","true");host.setAttribute("aria-labelledby",name.id);host.tabIndex=-1;host.prepend(tools);
    document.documentElement.classList.add("vf-active");
    if(typeof host.showPopover==="function"){
      host.setAttribute("popover","manual");
      try{host.showPopover();}catch{host.removeAttribute("popover");}
    }
    if(!inTopLayer(host)){
      // Older browsers use a fixed-position view. Remove only ancestor constraints
      // that could clip it, and restore them on exit.
      for(let p=host.parentElement;p&&p!==document.body;p=p.parentElement){p.classList.add("vf-unclip");active.fallback.push(p);}
    }
    for(let child=host;child.parentElement;child=child.parentElement){
      for(const sibling of child.parentElement.children)if(sibling!==child&&!sibling.inert){sibling.inert=true;active.inert.push(sibling);}
      if(child.parentElement===document.body)break;
    }
    refreshScale();host.scrollTop=0;leave.focus({preventScroll:true});
  }
  function close(restoreFocus=true){
    if(!active)return;const old=active;active=null;
    if(typeof old.host.hidePopover==="function"&&inTopLayer(old.host))old.host.hidePopover();
    old.host.classList.remove("vf-expanded");old.tools.remove();
    old.host.style.removeProperty("--vf-scale");if(old.oldScale)old.host.style.setProperty("--vf-scale",old.oldScale);
    for(const [key,value] of old.attributes){if(value===null)old.host.removeAttribute(key);else old.host.setAttribute(key,value);}
    for(const n of old.scaled)n.classList.remove("vf-scalable");
    for(const n of old.inert)n.inert=false;
    for(const n of old.fallback)n.classList.remove("vf-unclip");
    document.documentElement.classList.remove("vf-active");
    if(restoreFocus){window.scrollTo(...old.scroll);const focus=visible(old.entry.button)?old.entry.button:old.focus;if(focus&&visible(focus))focus.focus({preventScroll:true});}
  }
  function keydown(e){
    if(!active)return;
    if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();close();return;}
    if(e.key!=="Tab")return;
    const focusable=[...active.host.querySelectorAll("button,a[href],input,select,textarea,[tabindex]")].filter(n=>!n.disabled&&n.tabIndex>=0&&visible(n));
    if(!focusable.length){e.preventDefault();active.host.focus();return;}
    const current=focusable.indexOf(document.activeElement),next=current+(e.shiftKey?-1:1);
    if(current<0||next<0||next>=focusable.length){e.preventDefault();focusable[current<0?(e.shiftKey?focusable.length-1:0):(next+focusable.length)%focusable.length].focus();}
  }
  function start(){
    scan();new MutationObserver(schedule).observe(document.getElementById("workspace"),{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
    document.addEventListener("keydown",keydown,true);
    window.addEventListener("hashchange",()=>close(false));window.addEventListener("pagehide",()=>close(false));
    window.addEventListener("resize",()=>{if(active)refreshScale();});
    document.addEventListener("focusin",e=>{if(active&&!active.host.contains(e.target))active.leave.focus({preventScroll:true});});
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
  return {scan,open,close};
})();
