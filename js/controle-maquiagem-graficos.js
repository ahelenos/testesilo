/* V9.0 — gráficos SVG independentes, sem interpretar dados como HTML. */
(function(g){
"use strict";
const ns="http://www.w3.org/2000/svg";
function node(tag,attrs={},txt){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(txt!==undefined)el.textContent=txt;return el;}
const fmt=(n,d=0)=>Number(n).toLocaleString("pt-BR",{maximumFractionDigits:d});
function chart(container,rows,unit,monthly){
 container.replaceChildren();
 if(!rows.length){const p=document.createElement("p");p.className="cm-empty";p.textContent="Nenhum acabamento no período.";container.append(p);return;}
 const w=680,h=245,l=68,r=22,t=17,b=43,values=rows.map(x=>Math.max(0,Number(x[unit])||0)),peak=Math.max(1,...values);
 const x=i=>l+(rows.length===1?(w-l-r)/2:i*(w-l-r)/(rows.length-1)),y=v=>t+(h-t-b)*(1-v/peak);
 const svg=node("svg",{viewBox:`0 0 ${w} ${h}`,role:"img","aria-label":`${monthly?"Evolução mensal":"Evolução diária"} em ${unit==="volume"?"metros cúbicos":"peças"}`});
 for(let i=0;i<=4;i++){const val=peak*i/4,yy=y(val);svg.append(node("line",{x1:l,x2:w-r,y1:yy,y2:yy,stroke:"#e2e8f0"}),node("text",{x:l-8,y:yy+4,"text-anchor":"end","font-size":11,fill:"#64748b"},fmt(val,unit==="volume"?2:1)));}
 const color=unit==="volume"?"#16824e":"#2563eb";
 svg.append(node("polyline",{points:values.map((v,i)=>`${x(i)},${y(v)}`).join(" "),fill:"none",stroke:color,"stroke-width":2.6,"stroke-linejoin":"round"}));
 const step=Math.max(1,Math.ceil(rows.length/8));
 rows.forEach((row,i)=>{
  const c=node("circle",{cx:x(i),cy:y(values[i]),r:rows.length>80?2:3.5,fill:color});c.append(node("title",{},`${row.data}: ${fmt(values[i],3)} ${unit==="volume"?"m³":"peças"}`));svg.append(c);
  if(i%step===0||i===rows.length-1&&i%step>step/2)svg.append(node("text",{x:x(i),y:h-12,fill:"#64748b","text-anchor":"middle","font-size":10},monthly?row.data.slice(0,7).split("-").reverse().join("/"):row.data.slice(5).split("-").reverse().join("/")));
 });
 container.append(svg);
}
g.MaqCharts={chart};
})(globalThis);
