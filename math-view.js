/* Local KaTeX typography with native MathML fallback; no CDN or formula evaluation. */
"use strict";
const QuantumMath = (() => {
  const ns="http://www.w3.org/1998/Math/MathML";
  function node(tag,...children){
    const out=document.createElementNS(ns,tag);out.append(...children.flat());return out;
  }
  const row=(...xs)=>node("mrow",...xs), num=x=>node("mn",String(x)), op=x=>node("mo",x);
  const id=(x,upright=false)=>{const out=node("mi",x);if(upright)out.setAttribute("mathvariant","normal");return out;};
  const fraction=(a,b)=>node("mfrac",a,b), power=(a,b)=>node("msup",a,b);
  const ket=x=>row(op("|"),/[0-9]/.test(String(x))?num(x):id(x),op("⟩"));
  const call=(name,arg)=>row(id(name,true),op("("),arg,op(")"));
  const dagger=x=>power(id(x),op("†"));
  const phase=x=>power(id("e",true),x);
  function scalar(value){
    const s=String(value).trim(),parts=s.split(/ (\+|−) /);
    if(parts.length>1)return row(...parts.map((v,i)=>i%2?op(v):scalar(v)));
    if(s.startsWith("≈"))return row(op("≈"),scalar(s.slice(1)));
    if(s.startsWith("−")||s.startsWith("-"))return row(op("−"),scalar(s.slice(1)));
    const q=s.split("/");if(q.length===2&&/^\d+$/.test(q[1]))return fraction(scalar(q[0]),num(q[1]));
    const m=/^(\d+(?:\.\d+)?)?(i)?(?:√(\d+))?$/.exec(s);
    if(m&&m[0])return row(...(m[1]?[num(m[1])]:[]),...(m[2]?[id("i",true)]:[]),...(m[3]?[node("msqrt",num(m[3]))]:[]));
    return node("mtext",s);
  }
  function matrix(rows){
    const table=node("mtable",...rows.map(r=>node("mtr",...r.map(x=>node("mtd",typeof x==="string"||typeof x==="number"?scalar(x):x)))));
    table.setAttribute("columnspacing","0.9em");table.setAttribute("rowspacing","0.45em");
    return row(op("["),table,op("]"));
  }
  const escapeTex=s=>String(s).replace(/[\\{}_$%&#~^]/g,c=>({"\\":"\\textbackslash{}","~":"\\textasciitilde{}","^":"\\textasciicircum{}"})[c]||"\\"+c);
  const symbols={"θ":"\\theta ","φ":"\\phi ","ψ":"\\psi ","α":"\\alpha ","β":"\\beta ","π":"\\pi ","ρ":"\\rho ","†":"\\dagger ","′":"\\prime ","−":"-","≈":"\\approx ","⟩":"\\rangle ","⟨":"\\langle ","×":"\\times ","⊗":"\\otimes "};
  const symbolText=s=>[...s].map(c=>symbols[c]||escapeTex(c)).join("");
  function toLatex(n){
    const cs=[...n.children],body=()=>cs.map(toLatex).join(" ");
    switch(n.localName){
      case "mfrac":return "\\frac{"+toLatex(cs[0])+"}{"+toLatex(cs[1])+"}";
      case "msup":return "{"+toLatex(cs[0])+"}^{"+toLatex(cs[1])+"}";
      case "msqrt":return "\\sqrt{"+body()+"}";
      case "mtable":return "\\begin{matrix}"+cs.map(r=>[...r.children].map(toLatex).join(" & ")).join(" \\\\ ")+"\\end{matrix}";
      case "mtext":return "\\text{"+escapeTex(n.textContent)+"}";
      case "mi":{const text=n.textContent.endsWith("′")?symbolText(n.textContent.slice(0,-1))+"^{\\prime}":symbolText(n.textContent);return n.getAttribute("mathvariant")==="normal"?"\\mathrm{"+text+"}":text;}
      case "mn":return escapeTex(n.textContent);
      case "mo":return ({"[":"\\left[","]":"\\right]","(":"\\left(",")":"\\right)"})[n.textContent]||symbolText(n.textContent);
      default:return body();
    }
  }
  function tex(source,label,block=false){
    const out=document.createElement("span");out.className="qm-math qm-tex";out.dataset.latex=source;
    if(label){out.setAttribute("role","math");out.setAttribute("aria-label",label);}
    if(typeof katex==="undefined"){out.textContent=label||source;out.dataset.mathFallback="true";return out;}
    try{katex.render(source,out,{displayMode:block,output:"htmlAndMathml",throwOnError:true,trust:false,strict:"error",maxSize:20,maxExpand:200});}
    catch(error){out.textContent=label||source;out.dataset.mathError=error.message;}
    return out;
  }
  function math(content,label,block=false){
    if(typeof katex!=="undefined")return tex(toLatex(content),label,block);
    const out=node("math",content);out.classList.add("qm-math");out.setAttribute("display",block?"block":"inline");
    if(label)out.setAttribute("aria-label",label);return out;
  }
  // Keep ordinary prose intact; only these unambiguous notations are replaced.
  function tokens(text){
    const s=String(text),out=[];let at=0;
    for(const m of s.matchAll(/\\\(([\s\S]*?)\\\)|([A-Za-zΑ-Ωα-ω])†|e\^\{([iφgπ\d/+−.\s-]+)\}/g)){
      if(m.index>at)out.push({text:s.slice(at,m.index)});
      out.push(m[1]!==undefined?{latex:m[1]}:m[2]?{adjoint:m[2]}:{exponent:m[3]});at=m.index+m[0].length;
    }
    if(at<s.length)out.push({text:s.slice(at)});return out;
  }
  function prose(text,doc=document){
    const out=doc.createDocumentFragment();
    for(const token of tokens(text)){
      if(token.text!==undefined){out.append(token.text);continue;}
      if(token.latex!==undefined){out.append(tex(token.latex));continue;}
      if(token.adjoint){
        const span=doc.createElement("span"),sup=doc.createElement("sup");span.className="qm-adjoint";
        span.title=token.adjoint+" dagger: conjugate transpose";sup.textContent="†";span.append(token.adjoint,sup);out.append(span);
      }else{
        const chars=t=>row(...[...t.trim()].filter(c=>c!==" ").map(c=>/\d/.test(c)?num(c):id(c,c==="i"))),parts=token.exponent.split("/");
        out.append(math(phase(parts.length===2?fraction(chars(parts[0]),chars(parts[1])):chars(token.exponent)),"e to the power "+token.exponent));
      }
    }
    return out;
  }
  function setText(target,text){target.replaceChildren(prose(text,target.ownerDocument));}
  return {node,row,num,id,op,fraction,power,ket,call,dagger,phase,scalar,matrix,math,tex,toLatex,prose,setText,tokens};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=QuantumMath;
