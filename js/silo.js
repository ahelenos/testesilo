const APP_VERSION = "5.1.26";
(() => {
"use strict";
try {
  if (window.__SILO_HTML_DIAGNOSTIC__) {
    window.__SILO_HTML_DIAGNOSTIC__.push("[SILO.JS] arquivo começou a executar");
    const marker = document.getElementById("diagnosticLog");
    if (marker) marker.textContent = window.__SILO_HTML_DIAGNOSTIC__.join("\n") + "\n" + (marker.textContent || "");
  }
} catch (_) {}
const $=id=>document.getElementById(id);
const state={user:null,profile:null,permissions:{},settings:null,movements:[],deliveryHistory:[],month:""};

const diagnostic = (() => {
  const lines = [];
  const maxLines = 180;
  const safe = value => {
    try {
      if (value instanceof Error) return value.message || String(value);
      if (typeof value === "string") return value;
      return JSON.stringify(value);
    } catch (_) { return String(value); }
  };
  const stamp = () => new Date().toLocaleTimeString("pt-BR",{hour12:false});
  function log(label, value) {
    const line = `[${stamp()}] ${label}${value===undefined?"":` ${safe(value)}`}`;
    lines.push(line);
    while(lines.length>maxLines) lines.shift();
    const el=$("diagnosticLog");
    if(el) {
      el.textContent=lines.join("\n");
      el.scrollTop=el.scrollHeight;
    }
    console.log("[SILO DIAGNOSTIC]", label, value===undefined?"":value);
  }
  function snapshot() {
    const storage = {};
    for(const name of ["localStorage","sessionStorage"]) {
      try {
        const s=window[name];
        storage[name]={
          available:!!s,
          authKeyPresent:!!s?.getItem("controle-fabrica-auth"),
          keys:s ? Object.keys(s).filter(k=>k.toLowerCase().includes("auth")||k.toLowerCase().includes("supabase")) : []
        };
      } catch(e) { storage[name]={available:false,error:String(e?.message||e)}; }
    }
    log("PAGE", {path:location.pathname,visibility:document.visibilityState,online:navigator.onLine,mobile:isMobile(),storage});
  }
  function text() { return lines.join("\n"); }
  return {log,snapshot,text};
})();
window.addEventListener("error", event => {
  try {
    diagnostic.log("GLOBAL JS ERROR", {
      message: event?.message || "Erro JavaScript",
      source: event?.filename || null,
      line: event?.lineno || null,
      column: event?.colno || null
    });
  } catch (_) {}
});
window.addEventListener("unhandledrejection", event => {
  try {
    const reason = event?.reason;
    diagnostic.log("UNHANDLED PROMISE", {
      message: reason?.message || String(reason || "Promise rejeitada"),
      name: reason?.name || null,
      stack: reason?.stack || null
    });
  } catch (_) {}
});

const isAdmin=()=>state.profile?.role==="admin" || state.permissions?.silo==="admin";
const isMobile=()=>window.matchMedia("(max-width: 650px)").matches;
const canEdit=()=>isAdmin()&&!isMobile();
const escapeHtml=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;");
const fmtKg=v=>`${Number(v||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})} kg`;
const fmtNum=v=>Number(v||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2});
// O Silo opera no horário da fábrica (Brasília), independentemente do fuso do dispositivo.
// A coluna movements.date no Supabase é timestamptz: enviar horário com deslocamento explícito.
const SILO_TIME_ZONE = "America/Sao_Paulo";
const siloClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: SILO_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23"
});
function siloDateParts(value){
  const d = value instanceof Date ? value : new Date(value);
  if(!Number.isFinite(d.getTime())) return null;
  const parts = {};
  for(const part of siloClock.formatToParts(d)){
    if(["year","month","day","hour","minute"].includes(part.type)) parts[part.type] = part.value;
  }
  if(!parts.year||!parts.month||!parts.day||!parts.hour||!parts.minute) return null;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    formatted: `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`
  };
}
const siloDateKey = value => siloDateParts(value)?.date || "";
const siloDateTimeLabel = value => siloDateParts(value)?.formatted || "—";
function siloTimestampForSave(dateText,timeText){
  // Desde 2019 São Paulo não adota horário de verão (UTC-03:00).
  if(!/^\d{4}-\d{2}-\d{2}$/.test(dateText)||!/^\d{2}:\d{2}$/.test(timeText)){
    throw new Error("Informe data e hora válidas.");
  }
  const timestamp = `${dateText}T${timeText}:00-03:00`;
  const confirm = siloDateParts(timestamp);
  if(!confirm||confirm.date!==dateText||confirm.time!==timeText){
    throw new Error("A data ou hora informada é inválida.");
  }
  return timestamp;
}
const monthNow=()=>siloDateKey(new Date()).slice(0,7);
const normalizeMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m||""))?String(m):monthNow();
const monthLabel=m=>{const safe=normalizeMonth(m);const [y,mo]=safe.split("-").map(Number);const d=new Date(y,mo-1,1);return Number.isNaN(d.getTime())?"":d.toLocaleDateString("pt-BR",{month:"long",year:"numeric"})};
const monthMovements=()=>state.movements.filter(m=>siloDateKey(m.date).slice(0,7)===state.month);
const stock=()=>state.movements.reduce((s,m)=>s+(m.type==="entrada"?Number(m.quantity||0):-Number(m.quantity||0)),0);
function dailyConsumption(movs){const map=new Map();movs.filter(m=>m.type==="consumo").forEach(m=>{const d=siloDateKey(m.date);if(d)map.set(d,(map.get(d)||0)+Number(m.quantity||0));});return map}
function totalConcrete(movs){return movs.filter(m=>m.type==="consumo").reduce((s,m)=>s+Number(m.concretagem_m3||0),0)}
function concreteRatio(movs){
 const kg=movs.filter(m=>m.type==="consumo").reduce((s,m)=>s+Number(m.quantity||0),0);
 const m3=totalConcrete(movs);
 return m3>0?kg/m3:null;
}
function monthlyAverage(movs){const vals=[...dailyConsumption(movs).values()];return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:0}
function historicalAverage(){return monthlyAverage(state.movements)}
function recentTenDayAverage(movs){
 const days=[...dailyConsumption(movs).entries()]
   .sort((a,b)=>a[0].localeCompare(b[0]))
   .slice(-10)
   .map(([,value])=>value);
 return days.length?days.reduce((a,b)=>a+b,0)/days.length:0;
}
function monthlyConsumptionExtremes(movs){
 const entries=[...dailyConsumption(movs).entries()].filter(([,value])=>Number(value)>0);
 if(!entries.length)return {max:null,min:null};
 let max=entries[0],min=entries[0];
 for(const entry of entries){
   if(Number(entry[1])>Number(max[1]))max=entry;
   if(Number(entry[1])<Number(min[1]))min=entry;
 }
 return {max,min};
}
function formatDayBr(iso){
 if(!iso)return "Sem consumo registrado";
 const d=new Date(`${iso}T00:00:00`);
 return Number.isNaN(d.getTime())?"Sem consumo registrado":`em ${d.toLocaleDateString("pt-BR")}`;
}
function previousMonth(key){
 const safe=normalizeMonth(key);
 const [y,m]=safe.split("-").map(Number);
 const d=new Date(y,m-2,1);
 return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
}
function percent(a,b){return b?((a-b)/b)*100:null}
function renderRole(){document.querySelectorAll(".admin-only").forEach(e=>e.classList.toggle("hidden",!canEdit()));$("userRole").textContent=isAdmin()?"ADMIN":"VISUALIZAÇÃO"}
function getStockLevel(allStock){
 const minimum=Number(state.settings?.minimum_stock||0);
 const critical=Number(state.settings?.critical_stock||0);
 if(critical>0 && allStock<critical)return "critical";
 if(minimum>0 && allStock<minimum)return "warning";
 return "normal";
}
function renderStockAlert(allStock){
 const minimum=Number(state.settings?.minimum_stock||0);
 const critical=Number(state.settings?.critical_stock||0);
 const alert=$("stockAlert");
 if(!alert)return;
 const level=getStockLevel(allStock);
 alert.classList.toggle("hidden",level==="normal");
 alert.classList.toggle("critical",level==="critical");
 alert.classList.toggle("warning",level==="warning");
 if(level==="critical"){
   $("stockAlertTitle").textContent="Estoque crítico — solicitar carga de cimento";
   $("stockAlertText").textContent=`Estoque atual de ${fmtKg(allStock)} está abaixo do nível crítico de ${fmtKg(critical)}.`;
 }else if(level==="warning"){
   $("stockAlertTitle").textContent="Solicitar carga de cimento";
   $("stockAlertText").textContent=`Estoque atual de ${fmtKg(allStock)} está abaixo do nível mínimo de ${fmtKg(minimum)}.`;
 }
}
function getDeliveryStatus(dateValue){
 const raw=String(dateValue||"").slice(0,10);
 if(!raw) return {key:"none",label:"Próxima entrega de cimento",date:"Sem data de próxima entrega",note:"Data prevista"};
 const todayIso=siloDateKey(new Date());
 if(raw===todayIso) return {key:"today",label:"Entrega hoje",date:new Date(`${raw}T00:00:00`).toLocaleDateString("pt-BR"),note:"Programada para hoje"};
 if(raw<todayIso) return {key:"pending",label:"Entrega pendente",date:new Date(`${raw}T00:00:00`).toLocaleDateString("pt-BR"),note:"Data prevista já passou"};
 return {key:"upcoming",label:"Próxima entrega de cimento",date:new Date(`${raw}T00:00:00`).toLocaleDateString("pt-BR"),note:"Data prevista"};
}
function renderTop(){
 const allStock=stock(), cap=Number(state.settings?.capacity||0), occ=cap?allStock/cap*100:0, mm=monthMovements(), avg=monthlyAverage(mm), histAvg=historicalAverage(), recentAvg=recentTenDayAverage(state.movements), extremes=monthlyConsumptionExtremes(mm);
 renderStockAlert(allStock);
 const nextDelivery=state.settings?.next_delivery_date||"";
 const deliveryStatus=getDeliveryStatus(nextDelivery);
 const deliveryKpi=$("deliveryKpi");
 if(deliveryKpi){
   deliveryKpi.classList.remove("delivery-upcoming","delivery-today","delivery-pending","delivery-none");
   deliveryKpi.classList.add(`delivery-${deliveryStatus.key}`);
 }
 if($("nextDeliveryLabel"))$("nextDeliveryLabel").textContent=deliveryStatus.label;
 $("nextDeliveryDate").textContent=deliveryStatus.date;
 $("nextDeliveryStatus").textContent=deliveryStatus.note;
 const deliveryBtn=$("cementDeliveredBtn");
 if(deliveryBtn){
   deliveryBtn.disabled=!nextDelivery||!canEdit();
   deliveryBtn.title=nextDelivery?"Registrar a entrega e informar os kg recebidos":"Não há uma data de entrega cadastrada";
 }
 const cancelDeliveryBtn=$("cancelScheduledDeliveryBtn");
 if(cancelDeliveryBtn){
   cancelDeliveryBtn.disabled=!nextDelivery||!canEdit();
   cancelDeliveryBtn.title=nextDelivery?"Excluir somente a data prevista da entrega":"Não há uma entrega programada";
 }
 const autonomy=recentAvg>0?Math.max(0,allStock/recentAvg):null;
 $("autonomyDays").textContent=autonomy===null?"—":autonomy.toLocaleString("pt-BR",{minimumFractionDigits:1,maximumFractionDigits:1});
 $("autonomyStock").textContent=fmtKg(allStock);
 $("autonomyAverage").textContent=recentAvg>0?`${fmtNum(recentAvg)} kg/dia`:"—";
 const autonomyBar=autonomy===null?0:Math.min(autonomy/60*100,100);
 $("autonomyBar").style.width=`${autonomyBar}%`;
 $("autonomyMessage").textContent=autonomy===null?"Ainda não há consumo suficiente para estimar a autonomia":autonomy<7?"Estoque com autonomia inferior a 7 dias":autonomy<15?"Estoque com autonomia inferior a 15 dias":"Estoque com autonomia estimada acima de 15 dias";
 if(autonomy!==null){const eta=new Date();eta.setDate(eta.getDate()+Math.floor(autonomy));$("autonomyDate").textContent=`Estimativa: ${eta.toLocaleDateString("pt-BR")}`}else $("autonomyDate").textContent="—";
 const entries=mm.filter(m=>m.type==="entrada").reduce((s,m)=>s+Number(m.quantity||0),0);
 const cons=mm.filter(m=>m.type==="consumo").reduce((s,m)=>s+Number(m.quantity||0),0);
 const concrete=totalConcrete(mm), ratio=concreteRatio(mm);
 const days=dailyConsumption(mm).size;
 $("stockValue").textContent=fmtKg(allStock);$("capacityValue").textContent=fmtKg(cap);$("occupancyValue").textContent=`${fmtNum(occ)}% ocupado`;
 $("monthlyAverageValue").textContent=`${fmtNum(avg)} kg/dia`;if($("movementCount"))$("movementCount").textContent=mm.length;
 $("maxConsumptionValue").textContent=extremes.max?`${fmtNum(extremes.max[1])} kg`:"—";
 $("maxConsumptionDate").textContent=extremes.max?formatDayBr(extremes.max[0]):"Sem consumo registrado";
 $("minConsumptionValue").textContent=extremes.min?`${fmtNum(extremes.min[1])} kg`:"—";
 $("minConsumptionDate").textContent=extremes.min?formatDayBr(extremes.min[0]):"Sem consumo registrado";
 $("consumptionPerM3Value").textContent=ratio===null?"—":`${fmtNum(ratio)} kg/m³`;
 $("consumptionPerM3Note").textContent=ratio===null?"Sem produção registrada":"no período";
 $("monthEntries").textContent=fmtKg(entries);$("monthConsumption").textContent=fmtKg(cons);$("consumptionDays").textContent=days;$("monthAverage").textContent=`${fmtNum(avg)} kg/dia`;
 if($("monthConcrete"))$("monthConcrete").textContent=`${fmtNum(concrete)} m³`;
 if($("monthConcreteRatio"))$("monthConcreteRatio").textContent=ratio===null?"—":`${fmtNum(ratio)} kg/m³`;
 const stockLevel=getStockLevel(allStock);
 const stockKpi=$("stockKpi");
 const stockPanel=document.querySelector(".stock-panel");
 const ring=document.querySelector(".stock-ring");
 const stockBar=$("stockBar");
 const stockStatus=$("stockStatus");
 const stockCaptionStatus=$("stockCaptionStatus");
 [stockKpi,stockPanel,ring,stockBar,stockStatus,stockCaptionStatus].forEach(el=>{
   if(!el)return;
   el.classList.remove("stock-normal","stock-warning","stock-critical");
   if(stockLevel!=="normal")el.classList.add(`stock-${stockLevel}`);
 });
 if(stockKpi)stockKpi.classList.toggle("blue",stockLevel==="normal");
 if(ring){
   const ringOcc=Math.min(Math.max(Number(occ)||0,0),100);
   const ringColor=stockLevel==="critical"?"#dc2626":stockLevel==="warning"?"#d97706":"#2563eb";
   const trackColor=stockLevel==="critical"?"#fee2e2":stockLevel==="warning"?"#fef3c7":"#e9eef5";
   ring.style.background=`conic-gradient(${ringColor} 0deg ${ringOcc*3.6}deg, ${trackColor} ${ringOcc*3.6}deg 360deg)`;
 }
 $("siloTitle").textContent=state.settings?.name||"Controle de Silo";$("welcomeTitle").textContent=state.settings?.name||"Painel de controle";
 $("periodLabel").textContent=monthLabel(state.month);$("stockPercent").textContent=`${fmtNum(occ)}%`;
 $("stockBar").style.width=`${Math.min(Math.max(occ,0),100)}%`;
 const status=stockLevel==="critical"
   ? `Abaixo do estoque crítico (${fmtKg(Number(state.settings?.critical_stock||0))})`
   : stockLevel==="warning"
     ? `Abaixo do estoque mínimo (${fmtKg(Number(state.settings?.minimum_stock||0))})`
     : occ>=90
       ? "Atenção: capacidade próxima do limite"
       : occ>=70
         ? "Estoque em nível elevado"
         : "Capacidade disponível";
 $("stockStatus").textContent=status;
 if(stockCaptionStatus)stockCaptionStatus.textContent=status;
 const prev=state.movements.filter(m=>siloDateKey(m.date).slice(0,7)===previousMonth(state.month));
 const pa=monthlyAverage(prev), diff=percent(avg,pa);
 $("trendValue").textContent=diff===null?"—":`${diff>=0?"↑":"↓"} ${Math.abs(diff).toLocaleString("pt-BR",{maximumFractionDigits:1})}%`;
 $("trendText").textContent=diff===null?"Sem comparação":`vs. ${monthLabel(previousMonth(state.month))}`;
}
function csvCell(value){
 const text=String(value??"");
 const safe=/^[=+\-@]/.test(text.trimStart()) ? "'"+text : text;
 return `"${safe.replaceAll('"','""')}"`;
}
function exportMovementsCsv(){
 const rows=state.movements.slice().sort((a,b)=>new Date(a.date)-new Date(b.date));
 if(!rows.length){
   alert("Não há movimentações para exportar.");
   return;
 }
 const header=["Data","Tipo","Quantidade (kg)","Concretagem (m³)","Observação"];
 const lines=[header.map(csvCell).join(";")];
 rows.forEach(m=>{
   const date=siloDateTimeLabel(m.date);
   const type=m.type==="entrada"?"Entrada":"Consumo";
   lines.push([
     date,
     type,
     Number(m.quantity||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}),
     m.type==="consumo" ? Number(m.concretagem_m3||0).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}) : "",
     m.observation||""
   ].map(csvCell).join(";"));
 });
 const csv="\uFEFF"+lines.join("\r\n");
 const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");
 const stamp=siloDateKey(new Date());
 a.href=url;
 a.download=`controle-silo-movimentacoes-${stamp}.csv`;
 document.body.appendChild(a);
 a.click();
 a.remove();
 URL.revokeObjectURL(url);
}
function renderHistory(){
 const mm=monthMovements().slice().sort((a,b)=>new Date(b.date)-new Date(a.date));
 $("historyBody").innerHTML=mm.map(m=>`<tr><td>${siloDateTimeLabel(m.date)}</td><td><span class="pill ${m.type}">${m.type==="entrada"?"Entrada":"Consumo"}</span></td><td>${fmtKg(m.quantity)}</td><td>${m.type==="consumo"?(m.concretagem_m3!=null?`${fmtNum(m.concretagem_m3)} m³`:"—"):"—"}</td><td>${escapeHtml(m.observation||"")}</td>${isAdmin()?`<td><button class="tiny" data-edit="${escapeHtml(m.id)}">Editar</button><button class="tiny danger" data-delete="${escapeHtml(m.id)}">Excluir</button></td>`:""}</tr>`).join("")||`<tr><td colspan="6" class="empty">Nenhuma movimentação neste mês.</td></tr>`;
}
function drawConsumptionChart(){
  const c=$("consumptionChart");
  const scroll=c.closest(".silo-consumption-scroll");
  const panel=c.closest(".chart-panel") || c.parentElement;
  const note=$("siloConsumptionNote");
  const caption=$("siloConsumptionCaption");
  const data=[...dailyConsumption(monthMovements()).entries()]
    .filter(([date,quantity])=>date.startsWith(`${state.month}-`) && Number.isFinite(Number(quantity)) && Number(quantity)>0)
    .sort(([a],[b])=>a.localeCompare(b))
    .map(([date,quantity])=>({date,value:Number(quantity)}));
  const count=data.length;
  const dayWord=count===1?"dia":"dias";
  if(note)note.textContent=`${count} ${dayWord} com consumo`;
  const availableWidth=scroll ? scroll.clientWidth : c.getBoundingClientRect().width;
  const w=Math.max(300,availableWidth || 300,92+Math.max(0,count-1)*27);
  if(caption)caption.textContent=count
    ?`${count} ${dayWord} com consumo no mês (kg). Datas sem consumo foram omitidas. Passe o mouse, toque ou use as setas do teclado para consultar os valores.${w>availableWidth+5?" Arraste para ver as demais datas.":""}`
    :"Nenhum consumo registrado neste mês.";
  const h=window.matchMedia("(max-width:650px)").matches?250:300;
  c.style.width=`${w}px`;
  c.style.height=`${h}px`;
  const dpr=Math.min(window.devicePixelRatio||1,3);
  c.width=Math.round(w*dpr);
  c.height=Math.round(h*dpr);
  const ctx=c.getContext("2d");
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  c.tabIndex=count?0:-1;
  c.setAttribute("aria-label",count
    ?`Consumo diário de cimento: ${count} ${dayWord} com consumo no mês. Use as setas para consultar os dias.`
    :"Consumo diário de cimento: nenhum consumo registrado no mês.");
  panel.classList.add("chart-tooltip-host");

  let tooltip=panel.querySelector(".chart-tooltip");
  if(!tooltip){
    tooltip=document.createElement("div");
    tooltip.className="chart-tooltip";
    tooltip.setAttribute("role","status");
    tooltip.setAttribute("aria-live","polite");
    const heading=document.createElement("strong");
    const detail=document.createElement("span");
    tooltip.append(heading,detail);
    panel.appendChild(tooltip);
  }
  tooltip.classList.remove("visible");

  const font='11px Inter, system-ui, sans-serif';
  ctx.font=font;
  const formatAxis=value=>new Intl.NumberFormat("pt-BR",{maximumFractionDigits:2}).format(value);
  const maxValue=count?Math.max(...data.map(item=>item.value)):0;
  const roughStep=Math.max(maxValue/4,0.001);
  const magnitude=Math.pow(10,Math.floor(Math.log10(roughStep)));
  const step=[1,1.5,2,2.5,3,4,5,10].map(mult=>mult*magnitude).find(candidate=>candidate>=roughStep) || magnitude*10;
  const yMax=step*4;
  const left=Math.max(48,ctx.measureText(formatAxis(yMax)).width+16);
  const right=16,top=23,bottom=38,cw=w-left-right,ch=h-top-bottom;
  const toPoint=(item,index)=>({
    x:left+(count===1?cw/2:index/(count-1)*cw),
    y:top+ch-(item.value/yMax)*ch
  });

  ctx.lineWidth=1;
  for(let i=0;i<=4;i++){
    const y=top+ch-i*ch/4;
    ctx.beginPath();
    ctx.strokeStyle=i===0?"#cbd5e1":"#e7edf5";
    ctx.setLineDash(i===0?[]:[3,4]);
    ctx.moveTo(left,y);
    ctx.lineTo(left+cw,y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle="#7b8794";
    ctx.textAlign="right";
    ctx.fillText(formatAxis(step*i),left-9,y+4);
  }
  ctx.textAlign="center";
  if(!count){
    ctx.font="13px Inter, system-ui, sans-serif";
    ctx.fillStyle="#64748b";
    ctx.fillText("Sem consumo registrado no período",left+cw/2,top+ch/2);
    c.onpointermove=null;
    c.onpointerdown=null;
    c.onpointerleave=null;
    c.onkeydown=null;
    c.onblur=null;
    return;
  }

  const points=data.map(toPoint);
  const maxLabels=Math.max(2,Math.floor(cw/57));
  const every=Math.max(1,Math.ceil((count-1)/(maxLabels-1)));
  ctx.font=font;
  for(let i=0;i<count;i++){
    if(i%every!==0 && i!==count-1)continue;
    ctx.fillStyle="#7b8794";
    ctx.fillText(data[i].date.slice(8)+"/"+data[i].date.slice(5,7),points[i].x,h-12);
  }

  let selected=-1;
  function redraw(activeIndex=-1){
    ctx.clearRect(left,top-7,cw+right, ch+9);
    // Restore the horizontal guidelines after clearing the plot.
    for(let i=0;i<=4;i++){
      const y=top+ch-i*ch/4;
      ctx.beginPath();
      ctx.strokeStyle=i===0?"#cbd5e1":"#e7edf5";
      ctx.lineWidth=1;
      ctx.setLineDash(i===0?[]:[3,4]);
      ctx.moveTo(left,y);
      ctx.lineTo(left+cw,y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if(count>1){
      ctx.beginPath();
      points.forEach((point,index)=>index?ctx.lineTo(point.x,point.y):ctx.moveTo(point.x,point.y));
      ctx.strokeStyle="#2563eb";
      ctx.lineWidth=2.6;
      ctx.lineJoin="round";
      ctx.lineCap="round";
      ctx.stroke();
    }
    points.forEach((point,index)=>{
      const active=activeIndex===index;
      ctx.beginPath();
      ctx.arc(point.x,point.y,active?5.5:3.8,0,Math.PI*2);
      ctx.fillStyle="#2563eb";
      ctx.fill();
      ctx.strokeStyle="#ffffff";
      ctx.lineWidth=active?2.5:1.8;
      ctx.stroke();
    });
    if(activeIndex>=0){
      const point=points[activeIndex];
      ctx.beginPath();
      ctx.setLineDash([3,4]);
      ctx.moveTo(point.x,top);
      ctx.lineTo(point.x,top+ch);
      ctx.strokeStyle="#93b4f5";
      ctx.lineWidth=1;
      ctx.stroke();
      ctx.setLineDash([]);
      // Draw the active point above its guide.
      ctx.beginPath();
      ctx.arc(point.x,point.y,5.5,0,Math.PI*2);
      ctx.fillStyle="#2563eb";
      ctx.fill();
      ctx.lineWidth=2.5;
      ctx.strokeStyle="#ffffff";
      ctx.stroke();
    }
  }
  redraw();

  function showAt(index,clientX,clientY){
    selected=Math.max(0,Math.min(count-1,index));
    redraw(selected);
    const point=data[selected];
    tooltip.children[0].textContent=point.date.slice(8)+"/"+point.date.slice(5,7)+"/"+point.date.slice(0,4);
    tooltip.children[1].textContent=`Consumo: ${fmtNum(point.value)} kg`;
    const hostRect=panel.getBoundingClientRect();
    const x=clientX-hostRect.left;
    const y=clientY-hostRect.top;
    const tipWidth=190;
    const leftPos=Math.max(8,Math.min(hostRect.width-tipWidth-8,x+12));
    const topPos=y-78>=8?y-78:y+14;
    tooltip.style.left=`${leftPos}px`;
    tooltip.style.top=`${topPos}px`;
    tooltip.classList.add("visible");
  }

  const indexFromPointer=clientX=>{
    const x=clientX-c.getBoundingClientRect().left;
    const ratio=cw>0?(x-left)/cw:0;
    return count===1?0:Math.max(0,Math.min(count-1,Math.round(ratio*(count-1))));
  };
  const focusIndex=index=>{
    const chosen=Math.max(0,Math.min(count-1,index));
    const point=points[chosen];
    if(scroll){
      const pad=24;
      if(point.x<scroll.scrollLeft+pad)scroll.scrollLeft=Math.max(0,point.x-pad);
      if(point.x>scroll.scrollLeft+scroll.clientWidth-pad){
        scroll.scrollLeft=point.x-scroll.clientWidth+pad;
      }
    }
    const rect=c.getBoundingClientRect();
    showAt(chosen,rect.left+point.x,rect.top+point.y);
  };

  c.onpointermove=e=>showAt(indexFromPointer(e.clientX),e.clientX,e.clientY);
  c.onpointerdown=e=>{
    c.focus({preventScroll:true});
    showAt(indexFromPointer(e.clientX),e.clientX,e.clientY);
  };
  c.onpointerleave=()=>{
    if(document.activeElement!==c){selected=-1;redraw();tooltip.classList.remove("visible");}
  };
  c.onfocus=()=>{if(selected<0)focusIndex(0);};
  c.onkeydown=e=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    e.preventDefault();
    const next=e.key==="Home"?0:e.key==="End"?count-1:
      Math.max(0,Math.min(count-1,(selected<0?0:selected)+(e.key==="ArrowRight"?1:-1)));
    focusIndex(next);
  };
  c.onblur=()=>{selected=-1;redraw();tooltip.classList.remove("visible");};
}

function drawMixChart(){
 const c=$("mixChart"),ctx=c.getContext("2d"),r=c.getBoundingClientRect(),dpr=devicePixelRatio||1,w=Math.max(260,r.width),h=250;c.width=w*dpr;c.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const mm=monthMovements(),en=mm.filter(m=>m.type==="entrada").reduce((s,m)=>s+Number(m.quantity||0),0),co=mm.filter(m=>m.type==="consumo").reduce((s,m)=>s+Number(m.quantity||0),0),total=en+co||1;
 const cx=w/2,cy=112,rad=76,ang=-Math.PI/2,a1=ang+en/total*Math.PI*2;
 ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,rad,ang,a1);ctx.closePath();ctx.fillStyle="#2563eb";ctx.fill();
 ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,rad,a1,ang+Math.PI*2);ctx.closePath();ctx.fillStyle="#f59e0b";ctx.fill();
 ctx.fillStyle="#172033";ctx.textAlign="center";ctx.font="700 20px Inter";ctx.fillText(fmtNum(total),cx,cy+5);ctx.font="11px Inter";ctx.fillStyle="#7b8794";ctx.fillText("kg movimentados",cx,cy+23);
 ctx.textAlign="left";ctx.fillStyle="#2563eb";ctx.fillRect(20,210,10,10);ctx.fillStyle="#475467";ctx.fillText(`Entradas  ${fmtNum(en)} kg`,38,219);
 ctx.fillStyle="#f59e0b";ctx.fillRect(170,210,10,10);ctx.fillStyle="#475467";ctx.fillText(`Consumos  ${fmtNum(co)} kg`,188,219);
}
async function cancelScheduledDelivery(){
 if(!canEdit()||!state.settings?.next_delivery_date)return;
 if(!confirm("Excluir a data prevista desta entrega? Nenhuma entrada de cimento será criada."))return;
 try{
   await SiloSupabase.clearNextDelivery();
   await refresh();
 }catch(x){
   const el=$("settingsError");
   if(el)el.textContent=x.message||"Erro ao excluir a entrega programada.";
   else alert(x.message||"Erro ao excluir a entrega programada.");
 }
}
function renderDeliveryHistory(){
 const body=$("deliveryHistoryBody");
 if(!body)return;
 const rows=(state.deliveryHistory||[]).slice(0,5);
 body.innerHTML=rows.map((d,i)=>{
   const raw=String(d.delivered_at||"").slice(0,10);
   const date=raw?new Date(`${raw}T00:00:00`).toLocaleDateString("pt-BR"):"—";
   return `<div class="delivery-history-row"><span class="delivery-history-index">${i+1}</span><span class="delivery-history-label">Entrega de cimento</span><strong class="delivery-history-date">${date}</strong>${canEdit()?`<button type="button" class="btn-delete-delivery" data-delivery-id="${d.id}" title="Apagar registro">Excluir</button>`:""}</div>`;
 }).join("") || `<div class="delivery-history-empty">Nenhuma entrega registrada.</div>`;
}
async function deleteDeliveryRecord(id){
 if(!canEdit()||!id)return;
 if(!confirm("Tem certeza que deseja apagar esta entrega? A entrada de cimento criada por ela também será excluída."))return;
 try{
   await SiloSupabase.deleteCementDelivery(id);
   await refresh();
 }catch(x){
   const el=$("settingsError");
   if(el)el.textContent=x.message||"Erro ao apagar o registro da entrega.";
   else alert(x.message||"Erro ao apagar o registro da entrega.");
 }
}
function render(){renderRole(); $("userRole").textContent=isMobile()?"VISUALIZAÇÃO • CELULAR":(isAdmin()?"ADMIN":"VISUALIZAÇÃO"); renderTop();renderHistory();renderDeliveryHistory();drawConsumptionChart();$("monthPicker").value=state.month;$("siloName").value=state.settings?.name||"";$("siloCapacity").value=state.settings?.capacity||"";
 $("siloMinimum").value=state.settings?.minimum_stock??"";
 $("siloCritical").value=state.settings?.critical_stock??"";
 $("siloNextDelivery").value=state.settings?.next_delivery_date||""}
