const sales=[];
let editingCode=null,selectedCode=null,isNewRecord=false;
let items=[{name:'',type:'Produto',price:0,qty:0}],parts=[];
function normSalesRoleStr(v){
  return String(v||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}
function getSalesSession(){
  try{return JSON.parse(localStorage.getItem('piremaxx_sessao')||'null')}catch(e){return null}
}
function isSalesMasterUser(sess){
  const s=sess===undefined?getSalesSession():sess;
  if(!s||typeof s!=='object')return false;
  const role=normSalesRoleStr(s.perfil);
  if(role==='admin'||role==='administrador'||role==='master')return true;
  return Boolean(s.permissoes&&s.permissoes.configuracoes===true);
}
function canSalesGeneralDelete(sess){
  const s=sess===undefined?getSalesSession():sess;
  if(!s||typeof s!=='object')return false;
  if(isSalesMasterUser(s))return true;
  return !(s.permissoes&&s.permissoes.excluir===false);
}
function saleBelongsToCurrentUser(sale,sess){
  // The API already applied the permission scope. A record marked by the
  // sync layer as server-active must not be hidden by a stale local session.
  if(sale&&sale.__serverActive===true)return true;
  const s=sess===undefined?getSalesSession():sess;
  if(isSalesMasterUser(s))return true;
  if(!sale||typeof sale!=='object'||!s||typeof s!=='object')return false;
  const uLogin=normSalesRoleStr(s.login);
  const sLogin=normSalesRoleStr(sale.vendorLogin);
  if(uLogin&&sLogin&&uLogin===sLogin)return true;
  if(sale.vendorId!=null&&s.id!=null&&String(sale.vendorId).trim()!==''&&Number(sale.vendorId)===Number(s.id))return true;
  const uName=normSalesRoleStr(s.nome);
  const sVendor=normSalesRoleStr(sale.vendor);
  if(!uName||!sVendor)return false;
  if(sVendor===uName)return true;
  const uParts=uName.split(/\s+/).filter(Boolean);
  const sParts=sVendor.split(/\s+/).filter(Boolean);
  if(uParts.length>=2&&sParts.length>=2&&uParts[0]===sParts[0]&&uParts[uParts.length-1]===sParts[sParts.length-1])return true;
  return false;
}
function resolveVendorIdentity(vendorName,previousSale,sess){
  const s=sess===undefined?getSalesSession():sess;
  if(!isSalesMasterUser(s)&&s){
    return{
      vendor:String(s.nome||vendorName||'').trim(),
      vendorLogin:String(s.login||'').toLowerCase(),
      vendorId:s.id!=null?s.id:null
    };
  }
  const chosen=String(vendorName||(s&&s.nome)||'Diego Miranda').trim();
  const chosenNorm=normSalesRoleStr(chosen);
  try{
    const users=JSON.parse(localStorage.getItem('piremaxx_usuarios')||'[]');
    if(Array.isArray(users)){
      // Gerenciamento de usuários é a fonte: ativo tem prioridade sobre
      // desativado/recriado com o mesmo nome; palavrasChave serve de apelido.
      const pools=[users.filter(u=>u&&u.ativo!==false),users];
      let hit=null;
      for(const pool of pools){
        if(hit||!pool.length)continue;
        const exact=pool.filter(u=>u&&normSalesRoleStr(u.nome)===chosenNorm);
        if(exact.length===1){hit=exact[0];continue;}
        if(exact.length>1)continue;
        const byKeywords=pool.filter(u=>u&&normSalesRoleStr(u.palavrasChave)===chosenNorm);
        if(byKeywords.length===1){hit=byKeywords[0];continue;}
        const cParts=chosenNorm.split(/\s+/).filter(Boolean);
        const candidates=pool.filter(u=>{
          if(!u)return false;
          const p=normSalesRoleStr(u.nome).split(/\s+/).filter(Boolean);
          if(!p.length||!cParts.length)return false;
          if(cParts.length>=2)return p.length>=2&&p[0]===cParts[0]&&p[p.length-1]===cParts[cParts.length-1];
          return p[0]===cParts[0];
        });
        if(candidates.length===1)hit=candidates[0];
      }
      if(hit){
        return{
          vendor:chosen,
          vendorLogin:String(hit.login||'').toLowerCase(),
          vendorId:hit.id!=null?hit.id:null
        };
      }
    }
  }catch(e){}
  if(previousSale&&normSalesRoleStr(previousSale.vendor)===chosenNorm){
    return{
      vendor:chosen,
      vendorLogin:String(previousSale.vendorLogin||'').toLowerCase(),
      vendorId:previousSale.vendorId!=null?previousSale.vendorId:null
    };
  }
  if(s&&normSalesRoleStr(s.nome)===chosenNorm){
    return{
      vendor:chosen,
      vendorLogin:String(s.login||'').toLowerCase(),
      vendorId:s.id!=null?s.id:null
    };
  }
  return{vendor:chosen,vendorLogin:'',vendorId:null};
}
function isUsedTiresSaleMode(){
  const formEl=document.getElementById('newSale');
  const sel=document.querySelector('#newSale .form-grid select');
  if(formEl&&!formEl.classList.contains('hidden')&&sel&&sel.value){
    return sel.value==='Pneus usados';
  }
  const activeTab=localStorage.getItem('activeSalesTab');
  return activeTab==='used_tires'||Boolean(document.getElementById('usedTiresTab')?.classList.contains('active'));
}
function getUsedStockMap(){
  try{return JSON.parse(localStorage.getItem('piremaxx_estoque_usados')||'{}')||{}}catch(e){return {}}
}
function saveUsedStockMap(map){
  try{localStorage.setItem('piremaxx_estoque_usados',JSON.stringify(map||{}))}catch(e){}
}
function buildCatalogProducts(forUsedMode){
  const usedMode=forUsedMode!==undefined?Boolean(forUsedMode):isUsedTiresSaleMode();
  let local=[];
  try{local=JSON.parse(localStorage.getItem('localProducts')||'[]')}catch(e){}
  const deleted=new Set((()=>{try{return JSON.parse(localStorage.getItem('deletedProductCodes')||'[]')}catch(e){return[]}})().map(String));
  const usedMap=getUsedStockMap();
  const imported=window.cloneData?.products||window.importedProducts||[];
  const catalog=[...local,...imported].filter(function(p){
    const type=String(p.type||'Produto').toLowerCase();
    const code=String(p.code||p.sku||'').trim();
    if(code&&deleted.has(code))return false;
    return type!=='serviço'&&type!=='servico'&&String(p.name||p.sku||'').trim();
  });
  const seen=new Set();
  const mapped=catalog.map(function(p){
    const name=String(p.name||p.sku||('Produto '+p.code));
    const code=String(p.code||p.sku||'');
    const price=Number(p.usedPrice&&usedMode?p.usedPrice:(p.price??p.salePrice??p.precoVenda??0))||0;
    const mainRaw=p.stock??p.estoque;
    const mainTracked=Object.prototype.hasOwnProperty.call(p,'stock')||Object.prototype.hasOwnProperty.call(p,'estoque');
    const mainStock=mainTracked?Math.max(0,Number(mainRaw)||0):null;
    const mapKeyCode=code.trim().toLowerCase();
    const mapKeyName=name.trim().toLowerCase();
    const usedRaw=(p.usedStock!==undefined&&p.usedStock!==null)?p.usedStock:((p.estoqueUsado!==undefined&&p.estoqueUsado!==null)?p.estoqueUsado:(usedMap[mapKeyCode]!==undefined?usedMap[mapKeyCode]:(usedMap[mapKeyName]!==undefined?usedMap[mapKeyName]:0)));
    const usedStock=Math.max(0,Number(usedRaw)||0);
    if(usedMode){
      return[name,code,price,usedStock,true,mainStock,usedStock];
    }
    return[name,code,price,mainStock,mainTracked,mainStock,usedStock];
  }).filter(function(p){
    const key=p[1]+'|'+p[0].toLowerCase();
    if(seen.has(key))return false;
    seen.add(key);
    return true;
  });
  return mapped.length?mapped:[['A-103-175/65/R14','103',190,usedMode?0:null,usedMode,null,0],['A-104-175/70/R14','104',210,usedMode?0:null,usedMode,null,0],['A-110-185/65/R15','110',240,usedMode?0:null,usedMode,null,0],['A-102-175/70/R13','102',250,usedMode?0:null,usedMode,null,0]];
}
let products=buildCatalogProducts(false);
function refreshCatalogProducts(forUsedMode){
  products=buildCatalogProducts(forUsedMode);
  return products;
}
function syncItemStockState(item,forUsedMode){
  if(!item)return;
  if(String(item.type||'Produto').toLowerCase()==='serviço'){
    item.stockTracked=false;
    item.stock=null;
    return;
  }
  const usedMode=forUsedMode!==undefined?Boolean(forUsedMode):isUsedTiresSaleMode();
  const list=refreshCatalogProducts(usedMode);
  const normName=String(item.name||'').trim().toLowerCase();
  const normCode=String(item.code||'').trim().toLowerCase();
  if(!normName&&!normCode){
    item.stockTracked=false;
    item.stock=null;
    return;
  }
  const hit=list.find(function(p){
    return (normCode&&String(p[1]).trim().toLowerCase()===normCode && (!normName||p[0].toLowerCase()===normName)) || (normName&&p[0].toLowerCase()===normName);
  })||list.find(function(p){
    return normCode&&String(p[1]).trim().toLowerCase()===normCode;
  });
  if(hit){
    item.stockTracked=usedMode?true:Boolean(hit[4]);
    item.stock=usedMode?Math.max(0,Number(hit[3])||0):(hit[3]??null);
    item.stockPool=usedMode?'used':'main';
  }else if(usedMode){
    item.stockTracked=true;
    item.stock=0;
    item.stockPool='used';
  }
}
function getReservedStockForCurrentSale(item,forUsedMode){
  if(!item||isNewRecord||!editingCode)return 0;
  const key=String(editingCode).trim();
  if(!key)return 0;
  const targetPool=(forUsedMode!==undefined?Boolean(forUsedMode):isUsedTiresSaleMode())?'used':'main';
  let ledger={};
  try{ledger=JSON.parse(localStorage.getItem('piremaxx_stock_ledger')||'{}')}catch(e){ledger={}}
  const map=ledger[key];
  if(!map||typeof map!=='object')return 0;
  const normName=String(item.name||'').trim().toLowerCase();
  const normCode=String(item.code||'').trim().toLowerCase();
  let reserved=0;
  Object.values(map).forEach(function(entry){
    if(!entry)return;
    const entryPool=(entry.pool||'main')==='used'?'used':'main';
    if(entryPool!==targetPool)return;
    const eCode=String(entry.code||'').trim().toLowerCase();
    const eName=String(entry.name||'').trim().toLowerCase();
    const match=(normCode&&eCode&&eCode===normCode)||(normName&&eName&&eName===normName);
    if(match)reserved+=Math.max(0,Number(entry.qty)||0);
  });
  return reserved;
}
function getEffectiveItemStock(item,forUsedMode){
  return Math.max(0,Number(item&&item.stock||0))+getReservedStockForCurrentSale(item,forUsedMode);
}
function triggerInsufficientStockWarning(availStock,forUsedMode){
  const usedMode=forUsedMode!==undefined?Boolean(forUsedMode):isUsedTiresSaleMode();
  const safeStock=Math.max(0,Number(availStock)||0);
  if(usedMode){
    stockWarning('Atenção: estoque de pneus usados insuficiente para a quantidade desta venda. Estoque de usados disponível: '+safeStock+'.');
  }else{
    stockWarning('Atenção: estoque insuficiente para a quantidade desta venda. Estoque disponível: '+safeStock+'.');
  }
}
const money=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});const total=()=>items.reduce((s,x)=>s+(Number(x.price)||0)*(Number(x.qty)||0),0);
// Ativa e histórico com o mesmo protocolo podem ser vendas DIFERENTES
// (reuso legado): bloquear pelo código puro esconde a ativa. Identidade
// = createdAt; sem ele, cliente diferente ou criação após a exclusão
// também provam que é outra venda. (Espelho do helper do servidor e do
// menu-lateral; usa o exposto pelo menu quando disponível.)
function normSaleCodeKeyV(code){const c=String(code==null?'':code).trim();return /^\d+$/.test(c)?String(Number(c)):c}
function isSameSaleAsDeletedHistoryV(sale,histEntry){
  if(typeof window!=='undefined'&&typeof window.piremaxxIsSameSaleAsDeletedHistory==='function'){
    return window.piremaxxIsSameSaleAsDeletedHistory(sale,histEntry);
  }
  if(!sale||!histEntry)return false;
  const codeKey=normSaleCodeKeyV(sale.code);
  if(!codeKey||codeKey!==normSaleCodeKeyV(histEntry.code))return false;
  const histHasIdentity=Boolean(String(histEntry.createdAt||'').trim()||String(histEntry.client||histEntry.cliente||'').trim()||String(histEntry.date||'').trim()||Number(histEntry.total)>0||String(histEntry.type||'').trim()||String(histEntry.vendor||histEntry.vendorLogin||'').trim()||(Array.isArray(histEntry.items)&&histEntry.items.length));
  if(!histHasIdentity)return false;
  const saleCreated=String(sale.createdAt||'').trim();
  const histCreated=String(histEntry.createdAt||'').trim();
  if(saleCreated&&histCreated)return saleCreated===histCreated;
  const normTxt=v=>String(v||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
  const saleClient=normTxt(sale.client||sale.cliente);
  const histClient=normTxt(histEntry.client||histEntry.cliente);
  if(saleClient&&histClient&&saleClient!==histClient)return false;
  const deletedAt=String(histEntry.deletedAt||'').trim();
  if(saleCreated&&deletedAt&&saleCreated>deletedAt)return false;
  const saleUpdated=String(sale.updatedAt||'').trim();
  if(saleUpdated&&deletedAt&&saleUpdated>deletedAt)return false;
  const saleDate=String(sale.date||'').trim().slice(0,10);
  const histDate=String(histEntry.date||'').trim().slice(0,10);
  if(saleDate&&deletedAt&&saleDate>deletedAt.slice(0,10))return false;
  let diffSignals=0;
  if(saleDate&&histDate&&saleDate!==histDate)diffSignals++;
  const saleTotal=Number(sale.total),histTotal=Number(histEntry.total);
  if(Number.isFinite(saleTotal)&&Number.isFinite(histTotal)&&saleTotal>0&&histTotal>0&&Math.abs(saleTotal-histTotal)>0.005)diffSignals++;
  const saleType=normTxt(sale.type),histType=normTxt(histEntry.type);
  if(saleType&&histType&&saleType!==histType)diffSignals++;
  if(Array.isArray(sale.items)&&Array.isArray(histEntry.items)&&sale.items.length&&histEntry.items.length&&sale.items.length!==histEntry.items.length)diffSignals++;
  if(diffSignals>=2)return false;
  return true;
}
function saleBlockedByDeletedHistoryV(sale,historyList,delSet){
  if(sale&&sale.__serverActive===true)return false;
  if(!sale||sale.isPendingSync===true)return false;
  const code=String(sale.code||'').trim();
  if(!code)return false;
  const entries=(Array.isArray(historyList)?historyList:[]).filter(h=>h&&normSaleCodeKeyV(h.code)===normSaleCodeKeyV(code));
  if(entries.length)return entries.some(h=>isSameSaleAsDeletedHistoryV(sale,h));
  return !!(delSet&&(delSet.has(code)||delSet.has(normSaleCodeKeyV(code))));
}
// Linha da tabela (array) bloqueada pela exclusão? Resolve a venda pelo
// código no localSales/importadas e aplica o critério de identidade;
// sem a venda, compara cliente/data da linha com o histórico. Nunca
// bloquear só pelo código puro (reuso legado de protocolo).
function saleRowBlockedByDeletedV(row,delSet){
  const code=String((row&&row[0])||'').trim();
  if(!code)return false;
  let hist=[];try{hist=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]')}catch(e){hist=[]}
  let stored=[];try{stored=JSON.parse(localStorage.getItem('localSales')||'[]')}catch(e){stored=[]}
  const pool=[...(Array.isArray(stored)?stored:[]),...((window.importedSales)||[])];
  const sale=pool.find(s=>s&&normSaleCodeKeyV(s.code)===normSaleCodeKeyV(code));
  if(sale)return saleBlockedByDeletedHistoryV(sale,hist,delSet);
  const parts=String((row&&row[3])||'').split('/');
  const isoDate=parts.length===3?(parts[2]+'-'+parts[1]+'-'+parts[0]):'';
  return saleBlockedByDeletedHistoryV({code:code,client:row&&row[1],date:isoDate},hist,delSet);
}
function generateNextProtocolCode(){
  const saved=JSON.parse(localStorage.getItem('localSales')||'[]');
  let hist=[];
  try{hist=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]')}catch(e){hist=[]}
  const delSet=new Set([
    ...JSON.parse(localStorage.getItem('deletedSaleCodes')||'[]'),
    ...JSON.parse(localStorage.getItem('deletedSalesCodes')||'[]')
  ].map(x=>String(x||'').trim()).filter(Boolean));
  let purgedIds=[];try{purgedIds=JSON.parse(localStorage.getItem('purgedDeletedSaleHistoryIds')||'[]')}catch(e){purgedIds=[]}
  const imported=(window.importedSales||[]);
  const totalReal=saved.length+(Array.isArray(hist)?hist.length:0);
  // Protocolo de venda cancelada/excluída nunca é reutilizado: o
  // histórico, excluídos, purgados e importadas entram no cálculo.
  const validNums=[
    ...sales.map(r=>Number(r[0])||0),
    ...saved.map(s=>Number(s.code)||0),
    ...imported.map(s=>Number(s&&s.code)||0),
    ...(Array.isArray(hist)?hist.map(h=>Number(h&&h.code)||0):[]),
    ...Array.from(delSet).map(c=>Number(c)||0),
    ...(Array.isArray(purgedIds)?purgedIds.map(x=>Number(String(x||'').split('::')[0])||0):[])
  ].filter(n=>n>0&&(n<500||totalReal>=40));
  let max=Math.max(0,...validNums);
  const usedKeys=new Set(validNums.map(n=>String(n)));
  let cand=max+1,guard=0;
  while(guard<10000&&(usedKeys.has(String(cand))||delSet.has(String(cand).padStart(2,'0'))||delSet.has(String(cand)))){cand++;guard++}
  return String(cand).padStart(2,'0');
}
function persistSaleToServerAtomically(saleObj,wasNew,attempt){
  if(location.protocol==='file:'||!saleObj)return;
  attempt=attempt||0;
  const origCode=String(saleObj.code||'').trim();
  const bodyStr=JSON.stringify({sale:saleObj,isNewRecord:Boolean(wasNew)});
  const fetchOpts={
    method:'POST',
    headers:{'Content-Type':'application/json'},
    credentials:'same-origin',
    body:bodyStr
  };
  try{if(new Blob([bodyStr]).size<60000)fetchOpts.keepalive=true}catch(e){}
  fetch('/api/sales/save',fetchOpts)
    .then(function(r){
      if(r.status===401){
        appMessage('Sua sessão expirou no servidor. Faça login novamente para sincronizar esta venda com os outros dispositivos.');
        setTimeout(function(){
          try{sessionStorage.removeItem('piremaxx_tab_auth')}catch(e){}
          try{localStorage.removeItem('piremaxx_sessao')}catch(e){}
          location.replace('login.html?motivo=sessao');
        },1400);
        return null;
      }
      if(r.status===404&&typeof window.piremaxxSyncOnline==='function'){
        window.piremaxxSyncOnline('localSales',localStorage.getItem('localSales')||'[]');
        return null;
      }
      if(!r.ok){
        return r.json().catch(function(){return null}).then(function(errObj){
          console.warn('[Vendas] Falha ao salvar no servidor:',r.status,errObj);
          appMessage((errObj&&errObj.error)||('Venda salva neste aparelho, mas o servidor retornou erro ('+r.status+'). Ela será sincronizada automaticamente.'));
          return null;
        });
      }
      return r.json();
    })
    .then(function(resp){
      if(!resp||!resp.ok||!resp.sale)return;
      if(resp.cancelled){
        // Servidor reconheceu como a propria venda cancelada: nao fingir
        // venda ativa local (ela nunca apareceria nos outros aparelhos).
        console.warn('[Vendas] Servidor tratou o registro como venda cancelada:',resp.sale.code);
        appMessage('Esta venda foi reconhecida pelo servidor como uma venda cancelada e nao foi sincronizada como ativa. Verifique o historico de excluidos.');
        return;
      }
      const srvSale=Object.assign({},resp.sale,{isPendingSync:false,source:'userOverride'});
      const newCode=String(srvSale.code||'').trim();
      const setLocal=typeof window.piremaxxSetLocalStorageOnly==='function'
        ?window.piremaxxSetLocalStorageOnly
        :function(k,v){try{localStorage.setItem(k,v)}catch(e){}};
      if(Array.isArray(resp.deletedSaleCodes)){
        const delStr=JSON.stringify(resp.deletedSaleCodes);
        setLocal('deletedSaleCodes',delStr);
        setLocal('deletedSalesCodes',delStr);
      }
      try{
        const curList=JSON.parse(localStorage.getItem('localSales')||'[]');
        const nextList=curList.filter(s=>{
          const c=String(s&&s.code||'').trim();
          if(c!==origCode&&c!==newCode)return true;
          // Só remove a própria venda (mesma identidade); outra venda
          // distinta com o mesmo protocolo neste aparelho é preservada.
          const sameCreated=saleObj.createdAt&&s.createdAt&&String(s.createdAt)===String(saleObj.createdAt);
          const sameClient=String(s.client||'').trim().toLowerCase()===String(saleObj.client||'').trim().toLowerCase();
          return !(sameCreated||sameClient);
        });
        nextList.unshift(srvSale);
        nextList.sort((a,b)=>(Number(b.code)||0)-(Number(a.code)||0));
        setLocal('localSales',JSON.stringify(nextList));
      }catch(e){}
      if(newCode&&newCode!==origCode){
        // Caso o servidor tenha realocado o número de protocolo por colisão com outro vendedor
        try{
          const ledger=JSON.parse(localStorage.getItem('piremaxx_stock_ledger')||'{}');
          if(ledger[origCode]&&!ledger[newCode]){
            ledger[newCode]=ledger[origCode];
            delete ledger[origCode];
            setLocal('piremaxx_stock_ledger',JSON.stringify(ledger));
          }
        }catch(e){}
        syncReceivablesForSale({code:origCode,type:'Excluído'});
        syncReceivablesForSale(srvSale);
        if(String(editingCode||'')===origCode){
          editingCode=newCode;
          const protoEl=document.getElementById('saleProtocolInput');
          if(protoEl)protoEl.value=newCode;
          if(typeof toggleFinance==='function')toggleFinance(true);
        }
        reloadSalesFromStorage();
      }
      // The atomic endpoint already persisted the sale. Run the regular
      // two-way merge immediately as well so a second device does not have
      // to wait for the next interval/focus event to receive it.
      if(typeof window.piremaxxRunSyncNow==='function')window.piremaxxRunSyncNow();
    })
    .catch(function(){
      if(navigator.onLine!==false){
        console.warn('[Vendas] Sem resposta imediata do servidor; registro marcado como pendente de sincronização.');
      }
      // Nao deixar a venda presa neste aparelho em silencio: tenta de
      // novo algumas vezes e, persistindo, forca o sync completo.
      if(attempt<4){
        setTimeout(function(){persistSaleToServerAtomically(saleObj,wasNew,attempt+1)},3000*(attempt+1));
      }else if(typeof window.piremaxxRunSyncNow==='function'){
        window.piremaxxRunSyncNow();
      }
    });
}
function adjustProductStockSingle(itemCode,itemName,deltaQty,isUsedPool){
  const delta=Number(deltaQty)||0;
  if(!delta)return;
  const useUsedStock=Boolean(isUsedPool);
  const normName=String(itemName||'').trim().toLowerCase();
  const normCode=String(itemCode||'').trim().toLowerCase();
  if(!normName&&!normCode)return;
  let local=[];
  try{local=JSON.parse(localStorage.getItem('localProducts')||'[]')}catch(e){local=[]}
  const usedMap=getUsedStockMap();
  const imported=window.cloneData?.products||window.importedProducts||[];
  const matchFn=function(p){
    const pCode=String(p.code||p.sku||'').trim().toLowerCase();
    const pName=String(p.name||p.sku||'').trim().toLowerCase();
    if(normCode&&pCode&&pCode===normCode)return true;
    if(normName&&pName&&(pName===normName||pName.includes(normName)||normName.includes(pName)))return true;
    return false;
  };
  const nowIso=new Date().toISOString();
  let idx=local.findIndex(matchFn);
  if(idx>=0){
    if(useUsedStock){
      const curUsed=Number(local[idx].usedStock??local[idx].estoqueUsado??usedMap[normCode]??usedMap[normName]??0)||0;
      const nextUsed=curUsed+delta;
      local[idx].usedStock=nextUsed;
      local[idx].updatedAt=nowIso;
      if(normCode)usedMap[normCode]=nextUsed;
      if(normName)usedMap[normName]=nextUsed;
    }else{
      local[idx].stock=(Number(local[idx].stock)||0)+delta;
      local[idx].updatedAt=nowIso;
    }
  }else{
    const imp=imported.find(matchFn);
    if(imp){
      if(useUsedStock){
        const curUsed=Number(imp.usedStock??imp.estoqueUsado??usedMap[normCode]??usedMap[normName]??0)||0;
        const nextUsed=curUsed+delta;
        const copy=Object.assign({},imp,{usedStock:nextUsed,updatedAt:nowIso});
        local.unshift(copy);
        if(normCode)usedMap[normCode]=nextUsed;
        if(normName)usedMap[normName]=nextUsed;
      }else{
        const copy=Object.assign({},imp,{stock:(Number(imp.stock)||0)+delta,updatedAt:nowIso});
        local.unshift(copy);
      }
    }else if(normName){
      const catHit=refreshCatalogProducts(useUsedStock).find(p=>p[0].toLowerCase()===normName||(normCode&&String(p[1]).toLowerCase()===normCode));
      const newObj={
        code:catHit?String(catHit[1]):(itemCode||String(Date.now()).slice(-4)),
        name:catHit?catHit[0]:itemName,
        category:useUsedStock?'Pneus Usados':'Geral',
        type:'Produto',
        price:catHit?Number(catHit[2]):0,
        stock:useUsedStock?0:delta,
        usedStock:useUsedStock?delta:0,
        updatedAt:nowIso
      };
      local.unshift(newObj);
      if(useUsedStock){
        if(normCode)usedMap[normCode]=delta;
        if(normName)usedMap[normName]=delta;
      }
    }
  }
  if(useUsedStock)saveUsedStockMap(usedMap);
  localStorage.setItem('localProducts',JSON.stringify(local));
  refreshCatalogProducts();
}
function syncStockForSale(saleCode,newItems,newType,previousSaleObj){
  const key=String(saleCode||'').trim();
  if(!key)return;
  let ledger={};
  try{ledger=JSON.parse(localStorage.getItem('piremaxx_stock_ledger')||'{}')}catch(e){ledger={}}
  let oldMap=ledger[key];
  if(!oldMap&&previousSaleObj&&(previousSaleObj.type==='Venda'||previousSaleObj.type==='Pneus usados')&&Array.isArray(previousSaleObj.items)){
    oldMap={};
    const prevPool=previousSaleObj.type==='Pneus usados'?'used':'main';
    previousSaleObj.items.forEach(function(it){
      if(String(it.type||'Produto').toLowerCase()==='serviço')return;
      const k=(String(it.code||'')+'|'+String(it.name||'').trim().toLowerCase());
      oldMap[k]={code:it.code||'',name:it.name||'',qty:(oldMap[k]?.qty||0)+(Number(it.qty)||0),pool:prevPool};
    });
  }
  if(oldMap){
    const fallbackOldPool=previousSaleObj&&previousSaleObj.type==='Pneus usados'?'used':'main';
    Object.values(oldMap).forEach(function(entry){
      const wasUsed=(entry.pool||fallbackOldPool)==='used';
      if(entry.qty)adjustProductStockSingle(entry.code,entry.name,+Number(entry.qty),wasUsed);
    });
  }
  if((newType==='Venda'||newType==='Pneus usados')&&Array.isArray(newItems)){
    const nextMap={};
    const isUsedSale=newType==='Pneus usados';
    const catList=refreshCatalogProducts(isUsedSale);
    newItems.forEach(function(it){
      if(String(it.type||'Produto').toLowerCase()==='serviço')return;
      const q=Number(it.qty)||0;
      const nm=String(it.name||'').trim();
      if(!nm||q<=0)return;
      const catHit=catList.find(p=>p[0].toLowerCase()===nm.toLowerCase());
      const cd=it.code||(catHit?catHit[1]:'');
      const k=String(cd)+'|'+nm.toLowerCase();
      nextMap[k]={code:cd,name:nm,qty:(nextMap[k]?.qty||0)+q,pool:isUsedSale?'used':'main'};
      adjustProductStockSingle(cd,nm,-q,isUsedSale);
    });
    ledger[key]=nextMap;
  }else{
    delete ledger[key];
  }
  localStorage.setItem('piremaxx_stock_ledger',JSON.stringify(ledger));
}
function syncReceivablesForSale(sale){
  if(!sale||!sale.code)return;
  const targetCode=String(sale.code).trim();
  const setLocalOnly=typeof window.piremaxxSetLocalStorageOnly==='function'
    ?window.piremaxxSetLocalStorageOnly
    :function(k,v){try{localStorage.setItem(k,v)}catch(e){}};
  let list=[];
  try{list=JSON.parse(localStorage.getItem('piremaxx_contas_receber')||'[]')}catch(e){list=[]}
  const removedIds=[];
  list=list.filter(function(x){
    if(!x||typeof x!=='object')return false;
    const byCode=String(x.saleCode||'').trim()===targetCode;
    const desc=String(x.description||x.descricao||'');
    const m=desc.match(/(?:c[óo]digo|venda\s*#?)\s*(\d+)/i);
    if(byCode||(m&&String(m[1]).trim()===targetCode)){
      const rid=String(x.id??x.code??'').trim();
      if(rid)removedIds.push(rid);
      return false;
    }
    return true;
  });
  const isSaleActive=(sale.type==='Venda'||sale.type==='Pneus usados');
  const newEntries=[];
  if(isSaleActive){
    const fin=(Array.isArray(sale.financial)&&sale.financial.length)?sale.financial:(sale.parts||[]);
    const labelPrefix=sale.type==='Pneus usados'?'Venda Pneus Usados #':'Venda #';
    fin.forEach(function(f,idx){
      const rec={
        id:'VENDA-'+sale.code+'-'+(idx+1),
        code:'VENDA-'+sale.code+'-'+(idx+1),
        saleCode:String(sale.code),
        description:labelPrefix+sale.code+' ('+(idx+1)+'/'+fin.length+') - '+(sale.client||'Cliente'),
        category:'Receitas de vendas',
        client:sale.client||'',
        contact:sale.client||'',
        date:f.date||sale.date||todayValue(),
        dueDate:f.date||sale.date||todayValue(),
        paymentDate:f.status==='Recebido'?(f.date||sale.date||todayValue()):'',
        value:Number(f.value)||0,
        method:f.method||'Dinheiro',
        status:f.status==='Recebido'?'Recebido':'A receber',
        notes:sale.notes||''
      };
      newEntries.push(rec);
      list.unshift(rec);
    });
  }
  // Atualiza cache local SEM sobrescrever todas as contas a receber do servidor via /api/storage
  setLocalOnly('piremaxx_contas_receber',JSON.stringify(list));
  try{
    const delSet=new Set(JSON.parse(localStorage.getItem('deletedReceivableCodes')||'[]').map(x=>String(x||'').trim()).filter(Boolean));
    let delChanged=false;
    if(!isSaleActive&&removedIds.length){
      removedIds.forEach(function(id){if(!delSet.has(id)){delSet.add(id);delChanged=true}});
    }else if(isSaleActive&&newEntries.length){
      newEntries.forEach(function(rec){
        const rid=String(rec.id||'').trim(),rcd=String(rec.code||'').trim();
        if(rid&&delSet.delete(rid))delChanged=true;
        if(rcd&&delSet.delete(rcd))delChanged=true;
      });
    }
    if(delChanged)localStorage.setItem('deletedReceivableCodes',JSON.stringify(Array.from(delSet)));
  }catch(e){}
  if(location.protocol!=='file:'){
    fetch('/api/sale-receivables-sync',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      credentials:'same-origin',
      keepalive:true,
      body:JSON.stringify({
        saleCode:targetCode,
        remove:!isSaleActive,
        receivables:newEntries
      })
    }).catch(function(){});
  }
}
function ensureDeletedSalesNormalized(){
  try{
    try{localStorage.removeItem('deletedSales')}catch(e){}
    const DEL_EPOCH='antifraude-v67';
    if(localStorage.getItem('piremaxx_deleted_sales_epoch')!==DEL_EPOCH){
      try{
        const setLoc=typeof window.piremaxxSetLocalStorageOnly==='function'
          ?window.piremaxxSetLocalStorageOnly
          :function(k,v){localStorage.setItem(k,v)};
        const localHist=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]');
        const activeLoc=JSON.parse(localStorage.getItem('localSales')||'[]');
        const activeSet=new Set((Array.isArray(activeLoc)?activeLoc:[]).map(s=>String((s&&s.code)||'').trim()).filter(Boolean));
        const validDel=new Set();
        (Array.isArray(localHist)?localHist:[]).forEach(h=>{
          const c=String((h&&h.code)||'').trim();
          if(c&&!activeSet.has(c))validDel.add(c);
        });
        const cleanJson=JSON.stringify([...validDel]);
        setLoc('deletedSaleCodes',cleanJson);
        setLoc('deletedSalesCodes',cleanJson);
        setLoc('piremaxx_deleted_sales_epoch',DEL_EPOCH);
      }catch(e){}
    }
    const d1=JSON.parse(localStorage.getItem('deletedSaleCodes')||'[]');
    const d2=JSON.parse(localStorage.getItem('deletedSalesCodes')||'[]');
    const delSet=new Set([...(Array.isArray(d1)?d1:[]),...(Array.isArray(d2)?d2:[])].map(c=>String(c||'').trim()).filter(Boolean));
    // Ativa distinta que reutilizou o protocolo no legado não pode ficar
    // bloqueada pelo código da excluída antiga: tira o código da lista
    // local (a identidade da excluída continua no histórico).
    try{
      const histNow=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]');
      const activeNow=JSON.parse(localStorage.getItem('localSales')||'[]');
      (Array.isArray(activeNow)?activeNow:[]).forEach(s=>{
        if(!s||s.isPendingSync===true)return;
        const c=String(s.code||'').trim();
        if(!c||!(delSet.has(c)||delSet.has(normSaleCodeKeyV(c))))return;
        const entries=(Array.isArray(histNow)?histNow:[]).filter(h=>h&&normSaleCodeKeyV(h.code)===normSaleCodeKeyV(c));
        if(entries.length&&!entries.some(h=>isSameSaleAsDeletedHistoryV(s,h))){
          delSet.delete(c);delSet.delete(normSaleCodeKeyV(c));
          if(/^\d+$/.test(c))delSet.delete(String(Number(c)).padStart(2,'0'));
        }
      });
    }catch(e){}
    const changed=(Array.isArray(d1)?d1.length:0)!==delSet.size||(Array.isArray(d2)?d2.length:0)!==delSet.size;
    if(changed){
      const arr=JSON.stringify([...delSet]);
      const setLoc=typeof window.piremaxxSetLocalStorageOnly==='function'
        ?window.piremaxxSetLocalStorageOnly
        :function(k,v){localStorage.setItem(k,v)};
      setLoc('deletedSaleCodes',arr);
      setLoc('deletedSalesCodes',arr);
    }
    return delSet;
  }catch(e){return new Set()}
}
function reloadSalesFromStorage(){
  const deletedSaleSet=ensureDeletedSalesNormalized();
  const curSess=getSalesSession();
  sales.length=0;
  let histForBlock=[];
  try{histForBlock=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]')}catch(e){histForBlock=[]}
  if(window.importedSales){
    window.importedSales.forEach(s=>{
      const code=String(s.code);
      if(!saleBlockedByDeletedHistoryV(s,histForBlock,deletedSaleSet)&&saleBelongsToCurrentUser(s,curSess)){
        sales.push([code,s.client,s.vendor,s.date?.split('-').reverse().join('/')||'',s.type,money(s.total)]);
      }
    });
  }
  let storedSales=[];
  try{storedSales=JSON.parse(localStorage.getItem('localSales')||'[]')}catch(e){storedSales=[]}
  const localSavedSales=storedSales.filter(s=>s&&!saleBlockedByDeletedHistoryV(s,histForBlock,deletedSaleSet)&&saleBelongsToCurrentUser(s,curSess));
  localSavedSales.slice().reverse().forEach(s=>{
    if(s.vendor==='Sim'||!s.vendor){s.vendor=(curSess&&curSess.nome)||'Diego Miranda';}
    const formatted=[String(s.code),s.client,s.vendor,(s.date||'').split('-').reverse().join('/'),s.type||'Venda',money(s.total)];
    const existingIdx=sales.findIndex(r=>String(r[0])===String(s.code));
    if(existingIdx>=0)sales[existingIdx]=formatted;else sales.unshift(formatted);
  });
  // Sem filtro final por código puro: ele escondia a ativa distinta que
  // reutilizou o protocolo no legado. O bloqueio já foi feito por
  // identidade em saleBlockedByDeletedHistoryV acima.
  const tableEl=document.querySelector('.sales-table');
  const rawTab=localStorage.getItem('activeSalesTab');
  if(rawTab==='deleted'||tableEl?.dataset.deletedView==='1'){
    if(typeof window.renderDeletedSalesHistory==='function')window.renderDeletedSalesHistory();
    window.__salesBootReady=true;
    if(typeof window.__finishSalesBoot==='function')requestAnimationFrame(window.__finishSalesBoot);
    else document.documentElement.classList.remove('sales-booting');
    return;
  }
  if(rawTab==='returns'||tableEl?.dataset.returnsView==='1'){
    window.__salesBootReady=true;
    if(typeof window.__finishSalesBoot==='function')requestAnimationFrame(window.__finishSalesBoot);
    else document.documentElement.classList.remove('sales-booting');
    return;
  }
  const tbody=document.getElementById('saleRows');
  if(tbody){
    tbody.innerHTML=sales.map(r=>'<tr><td><input type="checkbox" class="sale-select"></td>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('');
  }
  const currentMode=rawTab==='quotes'?'quotes':(rawTab==='used_tires'?'used_tires':'sales');
  if(typeof filterSalesRows==='function')filterSalesRows(currentMode);
  if(typeof window.setSalesPaginationMode==='function')window.setSalesPaginationMode(currentMode,true);
  window.__salesBootReady=true;
  if(typeof window.__finishSalesBoot==='function')requestAnimationFrame(window.__finishSalesBoot);
  else document.documentElement.classList.remove('sales-booting');
}
window.refreshCatalogProducts=refreshCatalogProducts;
window.reloadSalesFromStorage=reloadSalesFromStorage;
reloadSalesFromStorage();
function recalcPartsFromCart(){
  const tot=Math.max(0,Number(total())||0);
  if(!parts||!parts.length){
    parts=[{days:0,value:Number(tot.toFixed(2)),edited:false,loaded:false}];
  }else{
    const domRows=[...document.querySelectorAll('#installments .installment')];
    domRows.forEach(function(r,i){
      if(!parts[i])return;
      const num=r.querySelector('input[type="number"]');
      if(num&&num.dataset.edited==='1'){
        parts[i].value=Number(num.value)||0;
        parts[i].edited=true;
      }
    });
    const editedParts=parts.filter(function(p){return p.edited});
    const uneditedParts=parts.filter(function(p){return !p.edited});
    const sumEdited=editedParts.reduce(function(s,p){return s+(Number(p.value)||0)},0);
    if(editedParts.length&&uneditedParts.length&&sumEdited<=tot){
      const remainCents=Math.max(0,Math.round((tot-sumEdited)*100));
      const cnt=uneditedParts.length;
      const base=Math.floor(remainCents/cnt),rem=remainCents%cnt;
      uneditedParts.forEach(function(p,i){
        p.value=Number(((base+(i<rem?1:0))/100).toFixed(2));
        p.loaded=true;
      });
    }else{
      const cents=Math.round(tot*100);
      const cnt=parts.length;
      const base=cnt?Math.floor(cents/cnt):0,rem=cnt?(cents%cnt):0;
      parts.forEach(function(p,i){
        p.edited=false;
        p.loaded=true;
        p.value=Number(((base+(i<rem?1:0))/100).toFixed(2));
      });
      document.querySelectorAll('#installments .installment input[type="number"]').forEach(function(inp){delete inp.dataset.edited});
    }
  }
  renderParts();
}
function removeCartItem(i){
  items.splice(i,1);
  if(!items.length)items=[{name:'',type:'Produto',price:0,qty:0}];
  recalcPartsFromCart();
  renderItems();
}
function closeAllProductListsExcept(activeIdx){
  items.forEach(function(other,index){
    if(index===activeIdx)return;
    if(other.previousName){
      other.name=other.previousName;
      other.selected=true;
      delete other.previousName;
    }else if(other.name){
      other.selected=true;
    }
    other.focused=false;
    other.showAllProducts=false;
  });
}
function escAttr(v){return String(v??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}
function renderItems(){const usedMode=isUsedTiresSaleMode();refreshCatalogProducts(usedMode);document.getElementById('items').innerHTML=items.map((x,i)=>'<div class="cart-row'+(x.focused?' dropdown-open':'')+'"><div class="product-wrap"><input tabindex="0" placeholder="Adicionar item" value="'+escAttr(x.name)+'" onfocus="productFocus('+i+')" onclick="productClick('+i+')" oninput="productInput('+i+',this.value)" onkeydown="productKeydown(event,'+i+')">'+(x.focused?'<div class="product-list">'+products.filter(p=>x.showAllProducts||p[0].toLowerCase().includes(x.name.toLowerCase())).map((p,j)=>{const stBadge=usedMode?(' · Est. Usados: '+(p[3]??0)):(p[4]?(' · Est.: '+(p[3]??0)):'');return '<button tabindex="0" type="button" class="'+(Number(x.activeIndex||0)===j?'active':'')+'" aria-selected="'+(Number(x.activeIndex||0)===j?'true':'false')+'" data-prod-idx="'+i+'" data-prod-name="'+escAttr(p[0])+'" data-prod-price="'+Number(p[2]||0)+'" data-prod-code="'+escAttr(p[1])+'" onfocus="productOptionFocus('+i+','+j+')" onkeydown="productOptionKeydown(event,'+i+','+j+')">'+escAttr(p[0])+' <small>cód. '+escAttr(p[1])+' · R$ '+Number(p[2]||0).toFixed(2).replace('.',',')+stBadge+'</small></button>'}).join('')+'</div>':'')+'</div><input tabindex="0" type="number" min="0" step=".01" value="'+x.price+'" oninput="updateItem('+i+',\'price\',this.value)"><input tabindex="0" type="number" min="0" step="1" value="'+x.qty+'" oninput="updateItem('+i+',\'qty\',this.value)"><span>R$ 0,00</span><span>'+money(x.price*x.qty)+' <button tabindex="0" type="button" class="item-remove" title="Excluir item" aria-label="Excluir item" onclick="removeCartItem('+i+')"><img src="public/icons/icons8-remove-48.png" alt="Excluir item" class="local-action-icon"></button></span><small class="pmx-cell-lbl pmx-slbl-2">Preço</small><small class="pmx-cell-lbl pmx-slbl-3">Quantidade</small><small class="pmx-cell-lbl pmx-slbl-4">Desconto</small><small class="pmx-cell-lbl pmx-slbl-5">Total</small></div>').join('');refresh()}
function focusProductInput(i){const input=document.querySelectorAll('.cart-row')[i]?.querySelector('input[placeholder="Adicionar item"]');if(input){input.focus();input.setSelectionRange(input.value.length,input.value.length)}}
function productFocus(i){if(items[i]?.focused&&items.every((other,idx)=>idx===i||!other.focused))return;productClick(i)}
function productClick(i){const item=items[i];if(!item)return;refreshCatalogProducts();closeAllProductListsExcept(i);if(item.selected||item.previousName||item.name){item.previousName=item.previousName||item.name;item.showAllProducts=true;const current=products.findIndex(function(p){return p[0].toLowerCase()===String(item.previousName||item.name).toLowerCase()});item.activeIndex=current>=0?current:0}else{item.showAllProducts=false;item.activeIndex=0}item.focused=true;item.selected=false;renderItems();focusProductInput(i)}
function productInput(i,v){closeAllProductListsExcept(i);items[i].name=v;delete items[i].previousName;items[i].showAllProducts=false;items[i].focused=true;items[i].selected=false;items[i].activeIndex=0;renderItems();focusProductInput(i)}
function productOptionFocus(i,index){items[i].activeIndex=index;updateProductHighlight(i);ensureProductVisible(i,index)}
function updateProductHighlight(i){const row=document.querySelectorAll('.cart-row')[i];if(!row)return;row.querySelectorAll('.product-list button').forEach(function(button,index){const active=index===Number(items[i].activeIndex||0);button.classList.toggle('active',active);button.setAttribute('aria-selected',active?'true':'false')})}
function ensureProductVisible(i,index){const list=document.querySelectorAll('.cart-row')[i]?.querySelector('.product-list'),option=list?.querySelectorAll('button')[index];if(!list||!option)return;const top=option.offsetTop,bottom=top+option.offsetHeight;if(top<list.scrollTop)list.scrollTop=top;else if(bottom>list.scrollTop+list.clientHeight)list.scrollTop=bottom-list.clientHeight}
function productKeydown(event,i){
  const list=document.querySelectorAll('.cart-row')[i]?.querySelector('.product-list');
  if(!list)return;
  const options=[...list.querySelectorAll('button')];
  if(event.key==='Escape'){event.preventDefault();if(items[i].previousName){items[i].name=items[i].previousName;items[i].selected=true;delete items[i].previousName}items[i].showAllProducts=false;items[i].focused=false;renderItems();focusProductInput(i);return}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();
    if(options.length){const current=Math.min(Number(items[i].activeIndex||0),options.length-1);const next=event.key==='ArrowDown'?Math.min(current+1,options.length-1):Math.max(current-1,0);items[i].activeIndex=next;updateProductHighlight(i);ensureProductVisible(i,next);focusProductInput(i)}
    return;
  }
  if(event.key==='Enter'&&!event.shiftKey){
    event.preventDefault();
    const active=document.activeElement;
    const option=options.includes(active)?active:options[Number(items[i].activeIndex||0)];
    if(option){const hit=products.find(p=>option.textContent.includes(p[0]));if(hit)chooseProduct(i,hit[0],hit[2],hit[1])}
  }
}
function productOptionKeydown(event,i,index){
  const list=document.querySelectorAll('.cart-row')[i]?.querySelector('.product-list');
  if(!list)return;
  const options=[...list.querySelectorAll('button')];
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault();
    const next=event.key==='ArrowDown'?Math.min(index+1,options.length-1):Math.max(index-1,0);
    items[i].activeIndex=next;updateProductHighlight(i);ensureProductVisible(i,next);options[next]?.focus();
    return;
  }
  if(event.key==='Escape'){event.preventDefault();if(items[i].previousName){items[i].name=items[i].previousName;items[i].selected=true;delete items[i].previousName}items[i].showAllProducts=false;items[i].focused=false;renderItems();focusProductInput(i)}
}
function chooseProduct(i,name,price,code){const usedMode=isUsedTiresSaleMode();refreshCatalogProducts(usedMode);items[i].name=name;delete items[i].previousName;items[i].showAllProducts=false;if(code)items[i].code=code;items[i].price=price;syncItemStockState(items[i],usedMode);if(!items[i].qty||Number(items[i].qty)<=0)items[i].qty=1;const availStock=getEffectiveItemStock(items[i],usedMode);if(items[i].stockTracked&&Number(items[i].qty)>availStock)triggerInsufficientStockWarning(availStock,usedMode);items[i].selected=true;items[i].focused=false;recalcPartsFromCart();renderItems();const priceInput=document.querySelectorAll('.cart-row')[i]?.querySelector('input[type="number"]');if(priceInput)priceInput.focus()}
document.addEventListener('click',function(e){if(!e.target.closest('.product-wrap')){const open=items.some(function(x){return x.focused});if(open){items.forEach(function(x){if(x.previousName){x.name=x.previousName;x.selected=true;delete x.previousName}x.focused=false;x.showAllProducts=false});document.querySelectorAll('.product-list').forEach(function(el){el.style.display='none'})}return}const b=e.target.closest('.product-list button');if(!b)return;const row=b.closest('.cart-row');const idx=b.dataset.prodIdx!==undefined?Number(b.dataset.prodIdx):[...document.querySelectorAll('.cart-row')].indexOf(row);if(b.dataset.prodName&&idx>=0){chooseProduct(idx,b.dataset.prodName,Number(b.dataset.prodPrice)||0,b.dataset.prodCode||'');return}refreshCatalogProducts();const hit=products.find(p=>b.textContent.includes(p[0]));if(hit&&idx>=0)chooseProduct(idx,hit[0],hit[2],hit[1])});
function updateItem(i,f,v){const usedMode=isUsedTiresSaleMode();items[i][f]=Number(String(v).replace(',','.'))||0;syncItemStockState(items[i],usedMode);if(f==='qty'){const row=document.querySelectorAll('#items .cart-row')[i],qtyEl=row?.querySelector('input[type="number"]:nth-of-type(2)');const st=getEffectiveItemStock(items[i],usedMode);if(qtyEl&&items[i].stockTracked){qtyEl.title=(usedMode?'Estoque de usados disponível: ':'Estoque disponível: ')+st;qtyEl.classList.toggle('stock-invalid',Number(items[i].qty)>st)}if(items[i].stockTracked&&items[i].qty>st)triggerInsufficientStockWarning(st,usedMode)}recalcPartsFromCart();refresh()}
document.addEventListener('input',function(e){const row=e.target.closest('.cart-row');if(!row)return;const rows=[...document.querySelectorAll('.cart-row')],i=rows.indexOf(row);const ns=row.querySelectorAll('input[type="number"]');if(i>=0&&ns.length>=2&&e.target.type==='number'){const usedMode=isUsedTiresSaleMode();items[i].price=Number(ns[0].value)||0;items[i].qty=Number(ns[1].value)||0;syncItemStockState(items[i],usedMode);if(e.target===ns[1]&&items[i].stockTracked){const st=getEffectiveItemStock(items[i],usedMode);ns[1].title=(usedMode?'Estoque de usados disponível: ':'Estoque disponível: ')+st;ns[1].classList.toggle('stock-invalid',Number(items[i].qty)>st);if(Number(items[i].qty)>st)triggerInsufficientStockWarning(st,usedMode)}const out=row.querySelectorAll('span');const totalCell=out[out.length-1];if(totalCell)totalCell.innerHTML=money(items[i].price*items[i].qty)+' <button type="button" class="item-remove" title="Excluir item" aria-label="Excluir item" onclick="removeCartItem('+i+')"><img src="public/icons/icons8-remove-48.png" alt="Excluir item" class="local-action-icon"></button>';document.getElementById('qtyTotal').textContent=items.reduce((s,x)=>s+(Number(x.qty)||0),0);document.getElementById('grandTotal').textContent=money(total());document.getElementById('financeTotal').textContent=money(total());recalcPartsFromCart()}});
function refresh(){document.getElementById('qtyTotal').textContent=items.reduce((s,x)=>s+(Number(x.qty)||0),0);document.getElementById('grandTotal').textContent=money(total());document.getElementById('financeTotal').textContent=money(total());renderParts()}
function addItem(){closeAllProductListsExcept(-1);items.push({name:'',type:'Produto',price:0,qty:0,focused:true,selected:false,activeIndex:0});renderItems();focusProductInput(items.length-1)}
function todayValue(){const d=new Date();return[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function renderParts(){if(typeof window.renderParts==='function'&&window.renderParts!==renderParts)return window.renderParts()}
function addInstallment(){if(typeof window.addInstallment==='function'&&window.addInstallment!==addInstallment)return window.addInstallment()}function setPlan(n){if(typeof window.setPlan==='function'&&window.setPlan!==setPlan)return window.setPlan(n)}function togglePlans(){const p=document.getElementById('plans');if(p)p.classList.toggle('hidden')}
function toggleFinance(skipStockWarning){
  const sel=document.querySelector('.form-grid select');
  const typeVal=sel?sel.value:'Venda';
  const usedMode=typeVal==='Pneus usados';
  const shouldWarn=!skipStockWarning&&typeVal!=='Devolução';
  refreshCatalogProducts(usedMode);
  items.forEach(function(it){
    if(it&&it.name){
      syncItemStockState(it,usedMode);
      const availStock=getEffectiveItemStock(it,usedMode);
      if(shouldWarn&&it.stockTracked&&Number(it.qty)>availStock)triggerInsufficientStockWarning(availStock,usedMode);
    }
  });
  document.querySelectorAll('#items .cart-row').forEach(function(row,i){
    const item=items[i],qty=row.querySelector('input[type="number"]:nth-of-type(2)');
    if(!item||!qty)return;
    if(!item.stockTracked){qty.classList.remove('stock-invalid');qty.removeAttribute('title');return}
    const stock=getEffectiveItemStock(item,usedMode);
    qty.title=(usedMode?'Estoque de usados disponível: ':'Estoque disponível: ')+stock;
    qty.classList.toggle('stock-invalid',Number(item.qty)>stock);
  });
  const showFin=(typeVal==='Venda'||typeVal==='Pneus usados'||typeVal==='Orçamento');
  document.querySelector('.finance-title').style.display=showFin?'':'none';
  document.querySelector('.finance-head').style.display=showFin?'':'none';
  document.getElementById('installments').style.display=showFin?'':'none';
  document.querySelector('.finance-total').style.display=showFin?'':'none';
  document.querySelector('.parcel-menu').style.display=showFin?'':'none';
  const title=document.getElementById('formTitle')||document.querySelector('#newSale .sale-header strong');
  if(title){
    const proto=editingCode||generateNextProtocolCode();
    if(typeVal==='Orçamento')title.textContent=(isNewRecord?'Novo orçamento - Protocolo #':'Orçamento número ')+proto;
    else if(typeVal==='Devolução')title.textContent='Devolução da Venda número '+proto;
    else if(typeVal==='Pneus usados')title.textContent=(isNewRecord?'Nova Venda (Pneus Usados) - Protocolo #':'Venda (Pneus Usados) número ')+proto;
    else title.textContent=(isNewRecord?'Nova Venda - Protocolo #':'Venda número ')+proto;
  }
  const protoInput=document.getElementById('saleProtocolInput');
  if(protoInput)protoInput.value=editingCode||'';
}
function getProtocolReturns(protoCode){
  const key=String(protoCode||'').trim();
  if(!key)return[];
  const localRet=JSON.parse(localStorage.getItem('localReturns')||'[]');
  const impRet=window.importedReturns||[];
  const seen=new Set();
  return [...localRet,...impRet].filter(function(ret){
    const rCode=String(ret.code||'').trim();
    if(rCode&&seen.has(rCode))return false;
    const match=String(ret.saleCode||'').trim()===key||rCode.startsWith('DEV-'+key+'-');
    if(match&&rCode)seen.add(rCode);
    return match;
  });
}
function buildReturnsPrintHtml(protoCode){
  const returns=getProtocolReturns(protoCode);
  if(!returns.length)return '';
  const entries=[];
  returns.forEach(function(ret){
    const list=Array.isArray(ret.items)&&ret.items.length?ret.items:[{name:ret.description||'Produto devolvido',qty:ret.quantity||'-',total:Number(ret.total||ret.value||0)}];
    list.forEach(function(x){
      entries.push({
        returnCode:ret.code||'-',
        name:x.name||x.item||'Produto devolvido',
        qty:x.qty??x.quantity??'-',
        total:Number(x.total||x.value||0),
        date:formatPtDate(ret.date)
      });
    });
  });
  const totalRet=returns.reduce((sum,x)=>sum+Number(x.total||x.value||0),0);
  return '<h2>Devoluções registradas</h2><table><thead><tr><th>Devolução</th><th>Produto ou serviço</th><th>Quantidade devolvida</th><th>Valor devolvido</th><th>Data</th></tr></thead><tbody>'+entries.map(function(x){
    return '<tr><td>'+escapeReturnHtml(x.returnCode)+'</td><td>'+escapeReturnHtml(x.name)+'</td><td>'+escapeReturnHtml(x.qty)+'</td><td>'+money(x.total)+'</td><td>'+escapeReturnHtml(x.date)+'</td></tr>';
  }).join('')+'</tbody></table><div class="total" style="font-size:14px;margin-top:8px">Total devolvido: '+money(totalRet)+'</div>';
}
function renderSaleReturnSummary(){
  const saleRoot=document.getElementById('newSale'),old=document.getElementById('saleReturnSummary');
  if(old)old.remove();
  if(!saleRoot||!editingCode)return;
  const returns=getProtocolReturns(editingCode);
  if(!returns.length)return;
  const entries=[];
  returns.forEach(function(ret){(Array.isArray(ret.items)&&ret.items.length?ret.items:[{name:ret.description||'Produto devolvido',qty:'-',total:Number(ret.total||ret.value||0)}]).forEach(function(x){entries.push({returnCode:ret.code||'-',name:x.name||x.item||'Produto devolvido',qty:x.qty??x.quantity??'-',total:Number(x.total||x.value||0),date:String(ret.date||'').split('-').reverse().join('/')||'-'})})});
  const total=returns.reduce((sum,x)=>sum+Number(x.total||x.value||0),0),section=document.createElement('section');section.id='saleReturnSummary';section.className='sale-return-summary';
  section.innerHTML='<div class="sale-return-summary-head"><div><strong>Devoluções registradas</strong><small>Produtos e valores já devolvidos neste protocolo</small></div><b>Total devolvido: '+returnMoney(total)+'</b></div><table><thead><tr><th>Devolução</th><th>Produto ou serviço</th><th>Quantidade devolvida</th><th>Valor devolvido</th><th>Data</th></tr></thead><tbody>'+entries.map(function(x){return'<tr><td>'+escapeReturnHtml(x.returnCode)+'</td><td>'+escapeReturnHtml(x.name)+'</td><td>'+escapeReturnHtml(x.qty)+'</td><td>'+returnMoney(x.total)+'</td><td>'+escapeReturnHtml(x.date)+'</td></tr>'}).join('')+'</tbody></table>';
  const actions=saleRoot.querySelector('.actions');if(actions)actions.before(section);else saleRoot.append(section);
}
function ensureProtocolFieldInForm(){
  const grid=document.querySelector('#newSale .form-grid');
  if(!grid)return;
  if(!document.getElementById('saleProtocolWrap')){
    const wrap=document.createElement('label');
    wrap.id='saleProtocolWrap';
    wrap.innerHTML='Protocolo<input id="saleProtocolInput" readonly style="background:#eef2f4;font-weight:bold;color:#1b2886">';
    grid.insertBefore(wrap,grid.firstChild);
  }
  const oldVoucher=document.getElementById('saleVoucherWrap');
  if(oldVoucher)oldVoucher.remove();
}
function openNewSaleForm(){
  editingCode=null;
  isNewRecord=true;
  showSale(true);
}
window.openNewSaleForm=openNewSaleForm;
function showSale(forceNew){
  ensureProtocolFieldInForm();
  if(forceNew||!editingCode){
    isNewRecord=true;
    editingCode=generateNextProtocolCode();
    if(navigator.onLine && location.protocol!=='file:'){
      fetch('/api/next-protocol', { cache: 'no-store', credentials: 'same-origin' })
        .then(function(r){ return r.ok ? r.json() : null; })
        .then(function(d){
          if(d && d.nextCode && isNewRecord){
            const srvNum=Number(d.nextCode);
            const curNum=Number(editingCode);
            // Servidor nunca REBAIXA o protocolo calculado neste aparelho:
            // se ele conhece menos vendas que o PC (banco vazio/instância
            // nova), aceitar o número menor gerava de novo o protocolo 01
            // já existente localmente.
            if(!isNaN(srvNum) && srvNum > curNum){
              editingCode=String(d.nextCode).padStart(2,'0');
              const inp=document.getElementById('saleProtocolInput');
              if(inp) inp.value=editingCode;
              if(typeof syncSaleHeader==='function') syncSaleHeader();
              else if(typeof toggleFinance==='function') toggleFinance(true);
            }
          }
        }).catch(function(){});
    }
    items=[{name:'',type:'Produto',price:0,qty:0}];
    parts=[];
    const client=document.getElementById('client');if(client)client.value='';
    const activeTabMode=localStorage.getItem('activeSalesTab');
    const isQuoteTab=activeTabMode==='quotes'||document.getElementById('quotesTab')?.classList.contains('active');
    const isUsedTiresTab=activeTabMode==='used_tires'||document.getElementById('usedTiresTab')?.classList.contains('active');
    const type=document.querySelector('.form-grid select');if(type)type.value=isQuoteTab?'Orçamento':(isUsedTiresTab?'Pneus usados':'Venda');
    const qWrap=document.getElementById('quoteStatusWrap');if(qWrap)qWrap.dataset.wasQuote=isQuoteTab?'1':'0';
    const qStatus=document.getElementById('quoteStatus');if(qStatus)qStatus.value='pending';
    const date=document.querySelector('.form-grid input[type="date"]');if(date)date.value=todayValue();
    const notesEl=document.querySelector('#newSale .notes textarea');if(notesEl)notesEl.value='';
    const voucherEl=document.getElementById('saleVoucherInput');if(voucherEl)voucherEl.value='';
    const kwEl=document.getElementById('saleKeywordInput')||document.querySelector('#newSale .form-grid input:not(#client):not([type="date"]):not(#saleProtocolInput):not(#saleVoucherInput)');if(kwEl)kwEl.value='';
  }
  const protoInput=document.getElementById('saleProtocolInput');
  if(protoInput)protoInput.value=editingCode||'';
  document.querySelector('.sales-content').classList.add('hidden');
  document.getElementById('newSale').classList.remove('hidden');
  renderItems();
  toggleFinance();
  if(typeof setupQuoteControls==='function')setupQuoteControls();
  renderSaleReturnSummary();
  if(typeof populateVendors==='function')populateVendors();
}
function toggleType(btn){closeAllProductListsExcept(-1);document.querySelectorAll('.type-menu').forEach(m=>{if(m!==btn.nextElementSibling)m.classList.add('hidden')});document.querySelectorAll('.product-list').forEach(m=>m.style.display='none');const m=btn.nextElementSibling;m.classList.toggle('hidden')}
function chooseType(btn,label){const menu=btn.parentElement;const selector=menu.previousElementSibling;const row=menu.closest('.cart-row');const i=[...document.querySelectorAll('.cart-row')].indexOf(row);if(i>=0)items[i].type=label;selector.textContent=label+' ▾';menu.classList.add('hidden')}
document.addEventListener('click',function(e){if(!e.target.closest('.type-picker'))document.querySelectorAll('.type-menu').forEach(m=>m.classList.add('hidden'))});
const renderItemsBase=renderItems;renderItems=function(){renderItemsBase();document.querySelectorAll('.product-wrap').forEach((w,i)=>{if(w.querySelector('.type-picker'))return;w.insertAdjacentHTML('afterbegin','<div class="type-picker"><button type="button" onclick="toggleType(this)">'+(items[i].type||'Produto')+' ▾</button><div class="type-menu hidden"><button type="button" onclick="chooseType(this,\'Produto\')">⚙ Produto</button><button type="button" onclick="chooseType(this,\'Serviço\')">⚒ Serviço</button></div></div>')})}
const renderItemsWithStock=renderItems;renderItems=function(){renderItemsWithStock();const usedMode=isUsedTiresSaleMode();document.querySelectorAll('#items .cart-row').forEach(function(row,i){const item=items[i],qty=row.querySelector('input[type="number"]:nth-of-type(2)');if(!item||!qty)return;if(item.name)syncItemStockState(item,usedMode);if(!item.stockTracked)return;const stock=getEffectiveItemStock(item,usedMode);qty.removeAttribute('max');qty.title=(usedMode?'Estoque de usados disponível: ':'Estoque disponível: ')+stock;qty.classList.toggle('stock-invalid',Number(item.qty)>stock)})}
function saveSale(){
  const usedMode=isUsedTiresSaleMode();
  const initialType=document.querySelector('.form-grid select')?.value||'Venda';
  let hasStockShortage=false;
  document.querySelectorAll('#items .cart-row').forEach((row,idx)=>{
    if(!items[idx])return;
    const nameInput=row.querySelector('.product-wrap input[placeholder="Adicionar item"]');
    const numInputs=row.querySelectorAll('input[type="number"]');
    if(nameInput)items[idx].name=nameInput.value.trim();
    if(numInputs[0])items[idx].price=Number(String(numInputs[0].value).replace(',','.'))||0;
    if(numInputs[1])items[idx].qty=Number(String(numInputs[1].value).replace(',','.'))||0;
    if(items[idx].price>0&&(!items[idx].qty||items[idx].qty<=0))items[idx].qty=1;
    if(items[idx].name)syncItemStockState(items[idx],usedMode);
    const availStock=getEffectiveItemStock(items[idx],usedMode);
    if(initialType!=='Devolução'&&items[idx].stockTracked&&items[idx].qty>availStock){
      hasStockShortage=true;
      triggerInsufficientStockWarning(availStock,usedMode);
    }
  });
  if(!hasStockShortage)document.getElementById('stockWarning')?.remove();
  const client=document.getElementById('client').value.trim();
  const value=total();
  if(!client){alert('Informe o nome do cliente.');return}
  if(value<=0){alert('Adicione um produto com preço e quantidade.');return}
  const selects=document.querySelectorAll('.form-grid select');
  let type=selects[0]?.value||'Venda';
  const rawQuoteStatus=document.getElementById('quoteStatus')?.value||'pending';

  // Item 9: Caso o usuário selecione "Devolução" no formulário de venda/orçamento
  if(type==='Devolução'){
    const codeToReturn=editingCode||generateNextProtocolCode();
    const existingSale=findReturnSale(codeToReturn)||{
      code:String(codeToReturn),
      client:client,
      vendor:selects[1]?.value||'Diego Miranda',
      date:document.querySelector('.form-grid input[type="date"]')?.value||todayValue(),
      type:'Venda',
      total:value,
      items:JSON.parse(JSON.stringify(items))
    };
    document.getElementById('newSale').classList.add('hidden');
    const root=returnWizardRoot();
    root.classList.remove('hidden');
    returnWizardState={
      step:2,
      sale:existingSale,
      products:returnProducts(existingSale).map(p=>Object.assign({},p,{returnQty:p.originalQty})),
      keywords:(document.getElementById('saleKeywordInput')?.value||'').trim(),
      notes:(document.querySelector('#newSale .notes textarea')?.value||'').trim(),
      finance:'receivables'
    };
    renderReturnStep2();
    return;
  }

  // Item 8: Orçamento cujo status foi alterado para "Convertido em venda" muda automaticamente o tipo para Venda
  if(type==='Orçamento'&&rawQuoteStatus==='converted'){
    type='Venda';
    if(selects[0])selects[0].value='Venda';
  }

  const targetMode=type==='Orçamento'?'quotes':(type==='Pneus usados'?'used_tires':'sales');
  localStorage.setItem('activeSalesTab',targetMode);
  const saved=JSON.parse(localStorage.getItem('localSales')||'[]');
  const wasEditing=!isNewRecord&&Boolean(editingCode);
  let nextCode=editingCode||generateNextProtocolCode();
  if(!wasEditing){
    // Venda nova nunca nasce com protocolo já existente neste aparelho
    // (ativa, importada, histórico ou excluído), mesmo se o formulário
    // abriu com número antigo/rebaixado.
    let histGuard=[];try{histGuard=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]')}catch(e){histGuard=[]}
    const usedGuard=new Set([
      ...saved.map(s=>normSaleCodeKeyV(s&&s.code)),
      ...(window.importedSales||[]).map(s=>normSaleCodeKeyV(s&&s.code)),
      ...(Array.isArray(histGuard)?histGuard.map(h=>normSaleCodeKeyV(h&&h.code)):[]),
      ...JSON.parse(localStorage.getItem('deletedSaleCodes')||'[]').map(c=>normSaleCodeKeyV(c)),
      ...JSON.parse(localStorage.getItem('deletedSalesCodes')||'[]').map(c=>normSaleCodeKeyV(c))
    ].filter(Boolean));
    if(usedGuard.has(normSaleCodeKeyV(nextCode))){
      nextCode=generateNextProtocolCode();
      let guardN=Number(nextCode)||0,guardI=0;
      while(guardI<10000&&usedGuard.has(String(guardN))){guardN++;guardI++}
      nextCode=String(guardN).padStart(2,'0');
      editingCode=nextCode;
    }
  }
  const previousSale=wasEditing?(saved.find(s=>String(s.code)===String(nextCode))||(window.importedSales||[]).find(s=>String(s.code)===String(nextCode))||null):null;
  const curSess=getSalesSession();
  if(wasEditing&&previousSale&&!saleBelongsToCurrentUser(previousSale,curSess)){
    appMessage('Acesso negado: você só pode alterar vendas realizadas pelo seu próprio usuário.');
    return;
  }
  const quoteStatus=type==='Orçamento'?rawQuoteStatus:(type==='Pneus usados'?'used_sale':'converted');
  const instRows=[...document.querySelectorAll('#installments .installment')];
  const financialData=instRows.map(function(r,i){
    const num=r.querySelector('input[type=number]');
    const dt=r.querySelector('input[type=date]');
    const sel=r.querySelector('select');
    const st=r.querySelector('.sale-status');
    const val=Number(String(num?.value||0).replace(',','.'))||0;
    return{
      index:i+1,
      totalParts:instRows.length,
      value:val,
      date:dt?.value||document.querySelector('.form-grid input[type="date"]')?.value||todayValue(),
      method:sel?.value||'Dinheiro',
      status:st?.textContent.trim()||'A receber',
      edited:Boolean(num&&num.dataset.edited==='1')
    };
  });
  if(financialData.length&&value>0&&financialData.reduce((s,f)=>s+(Number(f.value)||0),0)<=0){
    const cents=Math.round(value*100),cnt=financialData.length,base=Math.floor(cents/cnt),rem=cents%cnt;
    financialData.forEach(function(f,i){f.value=Number(((base+(i<rem?1:0))/100).toFixed(2))});
  }
  const partsData=financialData.map(function(f,i){
    return{days:i*30,value:f.value,date:f.date,method:f.method,status:f.status,edited:Boolean(f.edited)};
  });
  const notesVal=(document.querySelector('#newSale .notes textarea')?.value||'').trim();
  const voucherVal=(document.getElementById('saleVoucherInput')?.value||'').trim();
  const keywordVal=(document.getElementById('saleKeywordInput')?.value||document.querySelector('#newSale .form-grid input:not(#client):not([type="date"]):not(#saleProtocolInput):not(#saleVoucherInput)')?.value||'').trim();
  const consumerFinalVal=document.getElementById('consumerFinalSelect')?.value||selects[2]?.value||'Sim';

  const vendorInfo=resolveVendorIdentity(selects[1]?.value,previousSale,curSess);
  const sale={
    code:String(nextCode),
    voucher:voucherVal,
    client,
    vendor:vendorInfo.vendor,
    vendorLogin:vendorInfo.vendorLogin,
    vendorId:vendorInfo.vendorId,
    date:document.querySelector('.form-grid input[type="date"]').value||todayValue(),
    type,
    quoteStatus,
    status:quoteStatus,
    notes:notesVal,
    observations:notesVal,
    keywords:keywordVal,
    consumerFinal:consumerFinalVal,
    total:value,
    totalQty:items.reduce((acc,it)=>acc+(Number(it.qty)||0),0),
    items:JSON.parse(JSON.stringify(items)),
    parts:partsData,
    financial:financialData,
    source:'userOverride',
    createdAt:(wasEditing&&previousSale?.createdAt)||new Date().toISOString(),
    updatedAt:new Date().toISOString(),
    isPendingSync:true
  };

  // Se este código estava na lista de excluídos de um teste anterior, remove para não ocultar a nova venda
  try{
    const sc=String(sale.code||'').trim();
    try{localStorage.removeItem('deletedSales')}catch(e){}
    ['deletedSaleCodes','deletedSalesCodes'].forEach(function(dk){
      const arr=JSON.parse(localStorage.getItem(dk)||'[]');
      if(Array.isArray(arr)&&arr.some(x=>String(x||'').trim()===sc)){
        const nextDel=JSON.stringify(arr.filter(x=>String(x||'').trim()!==sc));
        if(typeof window.piremaxxSetLocalStorageOnly==='function')window.piremaxxSetLocalStorageOnly(dk,nextDel);
        else localStorage.setItem(dk,nextDel);
      }
    });
  }catch(e){}
  // Item 10: Sincroniza o estoque de produtos com a venda
  syncStockForSale(sale.code,sale.items,sale.type,wasEditing?previousSale:null);
  // Item 8: Sincroniza vínculo financeiro em Contas a Receber
  syncReceivablesForSale(sale);

  const oldIndex=wasEditing?saved.findIndex(s=>String(s.code)===String(nextCode)):-1;
  if(oldIndex>=0)saved[oldIndex]=sale;else saved.unshift(sale);
  if(typeof window.piremaxxSetLocalStorageOnly==='function'){
    window.piremaxxSetLocalStorageOnly('localSales',JSON.stringify(saved));
  }else{
    localStorage.setItem('localSales',JSON.stringify(saved));
  }
  persistSaleToServerAtomically(sale,!wasEditing);
  const formattedRow=[String(sale.code),sale.client,sale.vendor,sale.date.split('-').reverse().join('/'),sale.type,money(sale.total)];
  const rowIndex=wasEditing?sales.findIndex(r=>String(r[0])===String(nextCode)):-1;
  if(rowIndex>=0)sales[rowIndex]=formattedRow;else sales.unshift(formattedRow);
  editingCode=String(sale.code);
  isNewRecord=false;
  const protoEl=document.getElementById('saleProtocolInput');
  if(protoEl){protoEl.value=String(sale.code);protoEl.readOnly=true;protoEl.style.background='#eef3f5';protoEl.style.color='#3d5a6c'}
  toggleFinance(true);
  setupQuoteControls();
  const searchInput=document.querySelector('.sales-search-input');
  if(searchInput)searchInput.value='';
  {const deletedSaleSet=ensureDeletedSalesNormalized();for(let i=sales.length-1;i>=0;i--){if(saleRowBlockedByDeletedV(sales[i],deletedSaleSet))sales.splice(i,1)}}
  document.getElementById('saleRows').innerHTML=sales.map(r=>'<tr><td><input type="checkbox" class="sale-select"></td>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('');
  if(typeof window.setSalesPaginationMode==='function')window.setSalesPaginationMode(targetMode,true);
  filterSalesRows(targetMode);
  if(window.piremaxxAudit)window.piremaxxAudit.log({module:'Vendas',action:(wasEditing?'Editou ':'Criou ')+type,detail:'#'+sale.code+' - '+sale.client,value:money(sale.total)});
  appMessage(type==='Orçamento'?'Orçamento salvo com sucesso':'Venda efetuada com sucesso',{code:sale.code,type:sale.type,client:sale.client});
}
document.addEventListener('DOMContentLoaded',function(){const b=document.querySelector('.actions .save');if(b)b.addEventListener('click',saveSale)});
(function(){function closeProductCascade(){let changed=false;items.forEach(function(item){if(item.focused||(!item.selected&&item.previousName)){if(item.previousName){item.name=item.previousName;item.selected=true;delete item.previousName}else if(item.name){item.selected=true}item.focused=false;item.showAllProducts=false;changed=true}});if(changed){document.querySelectorAll('.cart-row.dropdown-open').forEach(function(r){r.classList.remove('dropdown-open')});document.querySelectorAll('.product-list').forEach(function(el){el.style.display='none'})}}document.addEventListener('mousedown',function(e){const target=e.target;if(target.closest('.product-list')||target.closest('.product-wrap input[placeholder="Adicionar item"]')||target.closest('.product-picker-toggle'))return;closeProductCascade()})})();
(function(){function install(){document.querySelectorAll('.product-wrap').forEach(function(wrap,i){if(wrap.querySelector('.product-picker-toggle'))return;const input=wrap.querySelector('input[placeholder="Adicionar item"]');if(!input)return;const toggle=document.createElement('button');toggle.type='button';toggle.className='product-picker-toggle';toggle.setAttribute('aria-label','Mostrar produtos');toggle.textContent='▾';toggle.addEventListener('mousedown',function(e){e.preventDefault();e.stopPropagation()});toggle.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();const item=items[i];if(!item)return;if(item.focused){if(item.previousName){item.name=item.previousName;item.selected=true;delete item.previousName}else if(item.name){item.selected=true}item.focused=false;item.showAllProducts=false;renderItems()}else{productClick(i)}});wrap.appendChild(toggle)})}install();new MutationObserver(install).observe(document.body,{childList:true,subtree:true})})();
function setupSalesToolbar(){const bar=document.querySelector('.toolbar');if(!bar||bar.querySelector('.list-tools'))return;const link=document.createElement('link');link.rel='stylesheet';link.href='https://v4.egestor.com.br/_vendor/WP8/css/font-awesome.min.css';document.head.appendChild(link);const wrap=document.createElement('span');wrap.className='list-tools';wrap.innerHTML='<button title="Clonar venda" aria-label="Clonar venda"><span class="fa fa-files-o"></span></button><button title="Gerar NFe" aria-label="Gerar NFe"><span class="fa fa-file-code-o"></span></button><button title="Excluir" aria-label="Excluir"><span class="fa fa-trash"></span></button><button title="Editar" aria-label="Editar"><span class="fa fa-pencil-square-o"></span></button><button title="WhatsApp" aria-label="Enviar para WhatsApp"><span class="fa fa-whatsapp"></span></button><button title="Imprimir" aria-label="Imprimir"><span class="fa fa-print"></span></button><button class="print-menu-btn" title="Mais opções">⌄</button><div class="print-menu hidden"><button><span class="fa fa-print"></span> Imprimir selecionada</button><button><span class="fa fa-print"></span><span class="fa fa-file-text-o"></span> Imprimir listagem</button></div>';bar.querySelector('.new-btn').after(wrap);wrap.querySelector('.print-menu-btn').onclick=function(){wrap.querySelector('.print-menu').classList.toggle('hidden')};wrap.querySelectorAll('button:not(.print-menu-btn):not(.print-menu button)').forEach(b=>b.onclick=function(){appMessage(b.title+' disponível para o registro selecionado.')})}
document.addEventListener('DOMContentLoaded',setupSalesToolbar);
document.addEventListener('DOMContentLoaded',function(){const b=document.querySelector('.list-tools button[title="WhatsApp"]');if(b)b.innerHTML='<i class="fa-brands fa-whatsapp"></i>'});
document.addEventListener('DOMContentLoaded',function(){const b=document.querySelector('.list-tools button[title="Editar"]');if(b)b.innerHTML='<img src="public/icons/icons8-edit-pencil.gif" alt="Editar" class="local-action-icon">'});
document.addEventListener('DOMContentLoaded',function(){const icons={'Clonar venda':'icons8-copy.gif','Gerar NFe':'icons8-nf.gif','Excluir':'icons8-trash.gif','WhatsApp':'icons8-whatsapp.gif','Imprimir':'icons8-print.gif'};Object.entries(icons).forEach(([title,file])=>{const b=document.querySelector('.list-tools button[title="'+title+'"]');if(b)b.innerHTML='<img src="public/icons/'+file+'" alt="'+title+'" class="local-action-icon">'})});
document.addEventListener('DOMContentLoaded',function(){const s=document.createElement('style');s.textContent='.local-action-icon{width:18px;height:18px;object-fit:contain;vertical-align:middle}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const l=document.createElement('link');l.rel='stylesheet';l.href='https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css';document.head.appendChild(l)});
document.addEventListener('DOMContentLoaded',function(){const s=document.createElement('style');s.textContent='.list-tools .fa{font-family:Arial,sans-serif!important;font-style:normal}.list-tools .fa-files-o:before{content:"⧉"}.list-tools .fa-file-code-o:before{content:"▤"}.list-tools .fa-trash:before{content:"♜"}.list-tools .fa-pencil-square-o:before{content:"✎"}.list-tools .fa-whatsapp:before{content:"◔"}.list-tools .fa-print:before{content:"▣"}.list-tools .fa-file-text-o:before{content:"▤"}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.includes('Vendas'));if(!link||link.querySelector('.sidebar-sale-icon'))return;link.innerHTML='<img class="sidebar-sale-icon" src="public/icons/icons8-buy-for-cash-48.png" alt=""><b>Vendas</b>';const s=document.createElement('style');s.textContent='.sidebar-sale-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;mix-blend-mode:normal;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.includes('Compras'));if(!link||link.querySelector('.sidebar-buy-icon'))return;link.innerHTML='<img class="sidebar-buy-icon" src="public/icons/icons8-buy-48.png" alt=""><b>Compras</b>';const s=document.createElement('style');s.textContent='.sidebar-buy-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.includes('Compras'));if(link)link.href='compras.html'});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.includes('Clientes'));if(!link||link.querySelector('.sidebar-client-icon'))return;link.innerHTML='<img class="sidebar-client-icon" src="public/icons/icons8-budget-48.png" alt=""><b>Clientes</b>';const s=document.createElement('style');s.textContent='.sidebar-client-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.includes('Produtos'));if(!link||link.querySelector('.sidebar-product-icon'))return;link.innerHTML='<img class="sidebar-product-icon" src="public/icons/icons8-product-48.png" alt=""><b>Produtos</b>';const s=document.createElement('style');s.textContent='.sidebar-product-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.trim().includes('Pix'));if(!link||link.querySelector('.sidebar-pix-icon'))return;link.innerHTML='<img class="sidebar-pix-icon" src="public/icons/icons8-pix-48.png" alt=""><b>Pix</b>';const s=document.createElement('style');s.textContent='.sidebar-pix-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.trim().includes('Boletos'));if(!link||link.querySelector('.sidebar-boleto-icon'))return;link.innerHTML='<img class="sidebar-boleto-icon" src="public/icons/icons8-boleto-bancário-48.png" alt=""><b>Boletos</b>';const s=document.createElement('style');s.textContent='.sidebar-boleto-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.trim().includes('Cobranças'));if(!link||link.querySelector('.sidebar-billing-icon'))return;link.innerHTML='<img class="sidebar-billing-icon" src="public/icons/icons8-billing-32.png" alt=""><b>Cobranças</b>';const s=document.createElement('style');s.textContent='.sidebar-billing-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.trim().includes('Configurações'));if(!link||link.querySelector('.sidebar-settings-icon'))return;link.innerHTML='<img class="sidebar-settings-icon" src="public/icons/icons8-settings-48.png" alt=""><b>Configurações</b>';const s=document.createElement('style');s.textContent='.sidebar-settings-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.trim().includes('Relatórios'));if(!link||link.querySelector('.sidebar-report-icon'))return;link.innerHTML='<img class="sidebar-report-icon" src="public/icons/icons8-business-report-94.png" alt=""><b>Relatórios</b>';const s=document.createElement('style');s.textContent='.sidebar-report-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.trim().includes('NF-e / Fiscal'));if(!link||link.querySelector('.sidebar-fiscal-icon'))return;link.innerHTML='<img class="sidebar-fiscal-icon" src="public/icons/icons8-fiscal-50.png" alt=""><b>NF-e / Fiscal</b>';const s=document.createElement('style');s.textContent='.sidebar-fiscal-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.trim().includes('Vitrine Online'));if(link)link.remove()});
document.addEventListener('DOMContentLoaded',function(){const link=[...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.trim().includes('Financeiro'));if(!link||link.querySelector('.sidebar-financial-icon'))return;link.innerHTML='<img class="sidebar-financial-icon" src="public/icons/icons8-financial-64.png" alt=""><b>Financeiro</b>';const s=document.createElement('style');s.textContent='.sidebar-financial-icon{width:16px;height:16px;object-fit:contain;vertical-align:-3px;margin-right:8px;filter:none}';document.head.appendChild(s)});
function formatPtDate(d){
  if(!d)return '-';
  const s=String(d).trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s.split('-').reverse().join('/');
  return s;
}
function openExistingSaleRecord(code,row){
  if(!code)return;
  const saved=JSON.parse(localStorage.getItem('localSales')||'[]').find(s=>String(s.code)===String(code));
  const imported=(window.importedSales||[]).find(s=>String(s.code)===String(code));
  const ref=(typeof returnReferenceSales==='object'&&returnReferenceSales)?returnReferenceSales[String(code)]:null;
  const rowTotal=Number(String(row?.children[7]?.textContent||row?.children[6]?.textContent||'').replace(/[^0-9,-]/g,'').replace(/\./g,'').replace(',','.'))||0;
  const fallbackRow={
    code:String(code),
    client:row?.children[2]?.textContent.trim()||'',
    vendor:row?.children[3]?.textContent.trim()||'Diego Miranda',
    date:row?.children[4]?.textContent.trim().split('/').reverse().join('-')||todayValue(),
    type:(row?.children[5]?.textContent||'').replace(/NÃO APROVADO/g,'').trim()||'Venda',
    total:rowTotal
  };
  const source=saved|| (imported ? Object.assign({},ref||{},imported) : (ref ? Object.assign({},fallbackRow,ref) : fallbackRow));
  if(!saleBelongsToCurrentUser(source)){
    appMessage('Acesso restrito: cada vendedor só pode visualizar ou editar suas próprias vendas.');
    return;
  }
  isNewRecord=false;
  editingCode=String(source.code||code);
  items=typeof normalizedSaleItems==='function'?normalizedSaleItems(source,Number(source.total)||rowTotal):(source.items||[{name:'',type:'Produto',price:rowTotal,qty:1}]);
  const rawP=(Array.isArray(source.financial)&&source.financial.length)?source.financial:(Array.isArray(source.parts)?source.parts:[]);
  const saleTotalNum=Number(source.total)||rowTotal||total();
  parts=rawP.map((p,i)=>({
    days:p.days!==undefined?p.days:i*30,
    value:Number(p.value)||0,
    date:p.date||source.date||todayValue(),
    dateEdited:Boolean(p.date),
    method:p.method||'Dinheiro',
    status:p.status||'A receber',
    edited:false,
    loaded:true
  }));
  if(parts.length>0&&saleTotalNum>0&&parts.reduce((s,p)=>s+(Number(p.value)||0),0)<=0){
    const cents=Math.round(saleTotalNum*100),cnt=parts.length,base=Math.floor(cents/cnt),rem=cents%cnt;
    parts.forEach((p,i)=>{p.value=Number(((base+(i<rem?1:0))/100).toFixed(2))});
  }
  if(parts.length>1&&Math.abs((Number(parts[0].value)||0)-saleTotalNum)<0.01){
    const restSum=parts.slice(1).reduce((s,p)=>s+(Number(p.value)||0),0);
    if(restSum>0&&restSum<saleTotalNum){
      parts[0].value=Number((saleTotalNum-restSum).toFixed(2));
    }else if(restSum===0){
      const cents=Math.round(saleTotalNum*100),cnt=parts.length,base=Math.floor(cents/cnt),rem=cents%cnt;
      parts.forEach((p,i)=>{p.value=Number(((base+(i<rem?1:0))/100).toFixed(2))});
    }
  }
  showSale(false);
  const clientInput=document.getElementById('client');
  if(clientInput)clientInput.value=source.client||'';
  const selects=document.querySelectorAll('#newSale .form-grid select');
  const resolvedType=(source.type&&source.type!=='Orçamento')?source.type:((source.quoteStatus==='converted'||source.status==='converted')?'Venda':(source.type||'Venda'));
  if(selects[0])selects[0].value=resolvedType;
  if(typeof populateVendors==='function')populateVendors(source.vendor||'Diego Miranda');
  if(selects[1])selects[1].value=source.vendor||'Diego Miranda';
  const dateInput=document.querySelector('#newSale .form-grid input[type="date"]');
  if(dateInput)dateInput.value=source.date||todayValue();
  const notesEl=document.querySelector('#newSale .notes textarea');
  if(notesEl)notesEl.value=source.notes||source.observations||'';
  const voucherEl=document.getElementById('saleVoucherInput');
  if(voucherEl)voucherEl.value=source.voucher||'';
  const kwEl=document.getElementById('saleKeywordInput')||document.querySelector('#newSale .form-grid input:not(#client):not([type="date"]):not(#saleProtocolInput):not(#saleVoucherInput)');
  if(kwEl)kwEl.value=source.keywords||'';
  const cfEl=document.getElementById('consumerFinalSelect');
  if(cfEl)cfEl.value=source.consumerFinal||'Sim';
  const qWrap=document.getElementById('quoteStatusWrap');
  if(qWrap)qWrap.dataset.wasQuote=(resolvedType==='Orçamento'||source.type==='Orçamento')?'1':'0';
  const qsEl=document.getElementById('quoteStatus');
  if(qsEl)qsEl.value=source.quoteStatus||source.status||(resolvedType==='Venda'?'converted':'pending');
  renderItems();
  if(typeof window.renderParts==='function')window.renderParts();
  toggleFinance();
  if(typeof setupQuoteControls==='function')setupQuoteControls();
  renderSaleReturnSummary();
}
function getRowSaleCode(row){
  if(!row)return '';
  if(row.dataset&&row.dataset.saleCode)return String(row.dataset.saleCode).trim();
  const c1=row.children[1];
  if(!c1)return '';
  const firstNodeText=c1.childNodes[0]?.textContent||'';
  return String(firstNodeText||c1.textContent||'').trim().split(/\s+/)[0];
}
function editSelectedSale(){
  const checked=document.querySelector('.sale-select:checked');
  const row=checked?.closest('tr');
  const code=getRowSaleCode(row)||selectedCode;
  if(!code){appMessage('Selecione uma venda ou orçamento na lista para editar.');return}
  openExistingSaleRecord(code,row);
}
document.addEventListener('DOMContentLoaded',function(){const b=document.querySelector('.list-tools button[title="Editar"]');if(b)b.onclick=editSelectedSale});
function printSalesList(){const checked=[...document.querySelectorAll('.sale-select:checked')].map(c=>c.closest('tr')).filter(Boolean);const visible=[...document.querySelectorAll('#saleRows tr')].filter(r=>r.style.display!=='none'&&!r.hidden&&r.id!=='returnsEmptyRow');const selected=(checked.length?checked:visible).sort((a,b)=>Number(getRowSaleCode(b))-Number(getRowSaleCode(a)));if(!selected.length){appMessage('Nenhum registro encontrado para imprimir.');return}const rows=selected.map(r=>{const totalCell=r.children[7]||r.children[6];return '<tr><td>'+escapeReturnHtml(getRowSaleCode(r))+'</td><td>'+(r.children[2]?.textContent||'')+'</td><td>'+(r.children[3]?.textContent||'')+'</td><td>'+(r.children[4]?.textContent||'')+'</td><td>'+(r.children[5]?.textContent||'').replace('NÃO APROVADO','').trim()+'</td><td>'+(totalCell?.innerHTML||'')+'</td></tr>'}).join('');const w=window.open('','_blank','width=900,height=800');if(!w)return;w.document.write('<!doctype html><html><head><title>Gestão Piremaxx - Listagem</title><style>@page{size:A4;margin:0}body{font:12px Arial;color:#243746}h1{color:#1b2886;border-bottom:2px solid #1b2886;padding-bottom:10px;text-transform:uppercase;font-size:18px}table{width:100%;border-collapse:collapse}th{background:#1b2886;color:white;text-align:left}td,th{padding:8px;border-bottom:1px solid #ddd}.total{text-align:right;margin-top:16px;font-weight:bold;color:#1b2886}</style></head><body><h1>Relatório de Vendas e Orçamentos</h1><table><thead><tr><th>Protocolo</th><th>Cliente</th><th>Vendedor</th><th>Data</th><th>Tipo</th><th>Total / Qtd.</th></tr></thead><tbody>'+rows+'</tbody></table><div class="total">Quantidade de registros: '+selected.length+'</div><script>window.onload=function(){window.print()}<\/script></body></html>');w.document.close()}
function cloneSelectedSale(){const checked=[...document.querySelectorAll('.sale-select:checked')].map(c=>c.closest('tr')).filter(Boolean);if(checked.length!==1){appMessage('Selecione um único registro para clonar.');return}const row=checked[0],code=getRowSaleCode(row);const saved=JSON.parse(localStorage.getItem('localSales')||'[]');const imported=(window.importedSales||[]).find(s=>String(s.code)===String(code));const base=saved.find(s=>String(s.code)===String(code))||imported;const curSess=getSalesSession();if(base&&!saleBelongsToCurrentUser(base,curSess)){appMessage('Você só pode clonar vendas do seu próprio usuário.');return}const rowTotal=Number(String(row.dataset?.rawMoney||row.children[7]?.textContent||row.children[6]?.textContent||'').replace(/[^0-9,-]/g,'').replace(/\./g,'').replace(',','.'))||0;const nextCode=generateNextProtocolCode();const type=(base?.type||(row.children[5]?.textContent||'').replace('NÃO APROVADO','').trim()||'Venda');const vendorInfo=resolveVendorIdentity(base?.vendor||row.children[3]?.textContent.trim(),base,curSess);const nowIso=new Date().toISOString();const cloned={code:nextCode,voucher:'',client:base?.client||row.children[2]?.textContent.trim()||'',vendor:vendorInfo.vendor,vendorLogin:vendorInfo.vendorLogin,vendorId:vendorInfo.vendorId,date:todayValue(),type,quoteStatus:type==='Orçamento'?'pending':'converted',status:type==='Orçamento'?'pending':'converted',notes:base?.notes||'',keywords:base?.keywords||'',total:Number(base?.total)||rowTotal,items:base?.items?JSON.parse(JSON.stringify(base.items)):[{name:'Item clonado #'+(code||''),type:'Produto',price:rowTotal,qty:1}],parts:base?.parts?JSON.parse(JSON.stringify(base.parts)):[{days:0,value:Number(base?.total)||rowTotal,date:todayValue(),method:'Dinheiro',status:'A receber',edited:true}],financial:base?.financial?JSON.parse(JSON.stringify(base.financial)):[],source:'local',createdAt:nowIso,updatedAt:nowIso};if(cloned.type==='Venda'||cloned.type==='Pneus usados'){syncStockForSale(cloned.code,cloned.items,cloned.type,null);syncReceivablesForSale(cloned)}saved.unshift(cloned);localStorage.setItem('localSales',JSON.stringify(saved));persistSaleToServerAtomically(cloned,true);const formatted=[String(cloned.code),cloned.client,cloned.vendor,cloned.date.split('-').reverse().join('/'),cloned.type,money(cloned.total)];sales.unshift(formatted);const targetMode=type==='Orçamento'?'quotes':(type==='Pneus usados'?'used_tires':'sales');if(typeof window.setSalesPaginationMode==='function')window.setSalesPaginationMode(targetMode,true);filterSalesRows(targetMode);appMessage('Registro clonado com sucesso sob o protocolo #'+nextCode+'.')}
function deleteSelectedSales(){
  const checked=[...document.querySelectorAll('.sale-select:checked')].map(c=>c.closest('tr')).filter(Boolean);
  if(!checked.length){appMessage('Selecione ao menos um registro para excluir.');return}
  const rawActiveTab=localStorage.getItem('activeSalesTab');
  const currentMode=rawActiveTab==='quotes'?'quotes':(rawActiveTab==='used_tires'?'used_tires':'sales');
  const rawCodes=new Set(checked.map(r=>getRowSaleCode(r)).filter(Boolean));
  const curSess=getSalesSession();
  const allSavedNow=JSON.parse(localStorage.getItem('localSales')||'[]');
  const allowedCodes=new Set();
  rawCodes.forEach(function(c){
    const prev=allSavedNow.find(s=>String(s.code)===c)||(window.importedSales||[]).find(s=>String(s.code)===c);
    if(!prev||saleBelongsToCurrentUser(prev,curSess))allowedCodes.add(c);
  });
  if(!allowedCodes.size){
    appMessage('Acesso negado: você só pode excluir vendas realizadas pelo seu próprio usuário.');
    return;
  }
  const displayCount=allowedCodes.size;
  const confirmFn=typeof window.piremaxxConfirm==='function'
    ?window.piremaxxConfirm
    :function(m){return Promise.resolve(window.confirm(m))};

  confirmFn('Deseja realmente excluir '+displayCount+' registro(s) selecionado(s)?',{
    title:'Gestão Piremaxx — Excluir e Arquivar no Histórico',
    subtitle:displayCount===1
      ?'O protocolo sairá das vendas ativas (estornando estoque e financeiro) e ficará gravado no Histórico de Excluídos para auditoria antifraude.'
      :'Os '+displayCount+' registros sairão das vendas ativas (estornando estoque e financeiro) e ficarão gravados no Histórico de Excluídos para auditoria antifraude.',
    confirmText:'Sim, excluir',
    cancelText:'Cancelar'
  }).then(function(confirmed){
    if(!confirmed)return;
    const allSaved=JSON.parse(localStorage.getItem('localSales')||'[]');
    const nowIso=new Date().toISOString();
    const actorName=String((curSess&&(curSess.nome||curSess.login))||'Usuário');
    const actorLogin=String((curSess&&curSess.login)||'').toLowerCase();
    const actorId=(curSess&&curSess.id!=null)?curSess.id:null;
    const snapshotsToArchive=[];

    allowedCodes.forEach(function(c){
      const prev=allSaved.find(s=>String(s.code)===c)||(window.importedSales||[]).find(s=>String(s.code)===c);
      if(prev){
        const ident=String(prev.code||'').trim()+(prev.createdAt?('::'+String(prev.createdAt).trim()):'');
        snapshotsToArchive.push(Object.assign({},prev,{
          code:String(prev.code||c).trim(),
          historyId:ident||(String(c)+'::'+nowIso),
          deletedAt:nowIso,
          deletedBy:actorName,
          deletedByLogin:actorLogin,
          deletedById:actorId
        }));
      }
      syncStockForSale(c,[],'Excluído',prev);
      syncReceivablesForSale({code:c,type:'Excluído'});
    });

    // Registra localmente no Histórico de Excluídos (piremaxx_vendas_excluidas)
    if(snapshotsToArchive.length){
      try{
        const existingHist=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]');
        const histMap=new Map();
        (Array.isArray(existingHist)?existingHist:[]).forEach(function(h){
          if(h&&h.historyId)histMap.set(String(h.historyId),h);
          else if(h&&h.code)histMap.set(String(h.code)+(h.createdAt?('::'+h.createdAt):''),h);
        });
        snapshotsToArchive.forEach(function(entry){
          histMap.set(String(entry.historyId),entry);
        });
        const nextHist=Array.from(histMap.values()).sort(function(a,b){
          return String(b.deletedAt||'').localeCompare(String(a.deletedAt||''));
        });
        localStorage.setItem('piremaxx_vendas_excluidas',JSON.stringify(nextHist));
      }catch(e){}
    }

    const saved=allSaved.filter(s=>!allowedCodes.has(String(s.code)));
    localStorage.setItem('localSales',JSON.stringify(saved));
    const del=new Set([
      ...JSON.parse(localStorage.getItem('deletedSaleCodes')||'[]'),
      ...JSON.parse(localStorage.getItem('deletedSalesCodes')||'[]')
    ].map(String));
    allowedCodes.forEach(c=>del.add(c));
    const delJson=JSON.stringify([...del]);
    localStorage.setItem('deletedSaleCodes',delJson);
    localStorage.setItem('deletedSalesCodes',delJson);

    // Confirma arquivamento atômico antifraude no servidor. Sem conferir
    // a resposta, uma falha (sessão expirada, permissão) fazia a venda
    // sumir só neste aparelho e continuar ativa nos outros.
    if(location.protocol!=='file:'){
      fetch('/api/sales/delete',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        credentials:'same-origin',
        body:JSON.stringify({codes:Array.from(allowedCodes),salesSnapshots:snapshotsToArchive})
      }).then(function(r){return r.json().catch(function(){return null})})
        .then(function(resp){
          if(resp&&resp.ok&&Array.isArray(resp.history)){
            const setLocal=typeof window.piremaxxSetLocalStorageOnly==='function'?window.piremaxxSetLocalStorageOnly:function(k,v){localStorage.setItem(k,v)};
            setLocal('piremaxx_vendas_excluidas',JSON.stringify(resp.history));
            return;
          }
          if(typeof window.piremaxxRunSyncNow==='function')window.piremaxxRunSyncNow();
          appMessage('Atenção: o servidor não confirmou a exclusão. Verifique sua conexão/sessão e confira se a venda saiu dos outros aparelhos.');
        })
        .catch(function(){
          if(typeof window.piremaxxRunSyncNow==='function')window.piremaxxRunSyncNow();
          appMessage('Atenção: falha de conexão ao confirmar a exclusão no servidor. Ela será sincronizada ao reconectar.');
        });
    }

    for(let i=sales.length-1;i>=0;i--){if(allowedCodes.has(String(sales[i][0])))sales.splice(i,1)}
    const saleRowsEl=document.getElementById('saleRows');
    if(saleRowsEl){
      saleRowsEl.innerHTML=sales.map(r=>'<tr><td><input type="checkbox" class="sale-select"></td>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('');
    }
    if(typeof window.setSalesPaginationMode==='function')window.setSalesPaginationMode(currentMode,true);
    if(typeof filterSalesRows==='function')filterSalesRows(currentMode);
    const master=document.querySelector('.sales-select-all,.sale-select-all');
    if(master){master.checked=false;master.indeterminate=false}
    if(window.piremaxxAudit)window.piremaxxAudit.log({user:actorLogin||actorName,module:'Vendas',action:'Excluiu venda (enviada ao Histórico)',detail:'Protocolo(s) #'+Array.from(allowedCodes).join(', #'),value:''});
    appMessage(displayCount+' registro(s) movido(s) para o Histórico de Excluídos.');
  });
}
function whatsappSelectedSale(){const checked=[...document.querySelectorAll('.sale-select:checked')].map(c=>c.closest('tr')).filter(Boolean);if(checked.length!==1){appMessage('Selecione um único registro para enviar por WhatsApp.');return}const r=checked[0],code=getRowSaleCode(r),client=r.children[2]?.textContent.trim(),date=r.children[4]?.textContent.trim(),type=(r.children[5]?.textContent||'').replace('NÃO APROVADO','').trim(),val=(r.dataset?.rawMoney||(r.children[7]||r.children[6])?.textContent||'').trim();if(typeof window.openPiremaxxWhatsAppModal==='function'){window.openPiremaxxWhatsAppModal({code,type,client});return}const msg=`Olá *${client}*! Segue o resumo do seu *${type} #${code}* na *Piremaxx Pneus*:\n• Data: ${date}\n• Valor Total: *${val}*`;window.open('https://wa.me/?text='+encodeURIComponent(msg),'_blank')}
document.addEventListener('DOMContentLoaded',function(){const a=document.querySelector('#newSale .actions');if(!a||a.querySelector('.wa-send-sale'))return;const b=document.createElement('button');b.type='button';b.className='wa-send-sale';b.innerHTML='<img src="public/icons/icons8-whatsapp.gif" alt="" class="local-action-icon"> Enviar por WhatsApp';b.style.cssText='background:#4cb050;color:#fff;display:inline-flex;align-items:center;gap:5px';b.onclick=function(){const type=document.querySelector('#newSale .form-grid select')?.value||'Venda';const client=document.getElementById('client')?.value||'';if(!editingCode){appMessage('Salve o registro antes de enviá-lo por WhatsApp.');return}window.openPiremaxxWhatsAppModal({code:editingCode,type,client})};a.insertBefore(b,a.querySelector('.save'))});function nfeSelectedSale(){const checked=[...document.querySelectorAll('.sale-select:checked')].map(c=>c.closest('tr')).filter(Boolean);if(!checked.length){appMessage('Selecione ao menos uma venda para gerar a NF-e.');return}printSelected()}
function installSelection(){
  document.querySelectorAll('#saleRows tr').forEach(r=>{const c=r.children[0];if(c&&!c.querySelector('input')&&r.children.length>2){c.innerHTML='<input type="checkbox" class="sale-select">'}});
  const newBtn=document.querySelector('.sales-content:not(.returns-view) .toolbar .new-btn');
  if(newBtn)newBtn.onclick=openNewSaleForm;
  const print=document.querySelector('.list-tools button[title="Imprimir"]');if(print)print.onclick=printSelected;
  const clone=document.querySelector('.list-tools button[title="Clonar venda"]');if(clone)clone.onclick=cloneSelectedSale;
  const del=document.querySelector('.list-tools button[title="Excluir"]');if(del)del.onclick=deleteSelectedSales;
  const edit=document.querySelector('.list-tools button[title="Editar"]');if(edit)edit.onclick=editSelectedSale;
  const wa=document.querySelector('.list-tools button[title="WhatsApp"]');if(wa)wa.onclick=whatsappSelectedSale;
  const nfe=document.querySelector('.list-tools button[title="Gerar NFe"]');if(nfe)nfe.onclick=nfeSelectedSale;
  const menuBtn=document.querySelector('.list-tools .print-menu-btn');
  if(menuBtn)menuBtn.onclick=function(e){e.stopPropagation();document.querySelector('.list-tools .print-menu')?.classList.toggle('hidden')};
  const menuBtns=document.querySelectorAll('.print-menu button');
  if(menuBtns[0])menuBtns[0].onclick=function(){document.querySelector('.print-menu')?.classList.add('hidden');printSelected()};
  if(menuBtns[1])menuBtns[1].onclick=function(){document.querySelector('.print-menu')?.classList.add('hidden');printSalesList()};
}
document.addEventListener('click',function(e){if(e.target.matches('.sale-select'))e.stopPropagation()},true);
document.addEventListener('DOMContentLoaded',installSelection);
function findPrintClientDetails(clientName,saleObj){
  const info={phone:'',email:'',address:''};
  const extractRec=function(hit){
    if(!hit||typeof hit!=='object')return {phone:'',email:'',address:''};
    const dados=hit.dados&&typeof hit.dados==='object'?hit.dados:{};
    const snapDados=hit.snap&&Array.isArray(hit.snap.dados)?hit.snap.dados:[];
    const arrPhones=Array.isArray(hit.telefones)?hit.telefones.filter(Boolean).join(' / '):'';
    const arrEmails=Array.isArray(hit.emails)?hit.emails.filter(Boolean).join(' / '):'';
    const phone=String(hit.telefone||hit.celular||hit.fones||hit.phones||hit.phone||dados['Telefone(s)']||dados['Telefone']||arrPhones||snapDados[4]||'').trim();
    const email=String(hit.email||dados['E-mail(s)']||dados['E-mail']||arrEmails||snapDados[5]||'').trim();
    const endObj=hit.endereco&&typeof hit.endereco==='object'?hit.endereco:null;
    const snapEnd=hit.snap&&Array.isArray(hit.snap.endereco)?hit.snap.endereco:[];
    const street=String((typeof hit.endereco==='string'?hit.endereco:'')||(endObj&&(endObj['Endereço']||endObj.endereco||endObj.logradouro||endObj.rua))||hit.address||hit.logradouro||hit.rua||snapEnd[3]||'').trim();
    const num=String(hit.numero||hit.number||(endObj&&(endObj['Número']||endObj.numero))||snapEnd[4]||'').trim();
    const comp=String(hit.complemento||hit.complement||(endObj&&(endObj['Complemento']||endObj.complemento))||snapEnd[5]||'').trim();
    const bairro=String(hit.bairro||hit.neighborhood||(endObj&&(endObj['Bairro']||endObj.bairro))||snapEnd[6]||'').trim();
    const cidade=String(hit.cidade||hit.city||(endObj&&(endObj['Cidade']||endObj.cidade))||snapEnd[2]||'').trim();
    const uf=String(hit.uf||hit.estado||hit.state||(endObj&&(endObj['Estado']||endObj.estado||endObj.uf))||snapEnd[1]||'').trim();
    const cep=String(hit.cep||hit.zip||(endObj&&(endObj['CEP']||endObj.cep))||snapEnd[0]||'').trim();
    let line1=street;
    if(num)line1=line1?(line1+', '+num):num;
    if(comp)line1=line1?(line1+' - '+comp):comp;
    let line3=cidade&&uf?(cidade+' - '+uf):(cidade||uf);
    if(cep)line3=line3?(line3+' - CEP '+cep):('CEP '+cep);
    return {phone,email,address:[line1,bairro,line3].filter(Boolean).join('\n')};
  };
  if(!clientName)return info;
  const rawStr=String(clientName).trim();
  const norm=rawStr.toLowerCase();
  const cleanName=norm.replace(/^\d+\s*[-–|]\s*/,'').replace(/\s*\|\s*\d+$/,'').trim();
  const codeMatch=rawStr.match(/^(\d+)\s*[-–|]/)||rawStr.match(/\|\s*(\d+)$/);
  const targetCode=codeMatch?String(codeMatch[1]).trim():'';
  const pools=[];
  ['piremaxx_contatos','piremaxx_fornecedores','piremaxx_clientes_compras'].forEach(k=>{
    try{const arr=JSON.parse(localStorage.getItem(k)||'[]');if(Array.isArray(arr))pools.push(...arr)}catch(e){}
  });
  if(Array.isArray(window.importedContacts))pools.push(...window.importedContacts);
  if(window.cloneData&&Array.isArray(window.cloneData.contacts))pools.push(...window.cloneData.contacts);
  const hit=pools.find(x=>{
    if(!x||typeof x!=='object')return false;
    const dados=x.dados&&typeof x.dados==='object'?x.dados:{};
    const xCode=String(x.codigo||x.code||'').trim();
    if(targetCode&&xCode&&xCode===targetCode)return true;
    const candidates=[x.nome,x.name,x.fantasia,x.fantasy,dados['Nome'],dados['Nome fantasia'],(x.name&&x.fantasy)?(x.name+' - '+x.fantasy):'',(x.nome&&x.fantasia)?(x.nome+' - '+x.fantasia):''].map(v=>String(v||'').trim().toLowerCase()).filter(Boolean);
    return candidates.some(c=>c===norm||c===cleanName||(cleanName.length>=4&&(c.includes(cleanName)||cleanName.includes(c))));
  });
  if(hit)return extractRec(hit);
  return info;
}
function printSelected(){
  const selected=[...document.querySelectorAll('.sale-select:checked')].map(c=>c.closest('tr')).filter(Boolean).sort((a,b)=>Number(getRowSaleCode(a))-Number(getRowSaleCode(b)));
  if(!selected.length){appMessage('Selecione ao menos uma venda ou orçamento para imprimir.');return}
  if(selected.length===1){
    const singleCode=getRowSaleCode(selected[0]);
    if(singleCode){
      window.open('venda-pdf.html?code='+encodeURIComponent(singleCode)+'&print=1','_blank');
      return;
    }
  }
  const saved=JSON.parse(localStorage.getItem('localSales')||'[]');
  const allReturns=JSON.parse(localStorage.getItem('localReturns')||'[]');
  const pages=selected.map(r=>{
    const code=getRowSaleCode(r);
    const imported=(window.importedSales||[]).find(x=>String(x.code)===String(code));
    const ref=(typeof returnReferenceSales==='object'&&returnReferenceSales)?returnReferenceSales[String(code)]:null;
    const s=saved.find(x=>String(x.code)===String(code))||imported||ref;
    const docType=(s?.type||(r.children[5]?.textContent||'').replace(/NÃO APROVADO/g,'').trim()||'Venda');
    const saleDate=s?.date?formatPtDate(s.date):(r.children[4]?.textContent||'');
    const clientName=s?.client||r.children[2]?.textContent||'';
    const vendorName=s?.vendor||r.children[3]?.textContent||'';
    const totalCellText=(r.children[7]||r.children[6])?.textContent||'R$ 0,00';
    const saleTotalVal=s?.total!==undefined?Number(s.total):returnSaleTotal(totalCellText);
    const its=s?normalizedSaleItems(s,saleTotalVal):[{name:clientName,price:saleTotalVal,qty:1}];
    const totalQtySum=its.reduce((acc,x)=>acc+(Number(x.qty)||0),0);
    const voucherVal=String(s?.voucher||'').trim()||'Não informado';
    const cInfo=findPrintClientDetails(clientName,s);
    const addrHtml=cInfo.address?escapeReturnHtml(cInfo.address).replace(/\n/g,'<br>'):'-';
    const secLabel=/or[cç]amento/i.test(docType)?'DADOS DO ORÇAMENTO':('DADOS DA '+docType.toUpperCase());
    const rawPrs=(Array.isArray(s?.financial)&&s.financial.length)?s.financial:(Array.isArray(s?.parts)&&s.parts.length?s.parts:[{value:saleTotalVal,date:s?.date||saleDate,method:'Dinheiro',status:'A receber'}]);
    const notesText=String(s?.notes||s?.observations||'').trim();
    const returnBlock=buildReturnsPrintHtml(code);
    const notesBlock=notesText?`<h2>OBSERVAÇÕES GERAIS</h2><div class="notes-box">${escapeReturnHtml(notesText)}</div>`:'';
    const brandCfg=(typeof window.getSavedPrintBrandConfig==='function')?window.getSavedPrintBrandConfig():{logomarca:'public/logo-impressao-egestor.png',modoImpressao:'egestor',cabecalho:'PIREMAXX PNEUS · Piremaxx Gestor'};
    const logoUrl=brandCfg.logomarca||'public/logo-impressao-egestor.png';
    const showLogo=(brandCfg.modoImpressao==='egestor'||brandCfg.modoImpressao==='padronizado_com_logo'||(logoUrl&&logoUrl!=='public/logo-impressao-egestor.png'));
    const logoHtml=showLogo?`<img class="pmx-uploaded-print-logo" src="${escapeReturnHtml(logoUrl)}" alt="Logomarca" style="max-width:170px;max-height:70px;object-fit:contain;border:1px solid #d8dee1;border-radius:3px;background:#fff;padding:3px 6px;">`:'';
    return `<section class="page"><header><div class="pmx-print-brand-wrap" style="display:flex;align-items:center;gap:14px;">${logoHtml}<div class="logo">${docType} #${code}</div></div><div><b>Protocolo:</b> ${code}<br><b>Tipo:</b> ${docType}<br><b>Data:</b> ${saleDate}</div></header><h2>${secLabel}</h2><div class="sale-info-grid"><div>Cliente: ${escapeReturnHtml(clientName)}<br>Telefone: ${escapeReturnHtml(cInfo.phone||'-')}<br>E-mail: ${escapeReturnHtml(cInfo.email||'-')}<br>Endereço: ${addrHtml}</div><div class="sale-info-right">Data: ${escapeReturnHtml(saleDate)}<br>Situação: ${escapeReturnHtml(s?.status||docType)}<br>Vendedor: ${escapeReturnHtml(vendorName)}<br>Quantidade Total: ${totalQtySum} un.</div></div><h2>ITENS DO PROTOCOLO (#${code})</h2><table><thead><tr><th>Produto ou serviço</th><th>Preço unitário</th><th>Quantidade</th><th>Total</th></tr></thead><tbody>${its.map(x=>`<tr><td>${x.name||''}</td><td>${money(x.price)}</td><td>${x.qty||0}</td><td>${money((x.price||0)*(x.qty||0))}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2"><b>QUANTIDADE TOTAL DOS PRODUTOS</b></td><td><b>${totalQtySum}</b></td><td><b>${money(saleTotalVal)}</b></td></tr></tfoot></table><div class="grand">Quantidade Total: ${totalQtySum} produto(s) &nbsp;·&nbsp; Total: ${money(saleTotalVal)}</div>${returnBlock}<h2>FINANCEIRO</h2><table><thead><tr><th>Parcela</th><th>Valor</th><th>Data de vencimento</th><th>Forma de pagamento</th><th>Status</th></tr></thead><tbody>${rawPrs.map((x,i)=>`<tr><td>${i+1}/${rawPrs.length}</td><td>${money(x.value!==undefined?x.value:(saleTotalVal/(rawPrs.length||1)))}</td><td>${formatPtDate(x.date||s?.date||saleDate)}</td><td>${x.method||'Dinheiro'}</td><td>${x.status||'A receber'}</td></tr>`).join('')}</tbody></table>${notesBlock}</section>`;
  }).join('');
  const w=window.open('','_blank','width=900,height=900');
  if(!w){appMessage('Permita pop-ups no navegador para abrir a impressão.');return}
  w.document.write(`<!doctype html><html><head><title>Gestão Piremaxx - documentos</title><style>@page{size:A4;margin:12mm}body{font:12px Arial;color:#243746}.page{page-break-after:auto;break-after:auto}.page+.page{page-break-before:always;break-before:page}header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1b2886;padding:4px 0 12px}.logo{font-size:20px;font-weight:bold;color:#1b2886;text-transform:uppercase}h2{font-size:14px;color:#1b2886;border-bottom:2px solid #1b2886;padding-bottom:5px;margin-top:20px}.sale-info-grid{display:grid;grid-template-columns:1.25fr 0.9fr;gap:24px;font-size:13px;line-height:1.45;color:#111;margin:8px 0 14px}.sale-info-right{font-size:13.5px}table{width:100%;border-collapse:collapse}th{background:#1b2886;color:#fff;text-align:left}td,th{padding:8px;border-bottom:1px solid #d8dee1}.grand{text-align:right;font-size:17px;font-weight:bold;margin-top:14px;color:#1b2886}.notes-box{border:1px solid #d8dee1;padding:10px 12px;margin-top:8px;white-space:pre-wrap;background:rgba(255,255,255,.9)}</style></head><body>${pages}<script>window.onload=function(){window.print()}<\/script></body></html>`);
  w.document.close();
}
function goBackToList(){
  document.getElementById('stockWarning')?.remove();
  if(isNewRecord){
    editingCode=null;
    isNewRecord=false;
  }
  document.getElementById('newSale').classList.add('hidden');
  document.querySelector('.sales-content').classList.remove('hidden');
}
document.addEventListener('DOMContentLoaded',function(){const buttons=document.querySelectorAll('.actions button');const back=buttons[buttons.length-1];if(back)back.onclick=goBackToList});
function appMessage(message,waOpts){const old=document.getElementById('appMessage');if(old)old.remove();const isSuccess=/sucesso/i.test(String(message||''));if(isSuccess&&typeof window.piremaxxToast==='function'){const label=waOpts&&waOpts.code?(String(message)+' (#'+waOpts.code+')'):message;window.piremaxxToast(label);return}const box=document.createElement('div');box.id='appMessage';box.className='app-message';const waBtnHtml=waOpts&&waOpts.code?'<button type="button" class="app-msg-wa" style="background:#2b9348;color:#fff;margin-right:8px">📲 Enviar via WhatsApp</button>':'';box.innerHTML='<div class="app-message-title">Gestão Piremaxx</div><div class="app-message-body">'+message+'</div><div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap">'+waBtnHtml+'<button type="button" class="app-msg-ok">OK</button></div>';const okBtn=box.querySelector('.app-msg-ok');if(okBtn)okBtn.onclick=()=>box.remove();const waBtn=box.querySelector('.app-msg-wa');if(waBtn)waBtn.onclick=()=>{box.remove();if(typeof window.openPiremaxxWhatsAppModal==='function')window.openPiremaxxWhatsAppModal(waOpts)};document.body.appendChild(box)}
function stockWarning(message){
  const old=document.getElementById('stockWarning');
  if(old)old.remove();
  const box=document.createElement('div');
  box.id='stockWarning';
  box.setAttribute('role','alert');
  const raw=String(message||'');
  const m=raw.match(/^(Atenção:\s*)(.*?\.\s*)(Estoque(?:\s+de\s+usados)?\s+disponível:\s*)([^.]+)(\.?)$/i);
  const iconSvg='<div class="stock-warning-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></div>';
  const closeSvg='<button type="button" class="stock-warning-close" aria-label="Fechar aviso" title="Fechar"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>';
  let bodyHtml;
  if(m){
    bodyHtml='<div class="stock-warning-body"><span class="stock-warning-title">'+escapeReturnHtml(m[1])+'</span><span class="stock-warning-text">'+escapeReturnHtml(m[2])+'</span><span class="stock-warning-stock"><span class="stock-warning-dot" aria-hidden="true"></span>'+escapeReturnHtml(m[3])+'<b>'+escapeReturnHtml(m[4])+'</b>'+escapeReturnHtml(m[5])+'</span></div>';
  }else{
    bodyHtml='<div class="stock-warning-body"><span class="stock-warning-text">'+escapeReturnHtml(raw)+'</span></div>';
  }
  box.innerHTML=iconSvg+bodyHtml+closeSvg+'<div class="stock-warning-progress" aria-hidden="true"></div>';
  const dismiss=function(){
    if(!box.parentNode||box.classList.contains('is-closing'))return;
    box.classList.add('is-closing');
    setTimeout(function(){if(box.parentNode)box.remove()},220);
  };
  const closeBtn=box.querySelector('.stock-warning-close');
  if(closeBtn)closeBtn.onclick=dismiss;
  document.body.appendChild(box);
}
function filterSalesRows(mode){const resolvedMode=mode==='quotes'?'quotes':(mode==='used_tires'?'used_tires':'sales');localStorage.setItem('activeSalesTab',resolvedMode);document.querySelectorAll('#saleRows tr').forEach(r=>{const type=(r.children[5]?.textContent||'').replace(/NÃO APROVADO/g,'').trim().toLowerCase();const show=resolvedMode==='quotes'?type==='orçamento':(resolvedMode==='used_tires'?type==='pneus usados':type==='venda');r.style.display=show?'':'none'});document.querySelectorAll('.tabs .tab').forEach(x=>x.classList.remove('active'));const target=document.getElementById(resolvedMode==='quotes'?'quotesTab':(resolvedMode==='used_tires'?'usedTiresTab':'salesTab'));if(target)target.classList.add('active')}
function setupQuoteTab(){const tabs=document.querySelector('.tabs');if(!tabs)return;let u=document.getElementById('usedTiresTab');if(!u){u=document.createElement('button');u.id='usedTiresTab';u.className='tab';u.innerHTML='<img class="sales-tab-icon" src="public/icons/pneureciclado.png" width="15" height="15" alt="">PNEUS USADOS';tabs.insertBefore(u,tabs.children[1])}let q=document.getElementById('quotesTab');if(!q){q=document.createElement('button');q.id='quotesTab';q.className='tab';q.textContent='▣ ORÇAMENTOS';tabs.insertBefore(q,tabs.children[2])}const v=tabs.children[0];v.id='salesTab';v.onclick=function(e){e.preventDefault();filterSalesRows('sales')};u.onclick=function(e){e.preventDefault();filterSalesRows('used_tires')};q.onclick=function(e){e.preventDefault();filterSalesRows('quotes')};const h=document.querySelector('.sales-table th:nth-child(2)');if(h)h.textContent='Protocolo';document.querySelectorAll('#saleRows tr').forEach(r=>{if((r.children[5]?.textContent||'').replace(/NÃO APROVADO/g,'').trim()==='Orçamento'&&!r.querySelector('.not-approved')){const badge=document.createElement('span');badge.className='not-approved';badge.textContent='NÃO APROVADO';r.children[5].appendChild(badge)}});const initTab=localStorage.getItem('activeSalesTab');filterSalesRows(initTab==='quotes'?'quotes':(initTab==='used_tires'?'used_tires':'sales'))}
document.addEventListener('DOMContentLoaded',setupQuoteTab);
function showOnlySales(){filterSalesRows('sales')}
function showOnlyUsedTires(){filterSalesRows('used_tires')}
document.addEventListener('DOMContentLoaded',function(){const v=document.querySelector('.tabs .tab');if(v)v.onclick=showOnlySales;const u=document.getElementById('usedTiresTab');if(u)u.onclick=showOnlyUsedTires;const initTab=localStorage.getItem('activeSalesTab');if(location.hash==='#orcamentos'||initTab==='quotes')showOnlyQuotes();else if(initTab==='used_tires')showOnlyUsedTires();else showOnlySales()});
function showOnlyQuotes(){filterSalesRows('quotes')}
document.addEventListener('DOMContentLoaded',function(){const q=document.getElementById('quotesTab');if(q)q.onclick=showOnlyQuotes;document.querySelector('.sales-content>.tabs')?.addEventListener('click',function(ev){if(ev.target.closest('.tab')&&typeof window.piremaxxRunThrottledSync==='function')window.piremaxxRunThrottledSync(3000)})});
function setupQuoteControls(){
  const grid=document.querySelector('.form-grid'),actions=document.querySelector('.actions'),typeSelect=grid?.querySelector('select');
  if(!grid||!actions||!typeSelect)return;
  if(![...typeSelect.options].some(o=>o.value==='Pneus usados')){
    const optU=document.createElement('option');optU.value='Pneus usados';optU.textContent='Pneus usados';typeSelect.insertBefore(optU,typeSelect.options[1]||null);
  }
  if(![...typeSelect.options].some(o=>o.value==='Devolução')){
    const opt=document.createElement('option');opt.value='Devolução';opt.textContent='Devolução';typeSelect.appendChild(opt);
  }
  let wrap=document.getElementById('quoteStatusWrap');
  if(!wrap){
    wrap=document.createElement('label');
    wrap.id='quoteStatusWrap';
    wrap.textContent='Status do orçamento';
    wrap.innerHTML+=' <select id="quoteStatus"><option value="pending">Aguardando aprovação</option><option value="approved">Aprovado</option><option value="rejected">Reprovado</option><option value="converted">Convertido em venda</option></select>';
    grid.appendChild(wrap);
    const qs=wrap.querySelector('#quoteStatus');
    if(qs){
      qs.addEventListener('change',function(){
        if(this.value==='converted'&&typeSelect.value==='Orçamento'){
          typeSelect.value='Venda';
          toggleFinance();
          setupQuoteControls();
          typeSelect.dispatchEvent(new Event('change',{bubbles:true}));
        }else if(this.value!=='converted'&&typeSelect.value==='Venda'&&wrap.dataset.wasQuote==='1'){
          typeSelect.value='Orçamento';
          toggleFinance();
          setupQuoteControls();
          typeSelect.dispatchEvent(new Event('change',{bubbles:true}));
        }
      });
    }
  }
  let convert=actions.querySelector('.convert');
  if(!convert){
    convert=document.createElement('button');
    convert.type='button';
    convert.textContent='Converter em venda';
    convert.className='convert';
    convert.onclick=function(){
      wrap.dataset.wasQuote='1';
      typeSelect.value='Venda';
      const qs=document.getElementById('quoteStatus');
      if(qs){
        qs.value='converted';
        qs.dispatchEvent(new Event('change',{bubbles:true}));
      }
      toggleFinance();
      setupQuoteControls();
      typeSelect.dispatchEvent(new Event('change',{bubbles:true}));
    };
    actions.insertBefore(convert,actions.querySelector('.save'));
  }
  let returnBtn=actions.querySelector('.return-from-sale-btn');
  if(!returnBtn){
    returnBtn=document.createElement('button');
    returnBtn.type='button';
    returnBtn.textContent='↩ Devolução';
    returnBtn.className='return-from-sale-btn';
    returnBtn.style.cssText='background:#e67e22;color:#fff;font-weight:bold';
    returnBtn.onclick=function(){
      typeSelect.value='Devolução';
      saveSale();
    };
    actions.insertBefore(returnBtn,actions.querySelector('.save'));
  }
  if(!typeSelect.dataset.quoteStatusBound){
    typeSelect.dataset.quoteStatusBound='1';
    typeSelect.addEventListener('change',function(){
      if(this.value==='Orçamento'){
        wrap.dataset.wasQuote='1';
        const qs=document.getElementById('quoteStatus');
        if(qs&&qs.value==='converted')qs.value='pending';
      }
      toggleFinance();
      setupQuoteControls();
    });
  }
  const quote=typeSelect.value==='Orçamento';
  if(quote)wrap.dataset.wasQuote='1';
  const showQuoteStatus=quote||(wrap.dataset.wasQuote==='1'&&document.getElementById('quoteStatus')?.value==='converted');
  const isExistingSale=!isNewRecord&&Boolean(editingCode)&&(typeSelect.value==='Venda'||typeSelect.value==='Pneus usados');
  wrap.style.display=showQuoteStatus?'':'none';
  convert.style.display=quote?'':'none';
  returnBtn.style.display=isExistingSale?'':'none';
  const printBtn=actions.querySelector('.sale-print-btn');
  if(printBtn){
    const canPrint=isCurrentSaleSaved();
    printBtn.style.opacity=canPrint?'':'0.55';
    printBtn.title=canPrint?'Imprimir':'Salve a venda antes de imprimir';
  }
}
document.addEventListener('DOMContentLoaded',setupQuoteControls);
function isCurrentSaleSaved(){
  if(isNewRecord||!editingCode)return false;
  const code=String(editingCode).trim();
  if(!code)return false;
  try{
    const saved=JSON.parse(localStorage.getItem('localSales')||'[]');
    if(Array.isArray(saved)&&saved.some(s=>String(s&&s.code||'').trim()===code))return true;
  }catch(e){}
  if(Array.isArray(window.importedSales)&&window.importedSales.some(s=>String(s&&s.code||'').trim()===code))return true;
  return false;
}
function printSale(){
  if(!isCurrentSaleSaved()){
    const docType=document.querySelector('.form-grid select')?.value||'Venda';
    appMessage(docType==='Orçamento'?'Salve o orçamento antes de imprimir.':'Salve a venda antes de imprimir.');
    return;
  }
  const proto=editingCode||document.getElementById('saleProtocolInput')?.value||generateNextProtocolCode();
  const voucher=(document.getElementById('saleVoucherInput')?.value||'').trim();
  const client=document.getElementById('client')?.value||'Consumidor final';
  const vendor=document.getElementById('vendorSelect')?.value||document.querySelectorAll('#newSale .form-grid select')[1]?.value||'Diego Miranda';
  const docType=document.querySelector('.form-grid select')?.value||'Venda';
  const rawDate=document.querySelector('#newSale .form-grid input[type="date"]')?.value||todayValue();
  const notesText=(document.querySelector('#newSale .notes textarea')?.value||'').trim();
  const cleanItems=items.filter(x=>x.name||x.price||x.qty).map(x=>({
    name:x.name||'',
    qty:Number(x.qty||0),
    price:Number(x.price||0),
    discount:Number(x.discount||0)
  }));
  const domInstRows=[...document.querySelectorAll('#installments .installment')];
  const instList=domInstRows.length?domInstRows.map(r=>({
    value:Number(String(r.querySelector('input[type=number]')?.value||0).replace(',','.'))||0,
    date:r.querySelector('input[type=date]')?.value||todayValue(),
    method:r.querySelector('select')?.value||'',
    status:r.querySelector('.sale-status')?.textContent.trim()||'A pagar'
  })):(parts.length?parts:[{value:total(),date:todayValue(),method:'',status:'A pagar'}]);
  const payload={
    code:proto,
    voucher:voucher,
    type:docType,
    client:client,
    vendor:vendor,
    date:rawDate,
    total:total(),
    totalQty:cleanItems.reduce((acc,x)=>acc+(Number(x.qty)||0),0),
    items:cleanItems,
    financial:instList,
    notes:notesText
  };
  try{
    const encoded=btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    const url='venda-pdf.html?code='+encodeURIComponent(proto)+'&d='+encodeURIComponent(encoded)+'&print=1';
    window.open(url,'_blank');
    return;
  }catch(e){}
  window.open('venda-pdf.html?code='+encodeURIComponent(proto)+'&print=1','_blank');
}
function showHistory(){alert('Histórico da venda\n\nRegistro criado e mantido no armazenamento local.')}function generateNFe(){alert('Geração de NF-e disponível para integração fiscal.')} 
document.addEventListener('DOMContentLoaded',function(){const a=document.querySelector('.actions');if(!a)return;const h=document.createElement('button');h.textContent='▣ Ver histórico';h.onclick=showHistory;const p=document.createElement('button');p.className='sale-print-btn';p.textContent='▣ Imprimir';p.onclick=printSale;const n=document.createElement('button');n.textContent='▧ Gerar NFe';n.onclick=generateNFe;a.insertBefore(h,a.firstChild);a.insertBefore(p,a.children[1]);a.insertBefore(n,a.children[2]);if(typeof setupQuoteControls==='function')setupQuoteControls()});
document.addEventListener('click',function(e){
  const row=e.target.closest('#saleRows tr');
  if(!row||row.dataset.returnRow||row.dataset.deletedSaleRow||row.id==='returnsEmptyRow'||row.id==='deletedSalesEmptyRow'||e.target.closest('input,button,a'))return;
  const code=getRowSaleCode(row);
  if(code)openExistingSaleRecord(code,row);
});
document.title='Gestão Piremaxx';
const originalToggleFinance=toggleFinance;toggleFinance=function(){originalToggleFinance.apply(this,arguments);const sel=document.querySelector('.form-grid select');const status=document.getElementById('quoteStatusWrap');if(status){const show=(sel&&sel.value==='Orçamento')||(status.dataset.wasQuote==='1'&&document.getElementById('quoteStatus')?.value==='converted');status.style.display=show?'':'none'}};
document.addEventListener('DOMContentLoaded',function(){const b=document.querySelector('.toolbar .new-btn');if(!b||b.querySelector('.new-action-icon'))return;b.innerHTML='<img class="new-action-icon" src="public/icons/icons8-add-48.png" alt=""> Nova';const s=document.createElement('style');s.textContent='.new-action-icon{width:18px;height:18px;object-fit:contain;vertical-align:-4px;margin-right:4px}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const nav=document.querySelector('.sidebar nav');if(nav&&!nav.querySelector('.dashboard-link')&&!nav.querySelector('a[href="index.html"] b')){const a=document.createElement('a');a.className='dashboard-link';a.href='index.html';a.innerHTML='<img class="side-icon" src="public/icons/icons8-home-48.png"><b>Indicadores</b>';nav.insertBefore(a,nav.firstElementChild)}});
document.addEventListener('DOMContentLoaded',function(){const css=document.createElement('style');css.textContent='.installment{display:grid;grid-template-columns:.55fr 1fr 1fr 1.3fr 1fr 34px 34px;gap:8px;align-items:center;margin:5px 0}.installment input,.installment select{height:28px;border:1px solid #cbd1d4;color:#496a79;padding:4px}.sale-finance-more,.sale-finance-remove{height:28px;border:0;border-radius:3px}.sale-finance-more{background:#fff;color:#587383}.sale-finance-remove{background:#e94e50;color:#fff}.sale-finance-due{background:#ddd!important;color:#587383!important}.sale-row-options{position:absolute;z-index:30;background:#fff;border:1px solid #aaa;box-shadow:0 3px 8px #888;padding:0 10px 10px;width:230px}.sale-row-options b{display:block;background:#238eaa;color:#fff;margin:0 -10px 8px;padding:7px}.sale-row-options label{display:block;margin:5px 0;font-size:11px}.sale-row-options select,.sale-row-options input{display:block;width:100%;height:27px;margin-top:3px}';document.head.appendChild(css);function addDaysToIso(isoDate,days){try{const partsD=(isoDate||todayValue()).split('-'),dt=new Date(Number(partsD[0]),Number(partsD[1])-1,Number(partsD[2]));dt.setDate(dt.getDate()+(Number(days)||0));return dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0')}catch(e){return isoDate||todayValue()}}function rows(){return [...document.querySelectorAll('#installments .installment')]}function syncPartsFromDOM(){const rs=rows();rs.forEach((r,i)=>{if(!parts[i])parts[i]={days:i*30};const num=r.querySelector('input[type=number]'),dt=r.querySelector('input[type=date]'),sel=r.querySelector('select'),st=r.querySelector('.sale-status');if(num){parts[i].value=Number(num.value)||0;parts[i].edited=num.dataset.edited==='1'}if(dt){parts[i].date=dt.value;if(dt.dataset.edited==='1')parts[i].dateEdited=true}if(sel)parts[i].method=sel.value;if(st)parts[i].status=st.textContent.trim()})}function distribute(){const rs=rows();if(!rs.length)return;const v=total();const needsInitialSplit=parts.every(p=>!p.edited&&!p.loaded&&(!p.value||Number(p.value)===0));if(needsInitialSplit){const cents=Math.round(v*100),count=rs.length,base=count?Math.floor(cents/count):0,rest=count?(cents%count):0;rs.forEach((r,i)=>{const f=r.querySelector('input[type=number]');const valStr=((base+(i<rest?1:0))/100).toFixed(2);if(f)f.value=valStr;if(parts[i])parts[i].value=Number(valStr)})}const formDate=document.querySelector('.form-grid input[type="date"]')?.value||todayValue();rs.forEach((r,i)=>{const span=r.querySelector('span');if(span)span.textContent=(i+1)+'/'+rs.length;const d=r.querySelector('input[type=date]');if(d&&!d.dataset.edited&&!d.value){const offDays=(parts[i]&&parts[i].days!==undefined)?parts[i].days:(i*30);d.value=addDaysToIso(formDate,offDays)}if(parts[i]){if(d)parts[i].date=d.value;const sel=r.querySelector('select');if(sel)parts[i].method=sel.value;const st=r.querySelector('.sale-status');if(st)parts[i].status=st.textContent.trim()}});const sumAll=rs.reduce((s,r)=>s+(Number(r.querySelector('input[type=number]')?.value)||0),0);const ft=document.getElementById('financeTotal');if(ft)ft.textContent=money(sumAll)}window.renderParts=function(){if(!parts.length)parts=[{days:0,value:total(),edited:false}];const el=document.getElementById('installments');if(!el)return;const formDate=document.querySelector('.form-grid input[type="date"]')?.value||todayValue();const methods=['Dinheiro','Cheque','Boleto','Cartão crédito','Cartão débito','Pix','Transferência eletrônica'];el.innerHTML=parts.map((p,i)=>{const isEdited=Boolean(p.edited);const val=(p.value!==undefined&&p.value!==null)?Number(p.value).toFixed(2):'0.00';const offDays=p.days!==undefined?p.days:(i*30);const dateVal=p.date||addDaysToIso(formDate,offDays);const method=p.method||'Dinheiro';const status=p.status||'A receber';const isDue=status!=='Recebido';return '<div class="installment"><span>'+(i+1)+'/'+parts.length+'</span><input type="number" step=".01" value="'+val+'"'+(isEdited?' data-edited="1"':'')+'><input type="date" value="'+dateVal+'"'+(p.dateEdited||p.date?' data-edited="1"':'')+'><select>'+methods.map(m=>'<option'+(m===method?' selected':'')+'>'+m+'</option>').join('')+'</select><button type="button" class="sale-status'+(isDue?' sale-finance-due':'')+'">'+status+'</button><button type="button" class="sale-finance-more">⚙</button><button type="button" class="sale-finance-remove">▥</button></div>'}).join('');distribute()};window.setPlan=function(nOrDays){const daysList=Array.isArray(nOrDays)?nOrDays:Array.from({length:Math.max(1,Number(nOrDays)||1)},(_,i)=>i*30);const formDate=document.querySelector('.form-grid input[type="date"]')?.value||todayValue();parts=daysList.map(d=>({days:Number(d)||0,date:addDaysToIso(formDate,Number(d)||0),value:0,edited:false,loaded:false,status:'A receber'}));renderParts();togglePlans()};window.addInstallment=function(){syncPartsFromDOM();const tot=total();const editedParts=parts.filter(p=>p.edited);const sumEdited=editedParts.reduce((s,p)=>s+(Number(p.value)||0),0);parts.push({days:parts.length*30,value:0,edited:false,loaded:false});if(!editedParts.length||sumEdited>=tot){const cents=Math.round(tot*100),count=parts.length,base=count?Math.floor(cents/count):0,rest=count?(cents%count):0;parts.forEach((p,i)=>{p.edited=false;p.loaded=true;p.value=Number(((base+(i<rest?1:0))/100).toFixed(2))})}else{const unedited=parts.filter(p=>!p.edited);const remainCents=Math.max(0,Math.round((tot-sumEdited)*100)),count=unedited.length,base=count?Math.floor(remainCents/count):0,rest=count?(remainCents%count):0;unedited.forEach((p,i)=>{p.loaded=true;p.value=Number(((base+(i<rest?1:0))/100).toFixed(2))})}renderParts()};document.addEventListener('click',function(e){const st=e.target.closest('.sale-status');if(st){const row=st.closest('.installment'),idx=rows().indexOf(row),amount=Number(row?.querySelector('input[type=number]')?.value)||0;const willBePaid=st.classList.contains('sale-finance-due');st.classList.toggle('sale-finance-due',!willBePaid);st.textContent=willBePaid?'Recebido':'A receber';syncPartsFromDOM();try{const saleId=String(editingCode||'draft'),key='salePaid:'+saleId+':'+idx,paid=JSON.parse(localStorage.getItem('salePaidRows')||'{}');const curBal=Number(localStorage.getItem('localCashBalance')||0);if(willBePaid&&!paid[key]){paid[key]=amount;localStorage.setItem('localCashBalance',String(Number((curBal+amount).toFixed(2))))}else if(!willBePaid&&paid[key]){const prevAmt=typeof paid[key]==='number'?paid[key]:amount;delete paid[key];localStorage.setItem('localCashBalance',String(Number((curBal-prevAmt).toFixed(2))))}localStorage.setItem('salePaidRows',JSON.stringify(paid))}catch(err){}return}const rm=e.target.closest('.sale-finance-remove');if(rm){const rs=rows();if(rs.length>1){syncPartsFromDOM();const removeIdx=rs.indexOf(rm.closest('.installment'));parts.splice(removeIdx,1);const tot=total(),editedParts=parts.filter(p=>p.edited),sumEdited=editedParts.reduce((s,p)=>s+(Number(p.value)||0),0);if(!editedParts.length){const cents=Math.round(tot*100),count=parts.length,base=count?Math.floor(cents/count):0,rest=count?(cents%count):0;parts.forEach((p,i)=>{p.value=Number(((base+(i<rest?1:0))/100).toFixed(2));p.loaded=true})}else{const unedited=parts.filter(p=>!p.edited);if(unedited.length){const remainCents=Math.max(0,Math.round((tot-sumEdited)*100)),count=unedited.length,base=Math.floor(remainCents/count),rest=remainCents%count;unedited.forEach((p,i)=>{p.value=Number(((base+(i<rest?1:0))/100).toFixed(2));p.loaded=true})}else if(parts.length>0){const lastIdx=parts.length-1;let sumBeforeLast=0;for(let i=0;i<lastIdx;i++)sumBeforeLast+=Number(parts[i].value)||0;parts[lastIdx].value=Number(Math.max(0,tot-sumBeforeLast).toFixed(2))}}renderParts()}return}const more=e.target.closest('.sale-finance-more');if(more){const row=more.closest('.installment'),old=row.querySelector('.sale-row-options');if(old){old.remove();return}const p=document.createElement('div');p.className='sale-row-options';p.innerHTML='<b>Mais opções</b><label>Plano de contas<select><option>Vendas</option><option>Receitas de vendas</option><option>Outras receitas</option></select></label><label>Forma de pagamento<select><option>Dinheiro</option><option>Cheque</option><option>Boleto</option><option>Cartão crédito</option><option>Cartão débito</option><option>Pix</option><option>Sem documento</option></select></label><label>Número do documento<input></label><button type="button">✓</button> <button type="button">×</button>';row.style.position='relative';row.appendChild(p);p.querySelectorAll('button').forEach(b=>b.onclick=()=>p.remove())}});document.addEventListener('input',function(e){const f=e.target;if(!f.closest('.installment'))return;const rs=rows(),idx=rs.indexOf(f.closest('.installment'));if(idx<0)return;if(f.type==='number'){f.dataset.edited='1';const currentVal=Number(f.value)||0;if(parts[idx]){parts[idx].value=currentVal;parts[idx].edited=true;parts[idx].loaded=true}const subsequentCount=rs.length-1-idx;if(subsequentCount>0){let sumPrior=0;for(let i=0;i<=idx;i++){sumPrior+=Number(rs[i]?.querySelector('input[type=number]')?.value)||0}const remain=Math.max(0,total()-sumPrior),remainCents=Math.round(remain*100),base=Math.floor(remainCents/subsequentCount),rest=remainCents%subsequentCount;for(let j=0;j<subsequentCount;j++){const subIdx=idx+1+j,subRow=rs[subIdx],subInput=subRow?.querySelector('input[type=number]'),cents=base+(j<rest?1:0),valStr=(cents/100).toFixed(2);if(subInput){subInput.value=valStr;delete subInput.dataset.edited}if(parts[subIdx]){parts[subIdx].value=Number(valStr);parts[subIdx].edited=false;parts[subIdx].loaded=true}}}const sumAll=rs.reduce((s,r)=>s+(Number(r.querySelector('input[type=number]')?.value)||0),0);const ft=document.getElementById('financeTotal');if(ft)ft.textContent=money(sumAll)}else if(f.type==='date'){f.dataset.edited='1';if(parts[idx]){parts[idx].date=f.value;parts[idx].dateEdited=true}}});document.addEventListener('change',function(e){const f=e.target;if(!f.closest('.installment'))return;const rs=rows(),idx=rs.indexOf(f.closest('.installment'));if(idx>=0&&parts[idx]){if(f.tagName==='SELECT')parts[idx].method=f.value}})});
document.addEventListener('DOMContentLoaded',function(){const p=document.getElementById('plans');if(!p||p.dataset.entryOptions)return;p.dataset.entryOptions='1';[['Entrada + 15, 30, 60 dias',[0,15,30,60]],['Entrada + 30, 60, 90 dias',[0,30,60,90]],['Entrada + 30, 60, 90, 120 dias',[0,30,60,90,120]]].forEach(x=>{const b=document.createElement('button');b.type='button';b.textContent=x[0];b.onclick=function(){if(typeof window.setPlan==='function')window.setPlan(x[1])};p.appendChild(b)})});
/* Calculadora de Troco (F9) */
(function(){
  window.openTrocoModal=function(){
    document.getElementById('pmxTrocoModal')?.remove();
    const saleTotal=typeof total==='function'?Number(total()||0):0;
    const ov=document.createElement('div');
    ov.id='pmxTrocoModal';
    ov.style.cssText='position:fixed;inset:0;z-index:2147480000;background:rgba(15,29,58,.55);display:flex;align-items:center;justify-content:center;padding:16px';
    ov.innerHTML='<div style="width:min(380px,94vw);background:#fff;border-radius:8px;box-shadow:0 12px 32px rgba(0,0,0,.3);overflow:hidden;font-family:Arial,sans-serif">'
      +'<div style="background:#132e68;color:#fff;padding:12px 16px;font-weight:700;display:flex;justify-content:space-between;align-items:center"><span>Calculadora de Troco (F9)</span><button type="button" data-close style="background:transparent;border:0;color:#fff;font-size:18px;cursor:pointer">×</button></div>'
      +'<div style="padding:16px;display:grid;gap:12px;color:#334e5b">'
      +'<div style="display:flex;justify-content:space-between;font-size:14px"><span>Total da venda:</span><strong>'+money(saleTotal)+'</strong></div>'
      +'<label style="display:grid;gap:4px;font-size:13px">Valor recebido (R$)<input id="pmxTrocoRecebido" type="number" step="0.01" min="0" value="'+saleTotal.toFixed(2)+'" style="height:36px;padding:0 10px;border:1px solid #b9c6cd;border-radius:4px;font-size:15px"></label>'
      +'<div style="background:#eef7f5;border:1px solid #b8dfd9;border-radius:6px;padding:12px;display:flex;justify-content:space-between;align-items:center"><span style="font-weight:600">Troco a devolver:</span><strong id="pmxTrocoValor" style="font-size:18px;color:#0e7a78">R$ 0,00</strong></div>'
      +'<div style="text-align:right"><button type="button" data-close style="height:34px;padding:0 16px;border:0;border-radius:4px;background:#132e68;color:#fff;cursor:pointer;font-weight:600">Fechar</button></div>'
      +'</div></div>';
    document.body.appendChild(ov);
    const inp=ov.querySelector('#pmxTrocoRecebido'),out=ov.querySelector('#pmxTrocoValor');
    const calc=function(){const rec=Number(inp.value)||0,diff=rec-saleTotal;out.textContent=money(Math.max(0,diff));out.style.color=diff<0?'#c62828':'#0e7a78'};
    inp.addEventListener('input',calc);
    ov.addEventListener('click',function(e){if(e.target===ov||e.target.hasAttribute('data-close'))ov.remove()});
    inp.focus();inp.select();calc();
  };
  document.addEventListener('keydown',function(e){
    if(e.key==='F9'){
      const ns=document.getElementById('newSale');
      if(ns&&!ns.classList.contains('hidden')){e.preventDefault();window.openTrocoModal()}
    }
  });
})();
document.addEventListener('DOMContentLoaded',function(){const s=document.createElement('style');s.textContent='.finance-head span:nth-child(3){font-size:0}.finance-head span:nth-child(3):after{content:"Data de pagamento";font-size:12px}.sale-status{height:28px!important;border:0!important;border-radius:3px!important;background:#337fba!important;color:#fff!important;text-align:center;cursor:pointer}.sale-finance-due{background:#ddd!important;color:#587383!important}';document.head.appendChild(s);const h=document.querySelector('.finance-head');if(h){const spans=h.querySelectorAll('span');if(spans[3])spans[3].textContent='Conta de origem';if(spans[4])spans[4].textContent='Status'}});
document.addEventListener('DOMContentLoaded',function(){const a=[...document.querySelectorAll('.sidebar nav a')].find(x=>x.textContent.includes('Clientes'));if(a)a.href='clientes.html'});
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){const body=document.getElementById('saleRows'),table=document.querySelector('.sales-table');if(!body||body.children.length||table?.dataset.returnsView==='1'||table?.dataset.deletedView==='1')return;const delSet=ensureDeletedSalesNormalized();let histFb=[];try{histFb=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]')}catch(e){histFb=[]}const source=(window.importedSales||[]).filter(s=>!saleBlockedByDeletedHistoryV(s,histFb,delSet)&&saleBelongsToCurrentUser(s));const saved=JSON.parse(localStorage.getItem('localSales')||'[]').filter(s=>!saleBlockedByDeletedHistoryV(s,histFb,delSet)&&saleBelongsToCurrentUser(s));const rows=[...saved,...source.map(s=>({code:s.code,client:s.client,vendor:s.vendor||'Diego Miranda',date:(s.date||'2026-10-15').split('-').reverse().join('/'),type:s.type||'Venda',total:s.total||0}))];if(!rows.length)return;body.innerHTML=rows.map(s=>'<tr><td><input type="checkbox" class="sale-select"></td><td>'+s.code+'</td><td>'+s.client+'</td><td>'+s.vendor+'</td><td>'+s.date+'</td><td>'+s.type+'</td><td>'+money(s.total)+'</td></tr>').join('');if(typeof installSelection==='function')installSelection();if(typeof filterSalesRows==='function')filterSalesRows(localStorage.getItem('activeSalesTab')==='quotes'?'quotes':'sales')},350)});
document.addEventListener('DOMContentLoaded',function(){const wa=document.querySelector('.list-tools button[title="WhatsApp"]');if(wa)wa.onclick=whatsappSelectedSale});
document.addEventListener('DOMContentLoaded',function(){const body=document.getElementById('saleRows');if(!body)return;function restore(){body.querySelectorAll('tr').forEach(r=>{const c=r.children[0];if(c&&!c.querySelector('input')&&r.children.length>2)c.innerHTML='<input type="checkbox" class="sale-select">'})}restore();new MutationObserver(restore).observe(body,{childList:true,subtree:true})});
document.addEventListener('DOMContentLoaded',function(){const table=document.querySelector('.sales-table'),head=table?.querySelector('thead tr'),del=document.querySelector('.list-tools button[title="Excluir"]'),body=document.getElementById('saleRows');if(!head||!body)return;const first=head.children[0];if(first&&!first.querySelector('.sale-select-all')){first.innerHTML='<input type="checkbox" class="sale-select-all" title="Selecionar todas">';first.querySelector('input').onclick=function(){body.querySelectorAll('.sale-select').forEach(x=>x.checked=this.checked)}}if(del)del.onclick=deleteSelectedSales});
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){const delSet=ensureDeletedSalesNormalized(),body=document.getElementById('saleRows');if(body)body.querySelectorAll('tr').forEach(r=>{const row=[r.children[1]?.textContent.trim(),r.children[2]?.textContent.trim(),r.children[3]?.textContent.trim(),r.children[4]?.textContent.trim()];if(saleRowBlockedByDeletedV(row,delSet))r.remove()})},1000)});
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){const body=document.getElementById('saleRows'),table=document.querySelector('.sales-table'),delSet=ensureDeletedSalesNormalized(),source=(window.importedSales||[]).filter(s=>{let h=[];try{h=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]')}catch(e){h=[]}return !saleBlockedByDeletedHistoryV(s,h,delSet)&&saleBelongsToCurrentUser(s)});if(!body||!source.length||body.querySelector('tr')||table?.dataset.returnsView==='1'||table?.dataset.deletedView==='1')return;body.innerHTML=source.map(s=>'<tr><td><input type="checkbox" class="sale-select"></td><td>'+s.code+'</td><td>'+s.client+'</td><td>'+(s.vendor||'Diego Miranda')+'</td><td>'+((s.date||'').split('-').reverse().join('/'))+'</td><td>'+(s.type||'Venda')+'</td><td>'+money(s.total)+'</td></tr>').join('');if(typeof installSelection==='function')installSelection();if(typeof setupQuoteTab==='function')setupQuoteTab()},1300)});
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){const nav=document.querySelector('.sidebar nav');if(nav&&!nav.querySelector('img')){const links=[['Indicadores','index.html','icons8-home-48.png'],['Financeiro','index.html','icons8-financial-64.png'],['Vendas','vendas.html','icons8-buy-for-cash-48.png'],['Compras','compras.html','icons8-buy-48.png'],['Clientes','clientes.html','icons8-budget-48.png'],['Produtos','#','icons8-product-48.png'],['Boletos','#','icons8-boleto-bancário-48.png'],['Cobranças','#','icons8-billing-32.png'],['Pix','#','icons8-pix-48.png'],['NF-e / Fiscal','#','icons8-fiscal-50.png'],['Relatórios','#','icons8-business-report-94.png'],['Configurações','#','icons8-settings-48.png'],['Suporte online','#','icons8-question-48.png']];nav.innerHTML=links.map(x=>'<a href="'+x[1]+'"><img src="public/icons/'+x[2]+'" alt=""><b>'+x[0]+'</b></a>').join('');nav.querySelectorAll('a').forEach(a=>{if(a.textContent.includes('Vendas'))a.classList.add('active')})}document.querySelectorAll('.list-tools button[title]').forEach(b=>{const title=b.title;if(!b.querySelector('img')){const map={'Clonar venda':'icons8-copy.gif','Gerar NFe':'icons8-nf.gif','Excluir':'icons8-trash.gif','Editar':'icons8-edit-pencil.gif','WhatsApp':'icons8-whatsapp.gif','Imprimir':'icons8-print.gif'},file=map[title];if(file)b.innerHTML='<img src="public/icons/'+file+'" alt="'+title+'" class="local-action-icon">'}})},1100)});
document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){const a=[...document.querySelectorAll('.sidebar nav a')].find(x=>x.textContent.includes('Suporte'));if(a&&!a.querySelector('span')&&!a.querySelector('img'))a.insertBefore(document.createTextNode('❔ '),a.firstChild)},1200)});
document.addEventListener('DOMContentLoaded',function(){const s=document.createElement('style');s.textContent='.sidebar nav a{display:flex!important;align-items:center!important;min-height:32px!important}.sidebar nav a>img{width:16px!important;height:16px!important;max-width:16px!important;object-fit:contain!important;vertical-align:middle!important;margin-right:8px!important}.sidebar nav a b{line-height:16px!important}';document.head.appendChild(s)});
document.addEventListener('DOMContentLoaded',function(){const key='salesBatchDeleteMigrationV2';if(!localStorage.getItem(key)){localStorage.removeItem('deletedSales');localStorage.setItem(key,'1')}});
/* Status real dos orçamentos: não marcar orçamento automaticamente como não autorizado. */
(function(){
  const labels={pending:'AGUARDANDO APROVAÇÃO',approved:'APROVADO',rejected:'REPROVADO',converted:'CONVERTIDO EM VENDA'};
  function ensureStatusColumn(){const table=document.querySelector('.sales-table'),head=table?.querySelector('thead tr'),body=document.getElementById('saleRows');if(!table||table.dataset.returnsView==='1'||table.dataset.deletedView==='1'||!head||!body)return;let statusHead=head.querySelector('[data-quote-status-head]');if(!statusHead){statusHead=document.createElement('th');statusHead.dataset.quoteStatusHead='1';statusHead.textContent='Status';const totalHead=[...head.children].find(x=>x.textContent.trim().toLowerCase()==='total');if(totalHead)head.insertBefore(statusHead,totalHead);else head.appendChild(statusHead)}body.querySelectorAll('tr').forEach(row=>{if(row.children.length<6)return;let statusCell=row.querySelector('[data-quote-status-cell]');if(!statusCell){statusCell=document.createElement('td');statusCell.dataset.quoteStatusCell='1';const totalCell=row.children[6];if(totalCell)row.insertBefore(statusCell,totalCell);else row.appendChild(statusCell)}const oldBadge=row.children[5]?.querySelector('.quote-status');if(oldBadge)statusCell.appendChild(oldBadge)})}
  function rowType(row){return (row?.children[5]?.childNodes[0]?.textContent||row?.children[5]?.textContent||'').trim().toLowerCase()}
  function statusFor(row){const code=getRowSaleCode(row);const saved=JSON.parse(localStorage.getItem('localSales')||'[]').find(x=>String(x.code)===code);const imported=(window.importedSales||[]).find(x=>String(x.code)===code);return saved?.quoteStatus||saved?.status||imported?.quoteStatus||imported?.status||'pending'}
  function getSaleMetaByCode(code){
    const k=String(code||'').trim();
    if(!k)return{voucher:'',totalQty:0};
    let local=[];
    try{local=JSON.parse(localStorage.getItem('localSales')||'[]')}catch(e){}
    const hit=local.find(x=>String(x.code).trim()===k)||(window.importedSales||[]).find(x=>String(x.code).trim()===k)||((typeof returnReferenceSales==='object'&&returnReferenceSales)?returnReferenceSales[k]:null);
    if(!hit)return{voucher:'',totalQty:0};
    const rawList=Array.isArray(hit.items)?hit.items:(Array.isArray(hit.products)?hit.products:[]);
    let qtySum=rawList.reduce((acc,it)=>acc+(Number(it.qty??it.quantity??it.quantidade)||0),0);
    if(!qtySum&&Number(hit.totalQty)>0)qtySum=Number(hit.totalQty);
    if(!qtySum&&Number(hit.total)>0)qtySum=1;
    return{voucher:String(hit.voucher||'').trim(),totalQty:qtySum};
  }
  function refreshQuoteBadges(){
    ensureStatusColumn();
    document.querySelectorAll('#saleRows tr').forEach(row=>{
      row.querySelectorAll('.not-approved').forEach(x=>x.remove());
      const protoCell=row.cells[1];
      const totalCell=row.cells[row.cells.length-1];
      if(protoCell&&!row.dataset.returnRow&&!row.dataset.deletedSaleRow&&row.id!=='returnsEmptyRow'&&row.id!=='deletedSalesEmptyRow'){
        const rawCode=row.dataset.saleCode||(protoCell.childNodes[0]?.textContent||protoCell.textContent||'').trim().split(/\s+/)[0];
        if(rawCode){
          row.dataset.saleCode=rawCode;
          const meta=getSaleMetaByCode(rawCode);
          protoCell.innerHTML=escapeReturnHtml(rawCode);
          if(totalCell){
            const rawMoney=row.dataset.rawMoney||(totalCell.childNodes[0]?.textContent||totalCell.textContent||'').trim();
            row.dataset.rawMoney=rawMoney;
            totalCell.innerHTML=escapeReturnHtml(rawMoney)+(meta.totalQty>0?'<br><small style="color:#587383;font-weight:600;font-size:10.5px">'+meta.totalQty+' produto(s)</small>':'');
          }
        }
      }
      const type=(row.cells[5]?.textContent||'').trim().toLowerCase();
      if(type!=='orçamento'){row.querySelectorAll('.quote-status').forEach(x=>x.remove());return}
      let cell=row.querySelector('[data-quote-status-cell]');
      if(!cell){cell=document.createElement('td');cell.dataset.quoteStatusCell='1';row.insertBefore(cell,row.cells[row.cells.length-1]||null)}
      const status=statusFor(row),label=labels[status]||status.toUpperCase(),existing=cell.querySelector('.quote-status');
      if(existing&&existing.textContent===label&&existing.classList.contains('quote-status-'+status))return;
      cell.querySelectorAll('.quote-status').forEach(x=>x.remove());
      const badge=document.createElement('span');badge.className='quote-status quote-status-'+status;badge.textContent=label;cell.appendChild(badge);
    });
  }window.refreshSalesTableDecorations=refreshQuoteBadges;
  const oldFilter=filterSalesRows;
  function resolveMode(m){return m==='quotes'?'quotes':(m==='used_tires'?'used_tires':'sales')}
  filterSalesRows=function(mode){const act=localStorage.getItem('activeSalesTab'),tbl=document.querySelector('.sales-table');if(act==='returns'||act==='deleted'||tbl?.dataset.returnsView==='1'||tbl?.dataset.deletedView==='1')return;const targetMode=resolveMode(mode);localStorage.setItem('activeSalesTab',targetMode);if(typeof window.setSalesPaginationMode==='function')window.setSalesPaginationMode(targetMode,false);ensureStatusColumn();refreshQuoteBadges();document.querySelectorAll('#saleRows tr').forEach(r=>{if(r.id==='returnsEmptyRow'||r.id==='deletedSalesEmptyRow')return;const rt=rowType(r);const hide=targetMode==='quotes'?rt!=='orçamento':(targetMode==='used_tires'?rt!=='pneus usados':rt!=='venda');r.hidden=hide;r.classList.toggle('hidden',hide);r.style.display=hide?'none':''});document.querySelectorAll('.tabs .tab').forEach(x=>x.classList.remove('active'));const target=document.getElementById(targetMode==='quotes'?'quotesTab':(targetMode==='used_tires'?'usedTiresTab':'salesTab'));if(target)target.classList.add('active')};
  const oldSetupQuoteTab=setupQuoteTab;
  setupQuoteTab=function(){oldSetupQuoteTab();refreshQuoteBadges();filterSalesRows(resolveMode(localStorage.getItem('activeSalesTab')))};
  document.addEventListener('click',function(e){const tab=e.target.closest('#salesTab,#usedTiresTab,#quotesTab');if(tab&&location.hash==='#devolVendas')history.replaceState(null,'',location.pathname+location.search)},true);
  const oldSaveSale=saveSale;
  saveSale=function(){oldSaveSale();setTimeout(refreshQuoteBadges,0)};
  document.addEventListener('DOMContentLoaded',function(){const s=document.getElementById('quoteStatus');if(s)s.innerHTML='<option value="pending">Aguardando aprovação</option><option value="approved">Aprovado</option><option value="rejected">Reprovado</option><option value="converted">Convertido em venda</option>';setTimeout(function(){refreshQuoteBadges();filterSalesRows(resolveMode(localStorage.getItem('activeSalesTab')))},0)});
  document.addEventListener('click',function(e){const tab=e.target.closest('#salesTab,#usedTiresTab,#quotesTab');if(!tab)return;e.preventDefault();const mode=tab.id==='quotesTab'?'quotes':(tab.id==='usedTiresTab'?'used_tires':'sales');if(typeof window.restoreSalesView==='function')window.restoreSalesView();localStorage.setItem('activeSalesTab',mode);if(typeof window.setSalesPaginationMode==='function')window.setSalesPaginationMode(mode,true);filterSalesRows(mode)},true);
  document.addEventListener('DOMContentLoaded',function(){setTimeout(function(){setupQuoteControls();ensureStatusColumn();refreshQuoteBadges();filterSalesRows(resolveMode(localStorage.getItem('activeSalesTab')))},0)});
  document.addEventListener('change',function(e){if(e.target.id!=='quoteStatus')return;e.target.classList.toggle('quote-status-approved',e.target.value==='approved');e.target.classList.toggle('quote-status-pending',e.target.value==='pending');e.target.classList.toggle('quote-status-rejected',e.target.value==='rejected');e.target.classList.toggle('quote-status-converted',e.target.value==='converted')});
})();

