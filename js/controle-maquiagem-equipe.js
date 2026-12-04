/* V9.0.1 — Equipe diária e produtividade, sem controle de horas. */
(function(g){
"use strict";
const known=r=>r.quantidade_colaboradores!==null&&r.quantidade_colaboradores!==undefined;
const comparable=r=>known(r)&&Number(r.quantidade_colaboradores)>0&&r.producao_disponivel===true;
function status(r){
 if(!known(r))return "Equipe não informada";
 if(!r.producao_disponivel)return "Produção ainda não importada";
 if(Number(r.quantidade_colaboradores)===0)return Number(r.quantidade)>0?"Equipe zero com produção — revisar":"Equipe zero";
 return "Produtividade calculada";
}
function calculate(rows){
 const registered=rows.filter(known),valid=rows.filter(comparable),production=rows.filter(r=>Number(r.quantidade)>0);
 const sum=(rs,k)=>rs.reduce((a,r)=>a+Number(r[k]||0),0);
 const total=sum(registered,"quantidade_colaboradores"),den=sum(valid,"quantidade_colaboradores");
 return {registered:registered.length,total,average:registered.length?total/registered.length:null,den,
  pieces:den?sum(valid,"quantidade")/den:null,volume:den?sum(valid,"volume")/den:null,
  valid,production:production.length,covered:production.filter(known).length,validProduction:production.filter(comparable).length};
}
function create(ctx){
 const {$,el,button,fmt,date,rpc,today,errorText,isAdmin,refresh,calendarRefresh}=ctx;
 let rows=[],by=new Map(),current=null,seq=0,formSeq=0,loaded=false,busy=false,pendingSeq=0;
 const f=(n,d=2)=>n===null||n===undefined?"—":fmt(n,d);
 const filtered=q=>!!(q&&(q.p_excluidos||["obra","produto","grupo","secao","peca"].some(k=>q["p_"+k])));
 const values=r=>comparable(r)?[Number(r.quantidade)/Number(r.quantidade_colaboradores),Number(r.volume)/Number(r.quantidade_colaboradores)]:[null,null];
 function plot(id,valid,k){
  const box=$(id);box.replaceChildren();
  if(!valid.length){box.append(el("p","Nenhum dia com produtividade calculável.","cm-empty"));return;}
  const ns="http://www.w3.org/2000/svg",svg=(tag,attrs,text)=>{const n=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([a,b])=>n.setAttribute(a,b));if(text!==undefined)n.textContent=text;return n;};
  const w=680,h=245,l=64,r=24,t=16,b=42,vals=valid.map(row=>values(row)[k]),max=Math.max(1,...vals),color=k?"#16824e":"#2563eb";
  const x=i=>l+(valid.length===1?(w-l-r)/2:i*(w-l-r)/(valid.length-1)),y=v=>t+(h-t-b)*(1-v/max);
  const out=svg("svg",{viewBox:`0 0 ${w} ${h}`,role:"img","aria-label":k?"Volume por colaborador":"Peças por colaborador"});
  for(let i=0;i<=4;i++){const v=max*i/4,yy=y(v);out.append(svg("line",{x1:l,x2:w-r,y1:yy,y2:yy,stroke:"#e2e8f0"}),svg("text",{x:l-8,y:yy+4,"text-anchor":"end","font-size":11,fill:"#64748b"},f(v)));}
  out.append(svg("polyline",{points:vals.map((v,i)=>`${x(i)},${y(v)}`).join(" "),fill:"none",stroke:color,"stroke-width":2.5}));
  const step=Math.max(1,Math.ceil(valid.length/8));
  valid.forEach((row,i)=>{const dot=svg("circle",{cx:x(i),cy:y(vals[i]),r:valid.length>80?2:4,fill:color});dot.append(svg("title",{},`${date(row.data)}: ${f(vals[i])} ${k?"m³/homem":"peças/homem"}`));out.append(dot);if(i%step===0)out.append(svg("text",{x:x(i),y:h-12,fill:"#64748b","text-anchor":"middle","font-size":10},date(row.data).slice(0,5)));});
  box.append(out);
 }
 function clear(message="Consultando equipe…"){
  ++seq;rows=[];by=new Map();loaded=false;current=null;
  for(const k of ["teamAvg","teamPQ","teamPV","teamTotal","teamCoverage"])$(k).textContent="—";
  $("teamProgress").value=0;$("teamBasis").textContent="";$("teamStatus").textContent=message;
  $("teamChartQ").replaceChildren();$("teamChartV").replaceChildren();$("teamCsv").disabled=true;
  $("teamPrintRows").replaceChildren();$("teamPrintInfo").textContent=message;
 }
 function render(){
  const a=calculate(rows);
  $("teamStatus").textContent=(filtered(current)?"Filtros de peças não se aplicam à produtividade: os indicadores abaixo representam toda a equipe no período. ":"")+(a.registered?"":"Nenhum lançamento de equipe no período.");
  $("teamAvg").textContent=f(a.average,1);$("teamTotal").textContent=a.registered?fmt(a.total):"—";
  $("teamPQ").textContent=f(a.pieces);$("teamPV").textContent=f(a.volume);
  $("teamCoverage").textContent=a.production?`${fmt(a.covered/a.production*100,1)}% · ${a.covered} de ${a.production} dias com acabamento têm equipe informada`:"Sem dias com acabamento para medir cobertura";
  $("teamProgress").value=a.production?a.covered/a.production*100:0;
  $("teamBasis").textContent=`Produtividade: ${a.valid.length} dia(s) comparáveis · ${fmt(a.den)} homem-dia no divisor. ${a.validProduction} de ${a.production} dias com acabamento são calculáveis. Dias sem equipe ou sem produção disponível não entram no cálculo.`;
  plot("teamChartQ",a.valid,0);plot("teamChartV",a.valid,1);
  $("teamCsv").disabled=false;
  preparePrint();
 }
 async function load(q,revision){
  clear();const token=seq;current={...q};
  try{const d=await rpc("maq_equipe_consultar",{p_inicio:q.p_inicio,p_fim:q.p_fim});if(token!==seq)return;
   if(revision!==undefined&&d.revisao!==undefined&&String(d.revisao)!==String(revision))throw Error("Os dados mudaram durante a consulta. Consulte novamente.");
   rows=d.dias||[];by=new Map(rows.map(r=>[r.data,r]));loaded=true;render();calendarRefresh();
  }catch(e){if(token===seq){clear("Equipe indisponível: "+errorText(e));calendarRefresh();}}
 }
 function dayInfo(iso){return loaded?by.get(iso):null;}
 function dayText(iso,production){
  if(!loaded)return "";
  const r=by.get(iso);
  if(!r||!known(r))return production||r&&Number(r.quantidade)>0?"Equipe não informada":"";
  return `${fmt(r.quantidade_colaboradores)} colab.`;
 }
 function appendDay(b,iso,production,q){
  const text=dayText(iso,production);if(!text)return;
  const r=by.get(iso);b.append(el("span",text,known(r||{})?"maq-team-day":"maq-team-missing"));
  if(r&&known(r)){b.classList.add("has-team");if(!filtered(q)&&comparable(r)){const [a,v]=values(r);b.append(el("span",`${f(a)} p/h · ${f(v)} m³/h`,"maq-team-day"));}}
 }
 function detail(iso,q){
  if(!loaded)return "Equipe indisponível.";
  const r=by.get(iso);
  if(!r||!known(r))return "Equipe não informada.";
  const [a,v]=values(r);return `${fmt(r.quantidade_colaboradores)} colaborador(es) · ${status(r)}${a!==null?` · ${f(a)} peças/homem · ${f(v)} m³/homem (equipe inteira)`:""}${r.observacoes?" · "+r.observacoes:""}`;
 }
 function tableRow(r){
  const [a,v]=values(r);return [date(r.data),r.producao_disponivel?fmt(r.quantidade):"—",r.producao_disponivel?fmt(r.volume,3):"—",known(r)?fmt(r.quantidade_colaboradores):"—",f(a),f(v),status(r)];
 }
 function preparePrint(){
  $("teamPrintRows").replaceChildren();
  if(!loaded)return;
  $("teamPrintInfo").textContent=`Equipe inteira · ${date(current.p_inicio)} a ${date(current.p_fim)} · independente de filtros de peças.`;
  for(const row of rows){const tr=el("tr");tableRow(row).forEach(v=>tr.append(el("td",v)));$("teamPrintRows").append(tr);}
 }
 function exportDaily(){
  if(!loaded)return;
  const csv=v=>'"'+String(v).replace(/"/g,'""')+'"';
  const header=["Data","Peças","Volume (m³)","Colaboradores","Peças/homem","m³/homem","Situação"];
  // Valores numéricos sem separador de milhares para facilitar leitura em Excel pt-BR.
  const out=[header.map(csv).join(";"),...rows.map(r=>{
   const [a,v]=values(r),num=(n,d)=>n===null?"":Number(n).toFixed(d).replace(".",",");
   return [date(r.data),r.producao_disponivel?num(r.quantidade,0):"",r.producao_disponivel?num(r.volume,3):"",known(r)?num(r.quantidade_colaboradores,0):"",num(a,2),num(v,2),status(r)].map(csv).join(";");
  })].join("\r\n");
  const url=URL.createObjectURL(new Blob(["\uFEFF"+out],{type:"text/csv;charset=utf-8"})),a=el("a");a.href=url;a.download=`maquiagem_produtividade_${current.p_inicio}_${current.p_fim}.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 let formRow=null,formReady=false;
 function setBusy(flag){busy=flag;$("teamSave").disabled=flag||!formReady;$("teamRemove").disabled=flag||!formReady||!formRow||!known(formRow);$("teamDate").disabled=flag;$("teamCount").disabled=flag||!formReady;$("teamObs").disabled=flag||!formReady;document.querySelectorAll('#teamDialog [data-close]').forEach(b=>b.disabled=flag);}
 async function readDate(){
  const token=++formSeq,iso=$("teamDate").value;formReady=false;formRow=null;$("teamCount").value="";$("teamObs").value="";$("teamError").textContent="";$("teamFormInfo").textContent="Consultando lançamento…";setBusy(false);
  if(!iso||iso>today()||iso<"1900-01-01"){$("teamFormInfo").textContent="Informe uma data válida até hoje.";return;}
  try{const d=await rpc("maq_equipe_consultar",{p_inicio:iso,p_fim:iso});if(token!==formSeq||!$("teamDialog").open)return;
   formRow=d.dias?.[0]||null;formReady=true;$("teamCount").value=formRow&&known(formRow)?String(formRow.quantidade_colaboradores):"";$("teamObs").value=formRow?.observacoes||"";
   $("teamFormInfo").textContent=formRow&&known(formRow)?"Lançamento existente. Você pode corrigir ou remover.":"Ainda não há equipe informada para esta data.";setBusy(false);
  }catch(e){if(token===formSeq){$("teamError").textContent=errorText(e);$("teamFormInfo").textContent="Não foi possível consultar a data.";setBusy(false);}}
 }
 function open(iso=today()){if(!isAdmin()||busy)return;$("teamDate").max=today();$("teamDate").value=iso;if(!$("teamDialog").open)$("teamDialog").showModal();readDate();}
 async function save(remove){
  if(!isAdmin()||busy||!formReady)return;
  const raw=$("teamCount").value,q=Number(raw),iso=$("teamDate").value;
  if(remove&&!confirm("Remover este lançamento? A data ficará sem equipe informada; o histórico será preservado."))return;
  if(!remove&&(raw===""||!Number.isInteger(q)||q<0||q>10000)){$("teamError").textContent="Informe uma quantidade inteira de 0 a 10.000.";return;}
  if(!remove&&q===0&&Number(formRow?.quantidade)>0&&!confirm("Há produção registrada nesta data. Confirma equipe igual a zero? A produtividade ficará indisponível."))return;
  setBusy(true);$("teamError").textContent="";
  try{await rpc("maq_equipe_salvar",{p_data:iso,p_quantidade:remove?null:q,p_observacoes:$("teamObs").value,p_revisao:formRow?.updated_at||null});$("teamDialog").close();await refresh();if($("pendingDialog").open)await pending();}
  catch(e){$("teamError").textContent=errorText(e);}finally{setBusy(false);}
 }
 const pendingKey="maq_equipe_inicio_v901";
 function openPending(){
  if(!isAdmin())return;let start="2026-12-04";try{start=localStorage.getItem(pendingKey)||start;}catch(_){}
  $("pendingStart").max=today();$("pendingStart").value=start>today()?today():start;$("pendingDialog").showModal();pending();
 }
 async function pending(){
  const token=++pendingSeq,ini=$("pendingStart").value,out=$("pendingRows");$("pendingError").textContent="";out.replaceChildren(el("p","Consultando…"));
  try{if(!ini||ini>today()||ini<"1900-01-01"||(Date.parse(today())-Date.parse(ini))/864e5>3660)throw Error("Informe um período de até 3.660 dias.");
   try{localStorage.setItem(pendingKey,ini);}catch(_){}
   const d=await rpc("maq_equipe_consultar",{p_inicio:ini,p_fim:today()});if(token!==pendingSeq)return;out.replaceChildren();
   const items=(d.dias||[]).filter(r=>Number(r.quantidade)>0&&(!known(r)||Number(r.quantidade_colaboradores)===0));
   if(!items.length)out.append(el("p","Nenhuma equipe pendente no intervalo."));
   else{out.append(el("p",`${items.length} dia(s) para conferir.`));for(const r of items){const item=el("div");item.append(el("strong",date(r.data)),el("p",`${fmt(r.quantidade)} peças · ${fmt(r.volume,3)} m³ · ${status(r)}`),button("Informar equipe",()=>open(r.data)));out.append(item);}}
  }catch(e){if(token===pendingSeq){out.replaceChildren();$("pendingError").textContent=errorText(e);}}
 }
 $("teamBtn").onclick=()=>open();$("teamPending").onclick=openPending;$("teamCsv").onclick=exportDaily;
 $("teamDate").onchange=readDate;$("teamForm").onsubmit=e=>{e.preventDefault();save(false);};$("teamRemove").onclick=()=>save(true);
 $("pendingForm").onsubmit=e=>{e.preventDefault();pending();};$("teamDialog").addEventListener("cancel",e=>{if(busy)e.preventDefault();});$("teamDialog").addEventListener("close",()=>{++formSeq;formReady=false;});
 clear("Selecione um período.");
 return {load,clear,dayInfo,appendDay,detail,open,preparePrint};
}
g.MaqEquipe={create,calculate,known,comparable,status};
})(globalThis);