function setDateTime(){const now=siloDateParts(new Date());if(!now)return;$("movementDate").value=now.date;$("movementTime").value=now.time}
function toggleConcreteField(){
 const field=$("movementConcreteField"), input=$("movementConcrete");
 const isConsumption=$("movementType").value==="consumo";
 if(field)field.classList.toggle("hidden",!isConsumption);
 if(input){
   input.required=isConsumption;
   input.disabled=!isConsumption;
   if(!isConsumption)input.value="";
 }
}
function resetForm(){$("movementId").value="";$("movementType").value="entrada";$("movementQuantity").value="";$("movementConcrete").value="";$("movementObservation").value="";setDateTime();$("cancelEdit").classList.add("hidden");toggleConcreteField()}
async function refresh(){
  diagnostic.log("REFRESH", "getSettings");
  state.month=normalizeMonth(state.month||monthNow());
  state.settings=await SiloSupabase.getSettings();
  diagnostic.log("REFRESH", "getMovements");
  state.movements=await SiloSupabase.getMovements();
  diagnostic.log("REFRESH", "getDeliveryHistory");
  state.deliveryHistory=await SiloSupabase.getDeliveryHistory();
  diagnostic.log("REFRESH RESULT", {settings:!!state.settings,movements:state.movements.length,deliveryHistory:state.deliveryHistory.length});
  render();
  // No mobile Safari, garante uma segunda pintura após o layout inicial.
  requestAnimationFrame(()=>render());
  setTimeout(()=>render(),80);
}
function translateAuthError(message){
  const m=String(message||"");
  const l=m.toLowerCase();
  if(l.includes("invalid login credentials")) return "E-mail ou senha inválidos.";
  if(l.includes("email not confirmed")) return "O e-mail do usuário ainda não foi confirmado.";
  if(l.includes("auth session missing")) return "A sessão expirou. Faça login novamente.";
  if(l.includes("network")) return "Não foi possível conectar ao servidor.";
  return m;
}