/* Navegação: abrir vendas.html mostra as quatro abas; Devoluções usa a rota própria. */
document.addEventListener('click',function(e){
  const tab=e.target.closest('#returnsTab,#salesTab,#usedTiresTab,#quotesTab');
  if(!tab)return;
  if(tab.id==='returnsTab')history.replaceState(null,'','#devolVendas');
  else if(location.hash==='#devolVendas')history.replaceState(null,'',location.pathname+location.search);
},true);
document.addEventListener('DOMContentLoaded',function(){
  if(location.hash==='#devolVendas'||location.hash==='#excluidosVendas')return;
  const curAct=localStorage.getItem('activeSalesTab');
  if(curAct==='returns'||curAct==='deleted'){
    localStorage.setItem('activeSalesTab','sales');
    document.getElementById('quotesTab')?.removeAttribute('hidden');
    if(typeof window.restoreSalesView==='function')window.restoreSalesView();
    if(typeof filterSalesRows==='function')filterSalesRows('sales');
  }
});
  document.addEventListener('DOMContentLoaded',function(){
    const salesTab=document.getElementById('salesTab'),returnsTab=document.getElementById('returnsTab');
    if(salesTab)salesTab.innerHTML='<img class="tab-action-icon" src="public/icons/icons8-buy-48.png" alt=""> VENDAS';
    if(returnsTab)returnsTab.innerHTML='<span class="tab-undo-icon">↩</span> DEVOLUÇÕES';
  });
