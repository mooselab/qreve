"use strict";
const BlochPlot=(()=>{
  const views=new WeakMap(),ns="http://www.w3.org/2000/svg",tau=2*Math.PI;
  let serial=0;
  function project([x,y,z],az,el){
    const along=x*Math.cos(az)+y*Math.sin(az);
    return [-x*Math.sin(az)+y*Math.cos(az),Math.sin(el)*along-Math.cos(el)*z,Math.cos(el)*along+Math.sin(el)*z];
  }
  function unproject([x,y,z],az,el){
    const along=y*Math.sin(el)+z*Math.cos(el);
    return [along*Math.cos(az)-x*Math.sin(az),along*Math.sin(az)+x*Math.cos(az),-y*Math.cos(el)+z*Math.sin(el)];
  }
  // Screen position determines a point on one hemisphere, not a shorter Bloch vector.
  function surfaceVector(x,y,side,az,el){
    const length=Math.hypot(x,y);if(length>1){x/=length;y/=length;}
    return unproject([x,y,(side<0?-1:1)*Math.sqrt(Math.max(0,1-x*x-y*y))],az,el);
  }
  const svg=(tag,atts,text)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(atts))n.setAttribute(k,v);if(text!==undefined)n.textContent=text;return n;};
  function draw(host,options){
    const data=views.get(host)||{az:.72,el:.31,mode:"view",id:"bp"+(++serial)};
    views.set(host,data);data.opts=options;
    if(!data.s||!host.contains(data.s)){
      const s=svg("svg",{class:"bp-svg",viewBox:"0 0 340 294",tabindex:"0",role:"img"});data.s=s;host.replaceChildren(s);
      if(options.onVectorChange){
        const bar=document.createElement("div");bar.className="bp-tools";bar.setAttribute("role","group");bar.setAttribute("aria-label","Bloch sphere interaction");
        const button=(label,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.onclick=fn;bar.append(b);return b;};
        data.view=button("Rotate view",()=>{data.mode="view";paint(data);});
        data.prepare=button("Prepare state",()=>{data.mode="state";paint(data);});
        button("Reset view",()=>{data.az=.72;data.el=.31;paint(data);});
        data.help=document.createElement("p");data.help.className="bp-help";host.prepend(bar);host.append(data.help);
      }
      s.onkeydown=e=>{const key=e.key;if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home"].includes(key))return;
        e.preventDefault();if(key==="Home"){data.az=.72;data.el=.31;}
        else if(data.mode==="state"&&data.opts.onVectorChange){
          const [x,y,z]=data.opts.vector;let theta=Math.acos(Math.max(-1,Math.min(1,z))),phi=Math.atan2(y,x);
          if(key==="ArrowLeft"||key==="ArrowRight")phi+=(key==="ArrowRight"?1:-1)*Math.PI/36;
          else theta=Math.max(0,Math.min(Math.PI,theta+(key==="ArrowUp"?-1:1)*Math.PI/36));
          data.opts.onVectorChange([Math.sin(theta)*Math.cos(phi),Math.sin(theta)*Math.sin(phi),Math.cos(theta)]);
        }else if(key==="ArrowLeft"||key==="ArrowRight")data.az+=(key==="ArrowRight"?1:-1)*.16;
        else data.el=Math.min(1.48,Math.max(-1.48,data.el+(key==="ArrowUp"?.12:-.12)));paint(data);};
      const local=e=>{const p=s.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(s.getScreenCTM().inverse());};
      const prepare=e=>{const p=local(e),d=data.drag;data.opts.onVectorChange(surfaceVector((p.x-d.dx-169)/100,(p.y-d.dy-142)/100,d.side,data.az,data.el));};
      s.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();
        const handle=!!e.target.closest(".bp-state-handle"),edit=!!data.opts.onVectorChange&&(data.mode==="state"||handle);
        if(edit){const p=local(e),[x,y,z]=project(data.opts.vector,data.az,data.el);data.drag={type:"state",side:z<0?-1:1,dx:handle?p.x-169-100*x:0,dy:handle?p.y-142-100*y:0};}
        else data.drag={type:"view",x:e.clientX,y:e.clientY,az:data.az,el:data.el};
        s.setPointerCapture(e.pointerId);if(edit&&!handle)prepare(e);
      };
      s.onpointermove=e=>{const d=data.drag;if(!d)return;
        if(d.type==="state"){prepare(e);return;}
        data.az=d.az+(e.clientX-d.x)*.01;data.el=Math.max(-1.48,Math.min(1.48,d.el-(e.clientY-d.y)*.007));paint(data);};
      s.onpointerup=s.onpointercancel=s.onlostpointercapture=()=>{data.drag=null;};
    }
    paint(data);
  }
  function paint(d){
    const {vector:v,previous,trail=[],label="Bloch vector"}=d.opts,R=100,cx=169,cy=142;
    const pos=w=>{const [x,y,z]=project(w,d.az,d.el);return [cx+R*x,cy+R*y,z];};
    const s=d.s,root=svg("g",{}),id=d.id,len=Math.hypot(...v);
    s.dataset.blochVector=JSON.stringify(v);s.dataset.blochCamera=JSON.stringify([d.az,d.el]);s.dataset.interaction=d.mode;
    const editable=!!d.opts.onVectorChange;
    if(d.view){d.view.setAttribute("aria-pressed",String(d.mode==="view"));d.prepare.setAttribute("aria-pressed",String(d.mode==="state"));
      d.help.textContent=d.mode==="view"?"Drag the sphere to orbit; this does not change the state. Drag the red handle to prepare a new state.":"Drag or tap to prepare a pure state on the sphere. Rotate the view first to reach the other side. Arrow keys adjust the state; Home resets only the view.";}
    s.setAttribute("aria-label",label+": X "+v[0].toFixed(3)+", Y "+v[1].toFixed(3)+", Z "+v[2].toFixed(3)+", length "+len.toFixed(3)+". "+(editable&&d.mode==="state"?"Drag or use arrow keys to prepare a new state.":"Drag or use the arrow keys to orbit the camera.")+" Home resets the view.");
    const defs=svg("defs",{}),grad=svg("radialGradient",{id,cx:".32",cy:".22",r:".88"});
    for(const [offset,color] of [[0,"#fff"],[.65,"#edf5ff"],[1,"#c5d8ec"]])grad.append(svg("stop",{offset,"stop-color":color}));
    defs.append(grad);root.append(defs,svg("circle",{cx,cy,r:R,class:"bp-shell",fill:"url(#"+id+")"}));
    function curve(fn){
      for(const half of [-1,1]){
        let cmd="",last=false;
        for(let i=0;i<=96;i++){const [x,y,z]=pos(fn(i*tau/96)),on=half*z>=-.018;
          if(on)cmd+=(last?"L":"M")+x.toFixed(2)+" "+y.toFixed(2);last=on;}
        root.append(svg("path",{d:cmd,class:half<0?"bp-grid bp-far":"bp-grid"}));
      }
    }
    for(const z of [-.68,0,.68])curve(t=>[Math.sqrt(1-z*z)*Math.cos(t),Math.sqrt(1-z*z)*Math.sin(t),z]);
    for(const a of [0,Math.PI/4,Math.PI/2,3*Math.PI/4])curve(t=>[Math.cos(a)*Math.cos(t),Math.sin(a)*Math.cos(t),Math.sin(t)]);
    for(const [axis,name] of [[[1,0,0],"X |+⟩"],[[0,1,0],"Y |+i⟩"],[[0,0,1],"Z |0⟩"],[[0,0,-1],"|1⟩"]]){
      const [x,y]=pos(axis.map(k=>1.06*k)),[lx,ly]=pos(axis.map(k=>1.19*k));
      root.append(svg("line",{x1:cx,y1:cy,x2:x,y2:y,class:"bp-axis"}),svg("text",{x:lx,y:ly+(axis[2]<0?9:-2),class:"bp-label","text-anchor":axis[2]?"middle":lx<cx?"end":"start"},name));
    }
    if(trail.length>1)root.append(svg("polyline",{class:"bp-trail",points:trail.map(w=>pos(w).slice(0,2).join(",")).join(" ")}));
    if(previous){const [x,y]=pos(previous);root.append(svg("line",{class:"bp-before",x1:cx,y1:cy,x2:x,y2:y}),svg("circle",{cx:x,cy:y,r:3.5,class:"bp-old-tip"}));}
    const [x,y]=pos(v),a=Math.atan2(y-cy,x-cx);
    root.append(svg("circle",{cx,cy,r:2.5,class:"bp-origin"}));
    if(len>1e-8&&Math.hypot(x-cx,y-cy)>6){
      root.append(svg("line",{x1:cx,y1:cy,x2:x,y2:y,class:"bp-vector"}));
      const p=k=>[x-10*Math.cos(a+k),y-10*Math.sin(a+k)].join(",");
      root.append(svg("polygon",{points:x+","+y+" "+p(.43)+" "+p(-.43),class:"bp-tip"}));
    }else root.append(svg("circle",{cx:x,cy:y,r:4,class:"bp-tip"}));
    if(editable){const handle=svg("g",{class:"bp-state-handle"});handle.append(svg("circle",{cx:x,cy:y,r:14,fill:"transparent"}),svg("circle",{cx:x,cy:y,r:5.5,class:"bp-state-knob"}),svg("title",{},"Drag to prepare a new pure state"));root.append(handle);}
    root.append(svg("text",{x:169,y:282,"text-anchor":"middle",class:"bp-meta"},"|r| = "+len.toFixed(3)+(len<1e-8?"   ·   maximally mixed":"")));
    s.replaceChildren(root);
  }
  return {draw,project,unproject,surfaceVector};
})();
if(typeof module!=="undefined")module.exports=BlochPlot;