let siloBootPromise = null;
let siloAuthReady = false;

function wait(ms){
  return new Promise(resolve=>setTimeout(resolve,ms));
}


try{
  const authClient=window.supabaseClient;
  if(authClient?.auth?.onAuthStateChange){
    authClient.auth.onAuthStateChange((event,session)=>{
      diagnostic.log(`AUTH EVENT ${event}`, {
        hasSession:!!session,
        hasUser:!!session?.user,
        userId:session?.user?.id ? `${session.user.id.slice(0,8)}...` : null
      });
    });
    diagnostic.log("AUTH LISTENER", "registrado");
  }else{
    diagnostic.log("AUTH LISTENER", "cliente Supabase/auth não disponível");
  }
}catch(e){diagnostic.log("AUTH LISTENER ERRO",e?.message||e)}

async function waitForSiloSession(){
  diagnostic.snapshot();
  diagnostic.log("SESSION", "iniciando verificação da sessão");
  // O problema observado é exclusivo desta página. Em vez de considerar
  // um primeiro getSession() vazio como "deslogado", esperamos o evento
  // INITIAL_SESSION do próprio cliente Supabase. Isso evita que a tela
  // de login seja exibida durante a hidratação da sessão ao abrir o Silo.
  if(siloAuthReady){
    const session = await SiloSupabase.getSession();
    return session?.user || null;
  }

  const client = window.supabaseClient;
  if(!client?.auth) throw new Error("Cliente de autenticação do Supabase não está disponível.");

  const immediate = await SiloSupabase.getSession();
  diagnostic.log("SESSION immediate", {hasSession:!!immediate, hasUser:!!immediate?.user});
  if(immediate?.user){
    siloAuthReady = true;
    diagnostic.log("SESSION", "usuário encontrado na leitura imediata");
    return immediate.user;
  }

  return await new Promise(async (resolve,reject)=>{
    let finished=false;
    let timer=null;
    let subscription=null;

    const finish=(user,error)=>{
      if(finished)return;
      diagnostic.log("SESSION finish", error ? {error:String(error?.message||error),hasUser:false} : {hasUser:!!user});

      finished=true;
      if(timer)clearTimeout(timer);
      try{subscription?.unsubscribe?.();}catch(_){}
      if(error)reject(error);
      else{
        siloAuthReady=true;
        resolve(user||null);
      }
    };

    const {data} = client.auth.onAuthStateChange((event,session)=>{
      diagnostic.log("SESSION listener event", {event,hasSession:!!session,hasUser:!!session?.user});
      if(event==="INITIAL_SESSION" || event==="SIGNED_IN" || event==="TOKEN_REFRESHED"){
        if(session?.user) finish(session.user);
        else if(event==="INITIAL_SESSION") finish(null);
      }
    });
    subscription=data?.subscription;

    // Segurança para navegadores que já emitiram INITIAL_SESSION antes
    // de o listener ser registrado.
    try{
      const session=await SiloSupabase.getSession();
      if(session?.user) return finish(session.user);
    }catch(error){
      return finish(null,error);
    }

    timer=setTimeout(async()=>{
      try{
        const session=await SiloSupabase.getSession();
        finish(session?.user||null);
      }catch(error){
        finish(null,error);
      }
    },3000);
  });
}