let returnWizardState={step:1,sale:null,products:[],keywords:'',notes:'',finance:'receivables'};
function returnMoney(value){return typeof money==='function'?money(Number(value)||0):'R$ '+(Number(value)||0).toFixed(2).replace('.',',')}
function returnSaleTotal(value){if(typeof value==='number')return value;return Number(String(value||'').replace(/[^0-9,.-]/g,'').replace(/\./g,'').replace(',','.'))||0}
const returnReferenceSales={
  '3226':{client:'934 - EXPRESSO - SEPETIBA',date:'2026-10-15',total:3620.98,items:[
    {code:'15',name:'A-107-185/70/R14',qty:3,total:495},
    {code:'91',name:'A-104-175/70/R14',qty:2,total:330},
    {code:'11',name:'A-103-175/65/R14',qty:4,total:660},
    {code:'14',name:'A-106-185/65/R14',qty:2,total:330},
    {code:'17',name:'A-109-185/60/R15',qty:4,total:660},
    {code:'18',name:'A-110-185/60/R15',qty:4,total:660},
    {code:'31',name:'A-123-235/60/R16',qty:2,total:485.98}
  ]}
};
function findReturnSale(code){
  const key=String(code||'').trim();
  const local=JSON.parse(localStorage.getItem('localSales')||'[]');
  const localHit=local.find(x=>String(x.code).trim()===key);
  if(localHit)return saleBelongsToCurrentUser(localHit)?localHit:null;
  const reference=returnReferenceSales[key];
  const importedHit=(window.importedSales||[]).find(x=>String(x.code).trim()===key);
  if(importedHit){
    const merged=reference?Object.assign({},reference,importedHit):importedHit;
    return saleBelongsToCurrentUser(merged)?merged:null;
  }
  const base=sales.find(x=>String(x[0]).trim()===key);
  if(!base)return null;
  const obj=Object.assign({code:base[0],client:base[1],vendor:base[2],date:String(base[3]||'').split('/').reverse().join('-'),type:base[4],total:returnSaleTotal(base[5])},reference||{});
  return saleBelongsToCurrentUser(obj)?obj:null;
}
function normalizedSaleItems(sale,fallbackTotal){
  const asList=function(value){return Array.isArray(value)?value:value?[value]:[]};
  const raw=asList(sale?.items).length?asList(sale.items):asList(sale?.products).length?asList(sale.products):asList(sale?.itens).length?asList(sale.itens):asList(sale?.produtos);
  if(raw.length)return raw.map(function(x){const qty=Number(x.qty??x.quantity??x.quantidade)||0,total=Number(x.total??x.value??x.valor)||0,price=Number(x.price??x.unitPrice??x.preco??x.valorUnitario)||(qty>0?total/qty:0);return{code:x.code??x.codigo??'',name:x.name??x.item??x.description??x.descricao??'Produto/serviço',type:x.type??x.tipo??'Produto',price,qty,total:price*qty,selected:true}});
  const total=Number(fallbackTotal??sale?.total)||0;
  return[{code:'',name:sale?.description||sale?.item||'Registro importado',type:'Produto',price:total,qty:total?1:0,total,selected:true}];
}
function returnProducts(sale){
  const saleItems=normalizedSaleItems(sale,Number(sale?.total)||0);
  return saleItems.map((x,i)=>{
    const qty=Math.max(1,Number(x.qty)||1),unit=Number(x.price)||0,total=Number(x.total)||(unit*qty);
    return{code:x.code||String(i+1),item:x.name||'Item da venda #'+(sale?.code||''),originalQty:qty,total,returnQty:0};
  });
}
function returnWizardRoot(){let root=document.getElementById('returnWizard');if(!root){root=document.createElement('section');root.id='returnWizard';root.className='return-wizard hidden';document.querySelector('main')?.append(root)}return root}
function showReturn(){document.querySelector('.sales-content')?.classList.add('hidden');document.getElementById('newSale')?.classList.add('hidden');const root=returnWizardRoot();root.classList.remove('hidden');returnWizardState={step:1,sale:null,products:[],keywords:'',notes:'',finance:'receivables'};renderReturnStep1()}
function closeReturnWizard(){document.getElementById('returnWizard')?.classList.add('hidden');document.querySelector('.sales-content')?.classList.remove('hidden')}
function returnHeader(){return'<div class="return-header"><strong>Nova devolução</strong><button type="button" class="return-close">×</button></div>'}
function renderReturnStep1(){const root=returnWizardRoot();root.innerHTML=returnHeader()+'<div class="return-panel return-step-one"><label>Informe o código da venda para buscar os dados</label><div class="return-search-line"><span class="return-input-icon">▤</span><input class="return-code-input" autocomplete="off"><button type="button" class="return-search-button">Buscar</button></div></div><div class="return-actions"><button type="button" class="return-next">Próximo passo »</button><button type="button" class="return-back">Voltar</button></div>';wireReturnStep1(root)}
function wireReturnStep1(root){root.querySelector('.return-close').onclick=closeReturnWizard;root.querySelector('.return-back').onclick=closeReturnWizard;root.querySelector('.return-search-button').onclick=searchReturnSale;root.querySelector('.return-next').onclick=function(){if(returnWizardState.sale)renderReturnStep2();else searchReturnSale()};root.querySelector('.return-code-input').onkeydown=function(e){if(e.key==='Enter')searchReturnSale()};root.querySelector('.return-code-input').focus()}
function searchReturnSale(){const root=returnWizardRoot(),input=root.querySelector('.return-code-input'),code=input?.value.trim();if(!code){appMessage('Informe o código da venda.');return}const sale=findReturnSale(code);if(!sale){appMessage('Venda não encontrada.');return}returnWizardState.sale=sale;returnWizardState.products=returnProducts(sale);renderReturnStep2()}
function returnSaleInfo(){const s=returnWizardState.sale||{};return'<div class="return-sale-info"><b>Venda código '+s.code+'</b><br>Cliente: '+(s.client||'')+'<br>Data venda: '+((s.date||'').split('-').reverse().join('/')||'')+'<br>Valor: '+returnMoney(s.total)+'</div>'}
function renderReturnStep2(){const root=returnWizardRoot(),s=returnWizardState.sale;root.innerHTML=returnHeader()+'<div class="return-panel return-step-two"><div class="return-top-row"><div><label>Informe o código da venda para buscar os dados</label><div class="return-search-line"><span class="return-input-icon">▤</span><input class="return-code-input" value="'+s.code+'"><button type="button" class="return-search-button">Buscar</button></div></div>'+returnSaleInfo()+'</div><h3>Lista de produtos</h3><div class="return-product-head"><span>Cód</span><span>Item</span><span>Quant original</span><span>$ total</span><span>Devolver</span><span></span><span>$ proporcional</span></div><div class="return-product-list">'+returnWizardState.products.map((p,i)=>'<div class="return-product-row" data-index="'+i+'"><span>'+p.code+'</span><span>'+p.item+'</span><span>'+p.originalQty+'</span><span>'+returnMoney(p.total)+'</span><label class="return-qty"><span class="return-input-icon">▤</span><input type="number" min="0" max="'+p.originalQty+'" value="'+(p.returnQty||'')+'"></label><label class="return-all"><input type="checkbox" '+(p.returnQty===p.originalQty&&p.returnQty>0?'checked':'')+'> Tudo</label><span class="return-proportional">'+returnMoney((p.total/(p.originalQty||1))*(p.returnQty||0))+'</span></div>').join('')+'</div></div><div class="return-actions"><button type="button" class="return-next">Próximo passo »</button><button type="button" class="return-back">Voltar</button></div>';wireReturnStep2(root)}
function wireReturnStep2(root){root.querySelector('.return-close').onclick=closeReturnWizard;root.querySelector('.return-back').onclick=renderReturnStep1;root.querySelector('.return-search-button').onclick=searchReturnSale;root.querySelector('.return-code-input').onkeydown=function(e){if(e.key==='Enter')searchReturnSale()};root.querySelectorAll('.return-product-row').forEach(row=>{const i=Number(row.dataset.index),input=row.querySelector('input[type=number]'),all=row.querySelector('.return-all input');const update=function(){let qty=Math.max(0,Math.min(returnWizardState.products[i].originalQty,Number(input.value)||0));returnWizardState.products[i].returnQty=qty;input.value=qty||'';all.checked=qty===returnWizardState.products[i].originalQty&&qty>0;row.classList.toggle('return-selected',qty>0);row.querySelector('.return-proportional').textContent=returnMoney((returnWizardState.products[i].total/(returnWizardState.products[i].originalQty||1))*qty)};input.oninput=update;all.onchange=function(){input.value=this.checked?returnWizardState.products[i].originalQty:'';update()}});root.querySelector('.return-next').onclick=function(){if(!returnWizardState.products.some(x=>(x.returnQty||0)>0)){appMessage('Informe a quantidade que será devolvida.');return}renderReturnStep3()}}
function returnTotal(){return returnWizardState.products.reduce((sum,p)=>sum+(p.total/(p.originalQty||1))*(p.returnQty||0),0)}
function returnFinanceEffect(sale,entry){
  const amount=Number(entry.total)||0,mode=entry.finance||'receivables',id=entry.code,now=new Date().toISOString();
  if(!amount||mode==='none')return{mode:'none',label:'Nenhuma alteração financeira',amount:0};
  if(mode==='receivables'){
    const adjustments=JSON.parse(localStorage.getItem('returnReceivableAdjustments')||'[]');
    adjustments.unshift({id,saleCode:String(sale.code),amount,createdAt:now,description:'Devolução de venda #'+sale.code});
    localStorage.setItem('returnReceivableAdjustments',JSON.stringify(adjustments));
    const saved=JSON.parse(localStorage.getItem('localSales')||'[]'),localSale=saved.find(x=>String(x.code)===String(sale.code));
    if(localSale){
      let remaining=amount,rows=Array.isArray(localSale.financial)&&localSale.financial.length?localSale.financial:Array.isArray(localSale.parts)?localSale.parts:[];
      rows.slice().reverse().forEach(row=>{
        if(remaining<=0)return;
        const st=String(row.status||'').toLowerCase().trim();
        if(st==='recebido'||st.includes('cancelada'))return;
        const value=returnSaleTotal(row.value);
        if(value<=0)return;
        if(remaining>=value){
          remaining=Number((remaining-value).toFixed(2));
          row.value=0;
          row.status='Cancelada (Devolução)';
        }else{
          row.value=Number((value-remaining).toFixed(2));
          remaining=0;
        }
      });
      localSale.financial=rows;
      localSale.parts=rows;
      localSale.receivableReduction=(Number(localSale.receivableReduction)||0)+amount;
      const newTotal=rows.filter(r=>!String(r.status||'').toLowerCase().includes('cancelada')).reduce((s,r)=>s+(Number(r.value)||0),0);
      localSale.total=Number(newTotal.toFixed(2));
      localStorage.setItem('localSales',JSON.stringify(saved));
      syncReceivablesForSale(localSale);
    }
    return{mode,label:'Parcelas em aberto abatidas automaticamente',amount};
  }
  const transactions=JSON.parse(localStorage.getItem('localCashTransactions')||'[]');
  transactions.unshift({id,type:'deduction',category:'Devoluções de vendas',description:'Dedução referente à devolução da venda '+sale.code,saleCode:String(sale.code),amount:-amount,createdAt:now});
  localStorage.setItem('localCashTransactions',JSON.stringify(transactions));
  const balance=(Number(localStorage.getItem('localCashBalance')||0)-amount);localStorage.setItem('localCashBalance',String(Number(balance.toFixed(2))));
  // Cria lançamento correspondente em Contas a Pagar
  try{
    const payId='DEV-PAG-'+id;
    const payables=JSON.parse(localStorage.getItem('piremaxx_contas_pagar')||'[]');
    const filteredPay=(Array.isArray(payables)?payables:[]).filter(p=>String(p.id||p.code||'')!==payId);
    filteredPay.unshift({
      id:payId,
      code:payId,
      description:'Dedução devolução '+id+' (Venda #'+sale.code+')',
      category:'Devoluções de vendas',
      contact:sale.client||'Cliente',
      client:sale.client||'Cliente',
      date:todayValue(),
      dueDate:todayValue(),
      value:Number(amount.toFixed(2)),
      method:'Dinheiro',
      status:'Aberta',
      notes:entry.notes||''
    });
    localStorage.setItem('piremaxx_contas_pagar',JSON.stringify(filteredPay));
  }catch(e){}
  return{mode:'deduction',label:'Dedução lançada em Pagamentos e no caixa',amount};
}
function renderReturnStep3(){const root=returnWizardRoot(),s=returnWizardState.sale,total=returnTotal();root.innerHTML=returnHeader()+'<div class="return-panel return-step-three">'+returnSaleInfo()+'<div class="return-product-head"><span>Cód</span><span>Item</span><span>Quant atual</span><span>Quant devol.</span><span>Quant restante</span><span>Valor da devol.</span></div><div class="return-product-list">'+returnWizardState.products.filter(p=>(p.returnQty||0)>0).map(p=>'<div class="return-product-row return-confirm-row"><span>'+p.code+'</span><span>'+p.item+'</span><span>'+p.originalQty+'</span><span>'+p.returnQty+'</span><span>'+(p.originalQty-p.returnQty)+'</span><label class="return-value"><span>$</span><input type="text" value="'+returnMoney((p.total/(p.originalQty||1))*p.returnQty).replace(/^R\$\s*/,'').replace(/^R\$\u00a0*/,'')+'" readonly></label></div>').join('')+'</div><div class="return-detail-fields"><label>Palavras-chave<div class="return-field-with-icon"><span>▰</span><input class="return-keywords" value="'+returnWizardState.keywords+'"></div></label><label>Observações<textarea class="return-notes">'+returnWizardState.notes+'</textarea></label><div class="return-total"><b>Valor total da devolução:</b><strong>'+returnMoney(total)+'</strong></div></div><h2>Financeiro</h2><div class="return-finance"><label><input type="radio" name="returnFinance" value="receivables" '+(returnWizardState.finance==='receivables'?'checked':'')+'> <b>Alterar recebimentos da venda</b> (abater automaticamente das parcelas em aberto)</label><label><input type="radio" name="returnFinance" value="deduction" '+(returnWizardState.finance==='deduction'?'checked':'')+'> Criar dedução (lançamento em Pagamentos)</label><label><input type="radio" name="returnFinance" value="none" '+(returnWizardState.finance==='none'?'checked':'')+'> Não alterar valores financeiros</label></div></div><div class="return-actions"><button type="button" class="return-confirm">Confirmar devolução</button><button type="button" class="return-back">Voltar</button></div>';wireReturnStep3(root)}
function wireReturnStep3(root){root.querySelector('.return-close').onclick=closeReturnWizard;root.querySelector('.return-back').onclick=function(){if(returnWizardState.savedReturnCode){closeReturnWizard();if(typeof window.showReturnsTab==='function')window.showReturnsTab()}else{renderReturnStep2()}};root.querySelector('.return-keywords').oninput=e=>returnWizardState.keywords=e.target.value;root.querySelector('.return-notes').oninput=e=>returnWizardState.notes=e.target.value;root.querySelectorAll('input[name=returnFinance]').forEach(x=>x.onchange=()=>returnWizardState.finance=x.value);root.querySelector('.return-confirm').onclick=confirmReturn}
function confirmReturn(){
  const s=returnWizardState.sale,retVal=returnTotal(),savedReturns=JSON.parse(localStorage.getItem('localReturns')||'[]');
  const existingReturnIdx=returnWizardState.savedReturnCode?savedReturns.findIndex(r=>String(r.code)===String(returnWizardState.savedReturnCode)):-1;
  if(existingReturnIdx>=0){
    savedReturns[existingReturnIdx].keywords=returnWizardState.keywords;
    savedReturns[existingReturnIdx].notes=returnWizardState.notes;
    localStorage.setItem('localReturns',JSON.stringify(savedReturns));
    if(typeof window.showReturnsTab==='function'&&document.querySelector('.tabs .tab.active')?.textContent.includes('DEVOLU'))window.showReturnsTab();
    appMessage('Devolução '+savedReturns[existingReturnIdx].code+' atualizada com sucesso.');
    return;
  }
  const returnedItems=returnWizardState.products.filter(x=>x.returnQty>0).map(x=>({
    code:x.code,
    name:x.item,
    qty:Number(x.returnQty)||0,
    total:(x.total/(x.originalQty||1))*(Number(x.returnQty)||0)
  }));

  // Item 11: Devolve a quantidade dos itens devolvidos para o estoque correspondente (Principal ou Pneus Usados)
  const isUsedReturn=String(s?.type||'').trim()==='Pneus usados';
  returnedItems.forEach(function(it){
    adjustProductStockSingle(it.code,it.name,+Number(it.qty),isUsedReturn);
  });

  // Item 12: Atualiza o protocolo da venda com as quantidades e o total restantes (ex.: 50 - 10 = 40 pneus)
  const allSavedSales=JSON.parse(localStorage.getItem('localSales')||'[]');
  let saleIdx=allSavedSales.findIndex(x=>String(x.code).trim()===String(s.code).trim());
  let saleRecord=saleIdx>=0?allSavedSales[saleIdx]:JSON.parse(JSON.stringify(s));
  const currentItems=normalizedSaleItems(saleRecord,Number(saleRecord.total)||0);
  const updatedItems=currentItems.map(function(item,idx){
    const match=returnWizardState.products[idx] || returnWizardState.products.find(p=>String(p.item).trim().toLowerCase()===String(item.name).trim().toLowerCase()||(p.code&&String(p.code)===String(item.code)));
    const rQty=match?(Number(match.returnQty)||0):0;
    const newQty=Math.max(0,(Number(item.qty)||0)-rQty);
    const unitPrice=Number(item.price)||0;
    return Object.assign({},item,{qty:newQty,total:unitPrice*newQty});
  }).filter(it=>it.qty>0||currentItems.length===1);

  const originalSaleTotal=Number(saleRecord.total)||currentItems.reduce((sum,it)=>sum+(Number(it.price)||0)*(Number(it.qty)||0),0);
  const newSaleTotal=updatedItems.reduce((sum,it)=>sum+(Number(it.price)||0)*(Number(it.qty)||0),0);
  // Inicializa financial com o valor ORIGINAL antes da devolução para evitar dedução dupla em returnFinanceEffect
  if(!Array.isArray(saleRecord.financial)||!saleRecord.financial.length){
    saleRecord.financial=Array.isArray(saleRecord.parts)&&saleRecord.parts.length
      ?JSON.parse(JSON.stringify(saleRecord.parts))
      :[{index:1,totalParts:1,value:Number(originalSaleTotal.toFixed(2)),date:saleRecord.date||todayValue(),method:'Dinheiro',status:'A receber',edited:true}];
  }
  saleRecord.items=updatedItems;
  saleRecord.total=Number(newSaleTotal.toFixed(2));
  saleRecord.source='userOverride';
  if(returnWizardState.finance==='none'){
    if(saleRecord.financial.length===1){
      saleRecord.financial[0].value=Number(newSaleTotal.toFixed(2));
      saleRecord.parts=saleRecord.financial;
    }
  }
  if(saleIdx>=0)allSavedSales[saleIdx]=saleRecord;
  else allSavedSales.unshift(saleRecord);
  localStorage.setItem('localSales',JSON.stringify(allSavedSales));

  // Atualiza também o ledger de estoque preservando pool ('used' ou 'main')
  try{
    const ledger=JSON.parse(localStorage.getItem('piremaxx_stock_ledger')||'{}');
    const nextMap={};
    updatedItems.forEach(function(it){
      if(String(it.type||'Produto').toLowerCase()==='serviço')return;
      const q=Number(it.qty)||0;
      const nm=String(it.name||'').trim();
      if(!nm||q<=0)return;
      const k=String(it.code||'')+'|'+nm.toLowerCase();
      nextMap[k]={code:it.code||'',name:nm,qty:(nextMap[k]?.qty||0)+q,pool:isUsedReturn?'used':'main'};
    });
    ledger[String(saleRecord.code)]=nextMap;
    localStorage.setItem('piremaxx_stock_ledger',JSON.stringify(ledger));
  }catch(e){}

  // Atualiza a linha na matriz `sales`
  const formattedRow=[String(saleRecord.code),saleRecord.client,saleRecord.vendor||'Diego Miranda',(saleRecord.date||'').split('-').reverse().join('/'),saleRecord.type||'Venda',money(saleRecord.total)];
  const sRowIdx=sales.findIndex(r=>String(r[0])===String(saleRecord.code));
  if(sRowIdx>=0)sales[sRowIdx]=formattedRow;

  const entry={
    code:'DEV-'+s.code+'-'+Date.now().toString().slice(-4),
    saleCode:String(s.code),
    saleType:String(s.type||'Venda'),
    client:s.client||'',
    vendor:s.vendor||'',
    date:todayValue(),
    type:'Devolução',
    description:returnedItems.map(x=>x.name).join(', '),
    keywords:returnWizardState.keywords,
    notes:returnWizardState.notes,
    total:retVal,
    items:returnedItems,
    finance:returnWizardState.finance
  };
  entry.financialEffect=returnFinanceEffect(saleRecord,entry);
  savedReturns.unshift(entry);
  returnWizardState.savedReturnCode=entry.code;
  localStorage.setItem('localReturns',JSON.stringify(savedReturns));
  if(typeof window.showReturnsTab==='function'&&document.querySelector('.tabs .tab.active')?.textContent.includes('DEVOLU'))window.showReturnsTab();
  appMessage('Devolução '+entry.code+' salva com sucesso.');
}

