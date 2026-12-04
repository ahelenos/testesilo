/* V9.0 — leitura de exportações de acabamento (sem acesso ao banco). */
(function(g){
"use strict";
const keys=["peca","obra","produto","grupo","secao","quantidade","data","volume_unitario"];
const headers=["peca","nome obra","produto","grupo","secao","qtde de pecas lanc final","data acabamento","vol m3 real da peca"];
const norm=s=>String(s??"").normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const limits={peca:160,obra:200,produto:120,grupo:160,secao:160};
function isoDate(v,xlsx){
 let d=String(v??"").trim();
 if(typeof v==="number"){
  const p=xlsx?.SSF?.parse_date_code(v);if(!p||p.H||p.M||p.S)throw Error("Data Excel inválida");
  d=`${p.y}-${String(p.m).padStart(2,"0")}-${String(p.d).padStart(2,"0")}`;
 }else if(/^\d{2}\/\d{2}\/\d{4}$/.test(d))d=d.split("/").reverse().join("-");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<"1900-01-01"||d>"2200-12-31")throw Error("Data inválida");
 const dt=new Date(d+"T00:00:00Z");if(!Number.isFinite(+dt)||dt.toISOString().slice(0,10)!==d)throw Error("Data inválida");
 return d;
}
function volume(v){
 let t=String(v??"").trim();
 if(typeof v==="number"){if(!Number.isFinite(v)||Math.abs(v*1000-Math.round(v*1000))>1e-6)throw Error("Volume com mais de 3 casas decimais");t=v.toFixed(3);}
 else if(t.includes(",")){if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{1,3}$/.test(t))throw Error("Volume inválido");t=t.replace(/\./g,"").replace(",",".");}
 if(!/^\d{1,11}(?:\.\d{1,3})?$/.test(t)||Number(t)<=0)throw Error("Volume inválido");
 // Texto decimal exato para evitar perda de precisão em cálculos financeiros/operacionais.
 const [a,b=""]=t.split(".");return `${String(BigInt(a))}.${b.padEnd(3,"0")}`;
}
function validate(o,xlsx){
 const r={};
 for(const [k,lim] of Object.entries(limits)){const v=String(o[k]??"").trim();if(!v||v.length>lim||/[\u0000-\u001f\u007f]/.test(v))throw Error(`Campo inválido: ${k}`);r[k]=v;}
 r.data=isoDate(o.data,xlsx);
 const q=String(o.quantidade??"").trim();if(!/^\d{1,6}$/.test(q)||+q<1||+q>100000)throw Error("Quantidade inválida");
 r.quantidade=+q;r.volume_unitario=volume(o.volume_unitario);return r;
}
function splitDelimited(text,sep){
 const rows=[];let row=[],field="",quoted=false,closed=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(c==='"'&&field===""&&!closed){quoted=true;continue;}
  if(c===sep){row.push(field);field="";closed=false;continue;}
  if(c==="\r"||c==="\n"){if(c==="\r"&&text[i+1]==="\n")i++;row.push(field);rows.push(row);row=[];field="";closed=false;continue;}
  if(closed&&c!==" "&&c!=="\t")throw Error("Arquivo delimitado inválido após aspas");
  field+=c;
 }
 if(quoted)throw Error("Aspas não fechadas");if(row.length||field)rows.push([...row,field]);return rows;
}
function parseBuffer(buffer,xlsx){
 const u=new Uint8Array(buffer);
 if(u.length>10*1024*1024)throw Error("Arquivo maior que 10 MB");
 let matrix;
 if((u[0]===0xd0&&u[1]===0xcf)||(u[0]===0x50&&u[1]===0x4b)){
  if(!xlsx)throw Error("Biblioteca Excel indisponível. Tente a exportação original ou CSV.");
  const wb=xlsx.read(u,{type:"array",cellDates:false,sheetRows:10002});
  if(wb.SheetNames.length!==1)throw Error("Envie um arquivo com apenas uma aba de acabamento.");
  const sheet=wb.Sheets[wb.SheetNames[0]];
  const full=sheet["!fullref"]||sheet["!ref"];
  if(full){const bounds=xlsx.utils.decode_range(full);if(bounds.e.r-bounds.s.r>10000||bounds.e.c-bounds.s.c>100)throw Error("Planilha Excel excede os limites de linhas ou colunas.");}
  matrix=xlsx.utils.sheet_to_json(sheet,{header:1,raw:true,defval:"",blankrows:false});
  const date1904=wb.Workbook?.WBProps?.date1904;
  if(date1904===true||date1904===1||date1904==="1"){
   const parse=xlsx.SSF.parse_date_code.bind(xlsx.SSF);xlsx={SSF:{parse_date_code:v=>parse(v,{date1904:true})}};
  }
 }else{
  let text;
  if(u[0]===255&&u[1]===254)text=new TextDecoder("utf-16le").decode(u);
  else if(u[0]===254&&u[1]===255)text=new TextDecoder("utf-16be").decode(u);
  else try{text=new TextDecoder("utf-8",{fatal:true}).decode(u);}catch(_){text=new TextDecoder("windows-1252").decode(u);}
  text=text.replace(/^\uFEFF/,"");const first=text.split(/\r?\n/,1)[0];const sep=first.includes("\t")?"\t":first.includes(";")?";":",";
  matrix=splitDelimited(text,sep);
 }
 matrix=matrix.filter(r=>r.some(v=>String(v??"").trim()!==""));
 if(!matrix.length)throw Error("Arquivo sem cabeçalho");
 const head=matrix.shift().map(norm),indexes=headers.map(h=>head.indexOf(h));
 if(indexes.some(i=>i<0)||headers.some(h=>head.filter(v=>v===h).length!==1))throw Error("Cabeçalho incompatível. Use as oito colunas da exportação de acabamento.");
 if(matrix.length>10000)throw Error("Máximo de 10.000 linhas por importação.");
 const rows=[],errors=[];
 matrix.forEach((r,i)=>{try{rows.push(validate(Object.fromEntries(keys.map((k,j)=>[k,r[indexes[j]]])),xlsx));}catch(e){if(errors.length<15)errors.push(`Linha ${i+2}: ${e.message}`);}});
 if(errors.length)throw Error("Importação bloqueada por dados inválidos:\n"+errors.join("\n"));
 let min="",max="",q=0,milli=0n;const seen=new Set();
 for(const r of rows){if(!min||r.data<min)min=r.data;if(!max||r.data>max)max=r.data;q+=r.quantidade;milli+=BigInt(r.volume_unitario.replace(".",""))*BigInt(r.quantidade);seen.add(JSON.stringify(r));}
 const vol=`${milli/1000n}.${String(milli%1000n).padStart(3,"0")}`;
 return {rows,min,max,quantity:q,volume:vol,repeated:rows.length-seen.size};
}
async function hash(buffer){if(!g.crypto?.subtle)throw Error("Importação requer HTTPS ou localhost para verificação SHA-256.");return [...new Uint8Array(await g.crypto.subtle.digest("SHA-256",buffer))].map(x=>x.toString(16).padStart(2,"0")).join("");}
g.MaqImport={parseBuffer,validate,isoDate,hash};
})(globalThis);