async function boot(){
  // Evita que pageshow/visibilitychange disparem duas inicializações
  // simultâneas do módulo.
  if(siloBootPromise) return siloBootPromise;

  siloBootPromise=(async()=>{
    diagnostic.log("BOOT", "iniciando");
    try{
      state.user=await waitForSiloSession();
      diagnostic.log("BOOT user", {hasUser:!!state.user,userId:state.user?.id ? `${state.user.id.slice(0,8)}...` : null});


      if(!state.user){
        diagnostic.log("BOOT RESULT", "sessão não encontrada -> tela de login");
        $("loginScreen").classList.remove("hidden");
        $("appScreen").classList.add("hidden");
        return;
      }

      // A partir daqui a autenticação já foi confirmada. Qualquer erro
      // posterior NÃO deve ser convertido silenciosamente em "faça login".
      diagnostic.log("PROFILE", "carregando");
      state.profile=await SiloSupabase.getProfile(state.user);
      diagnostic.log("PROFILE RESULT", {found:!!state.profile,role:state.profile?.role||null});
      if(!state.profile){
        throw new Error("Perfil do usuário não foi encontrado para a sessão autenticada.");
      }

      diagnostic.log("PERMISSIONS", "carregando");
      state.permissions=await SiloSupabase.getModulePermissions(state.user);
      diagnostic.log("PERMISSIONS RESULT", state.permissions);

      const siloPermission=String(state.profile?.role==="admin" ? "admin" : (state.permissions?.silo||"none")).toLowerCase();
      if(!["viewer","admin"].includes(siloPermission)){
        diagnostic.log("ACCESS DENIED", {module:"silo",permission:siloPermission});
        location.href="index.html?access=denied&module=silo";
        return;
      }

      $("loginScreen").classList.add("hidden");
      $("appScreen").classList.remove("hidden");
      $("userEmail").textContent=state.user.email||"";
      diagnostic.log("REFRESH", "carregando dados do Silo");
      await refresh();
      diagnostic.log("BOOT", "concluído com sucesso");
    }catch(x){
      diagnostic.log("BOOT ERROR", {message:x?.message||String(x),name:x?.name||null,stack:x?.stack||null});
      console.error("Inicialização do Controle de Silo:",x);

      // Se já temos um usuário autenticado, mantemos a aplicação visível
      // e mostramos o erro no contexto correto, sem mandar o usuário
      // indevidamente para a tela de login.
      if(state.user){
        $("loginScreen").classList.add("hidden");
        $("appScreen").classList.remove("hidden");
        const message=x?.message||"Não foi possível carregar o Controle de Silo.";
        const target=$("settingsError")||$("pageError");
        if(target){
          target.textContent=message;
          target.classList.remove("hidden");
        }
        return;
      }

      $("loginScreen").classList.remove("hidden");
      $("appScreen").classList.add("hidden");
      $("loginError").textContent=translateAuthError(x?.message||"Não foi possível iniciar a sessão.");
    }finally{
      siloBootPromise=null;
    }
  })();

  return siloBootPromise;
}


