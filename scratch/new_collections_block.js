const fs = require('fs');
const vm = require('vm');

// Test the complete new collections code in Node VM
const block = `
(function(){
  function protocol(){
    var d=new Date(),date=d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');
    return 'COMP-'+date+'-'+String(Date.now()).slice(-4);
  }

  function getPurchaseClients(){
    function readJson(key){try{return JSON.parse(localStorage.getItem(key)||'[]')}catch(e){return[]}}
    var map=new Map();
    var raw=readJson('piremaxx_clientes_compras').concat(
      readJson('piremaxx_fornecedores'),
      readJson('piremaxx_contatos').filter(function(x){
        var t=Array.isArray(x.tipos)?x.tipos:[x.tipo||''];
        return t.includes('comprador')||t.includes('fornecedor')||t.includes('cliente');
      })
    );
    if(!raw.length&&window.importedContacts)raw=(window.importedContacts||[]).map(function(x){return {nome:x.name||x.nome||''}});
    raw.forEach(function(x){
      var n=String(x.nome||x.name||'').trim();
      if(n&&!map.has(n.toLowerCase()))map.set(n.toLowerCase(),Object.assign({},x,{nome:n}));
    });
    return Array.from(map.values());
  }
  window.getPurchaseClients=getPurchaseClients;

  var DEFAULT_MEASURES = [
    { subgrupo: 'Borracheiro', id: 'CX', descricao: 'CX', preco: 10.00 },
    { subgrupo: 'Borracheiro', id: 'CXB', descricao: 'CXB', preco: 15.00 },
    { subgrupo: 'Borracheiro', id: 'AI7', descricao: 'AI7', preco: 15.00 },
    { subgrupo: 'Borracheiro', id: '06122023', descricao: 'CX', preco: 10.00 },
    { subgrupo: 'R13', id: '175/70/R13/A6', descricao: '175/70/R13/A6', preco: 20.00 },
    { subgrupo: 'R14', id: '175/70/R14/A6', descricao: '175/70/R14/A6', preco: 20.00 },
    { subgrupo: 'R14', id: '185/60/R14/A6', descricao: '185/60/R14 /A6', preco: 20.00 },
    { subgrupo: 'R15', id: '185/60/R15/A6', descricao: '185/60/R15/A6', preco: 10.00 },
    { subgrupo: 'R14', id: '185/65/R14/A6', descricao: '185/65/R14/A6', preco: 20.00 },
    { subgrupo: 'R15', id: '185/65/R15/A6', descricao: '185/65/R15/A6', preco: 10.00 },
    { subgrupo: 'R14', id: '185/70/R14/A6', descricao: '185/70/R14/A6', preco: 20.00 },
    { subgrupo: 'R14', id: '185/R14/A6', descricao: '185/R14/A6', preco: 30.00 },
    { subgrupo: 'R15', id: '195/55/R15/A6', descricao: '195/55/R15/A6', preco: 10.00 },
    { subgrupo: 'R16', id: '195/55/R16/A6', descricao: '195/55/R16/A6', preco: 15.00 },
    { subgrupo: 'R15', id: '195/60/R15/A6', descricao: '195/60/R15/A6', preco: 10.00 },
    { subgrupo: 'R15', id: '195/65/R15/A6', descricao: '195/65/R15/A6', preco: 10.00 },
    { subgrupo: 'R16', id: '205/55/R16/A6', descricao: '205/55/R16/A6', preco: 5.00 },
    { subgrupo: 'R15', id: '205/60/R15/A6', descricao: '205/60/R15/A6', preco: 10.00 },
    { subgrupo: 'R16', id: '205/60/R16/A6', descricao: '205/60/R16/A6', preco: 5.00 },
    { subgrupo: 'R15', id: '205/65/R15/A6', descricao: '205/65/R15/A6', preco: 20.00 },
    { subgrupo: 'R15', id: '205/70/R15/A6', descricao: '205/70/R15/A6', preco: 30.00 },
    { subgrupo: 'R16', id: '215/65/R16/A6', descricao: '215/65/R16/A6', preco: 5.00 },
    { subgrupo: 'R17', id: '225/45/R17/A6', descricao: '225/45/R17/A6', preco: 10.00 },
    { subgrupo: 'R16', id: '225/65/R16/A6', descricao: '225/65/R16/A6', preco: 0.00 },
    { subgrupo: 'R17', id: '265/65/R17/A6', descricao: '265/65/R17/A6', preco: 5.00 },
    { subgrupo: 'R16', id: '265/70/R16/A6', descricao: '265/70/R16/A6', preco: 10.00 },
    { subgrupo: '17,5', id: '215/75/R17,5', descricao: '215/75/R17,5', preco: 160.00 },
    { subgrupo: 'R16', id: '235/60/R16/A6', descricao: '235/60/R16/A6', preco: 10.00 },
    { subgrupo: 'R16', id: '205/75/R16/A6', descricao: '205/75/R16/A6', preco: 30.00 },
    { subgrupo: 'R13', id: '165/70/R13/A6', descricao: '165/70/R13/A6', preco: 28.00 },
    { subgrupo: 'Borracheiro', id: 'TOK', descricao: 'TOK', preco: 30.00 },
    { subgrupo: 'Borracheiro', id: 'RI', descricao: 'RI', preco: 20.00 },
    { subgrupo: 'Borracheiro', id: 'MV', descricao: 'MV', preco: 40.00 },
    { subgrupo: 'Borracheiro', id: 'CXB II', descricao: 'CXB II', preco: 30.00 },
    { subgrupo: 'R14', id: '175/65/R14/A6', descricao: '175/65/R14/A6', preco: 20.00 },
    { subgrupo: 'R13', id: '165/70/R13', descricao: '165/70/R13', preco: 30.00 },
    { subgrupo: 'R14', id: '175/70/R14', descricao: '175/70/R14', preco: 30.00 },
    { subgrupo: 'R15', id: '185/65/R15', descricao: '185/65/R15', preco: 15.00 },
    { subgrupo: 'R15', id: '195/55/R15', descricao: '195/55/R15', preco: 15.00 },
    { subgrupo: 'R16', id: '205/75/R16', descricao: '205/75/R16', preco: 40.00 },
    { subgrupo: 'R16', id: '265/70/R16', descricao: '265/70/R16', preco: 20.00 },
    { subgrupo: 'R13', id: '175/70/R13', descricao: '175/70/R13', preco: 30.00 },
    { subgrupo: 'R14', id: '185/60/R14', descricao: '185/60/R14', preco: 30.00 },
    { subgrupo: 'R16', id: '195/55/R16', descricao: '195/55/R16', preco: 20.00 },
    { subgrupo: 'Borracheiro', id: '7.50/16', descricao: '7.50 1º', preco: 70.00 },
    { subgrupo: 'R14', id: '175/65/R14', descricao: '175/65/R14', preco: 30.00 },
    { subgrupo: 'R14', id: '185/65/R14', descricao: '185/65/R14', preco: 30.00 },
    { subgrupo: 'R14', id: '185/70/R14', descricao: '185/70/R14', preco: 30.00 },
    { subgrupo: 'R14', id: '185/R14', descricao: '185/R14', preco: 40.00 },
    { subgrupo: 'R15', id: '185/60/R15', descricao: '185/60/R15', preco: 15.00 },
    { subgrupo: 'R15', id: '195/60/R15', descricao: '195/60/R15', preco: 15.00 },
    { subgrupo: 'R15', id: '195/65/R15', descricao: '195/65/R15', preco: 15.00 },
    { subgrupo: 'R15', id: '205/60/R15', descricao: '205/60/R15', preco: 15.00 },
    { subgrupo: 'R15', id: '205/65/R15', descricao: '205/65/R15', preco: 20.00 },
    { subgrupo: 'R15', id: '205/70/R15', descricao: '205/70/R15', preco: 40.00 },
    { subgrupo: 'R16', id: '205/55/R16', descricao: '205/55/R16', preco: 5.00 },
    { subgrupo: 'R16', id: '205/60/R16', descricao: '205/60/R16', preco: 5.00 },
    { subgrupo: 'R16', id: '215/65/R16', descricao: '215/65/R16', preco: 5.00 },
    { subgrupo: 'R16', id: '235/60/R16', descricao: '235/60/R16', preco: 15.00 },
    { subgrupo: 'R17', id: '265/65/R17', descricao: '265/65/R17', preco: 5.00 },
    { subgrupo: 'R17', id: '225/45/R17', descricao: '225/45/R17', preco: 15.00 },
    { subgrupo: 'R16', id: '225/65/R16', descricao: '225/65/R16', preco: 5.00 },
    { subgrupo: 'Borracheiro', id: 'REFUGO 1º', descricao: 'REFUGO 1º', preco: 50.00 },
    { subgrupo: 'Borracheiro', id: 'REFUGO 2º', descricao: 'REFUGO 2º', preco: 20.00 },
    { subgrupo: 'Borracheiro', id: '17.50 1º', descricao: '17.50 1º', preco: 160.00 },
    { subgrupo: 'Borracheiro', id: '17.50 2º', descricao: '17.50 2º', preco: 80.00 },
    { subgrupo: 'R16', id: '205/60/R16T', descricao: '205/60/R16T', preco: 144.81 },
    { subgrupo: 'R17', id: '265/65/R17T', descricao: '265/65/R17T', preco: 149.28 },
    { subgrupo: 'R16', id: '225/65/R16T', descricao: '225/65/R16T', preco: 155.90 },
    { subgrupo: 'R13', id: '165/70/R13/T', descricao: '165/70/R13T', preco: 122.46 },
    { subgrupo: 'R14', id: '175/65/R14T', descricao: '175/65/R14T', preco: 128.18 },
    { subgrupo: 'R13', id: '175/70/R13T', descricao: '175/70/R13T', preco: 125.85 },
    { subgrupo: 'R14', id: '175/70/R14T', descricao: '175/70/R14T', preco: 129.61 },
    { subgrupo: 'R14', id: '185/60/R14T', descricao: '185/60/R14T', preco: 124.42 },
    { subgrupo: 'R15', id: '185/60/R15T', descricao: '185/60/R15T', preco: 126.43 },
    { subgrupo: 'R14', id: '185/R14T', descricao: '185/R14T', preco: 132.31 },
    { subgrupo: 'R14', id: '185/70/R14T', descricao: '185/70/R14T', preco: 130.51 },
    { subgrupo: 'R14', id: '185/65/R14T', descricao: '185/65/R14T', preco: 128.89 },
    { subgrupo: 'R15', id: '185/65/R15T', descricao: '185/65/R15T', preco: 131.75 },
    { subgrupo: 'R15', id: '195/55/R15T', descricao: '195/55/R15T', preco: 129.43 },
    { subgrupo: 'R15', id: '195/60/R15T', descricao: '195/60/R15T', preco: 131.04 },
    { subgrupo: 'R15', id: '205/60/R15T', descricao: '205/60/R15T', preco: 141.95 },
    { subgrupo: 'R16', id: '205/55/R16T', descricao: '205/55/R16T', preco: 134.08 },
    { subgrupo: 'R15', id: '195/65/R15T', descricao: '195/65/R15T', preco: 131.41 },
    { subgrupo: 'R15', id: '205/65/R15T', descricao: '205/65/R15T', preco: 144.81 },
    { subgrupo: 'R15', id: '205/70/R15T', descricao: '205/70/R15T', preco: 145.71 },
    { subgrupo: 'R16', id: '195/55/R16T', descricao: '195/55/R16T', preco: 1.30 },
    { subgrupo: 'R16', id: '205/75/R16T', descricao: '205/75/R16T', preco: 155.90 },
    { subgrupo: 'R16', id: '215/65/R16T', descricao: '215/65/R16T', preco: 153.04 },
    { subgrupo: 'R16', id: '235/60/R16T', descricao: '235/60/R16T', preco: 148.75 },
    { subgrupo: 'R16', id: '265/70/R16T', descricao: '265/70/R16T', preco: 166.30 },
    { subgrupo: 'R17', id: '225/45/R17T', descricao: '225/45/R17T', preco: 1.35 },
    { subgrupo: 'R13', id: '165/70/R13/06', descricao: '165/70/R13/A6', preco: 20.00 },
    { subgrupo: 'Borracheiro', id: 'RI2', descricao: 'RI 2º', preco: 15.00 }
  ];

  function getPurchaseMeasures(){
    try {
      var saved = JSON.parse(localStorage.getItem('piremaxx_medidas_compras') || '[]');
      if (Array.isArray(saved) && saved.length) return saved;
    } catch(e) {}
    return DEFAULT_MEASURES;
  }
  window.getPurchaseMeasures = getPurchaseMeasures;

  function syncFinance(code, extra){
    var collections=[], payables=[];
    try{
      collections=JSON.parse(localStorage.getItem('piremaxx_coletas')||'[]');
      payables=JSON.parse(localStorage.getItem('piremaxx_contas_pagar')||'[]');
    }catch(e){collections=[];payables=[]}
    var collection=collections.find(function(x){return String(x.code)===String(code)});
    if(!collection)return;
    var index=payables.findIndex(function(x){return String(x.sourceId)===String(collection.code)&&x.source==='coleta'});
    if(collection.status==='Comprada'){
      var account={
        id:index>=0?payables[index].id:'CP-'+collection.code,
        source:'coleta',
        sourceId:collection.code,
        type:'Conta a pagar',
        description:'Compra de carcaças - '+collection.client,
        contact:collection.client,
        issueDate:collection.date,
        dueDate:(extra&&extra.dueDate)||collection.dueDate||collection.date,
        paymentMethod:(extra&&extra.paymentMethod)||collection.paymentMethod||'A definir',
        amount:Number(collection.total)||0,
        status:'Aberta',
        paid:false,
        category:(extra&&extra.category)||collection.category||'Compras (estoque)',
        updatedAt:new Date().toISOString()
      };
      if(index>=0)payables[index]=Object.assign({},payables[index],account);
      else payables.unshift(account);
    }else if(index>=0&&payables[index].status!=='Paga'){
      payables[index].status='Aguardando compra';
      payables[index].updatedAt=new Date().toISOString();
    }
    localStorage.setItem('piremaxx_contas_pagar',JSON.stringify(payables));
  }
  window.syncCollectionFinance = syncFinance;

  function esc(v){
    return String(v==null?'':v).replace(/[&<>"']/g,function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  function money(v){
    return Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  }

  function setupCombobox(wrap, items, options){
    var input=wrap.querySelector('.combobox-input');
    var toggle=wrap.querySelector('.combobox-toggle');
    var menu=wrap.querySelector('.combobox-menu');
    var activeIndex=-1;
    var currentFiltered=[];

    function filter(q){
      q=(q||'').toLowerCase().trim();
      if(!q)return items.slice(0,options.maxItems||50);
      return items.filter(function(it){
        return (options.searchFields||['label']).some(function(f){
          return String(it[f]||'').toLowerCase().indexOf(q)!==-1;
        });
      }).slice(0,options.maxItems||50);
    }

    function renderList(filtered){
      currentFiltered=filtered;
      activeIndex=-1;
      if(!filtered.length){
        menu.innerHTML='<div class="combobox-empty">Nenhum resultado encontrado.</div>';
        return;
      }
      menu.innerHTML=filtered.map(function(it,idx){
        return options.renderItem(it,idx);
      }).join('');
    }

    function open(){
      renderList(filter(input.value));
      wrap.classList.add('open');
    }

    function close(){
      wrap.classList.remove('open');
      activeIndex=-1;
    }

    input.addEventListener('focus',function(){open()});
    input.addEventListener('input',function(){open()});

    if(toggle){
      toggle.addEventListener('click',function(e){
        e.preventDefault();
        e.stopPropagation();
        if(wrap.classList.contains('open')){
          close();
        }else{
          input.focus();
          open();
        }
      });
    }

    input.addEventListener('keydown',function(e){
      if(!wrap.classList.contains('open')){
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          open();
          return;
        }
      }
      var rows=menu.querySelectorAll('.combobox-item');
      if(e.key==='ArrowDown'){
        e.preventDefault();
        activeIndex=Math.min(activeIndex+1,rows.length-1);
        updateActive(rows);
      }else if(e.key==='ArrowUp'){
        e.preventDefault();
        activeIndex=Math.max(activeIndex-1,0);
        updateActive(rows);
      }else if(e.key==='Enter'){
        if(activeIndex>=0&&currentFiltered[activeIndex]){
          e.preventDefault();
          selectItem(currentFiltered[activeIndex]);
        }
      }else if(e.key==='Escape'){
        close();
      }
    });

    function updateActive(rows){
      rows.forEach(function(r,i){
        if(i===activeIndex){
          r.classList.add('active');
          r.scrollIntoView({block:'nearest'});
        }else{
          r.classList.remove('active');
        }
      });
    }

    function selectItem(it){
      input.value=options.getValue(it);
      close();
      if(typeof options.onSelect==='function'){
        options.onSelect(it);
      }
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }

    menu.addEventListener('mousedown',function(e){
      var itemEl=e.target.closest('.combobox-item');
      if(!itemEl)return;
      var idx=Number(itemEl.dataset.idx);
      if(currentFiltered[idx]){
        selectItem(currentFiltered[idx]);
      }
    });

    document.addEventListener('mousedown',function(e){
      if(!wrap.contains(e.target)){
        close();
      }
    });
  }

  function initCollections(){
    var panel=document.getElementById('collections-panel');
    if(!panel||panel.dataset.ready)return;
    panel.dataset.ready='1';
    var activities=['1º Exame','2º Exame','Coleta/compra de carcaças','Compras Remold','Entrada de pneus usados','Exame de pneus trocados','Finalização'];
    var statuses=['Em preparação','Pendente de envio','Em campo','Retornada de campo','Aprovada','Reprovada','Comprada','Enviada para recapagem','Finalizada','Cancelada'];
    var paymentMethods=['A definir','Dinheiro','Pix','Transferência','Boleto','Cartão'];
    var categories=['Compras (estoque)','Compra de carcaças','Fretes','Outras despesas'];
    var collections=[];try{collections=JSON.parse(localStorage.getItem('piremaxx_coletas')||'[]')}catch(e){collections=[]}

    function options(list,current){return list.map(function(x){return '<option '+(x===current?'selected':'')+'>'+esc(x)+'</option>'}).join('')}

    panel.innerHTML='<div class="collections-toolbar"><button type="button" class="collections-new" aria-label="Nova visita" title="Nova visita">⊞ Nova visita</button><button type="button" id="collectionEditSelected" title="Editar visita selecionada"><img class="purchase-action-icon" src="public/icons/icons8-edit-pencil.gif" alt="Editar"></button><button type="button" id="collectionDeleteSelected" title="Excluir visitas selecionadas"><img class="purchase-action-icon" src="public/icons/icons8-trash.gif" alt="Excluir"></button><button type="button" id="collectionPrintSelected" title="Imprimir visitas selecionadas"><img class="purchase-action-icon" src="public/icons/icons8-print.gif" alt=""> Imprimir</button><select id="collectionActivityFilter"><option value="">Todas as atividades</option>'+options(activities,'')+'</select><select id="collectionStatusFilter"><option value="">Todas as situações</option>'+options(statuses,'')+'</select><input id="collectionSearch" placeholder="Buscar cliente ou código"><button type="button" id="collectionSearchButton">⌕</button></div><table class="purchase-table collection-table"><thead><tr><th><input type="checkbox" id="collectionSelectAll" aria-label="Selecionar todas as visitas"></th><th>Cód</th><th>Cliente / Fornecedor</th><th>Data</th><th>Atividade</th><th>Situação</th><th>Total</th></tr></thead><tbody id="collectionRows"></tbody></table><div class="collection-footer"><span id="collectionCount">0 registros encontrados</span><span>1/1</span></div>';
    var rows=panel.querySelector('#collectionRows');

    function draw(){
      var q=(panel.querySelector('#collectionSearch').value||'').toLowerCase();
      var a=panel.querySelector('#collectionActivityFilter').value;
      var s=panel.querySelector('#collectionStatusFilter').value;
      var list=collections.filter(function(x){
        return (!q||(String(x.client||'').toLowerCase().includes(q)||String(x.code||'').toLowerCase().includes(q)))&&(!a||x.activity===a)&&(!s||x.status===s);
      });
      rows.innerHTML=list.length?list.map(function(x){
        return '<tr data-code="'+esc(x.code)+'"><td><input type="checkbox" class="collection-check" data-code="'+esc(x.code)+'" aria-label="Selecionar visita '+esc(x.code)+'"></td><td>'+esc(x.code)+'</td><td>'+esc(x.client)+'</td><td>'+esc(x.date||'')+'</td><td>'+esc(x.activity)+'</td><td><span class="collection-status status-'+String(x.status||'').toLowerCase().replace(/[^a-z0-9]+/g,'-')+'">'+esc(x.status)+'</span></td><td>'+money(x.total)+'</td></tr>';
      }).join(''):'<tr><td colspan="7">Nenhuma visita encontrada.</td></tr>';
      panel.querySelector('#collectionCount').textContent=list.length+' registros encontrados';
      panel.querySelector('#collectionSelectAll').checked=false;
    }

    var measuresList=getPurchaseMeasures();

    function itemRow(item, onTotalChange){
      var row=document.createElement('div');
      row.className='collection-item-row';
      row.innerHTML='<div class="combobox-wrap ci-measure-wrap">' +
        '<input type="text" class="ci-measure combobox-input" placeholder="Medida (digite para buscar...)" value="'+esc(item&&item.measure)+'" autocomplete="off">' +
        '<button type="button" class="combobox-toggle" tabindex="-1">▾</button>' +
        '<div class="combobox-menu"></div>' +
        '</div>' +
        '<input class="ci-qty" type="number" min="1" placeholder="Qtd." value="'+esc(item&&item.qty||1)+'">' +
        '<input class="ci-unit" inputmode="decimal" placeholder="Valor unitário" value="'+esc(item&&item.unit||'')+'">' +
        '<select class="ci-group"><option>Pneu de 1º</option><option>Pneu venda B</option><option>A6</option><option>Refugo</option></select>' +
        '<select class="ci-result"><option>Aguardando</option><option>Aprovada</option><option>Reprovada</option></select>' +
        '<button type="button" class="ci-remove" title="Excluir item">×</button>';

      if(item){
        row.querySelector('.ci-group').value=item.group||'Pneu de 1º';
        row.querySelector('.ci-result').value=item.result||'Aguardando';
      }

      var wrap=row.querySelector('.ci-measure-wrap');
      setupCombobox(wrap, measuresList, {
        searchFields: ['descricao', 'id', 'subgrupo'],
        getValue: function(m){ return m.descricao || m.id || ''; },
        renderItem: function(m, idx){
          var desc=esc(m.descricao||m.id||'');
          var sub=esc(m.subgrupo||'');
          var price=Number(m.preco||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
          return '<div class="combobox-item" data-idx="'+idx+'">' +
            '<div class="combobox-item-title">'+desc+'</div>' +
            '<span class="combobox-item-badge">'+(sub?sub+' • ':'')+price+'</span>' +
            '</div>';
        },
        onSelect: function(m){
          var unitInput=row.querySelector('.ci-unit');
          if(unitInput&&m.preco!=null){
            unitInput.value=Number(m.preco).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
          }
          var groupSelect=row.querySelector('.ci-group');
          if(groupSelect){
            var d=(m.descricao||m.id||'').toUpperCase();
            if(d.includes('/A6')||d.endsWith('A6')){
              groupSelect.value='A6';
            }else if(d.includes('1º')||d.includes('1°')){
              groupSelect.value='Pneu de 1º';
            }else if(d.includes('REFUGO')){
              groupSelect.value='Refugo';
            }else if(d.endsWith('T')||d.includes('CXB')||d.includes('VENDA B')){
              groupSelect.value='Pneu venda B';
            }
          }
          if(typeof onTotalChange==='function')onTotalChange();
        }
      });

      row.querySelector('.ci-remove').onclick=function(){
        row.remove();
        if(typeof onTotalChange==='function')onTotalChange();
      };
      return row;
    }

    function openForm(item){
      var clients=getPurchaseClients();
      var modal=document.createElement('section');
      modal.className='collection-modal';
      modal.innerHTML='<div class="collection-dialog">' +
        '<header><b>'+(item?'Editar visita #'+esc(item.code):'Nova visita')+'</b><button type="button" class="collection-close" title="Fechar">×</button></header>' +
        '<div class="collection-form">' +
          '<div class="collection-form-grid">' +
            '<label>Cliente / fornecedor' +
              '<div class="combobox-wrap cf-client-wrap">' +
                '<input type="text" id="cf-client" class="combobox-input" placeholder="Digite para buscar cliente..." value="'+esc(item&&item.client)+'" autocomplete="off">' +
                '<button type="button" class="combobox-toggle" tabindex="-1">▾</button>' +
                '<div class="combobox-menu"></div>' +
              '</div>' +
            '</label>' +
            '<label>Responsável<input id="cf-responsible" placeholder="Examinador ou vendedor" value="'+esc(item&&item.responsible)+'"></label>' +
            '<label>Data<input id="cf-date" type="date" value="'+esc(item&&item.date)+'"></label>' +
            '<label>Vencimento<input id="cf-dueDate" type="date" value="'+esc(item&&item.dueDate)+'"></label>' +
            '<label>Forma de pagamento<select id="cf-paymentMethod">'+options(paymentMethods, item&&item.paymentMethod||'A definir')+'</select></label>' +
            '<label>Plano de contas<select id="cf-category">'+options(categories, item&&item.category||'Compras (estoque)')+'</select></label>' +
            '<label>Protocolo de compras<input id="cf-voucher" value="'+esc(item&&(item.voucher||item.code))+'"></label>' +
            '<label>Atividade<select id="cf-activity">'+options(activities, item&&item.activity||'Coleta/compra de carcaças')+'</select></label>' +
            '<label>Situação<select id="cf-status">'+options(statuses, item&&item.status||'Em preparação')+'</select></label>' +
            '<label class="cf-wide">Observações<textarea id="cf-notes">'+esc(item&&item.notes)+'</textarea></label>' +
          '</div>' +
          '<div class="collection-items">' +
            '<h3>Carcaças e pneus</h3>' +
            '<div class="collection-item-head"><span>Medida</span><span>Quantidade</span><span>Valor unitário</span><span>Grupo</span><span>Resultado</span><span></span></div>' +
            '<div id="cf-items"></div>' +
            '<button type="button" id="cf-add-item">+ Adicionar item</button>' +
            '<div class="collection-total">Total: <strong id="cf-total">R$ 0,00</strong></div>' +
          '</div>' +
        '</div>' +
        '<footer><button type="button" class="collection-cancel">Voltar</button><button type="button" class="collection-save">Salvar visita</button></footer>' +
      '</div>';

      document.body.appendChild(modal);

      var f=function(id){return modal.querySelector('#'+id)};
      var items=modal.querySelector('#cf-items');

      var clientWrap=modal.querySelector('.cf-client-wrap');
      setupCombobox(clientWrap, clients, {
        searchFields: ['nome', 'name', 'code', 'fantasia', 'cidade'],
        getValue: function(c){ return c.nome || c.name || ''; },
        renderItem: function(c, idx){
          var n=esc(c.nome||c.name||'');
          var sub=[];
          if(c.code)sub.push('#'+esc(c.code));
          if(c.cidade)sub.push(esc(c.cidade)+(c.uf?'/'+esc(c.uf):''));
          var subText=sub.join(' • ');
          return '<div class="combobox-item" data-idx="'+idx+'">' +
            '<div class="combobox-item-title">'+n+'</div>' +
            (subText?'<span class="combobox-item-badge">'+subText+'</span>':'') +
            '</div>';
        }
      });

      function total(){
        var sum=0;
        items.querySelectorAll('.collection-item-row').forEach(function(row){
          var unitVal=Number((row.querySelector('.ci-unit').value||'').replace(/\./g,'').replace(',','.'))||0;
          var qtyVal=Number(row.querySelector('.ci-qty').value)||0;
          sum+=(unitVal*qtyVal);
        });
        f('cf-total').textContent=money(sum);
        return sum;
      }

      if(!item){
        var today=new Date().toISOString().slice(0,10);
        f('cf-date').value=today;
        f('cf-dueDate').value=today;
        f('cf-voucher').value=protocol();
      }

      if(item&&(item.items||[]).length){
        item.items.forEach(function(x){
          items.appendChild(itemRow(x, total));
        });
      }else{
        items.appendChild(itemRow(null, total));
      }

      total();

      items.addEventListener('input', total);
      modal.querySelector('#cf-add-item').onclick=function(){
        items.appendChild(itemRow(null, total));
        total();
      };

      modal.querySelector('.collection-close').onclick=function(){modal.remove()};
      modal.querySelector('.collection-cancel').onclick=function(){modal.remove()};

      modal.querySelector('.collection-save').onclick=function(){
        var client=(f('cf-client').value||'').trim();
        if(!client){
          alert('Selecione ou informe o cliente ou fornecedor.');
          f('cf-client').focus();
          return;
        }
        var code=item?item.code:String(Date.now()).slice(-6);
        var extraData={
          dueDate:f('cf-dueDate').value||f('cf-date').value,
          paymentMethod:f('cf-paymentMethod').value||'A definir',
          category:f('cf-category').value||'Compras (estoque)'
        };
        var data={
          code:code,
          client:client,
          responsible:f('cf-responsible').value,
          date:f('cf-date').value,
          dueDate:extraData.dueDate,
          paymentMethod:extraData.paymentMethod,
          category:extraData.category,
          voucher:f('cf-voucher').value||code,
          activity:f('cf-activity').value,
          status:f('cf-status').value,
          notes:f('cf-notes').value,
          items:Array.from(items.querySelectorAll('.collection-item-row')).map(function(row){
            return {
              measure:row.querySelector('.ci-measure').value,
              qty:Number(row.querySelector('.ci-qty').value)||0,
              unit:row.querySelector('.ci-unit').value,
              group:row.querySelector('.ci-group').value,
              result:row.querySelector('.ci-result').value
            };
          }),
          total:total()
        };

        var index=collections.findIndex(function(x){return String(x.code)===String(code)});
        if(index>=0)collections[index]=data;
        else collections.unshift(data);

        localStorage.setItem('piremaxx_coletas',JSON.stringify(collections));
        syncFinance(code, extraData);
        draw();
        modal.remove();

        if(typeof window.appMessage==='function'){
          window.appMessage('Visita #'+code+' salva com sucesso.');
        }else{
          alert('Visita salva com sucesso.');
        }
      };
    }
    window.openCollectionForm=openForm;

    function printCollection(item){
      var w=window.open('','_blank','width=900,height=700');
      if(!w){alert('Permita as janelas pop-up para imprimir.');return}
      var trs='<tr><td>'+esc(item.code)+'</td><td>'+esc(item.client)+'</td><td>'+esc(item.date||'')+'</td><td>'+esc(item.activity)+'</td><td>'+esc(item.status)+'</td><td>'+money(item.total)+'</td></tr>';
      w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Visita #'+esc(item.code)+'</title><style>body{font:12px Arial;color:#243746}h1{color:#1b2886;border-bottom:2px solid #1b2886;padding-bottom:10px;text-transform:uppercase;font-size:18px}table{width:100%;border-collapse:collapse}th{background:#1b2886;color:#fff;text-align:left;padding:8px}td{padding:8px;border-bottom:1px solid #d6dde1}</style></head><body><h1>Visita #'+esc(item.code)+'</h1><table><thead><tr><th>Cód</th><th>Cliente</th><th>Data</th><th>Atividade</th><th>Situação</th><th>Total</th></tr></thead><tbody>'+trs+'</tbody></table><script>window.onload=function(){window.print()}<\/script></body></html>');
      w.document.close();
    }

    panel.querySelector('.collections-new').onclick=function(){openForm()};
    panel.querySelector('#collectionEditSelected').onclick=function(){
      var checks=panel.querySelectorAll('.collection-check:checked');
      if(!checks.length){alert('Selecione uma visita para editar.');return}
      var item=collections.find(function(x){return String(x.code)===checks[0].dataset.code});
      if(item)openForm(item);
    };
    panel.querySelector('#collectionDeleteSelected').onclick=function(){
      var checks=Array.from(panel.querySelectorAll('.collection-check:checked'));
      if(!checks.length){alert('Selecione ao menos uma visita para excluir.');return}
      if(!confirm('Deseja realmente excluir '+checks.length+' visita(s)?'))return;
      var codes=new Set(checks.map(function(c){return c.dataset.code}));
      collections=collections.filter(function(x){return !codes.has(String(x.code))});
      localStorage.setItem('piremaxx_coletas',JSON.stringify(collections));
      draw();
    };
    panel.querySelector('#collectionPrintSelected').onclick=function(){
      var selected=Array.from(panel.querySelectorAll('.collection-check:checked'));
      var list=selected.length?collections.filter(function(x){
        return selected.some(function(b){return String(b.dataset.code)===String(x.code)});
      }):collections;
      if(!list.length){alert('Nenhuma visita encontrada para imprimir.');return}
      var trs=list.map(function(x){
        return '<tr><td>'+esc(x.code)+'</td><td>'+esc(x.client)+'</td><td>'+esc(x.date||'')+'</td><td>'+esc(x.activity||'')+'</td><td>'+esc(x.status||'')+'</td><td>'+money(x.total)+'</td></tr>';
      }).join('');
      var w=window.open('','_blank','width=900,height=700');
      if(!w)return;
      w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Relatório de Visitas</title><style>body{font:12px Arial;color:#243746}h1{color:#1b2886;border-bottom:2px solid #1b2886;padding-bottom:10px;text-transform:uppercase;font-size:18px}table{width:100%;border-collapse:collapse}th{background:#1b2886;color:#fff;text-align:left;padding:8px}td{padding:8px;border-bottom:1px solid #d6dde1}</style></head><body><h1>Relatório de Visitas</h1><table><thead><tr><th>Cód</th><th>Cliente</th><th>Data</th><th>Atividade</th><th>Situação</th><th>Total</th></tr></thead><tbody>'+trs+'</tbody></table><script>window.onload=function(){window.print()}<\/script></body></html>');
      w.document.close();
    };

    panel.querySelector('#collectionSearchButton').onclick=draw;
    panel.querySelector('#collectionSearch').oninput=draw;
    panel.querySelector('#collectionActivityFilter').onchange=draw;
    panel.querySelector('#collectionStatusFilter').onchange=draw;
    panel.querySelector('#collectionSelectAll').onchange=function(){
      rows.querySelectorAll('.collection-check').forEach(function(check){check.checked=this.checked},this);
    };
    rows.onclick=function(e){
      if(e.target.matches('.collection-check'))return;
      var row=e.target.closest('tr[data-code]');
      if(!row)return;
      var item=collections.find(function(x){return String(x.code)===row.dataset.code});
      if(item)openForm(item);
    };

    draw();

    var style=document.createElement('style');
    style.textContent=\`
      .collections-toolbar select{height:38px;border:1px solid #d1d8dc;border-radius:4px;color:#587383;background:#fff;padding:0 8px}
      .collection-footer{display:flex;justify-content:space-between;padding:14px;color:#587383;border-top:1px solid #ddd}
      .collection-table tbody tr{cursor:pointer}
      .collection-status{display:inline-block;padding:4px 7px;border-radius:3px;background:#e8edf0;color:#587383;font-size:11px}
      .status-aprovada,.status-comprada,.status-finalizada{background:#d9f1df;color:#238443}
      .status-reprovada,.status-cancelada{background:#f8d9da;color:#a63b3e}
      .collection-modal{position:fixed;z-index:200;inset:0;background:rgba(15,23,42,0.6);backdrop-filter:blur(2px);display:flex;align-items:flex-start;justify-content:center;padding:35px 20px;overflow:auto}
      .collection-dialog{width:min(980px,100%);background:#ffffff;border-radius:8px;box-shadow:0 12px 35px rgba(0,0,0,0.22);overflow:visible}
      .collection-dialog header{height:50px;background:linear-gradient(135deg, #1e9794, #24aba7);color:#fff;padding:0 20px;font-size:15px;display:flex;align-items:center;justify-content:space-between;border-radius:8px 8px 0 0}
      .collection-dialog header button{border:0;background:transparent;color:#fff;font-size:22px;cursor:pointer;opacity:0.85;padding:4px 8px;border-radius:4px;line-height:1}
      .collection-dialog header button:hover{opacity:1;background:rgba(255,255,255,0.15)}
      .collection-form{padding:22px 24px;background:#f8fafc}
      .collection-form-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 18px}
      .collection-form label{display:flex;flex-direction:column;color:#526e7b;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;min-width:0}
      .collection-form input,.collection-form select,.collection-form textarea{height:36px;border:1px solid #cbd5dd;border-radius:4px;background:#fff;padding:6px 10px;margin-top:5px;color:#2d3748;font-size:13px;width:100%;box-sizing:border-box;transition:border-color .15s,box-shadow .15s}
      .collection-form input:focus,.collection-form select:focus,.collection-form textarea:focus{border-color:#209c99;box-shadow:0 0 0 3px rgba(32,156,153,0.18);outline:none}
      .collection-form textarea{height:56px;resize:vertical;font-family:inherit}
      .cf-wide{grid-column:1/-1}
      .combobox-wrap{position:relative;width:100%;margin-top:5px}
      .combobox-wrap .combobox-input{margin-top:0!important;padding-right:30px!important}
      .combobox-toggle{position:absolute;right:1px;top:1px;bottom:1px;width:28px;border:0;background:transparent;color:#64748b;font-size:11px;cursor:pointer;display:flex;align-items:center;justify-content:center;border-radius:0 4px 4px 0}
      .combobox-toggle:hover{color:#209c99;background:rgba(32,156,153,0.08)}
      .combobox-menu{position:absolute;top:calc(100% + 2px);left:0;right:0;max-height:240px;overflow-y:auto;background:#ffffff;border:1px solid #cbd5dd;border-radius:5px;box-shadow:0 10px 25px rgba(0,0,0,0.16);z-index:1050;display:none;margin:0;padding:4px 0;box-sizing:border-box}
      .combobox-wrap.open .combobox-menu{display:block}
      .combobox-item{padding:8px 12px;font-size:13px;color:#1e293b;cursor:pointer;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #f1f5f9;transition:background .1s}
      .combobox-item:last-child{border-bottom:none}
      .combobox-item:hover,.combobox-item.active{background:#eef7f7;color:#0f766e}
      .combobox-item-title{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-right:8px}
      .combobox-item-badge{font-size:11px;color:#64748b;background:#f1f5f9;padding:2px 6px;border-radius:3px;white-space:nowrap;font-weight:500}
      .combobox-item:hover .combobox-item-badge,.combobox-item.active .combobox-item-badge{background:#ccfbf1;color:#0f766e}
      .combobox-empty{padding:12px;text-align:center;font-size:12px;color:#94a3b8;font-style:italic}
      .collection-items{background:#ffffff;border:1px solid #e2e8f0;border-radius:6px;margin-top:18px;padding:16px 18px;box-shadow:0 1px 3px rgba(0,0,0,0.04)}
      .collection-items h3{margin:0 0 12px;color:#334e68;font-size:14px;font-weight:600}
      .collection-item-head,.collection-item-row{display:grid;grid-template-columns:2.2fr 0.8fr 1.2fr 1.2fr 1.2fr 34px;gap:8px;align-items:center}
      .collection-item-head{font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.3px;color:#64748b;padding-bottom:6px;border-bottom:1px solid #e2e8f0;margin-bottom:8px}
      .collection-item-row{margin-bottom:8px;position:relative}
      .collection-item-row input,.collection-item-row select{height:34px;border:1px solid #cbd5dd;border-radius:4px;padding:5px 8px;margin:0;font-size:13px;color:#334e68;background:#fff;width:100%;box-sizing:border-box}
      .collection-item-row input:focus,.collection-item-row select:focus{border-color:#209c99;outline:none}
      .collection-item-row .ci-remove{height:34px;width:34px;border:1px solid #fecaca;background:#fee2e2;color:#dc2626;border-radius:4px;cursor:pointer;font-size:16px;font-weight:bold;display:flex;align-items:center;justify-content:center;transition:all .15s}
      .collection-item-row .ci-remove:hover{background:#fca5a5;border-color:#f87171}
      .collection-items>#cf-add-item{border:1px dashed #209c99;background:#f0fdfa;color:#0d9488;font-weight:600;font-size:13px;padding:8px 16px;border-radius:4px;cursor:pointer;margin-top:8px;transition:all .15s}
      .collection-items>#cf-add-item:hover{background:#ccfbf1;border-color:#0d9488}
      .collection-total{text-align:right;border-top:1px solid #e2e8f0;padding-top:12px;margin-top:12px;font-size:14px;color:#475569}
      .collection-total strong{font-size:17px;font-weight:700;color:#166534;margin-left:6px}
      .collection-dialog footer{border-top:1px solid #e2e8f0;padding:14px 24px;text-align:right;background:#f1f5f9;border-radius:0 0 8px 8px;display:flex;justify-content:flex-end;gap:10px}
      .collection-dialog footer button{height:36px;border-radius:4px;padding:0 20px;font-size:13px;cursor:pointer;font-weight:500;transition:all .15s}
      .collection-cancel{border:1px solid #cbd5e1;background:#fff;color:#475569}
      .collection-cancel:hover{background:#f8fafc;border-color:#94a3b8}
      .collection-save{background:#16a34a;color:#fff;border:none;font-weight:600;box-shadow:0 1px 3px rgba(22,163,74,0.3)}
      .collection-save:hover{background:#15803d}
      @media(max-width:800px){
        .collection-form-grid{grid-template-columns:1fr 1fr}
        .collection-item-head,.collection-item-row{grid-template-columns:1.8fr .7fr 1fr 1fr 1fr 34px}
      }
    \`;
    document.head.appendChild(style);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',function(){setTimeout(initCollections,0)});
  else setTimeout(initCollections,0);
})();
`;

new vm.Script(block, { filename: 'test_block.js' });
console.log('Script compiles cleanly with 0 syntax errors!');