function escapeReturnHtml(value){return String(value??'').replace(/[&<>"']/g,function(ch){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]})}
function returnDetailItems(item){
  const items=Array.isArray(item?.items)&&item.items.length?item.items:[{code:'-',name:item?.description||'Produto devolvido',qty:item?.quantity||'-',total:Number(item?.total||item?.value||0)}];
  return items.map(function(x){return{code:x.code||'-',name:x.name||x.item||'Produto devolvido',qty:x.qty??x.quantity??'-',total:Number(x.total||x.value||0)}});
}
function printReturnDetail(item){
  const rows=returnDetailItems(item).map(function(x){return'<tr><td>'+escapeReturnHtml(x.code)+'</td><td>'+escapeReturnHtml(x.name)+'</td><td>'+escapeReturnHtml(x.qty)+'</td><td>'+returnMoney(x.total)+'</td></tr>'}).join('');
  const w=window.open('','_blank','width=900,height=700');
  if(!w)return;
  w.document.write('<!doctype html><html><head><title>Ficha da devolução</title><style>@page{size:A4;margin:15mm}body{font:12px Arial;color:#405967}h1{color:#209b98;border-bottom:3px solid #209b98;padding-bottom:10px}h2{font-size:15px;color:#506b79;border-bottom:2px solid #209b98;padding-bottom:6px;margin-top:22px}table{width:100%;border-collapse:collapse}th{background:#209b98;color:#fff;text-align:left}td,th{padding:8px;border-bottom:1px solid #d8dee1}.total{text-align:right;font-size:17px;font-weight:bold;margin-top:15px}</style></head><body><h1>Ficha da devolução</h1><p><b>Código:</b> '+escapeReturnHtml(item.code)+'<br><b>Venda original:</b> '+escapeReturnHtml(item.saleCode||'-')+'<br><b>Cliente:</b> '+escapeReturnHtml(item.client||'-')+'<br><b>Data:</b> '+escapeReturnHtml(String(item.date||'').split('-').reverse().join('/')||'-')+'</p><h2>Produtos devolvidos</h2><table><thead><tr><th>Código</th><th>Produto ou serviço</th><th>Quantidade devolvida</th><th>Valor devolvido</th></tr></thead><tbody>'+rows+'</tbody></table><div class="total">Total devolvido: '+returnMoney(item.total||item.value||0)+'</div></body></html>');w.document.close();w.focus();w.print();
}
function showReturnDetail(item){
  document.getElementById('returnDetailModal')?.remove();
  const entries=returnDetailItems(item),date=String(item.date||'').split('-').reverse().join('/')||'-';
  const finance=item.financialEffect?.label||(item.finance==='receivables'?'Recebimentos da venda reduzidos':item.finance==='deduction'?'Dedução lançada no caixa':'Nenhuma alteração financeira');
  const modal=document.createElement('div');modal.id='returnDetailModal';modal.className='return-detail-modal';
  modal.innerHTML='<div class="return-detail-card" role="dialog" aria-modal="true"><header><strong>Ficha da devolução</strong><button type="button" class="return-detail-close">×</button></header><div class="return-detail-body"><div class="return-detail-summary"><div><b>Código da devolução:</b> '+escapeReturnHtml(item.code||'-')+'<br><b>Venda original:</b> '+escapeReturnHtml(item.saleCode||'-')+'<br><b>Cliente:</b> '+escapeReturnHtml(item.client||'-')+'<br><b>Data:</b> '+escapeReturnHtml(date)+'</div><div class="return-detail-total"><b>Valor total devolvido</b><strong>'+returnMoney(item.total||item.value||0)+'</strong></div></div><h3>Produtos devolvidos</h3><table><thead><tr><th>Cód.</th><th>Produto ou serviço</th><th>Quantidade devolvida</th><th>Valor devolvido</th></tr></thead><tbody>'+entries.map(function(x){return'<tr><td>'+escapeReturnHtml(x.code)+'</td><td>'+escapeReturnHtml(x.name)+'</td><td>'+escapeReturnHtml(x.qty)+'</td><td>'+returnMoney(x.total)+'</td></tr>'}).join('')+'</tbody></table><div class="return-detail-finance"><b>Financeiro</b><span>'+escapeReturnHtml(finance)+'</span></div>'+(item.keywords?'<p><b>Palavras-chave:</b> '+escapeReturnHtml(item.keywords)+'</p>':'')+(item.notes?'<p><b>Observações:</b> '+escapeReturnHtml(item.notes)+'</p>':'')+'</div><footer><button type="button" class="return-detail-print">Imprimir ficha</button><button type="button" class="return-detail-close">Fechar</button></footer></div>';
  document.body.appendChild(modal);
  modal.querySelectorAll('.return-detail-close').forEach(function(button){button.onclick=function(){modal.remove()}});
  modal.querySelector('.return-detail-print').onclick=function(){printReturnDetail(item)};
  modal.addEventListener('click',function(e){if(e.target===modal)modal.remove()});
}

/* Ativação da guia Devoluções dentro de Vendas. */
(function(){
  let salesToolbarHTML=null,salesHeadHTML=null;
  window.__captureSalesViewTemplate=function(){
    const toolbar=document.querySelector('.toolbar'),head=document.querySelector('.sales-table thead tr');
    if(toolbar&&salesToolbarHTML===null)salesToolbarHTML=toolbar.innerHTML;
    if(head&&salesHeadHTML===null)salesHeadHTML=head.innerHTML;
  };
  window.restoreSalesView=function(){
    const toolbar=document.querySelector('.toolbar'),table=document.querySelector('.sales-table'),head=table?.querySelector('thead tr'),body=document.getElementById('saleRows');
    if(table){table.dataset.returnsView='0';table.dataset.deletedView='0';}
    const sc=document.querySelector('.sales-content');
    sc?.classList.remove('returns-view');
    sc?.classList.remove('deleted-view');
    document.querySelector('.returns-pagination')?.remove();
    document.querySelector('.deleted-history-pagination')?.remove();
    if(toolbar&&salesToolbarHTML!==null)toolbar.innerHTML=salesToolbarHTML;
    if(head&&salesHeadHTML!==null)head.innerHTML=salesHeadHTML;
    if(body){
      const deletedSaleSet=ensureDeletedSalesNormalized();
      const activeSales=sales.filter(r=>!saleRowBlockedByDeletedV(r,deletedSaleSet));
      body.innerHTML=activeSales.map(r=>'<tr><td><input type="checkbox" class="sale-select"></td>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('');
    }
    const quotesTab=document.getElementById('quotesTab');if(quotesTab)quotesTab.hidden=false;
    if(typeof installSelection==='function')installSelection();
    if(typeof window.installSalesSearch==='function')window.installSalesSearch();
    if(head){
      const first=head.children[0];
      if(first&&body){
        first.innerHTML='<input type="checkbox" class="sale-select-all" title="Selecionar todas">';
        const allCb=first.querySelector('input');
        if(allCb)allCb.onclick=function(){body.querySelectorAll('.sale-select').forEach(x=>x.checked=this.checked)};
      }
    }
  };
  function showReturns(){
    const toolbar=document.querySelector('.toolbar'),table=document.querySelector('.sales-table'),head=table?.querySelector('thead tr'),body=document.getElementById('saleRows'),tabs=document.querySelectorAll('.tabs .tab'),tab=document.getElementById('returnsTab');
    if(!body||!tab)return;
    window.__captureSalesViewTemplate();
    if(table){table.dataset.deletedView='0';table.dataset.returnsView='1';}
    document.querySelector('.sales-content')?.classList.remove('deleted-view');
    document.querySelector('.deleted-history-pagination')?.remove();
      document.querySelector('.sales-content')?.classList.add('returns-view');
    localStorage.setItem('activeSalesTab','returns');
      if(toolbar)toolbar.innerHTML='<button class="new-btn" type="button">⊞ Nova</button><button class="returns-delete-btn" title="Excluir devoluções selecionadas" aria-label="Excluir devoluções selecionadas"><img src="public/icons/icons8-trash.gif" alt="Excluir" class="local-action-icon"></button><button class="returns-print-btn" title="Imprimir lista" aria-label="Imprimir lista"><img src="public/icons/icons8-print.gif" alt="Imprimir lista" class="local-action-icon"></button><button class="returns-search-btn" title="Pesquisar devoluções" aria-label="Pesquisar devoluções">⌕</button>';
      if(head)head.innerHTML='<th>□</th><th>Cód</th><th>Descrição</th><th>Cliente</th><th>Palavras-chave</th><th>Anotações</th><th>Valor total</th><th>Data <span class="returns-sort">↕</span></th>';
    const normalize=function(value){return String(value||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')};
    const deletedRetCodes=new Set((JSON.parse(localStorage.getItem('deletedReturnCodes')||'[]')).map(String));
    const saved=JSON.parse(localStorage.getItem('localSales')||'[]'),savedReturns=JSON.parse(localStorage.getItem('localReturns')||'[]');
    const curSess=getSalesSession();
    const ownReturn=function(ret){
      if(isSalesMasterUser(curSess))return true;
      if(!ret)return false;
      if(saleBelongsToCurrentUser(ret,curSess))return true;
      if(ret.saleCode){
        const hit=saved.find(s=>String(s.code).trim()===String(ret.saleCode).trim());
        if(hit)return saleBelongsToCurrentUser(hit,curSess);
      }
      return false;
    };
    const allReturnsRaw=[...(window.importedReturns||[]),...savedReturns.filter(x=>['devolucao','devolucoes','return'].includes(normalize(x.type))),...saved.filter(x=>['devolucao','devolucoes','return'].includes(normalize(x.type)))].filter(x=>!deletedRetCodes.has(String(x.code||''))&&ownReturn(x));
    let retSearchQuery='', retSortAsc=false, retPage=1, retPageSize=100;
    function renderReturnsTable(){
      let filtered=allReturnsRaw.filter(function(item){
        if(!retSearchQuery)return true;
        const hay=normalize([item.code,item.description,item.name,item.client,item.keywords,item.notes,item.observations,item.date].join(' '));
        return hay.includes(retSearchQuery);
      });
      filtered.sort(function(a,b){
        const da=String(a.date||''),db=String(b.date||'');
        return retSortAsc?da.localeCompare(db):db.localeCompare(da);
      });
      window.currentReturns=filtered;
      const totalPages=Math.max(1,Math.ceil(filtered.length/retPageSize));
      retPage=Math.max(1,Math.min(retPage,totalPages));
      const slice=filtered.slice((retPage-1)*retPageSize,retPage*retPageSize);
      body.innerHTML=slice.map(function(item){const date=item.date?String(item.date).split('-').reverse().join('/'):'',description=escapeReturnHtml(item.description||item.name||'Devolução');return '<tr data-return-row="1"><td><input type="checkbox" class="sale-select"></td><td>'+escapeReturnHtml(String(item.code||''))+'</td><td>'+description+'</td><td>'+escapeReturnHtml(String(item.client||''))+'</td><td>'+escapeReturnHtml(String(item.keywords||''))+'</td><td>'+escapeReturnHtml(String(item.notes||item.observations||''))+'</td><td>'+money(item.total||item.value||0)+'</td><td>'+escapeReturnHtml(date)+'</td></tr>'}).join('');
      if(!slice.length)body.innerHTML='<tr id="returnsEmptyRow"><td colspan="8" class="sales-empty">Nenhuma devolução encontrada.</td></tr>';
      document.querySelector('.returns-pagination')?.remove();
      const pagination=document.createElement('div');pagination.className='returns-pagination';
      pagination.innerHTML='<button type="button" class="returns-page-size">'+retPageSize+' linhas por página</button><span class="returns-page-nav"><button type="button" data-ret-nav="first" '+(retPage<=1?'disabled':'')+'>◀◀</button><button type="button" data-ret-nav="prev" '+(retPage<=1?'disabled':'')+'>◀</button><span>'+retPage+'/'+totalPages+'</span><button type="button" data-ret-nav="next" '+(retPage>=totalPages?'disabled':'')+'>▶</button><button type="button" data-ret-nav="last" '+(retPage>=totalPages?'disabled':'')+'>▶▶</button></span>';
      document.querySelector('.sales-table')?.after(pagination);
      pagination.querySelectorAll('[data-ret-nav]').forEach(function(btn){
        btn.onclick=function(){
          const act=btn.dataset.retNav;
          if(act==='first')retPage=1;
          else if(act==='prev')retPage=Math.max(1,retPage-1);
          else if(act==='next')retPage=Math.min(totalPages,retPage+1);
          else if(act==='last')retPage=totalPages;
          renderReturnsTable();
        };
      });
      if(window.installSalesCheckboxes)window.installSalesCheckboxes();
    }
    renderReturnsTable();
    const sortBtn=head?.querySelector('.returns-sort');
    if(sortBtn){sortBtn.style.cursor='pointer';sortBtn.onclick=function(){retSortAsc=!retSortAsc;renderReturnsTable()}}
    const searchBtn=toolbar?.querySelector('.returns-search-btn');
    if(searchBtn){
      const retInput=document.createElement('input');
      retInput.type='search';retInput.placeholder='Pesquisar devoluções...';retInput.className='hidden';
      retInput.style.cssText='height:28px;padding:0 8px;border:1px solid #b9c6cd;border-radius:3px;margin-left:6px';
      searchBtn.after(retInput);
      searchBtn.onclick=function(){const opening=retInput.classList.contains('hidden');retInput.classList.toggle('hidden',!opening);if(opening)retInput.focus();else{retInput.value='';retSearchQuery='';renderReturnsTable()}};
      retInput.oninput=function(){retSearchQuery=normalize(retInput.value);retPage=1;renderReturnsTable()};
    }
    const quotesTab=document.getElementById('quotesTab');if(quotesTab)quotesTab.hidden=false;
    tabs.forEach(function(x){x.classList.remove('active')});tab.classList.add('active');
    const print=toolbar?.querySelector('.returns-print-btn');if(print)print.onclick=function(){const checked=[...document.querySelectorAll('#saleRows tr[data-return-row] .sale-select:checked')].map(c=>c.closest('tr'));const all=[...document.querySelectorAll('#saleRows tr[data-return-row]')];const rowsToPrint=checked.length?checked:all;if(!rowsToPrint.length){appMessage('Nenhuma devolução encontrada para imprimir.');return}const trs=rowsToPrint.map(r=>'<tr><td>'+(r.children[1]?.textContent||'')+'</td><td>'+(r.children[2]?.textContent||'')+'</td><td>'+(r.children[3]?.textContent||'')+'</td><td>'+(r.children[6]?.textContent||'')+'</td><td>'+(r.children[7]?.textContent||'')+'</td></tr>').join('');const w=window.open('','_blank','width=900,height=800');if(!w)return;w.document.write('<!doctype html><html><head><title>Devoluções - Piremaxx</title><style>@page{size:A4;margin:0}body{font:12px Arial;color:#243746}h1{color:#1b2886;border-bottom:2px solid #1b2886;padding-bottom:10px;font-size:18px;text-transform:uppercase}table{width:100%;border-collapse:collapse}th{background:#1b2886;color:#fff;text-align:left}td,th{padding:8px;border-bottom:1px solid #ddd}</style></head><body><h1>Relatório de Devoluções</h1><table><thead><tr><th>Cód</th><th>Descrição</th><th>Cliente</th><th>Valor total</th><th>Data</th></tr></thead><tbody>'+trs+'</tbody></table><script>window.onload=function(){window.print()}<\/script></body></html>');w.document.close()};
    const delRet=toolbar?.querySelector('.returns-delete-btn');
    if(delRet)delRet.onclick=function(){
      const checked=[...document.querySelectorAll('#saleRows tr[data-return-row] .sale-select:checked')].map(c=>c.closest('tr'));
      if(!checked.length){appMessage('Selecione ao menos uma devolução para excluir.');return}
      const confirmFn=typeof window.piremaxxConfirm==='function'?window.piremaxxConfirm:function(m){return Promise.resolve(window.confirm(m))};
      confirmFn('Deseja realmente excluir '+checked.length+' devolução(ões) selecionada(s)? Os estoques e lançamentos financeiros serão estornados.',{
        title:'Gestão Piremaxx — Excluir Devoluções',
        confirmText:'Sim, excluir',
        cancelText:'Cancelar'
      }).then(function(confirmed){
        if(!confirmed)return;
        const codes=new Set(checked.map(r=>String(r.children[1]?.textContent.trim())));
        const allRet=JSON.parse(localStorage.getItem('localReturns')||'[]');
        const allSavedSales=JSON.parse(localStorage.getItem('localSales')||'[]');
        let salesModified=false;
        allRet.filter(x=>codes.has(String(x.code))).forEach(function(retObj){
          const origSale=findReturnSale(retObj.saleCode);
          const wasUsed=String(origSale?.type||retObj.saleType||'').trim()==='Pneus usados';
          // 1. Estorna estoque
          (Array.isArray(retObj.items)?retObj.items:[]).forEach(function(it){
            adjustProductStockSingle(it.code,it.name,-Number(it.qty||0),wasUsed);
          });
          // 2. Restaura itens e valor na venda original
          const sIdx=allSavedSales.findIndex(s=>String(s.code).trim()===String(retObj.saleCode||'').trim());
          if(sIdx>=0){
            const sObj=allSavedSales[sIdx];
            const sItems=Array.isArray(sObj.items)?sObj.items:[];
            (Array.isArray(retObj.items)?retObj.items:[]).forEach(function(it){
              const hit=sItems.find(x=>String(x.name||'').trim().toLowerCase()===String(it.name||'').trim().toLowerCase());
              const qtyNum=Number(it.qty)||0;
              if(hit){hit.qty=(Number(hit.qty)||0)+qtyNum;hit.total=Number(((Number(hit.price)||0)*hit.qty).toFixed(2))}
              else if(qtyNum>0){sItems.push({code:it.code||'',name:it.name||'Produto',type:'Produto',price:(Number(it.total)||0)/qtyNum,qty:qtyNum,total:Number(it.total)||0})}
            });
            sObj.items=sItems;
            const restoredTotal=sItems.reduce((sum,it)=>sum+(Number(it.price)||0)*(Number(it.qty)||0),0);
            sObj.total=Number(restoredTotal.toFixed(2));
            if(retObj.finance==='receivables'&&Array.isArray(sObj.financial)&&sObj.financial.length){
              sObj.receivableReduction=Math.max(0,(Number(sObj.receivableReduction)||0)-(Number(retObj.total)||0));
              const lastPart=sObj.financial[sObj.financial.length-1];
              if(lastPart){
                lastPart.value=Number(((Number(lastPart.value)||0)+(Number(retObj.total)||0)).toFixed(2));
                if(String(lastPart.status||'').toLowerCase().includes('cancelada'))lastPart.status='A receber';
              }
              sObj.parts=sObj.financial;
              syncReceivablesForSale(sObj);
            }
            salesModified=true;
          }
          // 3. Estorna dedução no caixa e em Contas a Pagar
          if(retObj.finance==='deduction'){
            const amt=Number(retObj.total)||0;
            const bal=Number(localStorage.getItem('localCashBalance')||0)+amt;
            localStorage.setItem('localCashBalance',String(Number(bal.toFixed(2))));
            try{
              const txs=JSON.parse(localStorage.getItem('localCashTransactions')||'[]').filter(t=>String(t.id)!==String(retObj.code));
              localStorage.setItem('localCashTransactions',JSON.stringify(txs));
            }catch(e){}
            try{
              const payId='DEV-PAG-'+retObj.code;
              const pays=JSON.parse(localStorage.getItem('piremaxx_contas_pagar')||'[]').filter(p=>String(p.id||p.code||'')!==payId);
              localStorage.setItem('piremaxx_contas_pagar',JSON.stringify(pays));
              const delPay=new Set(JSON.parse(localStorage.getItem('deletedPayableCodes')||'[]').map(String));
              delPay.add(payId);
              localStorage.setItem('deletedPayableCodes',JSON.stringify(Array.from(delPay)));
            }catch(e){}
          }
          // 4. Remove ajuste de recebível
          try{
            const adj=JSON.parse(localStorage.getItem('returnReceivableAdjustments')||'[]').filter(a=>String(a.id)!==String(retObj.code));
            localStorage.setItem('returnReceivableAdjustments',JSON.stringify(adj));
          }catch(e){}
        });
        if(salesModified)localStorage.setItem('localSales',JSON.stringify(allSavedSales));
        const savedRet=allRet.filter(x=>!codes.has(String(x.code)));
        localStorage.setItem('localReturns',JSON.stringify(savedRet));
        // Persiste exclusão inclusive para devoluções importadas
        const nextDelRet=new Set(JSON.parse(localStorage.getItem('deletedReturnCodes')||'[]').map(String));
        codes.forEach(c=>nextDelRet.add(c));
        localStorage.setItem('deletedReturnCodes',JSON.stringify(Array.from(nextDelRet)));
        showReturns();
      });
    };
    if(window.installSalesCheckboxes)window.installSalesCheckboxes();
    const create=toolbar?.querySelector('.new-btn');if(create)create.onclick=function(){showReturn()};
    document.getElementById('appMessage')?.remove();
    window.showReturnsTab=showReturns;
  }
  document.addEventListener('click',function(e){const tab=e.target.closest('#returnsTab');if(!tab)return;e.preventDefault();e.stopPropagation();showReturns()});
  document.addEventListener('click',function(e){const row=e.target.closest('#saleRows tr[data-return-row]');if(!row||e.target.closest('input'))return;const code=row.children[1]?.textContent.trim(),item=(window.currentReturns||[]).find(x=>String(x.code||'')===String(code));if(item)showReturnDetail(item)});
  document.addEventListener('DOMContentLoaded',function(){const body=document.getElementById('saleRows');if(body&&!body.dataset.returnsGuard){body.dataset.returnsGuard='1';new MutationObserver(function(){if(document.querySelector('.sales-table')?.dataset.returnsView!=='1')return;if(body.querySelector('tr:not([data-return-row]):not(#returnsEmptyRow)'))setTimeout(showReturns,0)}).observe(body,{childList:true})}if(location.hash==='#devolVendas'&&localStorage.getItem('activeSalesTab')==='returns'){setTimeout(showReturns,20);setTimeout(function(){if(window.showReturnsTab)window.showReturnsTab()},1500)}});
})();

/* Pesquisa em todas as páginas + Seletor de Mês funcional. */
(function(){
  const MONTHS_PT=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  let activeMonth=''; // '' = todos os meses, ou 'YYYY-MM'
  let cursorDate=new Date();
  cursorDate.setDate(1);
  function fmtMonthKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
  function fmtMonthLabel(d){return MONTHS_PT[d.getMonth()]+' '+d.getFullYear()}
  function applySalesSearch(){
    const input=document.querySelector('.sales-search-input');
    const query=String(input?.value||'').trim();
    const tbl=document.querySelector('.sales-table');
    if(tbl?.dataset.returnsView==='1'||tbl?.dataset.deletedView==='1')return;
    if(typeof window.setSalesFilters==='function'){
      window.setSalesFilters({query,month:activeMonth});
    }
  }
  function installSalesSearch(){
    const toolbar=document.querySelector('.sales-content:not(.returns-view):not(.deleted-view) .toolbar'),period=toolbar?.querySelector('#salesPeriodControls')||toolbar?.querySelector(':scope > span:last-child');
    if(!toolbar||!period||period.dataset.searchReady)return;
    period.dataset.searchReady='1';period.classList.add('sales-period');
    period.innerHTML='';
    const btnAll=document.createElement('button');btnAll.type='button';btnAll.className='sales-period-btn';btnAll.textContent='Todos';
    const btnCur=document.createElement('button');btnCur.type='button';btnCur.className='sales-period-btn';btnCur.textContent='Mês Atual';
    const btnPrev=document.createElement('button');btnPrev.type='button';btnPrev.className='sales-period-nav';btnPrev.textContent='‹';btnPrev.title='Mês anterior';
    const lbl=document.createElement('span');lbl.className='sales-period-label';lbl.style.cssText='min-width:110px;text-align:center;display:inline-block;font-weight:600';
    const btnNext=document.createElement('button');btnNext.type='button';btnNext.className='sales-period-nav';btnNext.textContent='›';btnNext.title='Próximo mês';
    const button=document.createElement('button');button.type='button';button.className='sales-search-btn';button.title='Pesquisar venda';button.setAttribute('aria-label','Pesquisar venda');button.textContent='🔍';
    const input=document.createElement('input');input.type='search';input.className='sales-search-input hidden';input.placeholder='Pesquisar protocolo ou cliente';input.setAttribute('aria-label','Pesquisar protocolo ou cliente');
    [btnAll,btnCur,btnPrev,btnNext].forEach(function(b){b.style.cssText='height:26px;padding:0 7px;border:1px solid #c5d1d8;background:#fff;color:#405d6d;border-radius:3px;cursor:pointer;font-size:12px;margin:0 2px'});
    function refreshPeriodUI(){
      lbl.textContent=activeMonth?fmtMonthLabel(cursorDate):'Todos os meses';
      btnAll.style.background=activeMonth?'#fff':'#132e68';
      btnAll.style.color=activeMonth?'#405d6d':'#fff';
      const nowKey=fmtMonthKey(new Date());
      btnCur.style.background=activeMonth===nowKey?'#132e68':'#fff';
      btnCur.style.color=activeMonth===nowKey?'#fff':'#405d6d';
    }
    btnAll.onclick=function(){activeMonth='';refreshPeriodUI();applySalesSearch()};
    btnCur.onclick=function(){cursorDate=new Date();cursorDate.setDate(1);activeMonth=fmtMonthKey(cursorDate);refreshPeriodUI();applySalesSearch()};
    btnPrev.onclick=function(){if(!activeMonth){cursorDate=new Date();cursorDate.setDate(1)}else{cursorDate.setMonth(cursorDate.getMonth()-1)}activeMonth=fmtMonthKey(cursorDate);refreshPeriodUI();applySalesSearch()};
    btnNext.onclick=function(){if(!activeMonth){cursorDate=new Date();cursorDate.setDate(1)}else{cursorDate.setMonth(cursorDate.getMonth()+1)}activeMonth=fmtMonthKey(cursorDate);refreshPeriodUI();applySalesSearch()};
    period.append(btnAll,btnCur,btnPrev,lbl,btnNext,button,input);
    refreshPeriodUI();
    button.onclick=function(){const opening=input.classList.contains('hidden');input.classList.toggle('hidden',!opening);if(opening){input.focus();input.select()}else{input.value='';applySalesSearch()}};
    input.oninput=applySalesSearch;
    input.onkeydown=function(e){if(e.key==='Escape'){input.value='';input.classList.add('hidden');applySalesSearch()}};
    const originalFilter=window.filterSalesRows;
    if(typeof originalFilter==='function'&&!originalFilter.__searchWrapped){const wrapped=function(mode){originalFilter(mode);applySalesSearch()};wrapped.__searchWrapped=true;window.filterSalesRows=wrapped}
    applySalesSearch();
  }
  window.installSalesSearch=installSalesSearch;
  document.addEventListener('DOMContentLoaded',function(){installSalesSearch();setTimeout(installSalesSearch,500);setTimeout(installSalesSearch,1500)});
})();

/* Cabeçalho da ficha: mantém o número do protocolo no topo sem sobrescrever alterações do usuário. */
(function(){
  function syncSaleHeader(){
    const root=document.getElementById('newSale'),title=root?.querySelector('.sale-header strong');
    if(!root||!title)return;
    const type=root.querySelector('.form-grid select')?.value||'Venda';
    const proto=editingCode||generateNextProtocolCode();
    if(type==='Orçamento')title.textContent=(isNewRecord?'Novo orçamento - Protocolo #':'Orçamento número ')+proto;
    else if(type==='Devolução')title.textContent='Devolução da Venda número '+proto;
    else if(type==='Pneus usados')title.textContent=(isNewRecord?'Nova Venda (Pneus Usados) - Protocolo #':'Venda (Pneus Usados) número ')+proto;
    else title.textContent=(isNewRecord?'Nova Venda - Protocolo #':'Venda número ')+proto;
    const protoInput=document.getElementById('saleProtocolInput');
    if(protoInput)protoInput.value=proto;
  }
  document.addEventListener('DOMContentLoaded',function(){
    syncSaleHeader();
    document.addEventListener('click',function(e){if(e.target.closest('#saleRows tr,.new-btn,[title="Editar"]'))setTimeout(syncSaleHeader,0)});
    document.addEventListener('change',function(e){if(e.target.closest('#newSale .form-grid'))syncSaleHeader()});
  });
})();
/* Mantém o enquadramento de Vendas idêntico ao topo da Home desde o primeiro frame. */
(function(){if(window.innerWidth<=768)return;const s=document.querySelector('.sidebar'),m=document.querySelector('main'),t=document.querySelector('.topbar');if(!s||!m||!t)return;s.style.cssText+=';top:0!important;width:143px!important;min-width:143px!important;height:100vh!important;min-height:100vh!important';m.style.cssText+=';margin-left:143px!important;width:calc(100% - 143px)!important;padding-top:0!important';t.style.cssText+=';position:relative!important;left:auto!important;top:auto!important;width:100%!important;height:49px!important;min-height:49px!important;padding:0 10px!important';})();
(function(){function contactCatalog(){let local=[];try{local=JSON.parse(localStorage.getItem('piremaxx_contatos')||'[]')}catch(e){}const imported=(window.importedContacts||[]).map(function(c){return{id:String(c.code||''),nome:String(c.name||c.fantasy||'').trim(),tipos:['cliente']}});const records=[...local,...imported.filter(function(c){return !local.some(function(x){return String(x.id||'')===String(c.id)||String(x.nome||'').trim().toLowerCase()===c.nome.toLowerCase()})})];return records.filter(function(c){return (!Array.isArray(c.tipos)||c.tipos.includes('cliente'))&&String(c.nome||'').trim()}).sort(function(a,b){return String(a.nome).localeCompare(String(b.nome),'pt-BR')})}function setupClientPicker(){const input=document.getElementById('client');if(!input||input.dataset.clientPicker)return;input.dataset.clientPicker='1';const wrap=document.createElement('div');wrap.className='client-picker';input.parentNode.insertBefore(wrap,input);wrap.appendChild(input);const list=document.createElement('div');list.className='client-picker-list hidden';wrap.appendChild(list);function render(query){const q=String(query||'').trim().toLowerCase(),items=contactCatalog().filter(function(c){return !q||String(c.nome).toLowerCase().includes(q)||String(c.id||'').toLowerCase().includes(q)}).slice(0,80);list.innerHTML='';items.forEach(function(c){const button=document.createElement('button');button.type='button';button.className='client-picker-option';button.dataset.name=c.nome;button.textContent=c.nome+(c.id?' · cód. '+c.id:'');list.appendChild(button)});list.classList.toggle('hidden',!items.length)}input.addEventListener('focus',function(){render(input.value)});input.addEventListener('input',function(){render(input.value)});list.addEventListener('click',function(e){const button=e.target.closest('.client-picker-option');if(!button)return;input.value=button.dataset.name;list.classList.add('hidden');input.dispatchEvent(new Event('change',{bubbles:true}))});document.addEventListener('click',function(e){if(!wrap.contains(e.target))list.classList.add('hidden')});const style=document.createElement('style');style.textContent='.client-picker{position:relative;width:100%}.client-picker-list{position:absolute;left:0;right:0;top:100%;z-index:80;max-height:260px;overflow:auto;background:#fff;border:1px solid #9aa8af;box-shadow:0 3px 8px rgba(0,0,0,.25)}.client-picker-list.hidden{display:none}.client-picker-option{display:block;width:100%;padding:8px 10px;border:0;border-bottom:1px solid #e1e5e7;background:#fff;color:#405d6d;text-align:left;cursor:pointer}.client-picker-option:hover{background:#e8f3f5}';document.head.appendChild(style)}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setupClientPicker);else setupClientPicker()})();
document.addEventListener('DOMContentLoaded',function(){const input=document.getElementById('client'),wrap=input?.closest('.client-picker');if(!input||!wrap)return;input.setAttribute('autocomplete','off');input.setAttribute('autocapitalize','off');input.setAttribute('spellcheck','false');wrap.classList.add('has-client-symbol');const style=document.createElement('style');style.textContent='.client-picker.has-client-symbol:before{content:"♙";position:absolute;z-index:2;left:9px;top:50%;transform:translateY(-50%);color:#52717e;font-size:16px;pointer-events:none}.client-picker.has-client-symbol input{padding-left:30px!important}';document.head.appendChild(style)});
document.addEventListener('DOMContentLoaded',function(){const input=document.getElementById('client'),wrap=input?.closest('.client-picker');if(!input||!wrap||wrap.querySelector('.client-picker-toggle'))return;const list=wrap.querySelector('.client-picker-list'),toggle=document.createElement('button');toggle.type='button';toggle.className='client-picker-toggle';toggle.setAttribute('aria-label','Mostrar clientes');toggle.textContent='▾';wrap.appendChild(toggle);toggle.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();const wasOpen=!list.classList.contains('hidden');input.focus();if(wasOpen)list.classList.add('hidden')});const style=document.createElement('style');style.textContent='.client-picker.has-client-symbol:before{content:none!important}.client-picker.has-client-symbol input{padding-left:10px!important;padding-right:30px!important}.client-picker-toggle{position:absolute;right:4px;top:50%;z-index:3;transform:translateY(-50%);width:25px;height:25px;border:0;background:transparent;color:#52717e;font-size:17px;line-height:25px;cursor:pointer}.client-picker-toggle:hover{background:#e8f3f5;border-radius:3px}';document.head.appendChild(style)});
(function(){function apply(){const input=document.getElementById('client'),wrap=input?.closest('.client-picker');if(!input||!wrap)return;input.setAttribute('autocomplete','off');input.setAttribute('autocapitalize','off');input.setAttribute('spellcheck','false');wrap.classList.add('has-client-symbol');if(!wrap.querySelector('.client-picker-toggle')){const list=wrap.querySelector('.client-picker-list'),toggle=document.createElement('button');if(!list)return;toggle.type='button';toggle.className='client-picker-toggle';toggle.setAttribute('aria-label','Mostrar clientes');toggle.textContent='▾';wrap.appendChild(toggle);toggle.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();const wasOpen=!list.classList.contains('hidden');input.focus();if(wasOpen)list.classList.add('hidden')})}if(!document.getElementById('client-picker-toggle-style')){const style=document.createElement('style');style.id='client-picker-toggle-style';style.textContent='.client-picker.has-client-symbol:before{content:none!important}.client-picker.has-client-symbol input{padding-left:10px!important;padding-right:30px!important}.client-picker-toggle{position:absolute;right:4px;top:50%;z-index:3;transform:translateY(-50%);width:25px;height:25px;border:0;background:transparent;color:#52717e;font-size:17px;line-height:25px;cursor:pointer}.client-picker-toggle:hover{background:#e8f3f5;border-radius:3px}';document.head.appendChild(style)}}apply();new MutationObserver(apply).observe(document.body,{childList:true,subtree:true})})();

// Carregamento dinâmico dos vendedores cadastrados para o campo Vendedor da Nova Venda
(function(){
  function populateVendors(preferredValue){
    const select=document.getElementById('vendorSelect')||document.querySelectorAll('#newSale .form-grid select')[1];
    if(!select)return;

    const sess=getSalesSession();
    const isMaster=isSalesMasterUser(sess);
    if(!isMaster&&sess&&sess.nome){
      const ownName=String(sess.nome).trim();
      const escOwn=ownName.replace(/"/g,'&quot;');
      select.innerHTML='<option value="'+escOwn+'">'+ownName+'</option>';
      select.value=ownName;
      select.disabled=true;
      select.style.background='#eef3f5';
      select.style.color='#3d5a6c';
      select.title='Cada vendedor registra vendas exclusivamente em seu próprio nome.';
      return;
    }
    select.disabled=false;
    select.style.background='';
    select.style.color='';
    select.title='';

    const currentSelection=preferredValue||(isNewRecord&&sess&&sess.nome?String(sess.nome).trim():'')||select.value||'';
    const deleted=new Set((JSON.parse(localStorage.getItem('deletedContactCodes')||'[]')).map(String));

    let contacts=[];
    try{contacts=JSON.parse(localStorage.getItem('piremaxx_contatos')||'[]')}catch(e){contacts=[]}

    const vendorNames=new Set();

    contacts.forEach(function(c){
      const isVendor=Array.isArray(c.tipos)&&c.tipos.includes('vendedor');
      const name=String(c.nome||c.name||'').trim();
      const id=String(c.id||'').trim();
      if(isVendor&&name&&!deleted.has(id)&&!deleted.has(name)){
        vendorNames.add(name);
      }
    });

    const defaultVendors=[
      'Diego Miranda',
      'Katia Maria',
      'Viviane Martins',
      'CLAUDEMIR NOGUEIRA',
      'ODIMAN COSTA'
    ];

    defaultVendors.forEach(function(name){
      if(!deleted.has(name)&&!deleted.has(name.toLowerCase())){
        vendorNames.add(name);
      }
    });

    try{
      const regUsers=JSON.parse(localStorage.getItem('piremaxx_usuarios')||'[]');
      if(Array.isArray(regUsers)){
        regUsers.forEach(function(u){
          const nm=String((u&&u.nome)||'').trim();
          if(nm&&u.ativo!==false&&!deleted.has(nm)&&!deleted.has(nm.toLowerCase()))vendorNames.add(nm);
        });
      }
    }catch(e){}

    (window.importedSales||[]).forEach(function(s){
      const v=String(s.vendor||'').trim();
      if(v&&!deleted.has(v)){
        vendorNames.add(v);
      }
    });

    if(currentSelection){
      vendorNames.add(currentSelection);
    }

    const sorted=Array.from(vendorNames).sort(function(a,b){return a.localeCompare(b,'pt-BR')});

    select.innerHTML=sorted.map(function(name){
      const esc=name.replace(/"/g,'&quot;');
      return '<option value="'+esc+'">'+name+'</option>';
    }).join('');

    if(currentSelection&&sorted.includes(currentSelection)){
      select.value=currentSelection;
    }else if(sorted.length){
      select.value=sorted.includes('Diego Miranda')?'Diego Miranda':sorted[0];
    }
  }

  window.populateVendors=populateVendors;

  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',function(){populateVendors()});
  }else{
    populateVendors();
  }

  window.addEventListener('focus',function(){
    const newSale=document.getElementById('newSale');
    if(newSale&&!newSale.classList.contains('hidden')){
      populateVendors();
    }
  });
})();

  /* Rótulos de tipo de célula para Carrinho e Financeiro no modo Mobile / PWA */
(function(){
  if(!document.getElementById('sale-pwa-cell-labels-style')){
    const st=document.createElement('style');
    st.id='sale-pwa-cell-labels-style';
    st.textContent=`
      html body #newSale .finance-title {
        background: #132e68 !important;
        color: #fff !important;
        padding: 6px 12px !important;
        margin: 28px 0 12px !important;
        font-size: 13px !important;
        font-weight: bold !important;
      }
      html body #newSale .pmx-cell-lbl {
        display: none !important;
      }
      @media (max-width: 768px) {
        html body #newSale .cart-head {
          display: block !important;
          background: #d9d9d9 !important;
          color: #587383 !important;
          font-size: 10.5px !important;
          font-weight: 600 !important;
          padding: 7px 10px !important;
        }
        html body #newSale .cart-head span:nth-child(n+2) {
          display: none !important;
        }
        html body #newSale .finance-head {
          display: none !important;
        }
        html body #newSale .pmx-cell-lbl {
          display: block !important;
          font-size: 10.5px !important;
          font-weight: 600 !important;
          color: #587383 !important;
          line-height: 1.15 !important;
          margin: 2px 0 -3px 0 !important;
          pointer-events: none !important;
        }
        html body #newSale .cart-row {
          display: grid !important;
          grid-template-columns: 1fr 1fr !important;
          gap: 6px 8px !important;
          padding: 10px !important;
          background: #eee !important;
          border-bottom: 1px solid #d8dfe5 !important;
          margin: 0 0 2px 0 !important;
        }
        html body #newSale .cart-row .product-wrap { grid-column: 1 / -1 !important; grid-row: 1 !important; }
        html body #newSale .cart-row .pmx-slbl-2 { grid-column: 1 !important; grid-row: 2 !important; }
        html body #newSale .cart-row .pmx-slbl-3 { grid-column: 2 !important; grid-row: 2 !important; }
        html body #newSale .cart-row input[type="number"]:nth-of-type(1) { grid-column: 1 !important; grid-row: 3 !important; }
        html body #newSale .cart-row input[type="number"]:nth-of-type(2) { grid-column: 2 !important; grid-row: 3 !important; }
        html body #newSale .cart-row .pmx-slbl-4 { grid-column: 1 !important; grid-row: 4 !important; }
        html body #newSale .cart-row .pmx-slbl-5 { grid-column: 2 !important; grid-row: 4 !important; }
        html body #newSale .cart-row > span:nth-of-type(1) { grid-column: 1 !important; grid-row: 5 !important; display: flex !important; align-items: center !important; height: 27px !important; }
        html body #newSale .cart-row > span:nth-of-type(2) { grid-column: 2 !important; grid-row: 5 !important; display: flex !important; align-items: center !important; justify-content: space-between !important; height: 27px !important; }
        html body #newSale .total-line #qtyTotal::before { content: "Qtd: "; font-size: 10px; color: #587383; font-weight: normal; }

        html body #newSale #installments .installment {
          display: grid !important;
          grid-template-columns: 1fr 1fr 34px 34px !important;
          gap: 6px 8px !important;
          padding: 10px !important;
          background: #eee !important;
          border-bottom: 1px solid #d8dfe5 !important;
          margin: 0 0 2px 0 !important;
        }
        html body #newSale #installments .installment .pmx-silbl-1 { grid-column: 1 !important; grid-row: 1 !important; margin-top: 0 !important; }
        html body #newSale #installments .installment .pmx-silbl-2 { grid-column: 2 / -1 !important; grid-row: 1 !important; margin-top: 0 !important; }
        html body #newSale #installments .installment > span { grid-column: 1 !important; grid-row: 2 !important; display: flex !important; align-items: center !important; height: 28px !important; font-weight: 600 !important; }
        html body #newSale #installments .installment input[type="number"] { grid-column: 2 / -1 !important; grid-row: 2 !important; }
        html body #newSale #installments .installment .pmx-silbl-3 { grid-column: 1 !important; grid-row: 3 !important; }
        html body #newSale #installments .installment .pmx-silbl-4 { grid-column: 2 / -1 !important; grid-row: 3 !important; }
        html body #newSale #installments .installment input[type="date"] { grid-column: 1 !important; grid-row: 4 !important; }
        html body #newSale #installments .installment select { grid-column: 2 / -1 !important; grid-row: 4 !important; }
        html body #newSale #installments .installment .pmx-silbl-5 { grid-column: 1 / -1 !important; grid-row: 5 !important; }
        html body #newSale #installments .installment .sale-status { grid-column: 1 / 3 !important; grid-row: 6 !important; }
        html body #newSale #installments .installment .sale-finance-more { grid-column: 3 !important; grid-row: 6 !important; }
        html body #newSale #installments .installment .sale-finance-remove { grid-column: 4 !important; grid-row: 6 !important; }
        html body #newSale .actions .exchange { margin-right: 0 !important; }
      }
    `;
    document.head.appendChild(st);
  }
  const CART_LBLS=[
    ['pmx-slbl-2','Preço'],
    ['pmx-slbl-3','Quantidade'],
    ['pmx-slbl-4','Desconto'],
    ['pmx-slbl-5','Total']
  ];
  const INST_LBLS=[
    ['pmx-silbl-1','Parcelas'],
    ['pmx-silbl-2','Valor'],
    ['pmx-silbl-3','Data de pagamento'],
    ['pmx-silbl-4','Conta de origem'],
    ['pmx-silbl-5','Status']
  ];
  function ensureSaleCellLabels(){
    const root=document.getElementById('newSale');
    if(!root)return;
    root.querySelectorAll('.cart-row').forEach(function(row){
      if(row.querySelector('.pmx-cell-lbl'))return;
      CART_LBLS.forEach(function(pair){
        const el=document.createElement('small');
        el.className='pmx-cell-lbl '+pair[0];
        el.textContent=pair[1];
        row.appendChild(el);
      });
    });
    root.querySelectorAll('#installments .installment').forEach(function(row){
      if(row.querySelector('.pmx-cell-lbl'))return;
      INST_LBLS.forEach(function(pair){
        const el=document.createElement('small');
        el.className='pmx-cell-lbl '+pair[0];
        el.textContent=pair[1];
        row.appendChild(el);
      });
    });
  }
  function attachNewSaleObserver(){
    const root=document.getElementById('newSale');
    if(!root||root.dataset.cellLabelsBound)return;
    root.dataset.cellLabelsBound='1';
    ensureSaleCellLabels();
    new MutationObserver(ensureSaleCellLabels).observe(root,{childList:true,subtree:true});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',attachNewSaleObserver);
  else attachNewSaleObserver();
})();
/* Garante que cada célula do formulário de Nova Venda tenha identidade no PWA. */
(function ensurePwaSaleCellLabels(){
  const labels={
    cart:[['pmx-slbl-2','Preço'],['pmx-slbl-3','Quantidade'],['pmx-slbl-4','Desconto'],['pmx-slbl-5','Total']],
    finance:[['pmx-silbl-1','Parcelas'],['pmx-silbl-2','Valor'],['pmx-silbl-3','Data de pagamento'],['pmx-silbl-4','Conta de origem'],['pmx-silbl-5','Status']]
  };
  function addLabels(selector,items){
    document.querySelectorAll(selector).forEach(function(row){
      items.forEach(function(pair){
        if(row.querySelector('.'+pair[0]))return;
        const label=document.createElement('small');
        label.className='pmx-cell-lbl '+pair[0];
        label.textContent=pair[1];
        row.appendChild(label);
      });
    });
  }
  function sync(){
    addLabels('#newSale .cart-row',labels.cart);
    addLabels('#newSale #installments .installment',labels.finance);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync);
  else sync();
  const root=document.getElementById('newSale');
  if(root&&!root.dataset.pwaLabelsBound){
    root.dataset.pwaLabelsBound='1';
    new MutationObserver(sync).observe(root,{childList:true,subtree:true});
  }
})();

/* =========================================================================
   ABA DE HISTÓRICO DE EXCLUÍDOS (ANTIFRAUDE)
   - Toda venda excluída por qualquer vendedor fica registrada aqui.
   - Vendedor enxerga apenas suas próprias vendas excluídas (somente leitura).
   - Apenas usuários com controle total (Master) podem restaurar ou excluir definitivamente do histórico.
   ========================================================================= */
(function(){
  function fmtDateTimePt(iso){
    if(!iso)return '-';
    try{
      const d=new Date(iso);
      if(isNaN(d.getTime()))return String(iso);
      const p=n=>String(n).padStart(2,'0');
      return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear()+' '+p(d.getHours())+':'+p(d.getMinutes());
    }catch(e){return String(iso)}
  }

  function fmtSaleDatePt(raw){
    const s=String(raw||'').trim();
    if(/^\d{4}-\d{2}-\d{2}/.test(s)){
      const parts=s.slice(0,10).split('-');
      return parts[2]+'/'+parts[1]+'/'+parts[0];
    }
    return s||'-';
  }

  function getHistoryIdOf(item){
    if(!item||typeof item!=='object')return '';
    if(item.historyId)return String(item.historyId).trim();
    const code=String(item.code||'').trim();
    const created=String(item.createdAt||'').trim();
    return created?(code+'::'+created):code;
  }

  // Seleção do histórico: lê os checkboxes marcados das linhas de
  // excluídos e resolve o id pelo checkbox ou pela linha. (Antes lia só
  // '.deleted-sale-select:checked' + dataset do checkbox; se algum script
  // trocasse o checkbox pelo genérico, a seleção sumia para o botão.)
  function getCheckedDeletedHistoryIds(bodyEl){
    if(!bodyEl)return [];
    return [...bodyEl.querySelectorAll('tr[data-deleted-sale-row] input[type="checkbox"]:checked')]
      .map(function(cb){return String(cb.dataset.historyId||(cb.closest('tr')&&cb.closest('tr').dataset.historyId)||'').trim()})
      .filter(Boolean);
  }

  function loadVisibleDeletedHistory(){
    const sess=getSalesSession();
    const isMaster=isSalesMasterUser(sess);
    let list=[];
    try{list=JSON.parse(localStorage.getItem('piremaxx_vendas_excluidas')||'[]')}catch(e){list=[]}
    if(!Array.isArray(list))list=[];
    return list
      .filter(function(item){
        if(!item||typeof item!=='object')return false;
        return isMaster||saleBelongsToCurrentUser(item,sess);
      })
      .sort(function(a,b){
        return String(b.deletedAt||'').localeCompare(String(a.deletedAt||''));
      });
  }

  function showDeletedSaleDetailModal(item){
    document.getElementById('deletedSaleDetailModal')?.remove();
    const itemsList=typeof normalizedSaleItems==='function'
      ?normalizedSaleItems(item,Number(item.total)||0)
      :(Array.isArray(item.items)?item.items:[]);
    const finList=Array.isArray(item.financial)&&item.financial.length
      ?item.financial
      :(Array.isArray(item.parts)?item.parts:[]);

    const modal=document.createElement('div');
    modal.id='deletedSaleDetailModal';
    modal.style.cssText='position:fixed;inset:0;z-index:10060;background:rgba(15,29,58,.58);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Arial,Helvetica,sans-serif';
    modal.innerHTML=
      '<div style="width:min(760px,96vw);max-height:90vh;background:#fff;border-radius:12px;box-shadow:0 20px 48px rgba(0,0,0,.35);display:flex;flex-direction:column;overflow:hidden">'
        +'<div style="background:#7f1d1d;color:#fff;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;gap:12px">'
          +'<strong>🔒 Auditoria de Registro Excluído — Protocolo #'+escapeReturnHtml(item.code||'-')+'</strong>'
          +'<button type="button" data-close style="background:transparent;border:0;color:#fff;font-size:20px;cursor:pointer;line-height:1">×</button>'
        +'</div>'
        +'<div style="padding:18px;overflow-y:auto;color:#243746;font-size:13px;line-height:1.5">'
          +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px;margin-bottom:14px">'
            +'<div><b>Cliente:</b> '+escapeReturnHtml(item.client||'-')+'<br><b>Vendedor:</b> '+escapeReturnHtml(item.vendor||'-')+'<br><b>Tipo:</b> '+escapeReturnHtml(item.type||'Venda')+'</div>'
            +'<div><b>Data da venda:</b> '+escapeReturnHtml(fmtSaleDatePt(item.date))+'<br><b>Excluído por:</b> <span style="color:#991b1b;font-weight:bold">'+escapeReturnHtml(item.deletedBy||item.deletedByLogin||'Usuário')+'</span><br><b>Excluído em:</b> '+escapeReturnHtml(fmtDateTimePt(item.deletedAt))+'</div>'
            +'<div style="text-align:right"><b>Valor Total Original</b><div style="font-size:20px;font-weight:bold;color:#991b1b;margin-top:4px">'+money(item.total||0)+'</div></div>'
          +'</div>'
          +'<h4 style="margin:12px 0 6px;color:#132e68;border-bottom:1px solid #d5e0e5;padding-bottom:4px">Itens do registro</h4>'
          +'<table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px">'
            +'<thead><tr style="background:#f1f5f8;color:#334e5b"><th style="text-align:left;padding:7px">Produto / Serviço</th><th style="text-align:right;padding:7px">Qtd.</th><th style="text-align:right;padding:7px">Unitário</th><th style="text-align:right;padding:7px">Total</th></tr></thead>'
            +'<tbody>'
              +(itemsList.length
                ?itemsList.map(function(it){
                  const q=Number(it.qty)||0,pr=Number(it.price)||0,tot=Number(it.total)||(q*pr);
                  return '<tr><td style="padding:7px;border-bottom:1px solid #e6ecef">'+escapeReturnHtml(it.name||'Item')+'</td><td style="padding:7px;border-bottom:1px solid #e6ecef;text-align:right">'+escapeReturnHtml(q)+'</td><td style="padding:7px;border-bottom:1px solid #e6ecef;text-align:right">'+money(pr)+'</td><td style="padding:7px;border-bottom:1px solid #e6ecef;text-align:right;font-weight:bold">'+money(tot)+'</td></tr>';
                }).join('')
                :'<tr><td colspan="4" style="padding:10px;text-align:center;color:#6c8693">Sem itens detalhados.</td></tr>')
            +'</tbody>'
          +'</table>'
          +(finList.length
            ?'<h4 style="margin:12px 0 6px;color:#132e68;border-bottom:1px solid #d5e0e5;padding-bottom:4px">Parcelas / Financeiro original</h4>'
              +'<table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:10px">'
                +'<thead><tr style="background:#f1f5f8;color:#334e5b"><th style="text-align:left;padding:6px">Parcela</th><th style="text-align:left;padding:6px">Vencimento</th><th style="text-align:left;padding:6px">Forma</th><th style="text-align:left;padding:6px">Status</th><th style="text-align:right;padding:6px">Valor</th></tr></thead>'
                +'<tbody>'+finList.map(function(f,idx){
                  return '<tr><td style="padding:6px;border-bottom:1px solid #e6ecef">'+(idx+1)+'/'+finList.length+'</td><td style="padding:6px;border-bottom:1px solid #e6ecef">'+escapeReturnHtml(fmtSaleDatePt(f.date))+'</td><td style="padding:6px;border-bottom:1px solid #e6ecef">'+escapeReturnHtml(f.method||'Dinheiro')+'</td><td style="padding:6px;border-bottom:1px solid #e6ecef">'+escapeReturnHtml(f.status||'A receber')+'</td><td style="padding:6px;border-bottom:1px solid #e6ecef;text-align:right">'+money(f.value||0)+'</td></tr>';
                }).join('')+'</tbody>'
              +'</table>'
            :'')
          +(item.notes?'<p style="margin:8px 0 0"><b>Observações:</b> '+escapeReturnHtml(item.notes)+'</p>':'')
        +'</div>'
        +'<div style="padding:12px 18px;background:#f8fafb;border-top:1px solid #e1e7ea;display:flex;justify-content:flex-end;gap:8px">'
          +'<button type="button" data-close style="height:34px;padding:0 18px;border:0;border-radius:5px;background:#132e68;color:#fff;font-weight:bold;cursor:pointer">Fechar</button>'
        +'</div>'
      +'</div>';
    document.body.appendChild(modal);
    modal.addEventListener('click',function(e){
      if(e.target===modal||e.target.hasAttribute('data-close'))modal.remove();
    });
  }

  let delHistSearch='', delHistPage=1, delHistPageSize=100;

  function showDeletedSalesHistory(){
    const toolbar=document.querySelector('.toolbar'),table=document.querySelector('.sales-table'),head=table?.querySelector('thead tr'),body=document.getElementById('saleRows'),tabs=document.querySelectorAll('.tabs .tab'),tab=document.getElementById('deletedSalesTab');
    if(!body||!tab)return;
    if(typeof window.__captureSalesViewTemplate==='function')window.__captureSalesViewTemplate();

    document.getElementById('newSale')?.classList.add('hidden');
    document.getElementById('returnWizard')?.classList.add('hidden');
    const sc=document.querySelector('.sales-content');
    sc?.classList.remove('hidden');
    sc?.classList.remove('returns-view');
    sc?.classList.add('deleted-view');
    document.querySelector('.returns-pagination')?.remove();
    const mainPager=document.getElementById('sales-pagination');
    if(mainPager)mainPager.style.display='none';

    if(table){
      table.dataset.returnsView='0';
      table.dataset.deletedView='1';
    }
    localStorage.setItem('activeSalesTab','deleted');
    tabs.forEach(function(x){x.classList.remove('active')});
    tab.classList.add('active');

    const isMaster=isSalesMasterUser();
    if(toolbar){
      toolbar.innerHTML=
        (isMaster
          ?'<button type="button" class="deleted-history-restore-btn" style="height:28px;padding:0 12px;border:0;border-radius:4px;background:#0e7a78;color:#fff;font-weight:bold;cursor:pointer;margin-right:6px" title="Restaurar venda(s) selecionada(s) para a lista ativa">↩ Restaurar venda</button>'
           +'<button type="button" class="deleted-history-purge-btn" style="height:28px;padding:0 12px;border:0;border-radius:4px;background:#c62828;color:#fff;font-weight:bold;cursor:pointer;margin-right:6px" title="Excluir definitivamente do histórico (somente Controle Total)">🗑️ Excluir do histórico</button>'
          :'<span style="display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:4px;background:#fff4e5;border:1px solid #f5c27a;color:#8a4b08;font-size:12px;font-weight:600;margin-right:8px">🔒 Histórico antifraude (somente usuários Master podem excluir do histórico)</span>')
        +'<button type="button" class="deleted-history-print-btn" title="Imprimir histórico de excluídos" aria-label="Imprimir histórico" style="height:28px;padding:0 9px;border:1px solid #c5d1d8;background:#fff;border-radius:4px;cursor:pointer;margin-right:6px"><img src="public/icons/icons8-print.gif" alt="Imprimir" class="local-action-icon"></button>'
        +'<input type="search" class="deleted-history-search-input" placeholder="Pesquisar protocolo, cliente ou vendedor..." value="'+escapeReturnHtml(delHistSearch)+'" style="height:28px;min-width:230px;padding:0 9px;border:1px solid #b9c6cd;border-radius:4px">';
    }

    if(head){
      head.innerHTML=
        (isMaster?'<th><input type="checkbox" class="deleted-select-all" title="Selecionar todos"></th>':'<th>🔒</th>')
        +'<th>Protocolo</th><th>Cliente</th><th>Vendedor</th><th>Tipo</th><th>Data Venda</th><th>Valor Total</th><th>Excluído por / Data-Hora</th>';
    }

    function renderTableRows(keepSelection){
      const prevChecked=keepSelection===false?new Set():new Set(getCheckedDeletedHistoryIds(body));
      const all=loadVisibleDeletedHistory();
      const q=normSalesRoleStr(delHistSearch);
      const filtered=all.filter(function(item){
        if(!q)return true;
        const hay=normSalesRoleStr([item.code,item.client,item.vendor,item.type,item.deletedBy,item.deletedByLogin,item.date].join(' '));
        return hay.includes(q);
      });
      window.currentDeletedSalesHistory=filtered;
      const totalPages=Math.max(1,Math.ceil(filtered.length/delHistPageSize));
      delHistPage=Math.max(1,Math.min(delHistPage,totalPages));
      const slice=filtered.slice((delHistPage-1)*delHistPageSize,delHistPage*delHistPageSize);

      if(!slice.length){
        body.innerHTML='<tr id="deletedSalesEmptyRow"><td colspan="8" class="sales-empty" style="text-align:center;padding:24px;color:#6c8693">Nenhum registro no histórico de vendas excluídas.</td></tr>';
      }else{
        body.innerHTML=slice.map(function(item){
          const hid=getHistoryIdOf(item);
          const who=escapeReturnHtml(item.deletedBy||item.deletedByLogin||'Usuário');
          const when=escapeReturnHtml(fmtDateTimePt(item.deletedAt));
          return '<tr data-deleted-sale-row="1" data-history-id="'+escapeReturnHtml(hid)+'" style="cursor:pointer">'
            +'<td>'+(isMaster?'<input type="checkbox" class="deleted-sale-select" data-history-id="'+escapeReturnHtml(hid)+'">':'🔒')+'</td>'
            +'<td style="font-weight:bold;color:#991b1b">#'+escapeReturnHtml(String(item.code||''))+'</td>'
            +'<td>'+escapeReturnHtml(String(item.client||''))+'</td>'
            +'<td>'+escapeReturnHtml(String(item.vendor||''))+'</td>'
            +'<td>'+escapeReturnHtml(String(item.type||'Venda'))+'</td>'
            +'<td>'+escapeReturnHtml(fmtSaleDatePt(item.date))+'</td>'
            +'<td style="font-weight:bold">'+money(item.total||0)+'</td>'
            +'<td><span style="color:#991b1b;font-weight:600">'+who+'</span><br><small style="color:#587383">'+when+'</small></td>'
          +'</tr>';
        }).join('');
      }

      document.querySelector('.deleted-history-pagination')?.remove();
      if(totalPages>1){
        const pg=document.createElement('div');
        pg.className='deleted-history-pagination sales-pagination';
        pg.innerHTML='<button type="button" data-del-page="prev" '+(delHistPage<=1?'disabled':'')+'>‹</button><span>Página '+delHistPage+' de '+totalPages+' · '+filtered.length+' excluído(s)</span><button type="button" data-del-page="next" '+(delHistPage>=totalPages?'disabled':'')+'>›</button>';
        table?.after(pg);
        pg.querySelectorAll('[data-del-page]').forEach(function(b){
          b.onclick=function(){
            delHistPage=Math.max(1,Math.min(totalPages,delHistPage+(b.dataset.delPage==='next'?1:-1)));
            renderTableRows();
          };
        });
      }

      const selAll=head?.querySelector('.deleted-select-all');
      const rowBoxes=[...body.querySelectorAll('.deleted-sale-select')];
      rowBoxes.forEach(function(cb){
        if(prevChecked.has(String(cb.dataset.historyId||'').trim())){
          cb.checked=true;
          cb.closest('tr')?.classList.add('sales-row-selected');
        }
      });
      const syncSelAll=function(){
        if(!selAll)return;
        const marked=rowBoxes.filter(function(cb){return cb.checked}).length;
        selAll.checked=rowBoxes.length>0&&marked===rowBoxes.length;
        selAll.indeterminate=marked>0&&marked<rowBoxes.length;
      };
      rowBoxes.forEach(function(cb){
        cb.onchange=function(){
          cb.closest('tr')?.classList.toggle('sales-row-selected',cb.checked);
          syncSelAll();
        };
      });
      if(selAll){
        syncSelAll();
        selAll.onchange=function(){
          rowBoxes.forEach(function(cb){
            cb.checked=selAll.checked;
            cb.closest('tr')?.classList.toggle('sales-row-selected',cb.checked);
          });
          selAll.indeterminate=false;
        };
      }
    }

    renderTableRows();

    const searchInp=toolbar?.querySelector('.deleted-history-search-input');
    if(searchInp){
      searchInp.oninput=function(){
        delHistSearch=searchInp.value;
        delHistPage=1;
        renderTableRows();
      };
    }

    const printBtn=toolbar?.querySelector('.deleted-history-print-btn');
    if(printBtn){
      printBtn.onclick=function(){
        const list=window.currentDeletedSalesHistory||[];
        if(!list.length){appMessage('Nenhum registro no histórico de excluídos para imprimir.');return}
        const rowsHtml=list.map(function(item){
          return '<tr><td>#'+escapeReturnHtml(item.code||'')+'</td><td>'+escapeReturnHtml(item.client||'')+'</td><td>'+escapeReturnHtml(item.vendor||'')+'</td><td>'+escapeReturnHtml(item.type||'Venda')+'</td><td>'+escapeReturnHtml(fmtSaleDatePt(item.date))+'</td><td>'+money(item.total||0)+'</td><td>'+escapeReturnHtml((item.deletedBy||'Usuário')+' em '+fmtDateTimePt(item.deletedAt))+'</td></tr>';
        }).join('');
        const w=window.open('','_blank','width=960,height=780');
        if(!w)return;
        w.document.write('<!doctype html><html><head><title>Histórico de Vendas Excluídas - Piremaxx</title><style>@page{size:A4 landscape;margin:10mm}body{font:12px Arial;color:#243746}h1{color:#7f1d1d;border-bottom:2px solid #7f1d1d;padding-bottom:8px;font-size:17px;text-transform:uppercase}table{width:100%;border-collapse:collapse}th{background:#7f1d1d;color:#fff;text-align:left}td,th{padding:7px;border-bottom:1px solid #ddd}</style></head><body><h1>Auditoria Antifraude — Histórico de Vendas Excluídas</h1><table><thead><tr><th>Protocolo</th><th>Cliente</th><th>Vendedor</th><th>Tipo</th><th>Data Venda</th><th>Total</th><th>Excluído por / Data-Hora</th></tr></thead><tbody>'+rowsHtml+'</tbody></table><script>window.onload=function(){window.print()}<\/script></body></html>');
        w.document.close();
      };
    }

    if(isMaster){
      const purgeBtn=toolbar?.querySelector('.deleted-history-purge-btn');
      if(purgeBtn){
        purgeBtn.onclick=function(){
          if(!isSalesMasterUser()){
            appMessage('Apenas usuários com controle total (Master) podem excluir registros do histórico.');
            return;
          }
          const checked=getCheckedDeletedHistoryIds(body);
          if(!checked.length){appMessage('Selecione ao menos um registro para excluir definitivamente do histórico.');return}
          const confirmFn=typeof window.piremaxxConfirm==='function'?window.piremaxxConfirm:function(m){return Promise.resolve(window.confirm(m))};
          confirmFn('Deseja excluir permanentemente '+checked.length+' registro(s) do Histórico de Excluídos?',{
            title:'Exclusão Definitiva do Histórico (Master)',
            subtitle:'Esta ação removerá definitivamente o(s) registro(s) da auditoria de excluídos (uma cópia de segurança será salva no servidor).',
            confirmText:'Excluir definitivamente',
            cancelText:'Cancelar'
          }).then(function(ok){
            if(!ok)return;
            const idSet=new Set(checked);
            // Envia também a identidade "codigo::createdAt" (ou só o código
            // em registro legado sem createdAt): o historyId local pode
            // divergir do gravado no servidor e o purge não encontrava o
            // registro, retornando sucesso sem remover nada.
            const sendIds=new Set(checked);
            const sendCodes=new Set();
            const sendEntries=[];
            (window.currentDeletedSalesHistory||[]).forEach(function(it){
              if(!idSet.has(getHistoryIdOf(it)))return;
              const c=String(it.code||'').trim();
              if(!c)return;
              sendIds.add(it.createdAt?(c+'::'+String(it.createdAt).trim()):c);
              sendCodes.add(c);
              // Registro completo: se ele só existe neste aparelho, o
              // servidor aposenta o protocolo e tira a venda ativa dele,
              // em vez de responder que não localizou o registro.
              sendEntries.push(it);
            });
            const removeLocal=function(nextHistory,resp){
              const setLocal=typeof window.piremaxxSetLocalStorageOnly==='function'?window.piremaxxSetLocalStorageOnly:function(k,v){localStorage.setItem(k,v)};
              setLocal('piremaxx_vendas_excluidas',JSON.stringify(nextHistory));
              if(resp&&Array.isArray(resp.deletedSaleCodes)){
                const delStr=JSON.stringify(resp.deletedSaleCodes);
                setLocal('deletedSaleCodes',delStr);
                setLocal('deletedSalesCodes',delStr);
              }
              renderTableRows(false);
              const removed=resp&&typeof resp.purgedCount==='number'?resp.purgedCount:checked.length;
              appMessage(removed+' registro(s) removido(s) definitivamente do histórico.');
            };
            if(location.protocol!=='file:'){
              fetch('/api/deleted-sales/purge',{
                method:'POST',
                headers:{'Content-Type':'application/json'},
                credentials:'same-origin',
                body:JSON.stringify({historyIds:Array.from(sendIds),codes:Array.from(sendCodes),entries:sendEntries})
              })
                .then(function(r){return r.json()})
                .then(function(resp){
                  if(!resp||resp.ok===false){
                    appMessage((resp&&resp.error)||'Não foi possível excluir do histórico.');
                    return;
                  }
                  if(!resp.purgedCount){
                    appMessage('Nenhum registro foi excluído: o servidor não localizou o(s) registro(s) selecionado(s) no histórico. Atualize a página e tente novamente.');
                    return;
                  }
                  removeLocal(Array.isArray(resp.history)?resp.history:[],resp);
                })
                .catch(function(){
                  appMessage('Falha de conexão com o servidor ao tentar excluir do histórico.');
                });
            }else{
              const cur=loadVisibleDeletedHistory().filter(it=>!idSet.has(getHistoryIdOf(it)));
              removeLocal(cur);
            }
          });
        };
      }

      const restoreBtn=toolbar?.querySelector('.deleted-history-restore-btn');
      if(restoreBtn){
        restoreBtn.onclick=function(){
          if(!isSalesMasterUser()){
            appMessage('Apenas usuários com controle total (Master) podem restaurar vendas excluídas.');
            return;
          }
          const checked=getCheckedDeletedHistoryIds(body);
          if(!checked.length){appMessage('Selecione ao menos uma venda excluída para restaurar.');return}
          const confirmFn=typeof window.piremaxxConfirm==='function'?window.piremaxxConfirm:function(m){return Promise.resolve(window.confirm(m))};
          confirmFn('Deseja restaurar '+checked.length+' venda(s) de volta para a lista ativa?',{
            title:'Restaurar Venda Excluída (Master)',
            subtitle:'A venda voltará para a listagem ativa, reativando a baixa de estoque e as parcelas no Financeiro.',
            confirmText:'Sim, restaurar',
            cancelText:'Cancelar'
          }).then(function(ok){
            if(!ok)return;
            if(location.protocol!=='file:'){
              const idSetR=new Set(checked);
              const sendIdsR=new Set(checked);
              const sendCodesR=new Set();
              const sendEntriesR=[];
              (window.currentDeletedSalesHistory||[]).forEach(function(it){
                if(!idSetR.has(getHistoryIdOf(it)))return;
                const c=String(it.code||'').trim();
                if(!c)return;
                sendIdsR.add(it.createdAt?(c+'::'+String(it.createdAt).trim()):c);
                sendCodesR.add(c);
                sendEntriesR.push(it);
              });
              fetch('/api/deleted-sales/restore',{
                method:'POST',
                headers:{'Content-Type':'application/json'},
                credentials:'same-origin',
                body:JSON.stringify({historyIds:Array.from(sendIdsR),codes:Array.from(sendCodesR),entries:sendEntriesR})
              })
                .then(function(r){return r.json()})
                .then(function(resp){
                  if(!resp||resp.ok===false){
                    appMessage((resp&&resp.error)||'Não foi possível restaurar a venda.');
                    return;
                  }
                  const restored=Array.isArray(resp.restoredSales)?resp.restoredSales:[];
                  const curSales=JSON.parse(localStorage.getItem('localSales')||'[]');
                  const delSet=new Set([
                    ...JSON.parse(localStorage.getItem('deletedSaleCodes')||'[]'),
                    ...JSON.parse(localStorage.getItem('deletedSalesCodes')||'[]')
                  ].map(String));
                  restored.forEach(function(s){
                    const c=String(s.code||'').trim();
                    delSet.delete(c);
                    const idx=curSales.findIndex(x=>String(x.code||'').trim()===c);
                    if(idx>=0)curSales[idx]=s;else curSales.unshift(s);
                    syncStockForSale(c,s.items||[],s.type||'Venda',null);
                    syncReceivablesForSale(s);
                  });
                  const setLocal=typeof window.piremaxxSetLocalStorageOnly==='function'?window.piremaxxSetLocalStorageOnly:function(k,v){localStorage.setItem(k,v)};
                  const delJson=JSON.stringify([...delSet]);
                  setLocal('deletedSaleCodes',delJson);
                  setLocal('deletedSalesCodes',delJson);
                  setLocal('localSales',JSON.stringify(curSales));
                  setLocal('piremaxx_vendas_excluidas',JSON.stringify(Array.isArray(resp.history)?resp.history:[]));
                  reloadSalesFromStorage();
                  showDeletedSalesHistory();
                  appMessage(restored.length+' venda(s) restaurada(s) com sucesso!');
                })
                .catch(function(){
                  appMessage('Falha de conexão com o servidor ao tentar restaurar.');
                });
            }
          });
        };
      }
    }
  }

  window.showDeletedSalesHistory=showDeletedSalesHistory;
  window.renderDeletedSalesHistory=function(){
    const tbl=document.querySelector('.sales-table');
    if(localStorage.getItem('activeSalesTab')==='deleted'||tbl?.dataset.deletedView==='1'){
      showDeletedSalesHistory();
    }
  };

  document.addEventListener('click',function(e){
    const tab=e.target.closest('#deletedSalesTab');
    if(tab){
      e.preventDefault();
      e.stopPropagation();
      history.replaceState(null,'','#excluidosVendas');
      showDeletedSalesHistory();
      return;
    }
    const otherTab=e.target.closest('#salesTab,#usedTiresTab,#quotesTab,#returnsTab');
    if(otherTab&&location.hash==='#excluidosVendas'){
      history.replaceState(null,'',location.pathname+location.search);
    }
    const row=e.target.closest('#saleRows tr[data-deleted-sale-row]');
    if(row&&!e.target.closest('input,button,a')){
      const hid=String(row.dataset.historyId||'').trim();
      const item=(window.currentDeletedSalesHistory||[]).find(it=>getHistoryIdOf(it)===hid);
      if(item)showDeletedSaleDetailModal(item);
    }
  },true);

  document.addEventListener('DOMContentLoaded',function(){
    if(location.hash==='#excluidosVendas'){
      setTimeout(showDeletedSalesHistory,30);
    }
  });
})();