$("diagnosticBtn")?.addEventListener("click",()=>{
  $("diagnosticPanel")?.classList.toggle("hidden");
  diagnostic.snapshot();
});
$("diagnosticCopyBtn")?.addEventListener("click",async()=>{
  const value=diagnostic.text();
  try{
    await navigator.clipboard.writeText(value);
    $("diagnosticCopyBtn").textContent="Copiado ✓";
    setTimeout(()=>$("diagnosticCopyBtn").textContent="Copiar",1200);
  }catch(_){
    $("diagnosticCopyBtn").textContent="Selecione e copie";
  }
});
diagnostic.snapshot();

$("loginForm").addEventListener("submit",async e=>{e.preventDefault();$("loginError").textContent="";try{await SiloSupabase.signIn($("loginEmail").value.trim(),$("loginPassword").value);await boot()}catch(x){$("loginError").textContent=translateAuthError(x?.message||"Falha no login.")}});
$("logoutBtn").addEventListener("click",async()=>{try{await SiloSupabase.signOut()}finally{location.reload()}});
$("monthPicker").addEventListener("change",e=>{state.month=normalizeMonth(e.target.value);render()});
$("exportCsvBtn").addEventListener("click",exportMovementsCsv);
$("prevMonth").addEventListener("click",()=>{state.month=previousMonth(state.month);render()});
$("nextMonth").addEventListener("click",()=>{state.month=normalizeMonth(state.month);const [y,m]=state.month.split("-").map(Number);const d=new Date(y,m,1);state.month=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;render()});
$("movementForm").addEventListener("submit",async e=>{e.preventDefault();if(!canEdit())return;try{
 const type=$("movementType").value;
 const concrete=Number($("movementConcrete").value);
 const m={type,quantity:Number($("movementQuantity").value),concretagem_m3:type==="consumo"?concrete:null,date:siloTimestampForSave($("movementDate").value,$("movementTime").value),observation:$("movementObservation").value.trim()},id=$("movementId").value;
 if(!m.quantity||m.quantity<=0)throw Error("Informe uma quantidade válida.");
 if(type==="consumo"&&(!Number.isFinite(concrete)||concrete<=0))throw Error("Informe a quantidade de concretagem em m³.");
 id?await SiloSupabase.updateMovement(id,m):await SiloSupabase.insertMovement(m);
 resetForm();await refresh();
}catch(x){$("movementError").textContent=x.message||"Erro ao salvar."}});
$("cancelEdit").addEventListener("click",resetForm);
$("movementType").addEventListener("change",toggleConcreteField);
if(!isMobile()){ $("historyBody").addEventListener("click",async e=>{const edit=e.target.closest("[data-edit]"),del=e.target.closest("[data-delete]");if(edit){const m=state.movements.find(x=>String(x.id)===edit.dataset.edit);if(!m)return;const when=siloDateParts(m.date);if(!when){alert("Data da movimentação inválida.");return;}$("movementId").value=m.id;$("movementType").value=m.type;$("movementQuantity").value=m.quantity;$("movementDate").value=when.date;$("movementTime").value=when.time;$("movementObservation").value=m.observation||"";$("movementConcrete").value=m.concretagem_m3??"";$("cancelEdit").classList.remove("hidden");toggleConcreteField();window.scrollTo({top:0,behavior:"smooth"})}if(del&&confirm("Excluir esta movimentação?")){try{await SiloSupabase.deleteMovement(del.dataset.delete);await refresh()}catch(x){alert(x.message)}}}); }
document.addEventListener("click",e=>{
 const btn=e.target.closest(".btn-delete-delivery");
 if(btn) deleteDeliveryRecord(btn.dataset.deliveryId);
});
diagnostic.log("INIT", "event listeners principais registrados");
$("cementDeliveredBtn").addEventListener("click",async()=>{
 if(!canEdit()||!state.settings?.next_delivery_date)return;
 const raw=prompt("Quantos kg de cimento foram entregues?");
 if(raw===null)return;
 const normalized=String(raw).trim().replace(/\\./g,"").replace(",",".");
 const quantity=Number(normalized);
 if(!Number.isFinite(quantity)||quantity<=0){
   alert("Informe uma quantidade válida em kg, maior que zero.");
   return;
 }
 if(!confirm(`Confirmar entrega de ${fmtKg(quantity)}? Será criada uma entrada no estoque com a data de hoje.`))return;
 try{
   await SiloSupabase.registerCementDelivery(quantity);
   await refresh();
 }catch(x){
   const el=$("settingsError");
   if(el)el.textContent=x.message||"Erro ao registrar a entrega do cimento.";
   else alert(x.message||"Erro ao registrar a entrega do cimento.");
 }
});
$("cancelScheduledDeliveryBtn").addEventListener("click",async()=>{await cancelScheduledDelivery()});
$("settingsForm").addEventListener("submit",async e=>{e.preventDefault();if(!canEdit())return;try{const minimum=Number($("siloMinimum").value), critical=Number($("siloCritical").value);
 if(critical>minimum)throw Error("O estoque crítico não pode ser maior que o estoque mínimo.");
 if(minimum>Number($("siloCapacity").value))throw Error("O estoque mínimo não pode ser maior que a capacidade do silo.");
 if(critical>Number($("siloCapacity").value))throw Error("O estoque crítico não pode ser maior que a capacidade do silo.");
 await SiloSupabase.saveSettings($("siloName").value.trim(),Number($("siloCapacity").value),minimum,critical,$("siloNextDelivery").value);await refresh()}catch(x){$("settingsError").textContent=x.message||"Erro ao salvar."}});
