/* V9.0.1 — Controle de Maquiagem */
(()=>{
"use strict";
const $=id=>document.getElementById(id),sb=window.supabaseClient, I=window.MaqImport;
const fields=["peca","obra","produto","grupo","secao","data","quantidade","volume_unitario"];
const groups=["obra","produto","grupo","secao"];
const state={admin:false,query:null,page:0,data:null,seq:0,cal:"",file:null,preview:null,fileSeq:0,importBusy:false,record:null,action:"",hist:0,histSeq:0,day:"",daySeq:0};
const fmt=(v,d=0)=>Number(v||0).toLocaleString("pt-BR",{minimumFractionDigits:d,maximumFractionDigits:d});
const date=s=>String(s||"").split("-").reverse().join("/");
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=String(txt);if(cls)n.className=cls;return n;};
function button(txt,fn,cls="btn secondary"){const n=el("button",txt,cls);n.type="button";n.addEventListener("click",fn);return n;}
function msg(t="",err=false){$("message").textContent=t;$("message").classList.toggle("is-error",err);}
function errorText(e){return e?.message||"Não foi possível concluir a operação.";}
async function rpc(name,args){const {data,error}=await sb.rpc(name,args);if(error)throw error;return data;}
function today(){const f=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());const p=Object.fromEntries(f.map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}`;}
function lastDay(m){const [y,mo]=m.split("-").map(Number);return `${m}-${String(new Date(Date.UTC(y,mo,0)).getUTCDate()).padStart(2,"0")}`;}
function changeMonth(m,delta){const [y,mo]=m.split("-").map(Number);return new Date(Date.UTC(y,mo-1+delta,1)).toISOString().slice(0,7);}
function clearFilters(){groups.forEach(k=>$(k).value="");$("peca").value="";$("deleted").checked=false;}
function range(year=false){const t=today();$("start").value=year?t.slice(0,4)+"-01-01":t.slice(0,7)+"-01";$("end").value=year?t.slice(0,4)+"-12-31":lastDay(t.slice(0,7));}
function readQuery(){
 const a=I.isoDate($("start").value),b=I.isoDate($("end").value);
 if(a>b||(Date.parse(b)-Date.parse(a))/864e5>3660)throw Error("Informe um intervalo válido de até 3.660 dias.");
 return {p_inicio:a,p_fim:b,...Object.fromEntries(groups.map(k=>["p_"+k,$(k).value])),p_peca:$("peca").value.trim(),p_excluidos:state.admin&&$("deleted").checked};
}
function filterInfo(q){return `Período: ${date(q.p_inicio)} a ${date(q.p_fim)}${groups.filter(k=>q["p_"+k]).map(k=>" · "+q["p_"+k]).join("")}${q.p_peca?" · Peça: "+q.p_peca:""}${q.p_excluidos?" · REGISTROS EXCLUÍDOS (fora dos indicadores operacionais)":""}`;}
function options(data,q){for(const k of groups){const select=$(k);select.replaceChildren(new Option(k==="obra"||k==="secao"?"Todas":"Todos",""));const values=[...new Set([...(data.opcoes?.[k]||[]),q["p_"+k]].filter(Boolean))];values.sort((a,b)=>a.localeCompare(b,"pt-BR"));for(const v of values)select.add(new Option(v,v));select.value=q["p_"+k];}}
async function query(reset=true){
 let q;try{q=reset||!state.query?readQuery():state.query;}catch(e){msg(errorText(e),true);return;}
 if(reset){state.page=0;state.cal=q.p_inicio.slice(0,7);}
 const seq=++state.seq,page=state.page;
 team.clear();
 msg("Consultando registros…");$("exportBtn").disabled=true;$("printBtn").disabled=true;
 $("prevPage").disabled=true;$("nextPage").disabled=true;
 try{
  const d=await rpc("maq_consultar",{...q,p_pagina:page,p_limite:50});if(seq!==state.seq)return;
  if(page>0&&page*50>=Number(d.total)){state.page=Math.max(0,Math.ceil(d.total/50)-1);return await query(false);}
  state.query=q;state.data=d;options(d,q);render();await team.load(q,d.revisao);if(seq!==state.seq)return;
  msg(d.total?"":"Nenhum registro encontrado para os filtros informados.");
 }catch(e){if(seq===state.seq){state.data=null;state.query=null;clearResults();team.clear("Consulta indisponível.");msg(errorText(e),true);}}
 finally{if(seq===state.seq){$("exportBtn").disabled=!state.data;$("printBtn").disabled=!state.data;}}
}
function clearResults(){for(const k of ["kQty","kVol","kAvgQ","kAvgV","kDays","kAvgPiece","pageLabel","filterInfo","recordsInfo"])$(k).textContent="—";for(const k of ["dailyChart","monthlyChart","calendar","groupRows","distribution","records"])$(k).replaceChildren();}
function render(){
 const d=state.data,q=state.query,n=Number(d.quantidade),v=Number(d.volume),days=Number(d.dias);
 const vals=q.p_excluidos?["—","—","—","—","—","—"]:[fmt(n),fmt(v,3)+" m³",days?fmt(n/days,1):"—",days?fmt(v/days,3):"—",fmt(days),n?fmt(v/n,3):"—"];
 ["kQty","kVol","kAvgQ","kAvgV","kDays","kAvgPiece"].forEach((k,i)=>$(k).textContent=vals[i]);
 $("filterInfo").textContent=filterInfo(q);
 renderCharts();renderCalendar();renderGroups();renderRecords();
}
function renderCharts(){if(!state.data)return;const d=state.data,active=!state.query.p_excluidos;MaqCharts.chart($("dailyChart"),active?d.diario:[],$("chartUnit").value,false);MaqCharts.chart($("monthlyChart"),active?d.mensal:[],$("chartUnit").value,true);}
function renderCalendar(){
 if(!state.data)return;const q=state.query,m=state.cal,[y,mo]=m.split("-").map(Number),container=$("calendar");
 $("calLabel").textContent=new Date(Date.UTC(y,mo-1,1)).toLocaleDateString("pt-BR",{timeZone:"UTC",month:"long",year:"numeric"});
 $("calPrev").disabled=m<=q.p_inicio.slice(0,7);$("calNext").disabled=m>=q.p_fim.slice(0,7);
 container.replaceChildren();for(const w of ["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"])container.append(el("span",w,"maq-week"));
 const offset=(new Date(Date.UTC(y,mo-1,1)).getUTCDay()+6)%7;for(let i=0;i<offset;i++)container.append(el("span"));
 const by=new Map((q.p_excluidos?[]:state.data.diario).map(x=>[x.data,x]));
 for(let d=1;d<=Number(lastDay(m).slice(-2));d++){
  const iso=`${m}-${String(d).padStart(2,"0")}`,r=by.get(iso),outside=iso<q.p_inicio||iso>q.p_fim;
  const b=button("",()=>openDay(iso,r),"maq-day"+(r?" has-data":"")+(outside?" outside":""));const e=team.dayInfo(iso);b.disabled=outside||q.p_excluidos||(!r&&!e&&!(state.admin&&iso<=today()));
  b.append(el("strong",d),el("span",r?`${fmt(r.quantidade)} peças`:"—"));if(r)b.append(el("span",fmt(r.volume,3)+" m³"));if(!outside&&!q.p_excluidos)team.appendDay(b,iso,!!r,q);
  b.setAttribute("aria-label",date(iso)+(r?`: ${r.quantidade} peças, ${fmt(r.volume,3)} metros cúbicos`:outside?" fora do período":" sem registros")+(!outside&&!q.p_excluidos&&e?` · ${team.detail(iso,q)}`:""));container.append(b);
 }
}
function td(tr,v){tr.append(el("td",v));}
function renderGroups(){
 if(!state.data)return;
 const k=$("groupBy").value,all=state.query.p_excluidos?[]:state.data.categorias.filter(x=>x.tipo===k),u=$("chartUnit").value;
 const sorted=[...all].sort((a,b)=>Number(b[u])-Number(a[u])||a.nome.localeCompare(b.nome,"pt-BR"));
 $("distribution").replaceChildren();$("groupRows").replaceChildren();
 const max=Math.max(1,...sorted.map(x=>Number(x[u])));
 for(const r of sorted.slice(0,10)){
  const row=el("div",undefined,"maq-bar-row"),track=el("div",undefined,"maq-track"),bar=el("div",undefined,"maq-bar");bar.style.width=`${100*Number(r[u])/max}%`;if(u==="volume")bar.style.background="#16824e";track.append(bar);row.append(el("span",r.nome),track,el("strong",fmt(r[u],u==="volume"?3:0)+(u==="volume"?" m³":"")));$("distribution").append(row);
 }
 for(const r of sorted){const tr=el("tr");td(tr,r.nome);td(tr,fmt(r.quantidade));td(tr,fmt(r.volume,3));td(tr,fmt(r.dias));const t=el("td");t.append(button("Ver peças",()=>{restoreFilterInputs();$(k).value=r.nome;query(true);}));tr.append(t);$("groupRows").append(tr);}
 if(!sorted.length){const tr=el("tr"),t=el("td","Sem dados para esta classificação.");t.colSpan=5;tr.append(t);$("groupRows").append(tr);}
}
function restoreFilterInputs(){if(!state.query)return;const q=state.query;$("start").value=q.p_inicio;$("end").value=q.p_fim;groups.forEach(k=>$(k).value=q["p_"+k]);$("peca").value=q.p_peca;$("deleted").checked=q.p_excluidos;}
function renderRecords(){
 const d=state.data,body=$("records");body.replaceChildren();
 for(const r of d.registros){const tr=el("tr");td(tr,date(r.data));td(tr,r.peca+(r.manual?" · corrigida":"")+(r.separado?" · separada":""));for(const k of groups)td(tr,r[k]);td(tr,fmt(r.quantidade));td(tr,fmt(r.volume_unitario,3));td(tr,fmt(r.volume_total,3));
  if(state.admin){const t=el("td"),wrap=el("div",undefined,"maq-actions");if(r.excluido)wrap.append(button("Recuperar",()=>openRecord(r,"recuperar")));else wrap.append(button("Editar",()=>openRecord(r,"editar")),button("Excluir",()=>openRecord(r,"excluir")));t.append(wrap);tr.append(t);}body.append(tr);
 }
 if(!d.registros.length){const tr=el("tr"),t=el("td","Nenhum registro encontrado.");t.colSpan=state.admin?10:9;tr.append(t);body.append(tr);}
 const total=Number(d.total),first=total?state.page*50+1:0,last=Math.min(total,(state.page+1)*50);
 $("recordsInfo").textContent=`${fmt(first)}–${fmt(last)} de ${fmt(total)} registros${state.query.p_excluidos?" excluídos":""}. PDF e CSV incluem os registros filtrados, respeitando os limites de exportação.`;
 $("pageLabel").textContent=`Página ${state.page+1} de ${Math.max(1,Math.ceil(total/50))}`;$("prevPage").disabled=state.page===0;$("nextPage").disabled=last>=total;
}
async function openDay(iso,r){
 const seq=++state.daySeq;state.day=iso;$("dayTitle").textContent=date(iso);$("daySummary").textContent=`${r?`${fmt(r.quantidade)} peças · ${fmt(r.volume,3)} m³`:"Sem registros de acabamento no filtro"} · ${team.detail(iso,state.query)}`;$("dayTeam").disabled=iso>today()||state.query.p_excluidos;const body=$("dayRows");body.replaceChildren(el("p","Consultando…"));$("dayDialog").showModal();
 try{const d=await rpc("maq_consultar",{...state.query,p_inicio:iso,p_fim:iso,p_pagina:0,p_limite:50});if(seq!==state.daySeq)return;body.replaceChildren();const list=el("div",undefined,"maq-day-list");for(const x of d.registros){const item=el("div");item.append(el("strong",`${x.peca} · ${x.produto}`),el("p",`${x.obra} · ${x.grupo} · ${x.secao} · ${fmt(x.quantidade)} peça(s) · ${fmt(x.volume_total,3)} m³`));list.append(item);}if(!d.registros.length)list.append(el("p","Nenhum registro no filtro deste dia."));body.append(list);if(d.total>50)body.append(el("p","Exibindo 50 registros. Use o botão abaixo para consultar todos."));}
 catch(e){if(seq===state.daySeq)body.replaceChildren(el("p",errorText(e),"maq-error"));}
}
const csvCell=(v,protect=true)=>{let s=String(v??"");if(protect&&/^[\s\u0000-\u001f]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
async function exportCsv(){
 if(!state.query||!state.data)return;const q={...state.query},btn=$("exportBtn"),revision=state.data.revisao;btn.disabled=true;msg("Preparando exportação…");
 try{
  const rows=[["Data","Peça","Obra","Produto","Grupo","Seção","Quantidade","Volume unitário (m³)","Volume total (m³)"].map(x=>csvCell(x)).join(";")];let page=0,total=0;
  do{const d=await rpc("maq_consultar",{...q,p_pagina:page,p_limite:1000});if(String(d.revisao)!==String(revision))throw Error("Os dados mudaram. Atualize a consulta antes de exportar.");total=Number(d.total);
   if(total>50000)throw Error("Mais de 50.000 registros. Reduza o período para exportar.");
   for(const r of d.registros)rows.push([date(r.data),r.peca,r.obra,r.produto,r.grupo,r.secao,r.quantidade,fmt(r.volume_unitario,3).replace(/\./g,""),fmt(r.volume_total,3).replace(/\./g,"")].map((x,i)=>csvCell(x,i<6)).join(";"));page++;
  }while(page*1000<total);
  const url=URL.createObjectURL(new Blob(["\uFEFF"+rows.join("\r\n")],{type:"text/csv;charset=utf-8"}));const a=el("a");a.href=url;a.download=`maquiagem_${q.p_inicio}_${q.p_fim}.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);msg("CSV exportado.");
 }catch(e){msg(errorText(e),true);}finally{btn.disabled=!state.data;}
}
async function printReport(){
 if(!state.query||!state.data)return;
 const q={...state.query},revision=state.data.revisao,btn=$("printBtn"),body=$("printRows");
 btn.disabled=true;msg("Preparando relatório…");
 try{
  body.replaceChildren();let page=0,total=0;
  do{
   const d=await rpc("maq_consultar",{...q,p_pagina:page,p_limite:1000});
   if(String(d.revisao)!==String(revision)||!state.query||JSON.stringify(q)!==JSON.stringify(state.query))throw Error("Os dados ou filtros mudaram. Atualize a consulta.");
   total=Number(d.total);
   if(total>5000)throw Error("O relatório PDF comporta até 5.000 registros. Reduza o período ou exporte o CSV.");
   for(const r of d.registros){const tr=el("tr");for(const v of [date(r.data),r.peca,r.obra,r.produto,r.grupo,r.secao,fmt(r.quantidade),fmt(r.volume_unitario,3),fmt(r.volume_total,3)])td(tr,v);body.append(tr);}
   page++;
  }while(page*1000<total);
  $("printInfo").textContent=filterInfo(q)+` · ${fmt(total)} registros`;
  team.preparePrint();document.body.classList.add("maq-print-ready");msg("");window.print();
 }catch(e){msg(errorText(e),true);}
 finally{document.body.classList.remove("maq-print-ready");body.replaceChildren();btn.disabled=!state.data;}
}
function invalidatePreview(){state.preview=null;$("preview").classList.add("hidden");$("confirmPreview").checked=false;$("importError").textContent="";}
function openImport(){if(!state.admin)return;$("importForm").reset();state.file=null;state.fileSeq++;invalidatePreview();$("fileInfo").textContent="";$("importDialog").showModal();}
async function readFile(){
 const seq=++state.fileSeq;invalidatePreview();state.file=null;const f=$("importFile").files[0];if(!f){$("fileInfo").textContent="";return;}
 $("fileInfo").textContent="Lendo arquivo…";$("previewBtn").disabled=true;
 try{if(f.size>10*1024*1024)throw Error("Máximo de 10 MB.");const b=await f.arrayBuffer(),p=I.parseBuffer(b,window.XLSX),hash=await I.hash(b);if(seq!==state.fileSeq)return;
  state.file={...p,name:f.name,hash};$("importStart").value=p.min;$("importEnd").value=p.max;$("complete").checked=false;
  $("fileInfo").textContent=`${fmt(p.rows.length)} linhas · ${fmt(p.quantity)} peças · ${fmt(p.volume,3)} m³ · ${fmt(p.repeated)} ocorrências adicionais idênticas (serão mantidas).`;
 }catch(e){if(seq===state.fileSeq){$("importError").textContent=errorText(e);$("fileInfo").textContent="Arquivo não aceito.";}}
 finally{if(seq===state.fileSeq)$("previewBtn").disabled=false;}
}
function importArgs(){const f=state.file;if(!f)throw Error("Selecione um arquivo válido.");if(!$("complete").checked)throw Error("Confirme que a exportação cobre todo o período.");
 const a=I.isoDate($("importStart").value),b=I.isoDate($("importEnd").value);
 if(a>b||(Date.parse(b)-Date.parse(a))/864e5>3660||f.min&&f.min<a||f.max&&f.max>b)throw Error("Período inválido ou arquivo contém linhas fora dele.");
 return {p_arquivo:f.name,p_hash:f.hash,p_inicio:a,p_fim:b,p_linhas:f.rows};
}
function setImportBusy(b){state.importBusy=b;for(const k of ["importFile","importStart","importEnd","complete","previewBtn","commitBtn","confirmPreview"])$(k).disabled=b;document.querySelectorAll("#importDialog .cm-close,#conflicts select").forEach(x=>x.disabled=b);}
async function previewImport(e){
 e.preventDefault();if(!state.admin||state.importBusy)return;invalidatePreview();
 try{const args=importArgs();setImportBusy(true);const result=await rpc("maq_importar_registros",{...args,p_confirmar:false});state.preview={args,result};
  $("previewStats").textContent=`Período confirmado: ${date(args.p_inicio)} a ${date(args.p_fim)}\nArquivo: ${fmt(result.linhas)} linhas, ${fmt(result.quantidade)} peças, ${fmt(result.volume,3)} m³\nNovas ocorrências antes da resolução: ${fmt(result.novos)}\nOcorrências de origem ausentes: ${fmt(result.ausentes)} (podem ser desativadas)\nCorreções mantidas automaticamente: ${fmt(result.correcoes_mantidas)}\nConflitos para revisar: ${fmt(result.conflitos.length)}${result.arquivo_conhecido?"\nArquivo com hash já registrado. A conciliação impede duplicação de ocorrências de origem.":""}\nOs totais do arquivo podem diferir dos totais ativos após correções.`;
  const target=$("conflicts");target.replaceChildren();
  for(const c of result.conflitos){const box=el("div",undefined,"maq-conflict"),r=c.atual,o=c.origem;
   box.append(el("strong",`${o.peca} · ${o.obra} · ${date(o.data)} · ocorrência ${c.ocorrencia}`),el("p",`Origem: ${o.produto} · ${o.grupo} · ${o.secao} · ${o.quantidade} peça(s) · ${fmt(o.volume_unitario,3)} m³ unit. · ${c.nova_contagem} ocorrência(s) no novo arquivo.`),
   el("p",`Correção atual: ${r.excluido?"EXCLUÍDA · ":""}${r.peca} · ${r.obra} · ${r.produto} · ${r.grupo} · ${r.secao} · ${date(r.data)} · ${r.quantidade} peça(s) · ${fmt(r.volume_unitario,3)} m³ unit.${r.separado?" · já separada da origem":""}`),
   el("p","Não há identificação física única. Compare a origem e a correção antes de escolher."));
   const select=el("select");select.dataset.id=c.id;select.setAttribute("aria-label",`Decisão para ${o.peca} ocorrência ${c.ocorrencia}`);select.add(new Option("Selecione uma decisão",""));select.add(new Option("Preservar correção (se necessário, como registro separado)","preservar"));select.add(new Option("Usar arquivo e desativar a correção anterior","arquivo"));box.append(select,el("p","Manter separada pode somar uma peça adicional se ela já estiver representada no novo arquivo. Escolha somente após conferir.","cm-hint"));target.append(box);
  }
  $("preview").classList.remove("hidden");
 }catch(e){$("importError").textContent=errorText(e);}finally{setImportBusy(false);}
}
async function commitImport(){
 if(!state.admin||!state.preview||state.importBusy)return;const {args,result}=state.preview;
 try{if(!$("confirmPreview").checked||!$("complete").checked)throw Error("Confirme a revisão e a cobertura do período.");
  const choices={};for(const select of document.querySelectorAll("#conflicts select")){if(!select.value)throw Error("Resolva todos os conflitos.");choices[select.dataset.id]=select.value;}
  if(!confirm("Confirmar a conciliação deste período? Os registros fora do intervalo de origem serão preservados."))return;
  setImportBusy(true);await rpc("maq_importar_registros",{...args,p_confirmar:true,p_revisao:result.revisao,p_escolhas:choices});
  $("importDialog").close();state.file=null;state.preview=null;clearFilters();$("start").value=args.p_inicio;$("end").value=args.p_fim;await query(true);if(state.data)msg("Importação concluída. Indicadores atualizados.");
 }catch(e){$("importError").textContent=errorText(e);}finally{setImportBusy(false);}
}
function editValues(){return Object.fromEntries(fields.map(k=>[k,$("e_"+k).value]));}
function updateEditTotal(){try{const r=I.validate(editValues());$("editTotal").textContent=`Volume total: ${fmt(Number(r.volume_unitario)*r.quantidade,3)} m³`;}catch(_){$("editTotal").textContent="Preencha os valores válidos.";}}
function openRecord(r,action){if(!state.admin)return;state.record=r;state.action=action;
 $("recordTitle").textContent=({editar:"Editar",excluir:"Excluir",recuperar:"Recuperar"})[action]+` registro · ${r.peca}`;
 for(const k of fields){$("e_"+k).value=r[k];$("e_"+k).disabled=action!=="editar";}
 $("reason").value="";$("recordError").textContent="";updateEditTotal();$("recordDialog").showModal();
}
async function saveRecord(e){e.preventDefault();if(!state.admin||!state.record)return;const btn=$("saveRecord");btn.disabled=true;
 try{const r=state.record,action=state.action,d=action==="editar"?I.validate(editValues()):null;
  if(action==="excluir"&&!confirm("Excluir este registro dos indicadores? A operação ficará no histórico."))return;
  await rpc("maq_alterar_registro",{p_id:r.id,p_acao:action,p_motivo:$("reason").value,p_revisao:r.atualizado_em,p_dados:d});$("recordDialog").close();await query(false);if(state.data)msg("Registro atualizado com sucesso.");
 }catch(e){$("recordError").textContent=errorText(e);}finally{btn.disabled=false;}
}
async function history(){if(!state.admin)return;const seq=++state.histSeq,body=$("historyRows");$("historyError").textContent="";body.replaceChildren(el("p","Consultando histórico…"));$("histPrev").disabled=$("histNext").disabled=true;
 try{const d=await rpc("maq_historico_consultar",{p_pagina:state.hist});if(seq!==state.histSeq)return;body.replaceChildren();
  for(const h of d.eventos){const item=el("details",undefined,"maq-history"),time=new Date(h.criado_em).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});item.append(el("summary",`${h.evento.toUpperCase()} · ${time}${h.arquivo?" · "+h.arquivo:""}`),el("p",`Autor: ${h.autor_email||h.autor}${h.inicio?" · Período: "+date(h.inicio)+" a "+date(h.fim):""}`),el("p",`Motivo: ${h.motivo}`),el("pre",JSON.stringify({anterior:h.anterior,novo:h.novo},null,2)));body.append(item);}
  if(!d.eventos.length)body.append(el("p","Nenhum evento encontrado."));$("histPage").textContent=`Página ${state.hist+1} de ${Math.max(1,Math.ceil(d.total/50))}`;$("histPrev").disabled=state.hist===0;$("histNext").disabled=(state.hist+1)*50>=d.total;
 }catch(e){if(seq===state.histSeq){body.replaceChildren();$("historyError").textContent=errorText(e);}}
}
async function boot(){
 try{const u=await SiloSupabase.getUser();if(!u)return;
  const p=await SiloSupabase.getProfile(u);if(!p||p.active!==true){await SiloSupabase.signOut();location.href="index.html";return;}
  if(await rpc("maq_pode_acessar",{p_nivel:"viewer"})!==true){location.href="index.html?access=denied&module=controle_maquiagem";return;}
  state.admin=await rpc("maq_pode_acessar",{p_nivel:"admin"})===true;
  $("userRole").textContent=state.admin?"ADMINISTRAR":"VISUALIZAÇÃO";$("userEmail").textContent=u.email||"";
  document.querySelectorAll(".maq-admin").forEach(n=>n.classList.toggle("hidden",!state.admin));$("loginScreen").classList.add("hidden");$("appScreen").classList.remove("hidden");range();await query(true);
 }catch(e){$("loginError").textContent=errorText(e);}
}
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();$("loginError").textContent="";try{const r=await SiloSupabase.signIn($("loginEmail").value.trim(),$("loginPassword").value);if(r?.error)throw r.error;await boot();}catch(e){$("loginError").textContent=errorText(e);}});
$("logoutBtn").onclick=async()=>{try{await SiloSupabase.signOut();}finally{location.href="index.html";}};
$("filterForm").onsubmit=e=>{e.preventDefault();query(true);};$("clearBtn").onclick=()=>{clearFilters();query(true);};$("monthBtn").onclick=()=>{clearFilters();range();query(true);};$("yearBtn").onclick=()=>{clearFilters();range(true);query(true);};$("deleted").onchange=()=>query(true);
$("chartUnit").onchange=()=>{renderCharts();renderGroups();};$("groupBy").onchange=renderGroups;$("calPrev").onclick=()=>{state.cal=changeMonth(state.cal,-1);renderCalendar();};$("calNext").onclick=()=>{state.cal=changeMonth(state.cal,1);renderCalendar();};
$("dayFilter").onclick=()=>{restoreFilterInputs();$("start").value=$("end").value=state.day;$("dayDialog").close();query(true);};
$("prevPage").onclick=()=>{if(state.page>0){state.page--;query(false);}};$("nextPage").onclick=()=>{state.page++;query(false);};
$("exportBtn").onclick=exportCsv;$("printBtn").onclick=printReport;
$("importBtn").onclick=openImport;$("importFile").onchange=readFile;["importStart","importEnd","complete"].forEach(k=>$(k).addEventListener("change",invalidatePreview));$("importForm").onsubmit=previewImport;$("commitBtn").onclick=commitImport;
$("recordForm").onsubmit=saveRecord;fields.forEach(k=>$("e_"+k).addEventListener("input",updateEditTotal));
$("historyBtn").onclick=()=>{state.hist=0;$("historyDialog").showModal();history();};$("histPrev").onclick=()=>{if(state.hist>0){state.hist--;history();}};$("histNext").onclick=()=>{state.hist++;history();};
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>{if(b.dataset.close==="importDialog"&&state.importBusy)return;$(b.dataset.close).close();});$("importDialog").addEventListener("cancel",e=>{if(state.importBusy)e.preventDefault();});
const team=MaqEquipe.create({$,el,button,fmt,date,rpc,today,errorText,isAdmin:()=>state.admin,refresh:()=>query(false),calendarRefresh:renderCalendar});
$("dayTeam").onclick=()=>{const iso=state.day;$("dayDialog").close();team.open(iso);};
boot();
})();