window.addEventListener("pageshow",()=>{
  if(!document.getElementById("appScreen").classList.contains("hidden")){
    refresh().catch(console.error);
  }else{
    boot().catch(error=>{
      console.error("Revalidação da sessão do Controle de Silo:",error);
    });
  }
});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden) return;

  if(!document.getElementById("appScreen").classList.contains("hidden")){
    refresh().catch(console.error);
  }else{
    boot().catch(error=>{
      console.error("Revalidação da sessão do Controle de Silo:",error);
    });
  }
});
window.addEventListener("resize",()=>{
  if(!document.getElementById("appScreen").classList.contains("hidden")){
    render();
    drawConsumptionChart();
  }
});
try{
  diagnostic.log("INIT", "antes de setDateTime");
  state.month=normalizeMonth(monthNow());
  setDateTime();
  diagnostic.log("INIT", "setDateTime OK");
  toggleConcreteField();
  diagnostic.log("INIT", "toggleConcreteField OK");
  diagnostic.log("PRE-BOOT", "chamando boot()");
  boot().catch(x=>{
    diagnostic.log("BOOT OUTER ERROR", {message:x?.message||String(x),stack:x?.stack||null});
    $("loginError").textContent=x.message||"Erro ao iniciar.";
    console.error(x);
  });
}catch(x){
  diagnostic.log("INIT ERROR", {message:x?.message||String(x),name:x?.name||null,stack:x?.stack||null});
  console.error("Inicialização síncrona do Controle de Silo:",x);
}
})();