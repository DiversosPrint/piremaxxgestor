/* Renderização paginada da lista de Vendas com suporte a pesquisa e filtro de mês em todas as páginas. */
(function(){
  const PAGE_SIZE=100;
  function normalizeMode(m){return m==='quotes'?'quotes':(m==='used_tires'?'used_tires':'sales')}
  function normText(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()}
  let cachedRows=[], currentPage=1, currentMode=normalizeMode(localStorage.getItem('activeSalesTab')), currentQuery='', currentMonth='', tbody=null, isRendering=false;
  const original=Object.getOwnPropertyDescriptor(Element.prototype,'innerHTML');
  if(!original||!original.set)return;
  const rowParts=value=>String(value).split('</tr>').filter(x=>x.includes('<tr')).map(x=>x+'</tr>');
  const textFromCell=html=>String(html).replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
  const extractCells=html=>[...String(html).matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(x=>textFromCell(x[1]));
  const rowType=cells=>String(cells[5]||'').toLowerCase();
  const rowDateMonth=cells=>{
    const d=String(cells[4]||'').trim();
    const m=d.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if(m)return m[3]+'-'+m[2];
    const m2=d.match(/^(\d{4})-(\d{2})/);
    return m2?(m2[1]+'-'+m2[2]):'';
  };
  function syncModeFromStorage(){
    const stored=localStorage.getItem('activeSalesTab');
    if(stored==='quotes'||stored==='sales'||stored==='used_tires')currentMode=stored;
    return currentMode;
  }
  function scrollToListTop(){
    window.scrollTo(0,0);
    document.documentElement.scrollTop=0;
    document.body.scrollTop=0;
  }
  const filtered=()=>{
    const mode=syncModeFromStorage();
    const q=normText(currentQuery);
    const m=String(currentMonth||'').trim();
    return cachedRows.filter(row=>{
      const cells=extractCells(row);
      const t=rowType(cells);
      const modeMatch=mode==='quotes'
        ?(t.includes('orçamento')||t.includes('orcamento'))
        :(mode==='used_tires'
          ?(t.includes('pneus usados')||t.includes('pneu usado'))
          :(!t.includes('orçamento')&&!t.includes('orcamento')&&!t.includes('pneus usados')&&!t.includes('pneu usado')));
      if(!modeMatch)return false;
      if(m && rowDateMonth(cells)!==m)return false;
      if(q && !normText(cells.join(' ')).includes(q))return false;
      return true;
    });
  };
  function render(){
    if(!tbody||isRendering)return;
    const table=tbody.closest('.sales-table')||document.querySelector('.sales-table');
    if(table&&(table.dataset.returnsView==='1'||table.dataset.deletedView==='1')){
      const pg=document.getElementById('sales-pagination');
      if(pg)pg.style.display='none';
      return;
    }
    isRendering=true;
    try{
      const rows=filtered(), pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
      currentPage=Math.max(1,Math.min(currentPage,pages));
      original.set.call(tbody,rows.slice((currentPage-1)*PAGE_SIZE,currentPage*PAGE_SIZE).join(''));
      let pager=document.getElementById('sales-pagination');
      if(!pager){pager=document.createElement('div');pager.id='sales-pagination';pager.className='sales-pagination';if(table)table.after(pager)}
      pager.innerHTML='<button type="button" data-sales-page="prev" '+(currentPage<=1?'disabled':'')+'>‹</button><span>Página '+currentPage+' de '+pages+' · '+rows.length+' registros</span><button type="button" data-sales-page="next" '+(currentPage>=pages?'disabled':'')+'>›</button>';
      pager.style.display=pages>1?'flex':'none';
      if(typeof window.refreshSalesTableDecorations==='function')window.refreshSalesTableDecorations();
      if(typeof window.installSalesCheckboxes==='function')window.installSalesCheckboxes();
    }finally{
      isRendering=false;
    }
  }
  window.setSalesPaginationMode=function(mode,resetPage){
    if(mode==='quotes'||mode==='sales'||mode==='used_tires'){
      const changed=currentMode!==mode;
      currentMode=mode;
      if(changed||resetPage)currentPage=1;
      render();
    }
  };
  window.setSalesFilters=function(opts){
    if(!opts||typeof opts!=='object')return;
    if(Object.prototype.hasOwnProperty.call(opts,'query'))currentQuery=String(opts.query||'');
    if(Object.prototype.hasOwnProperty.call(opts,'month'))currentMonth=String(opts.month||'');
    currentPage=1;
    render();
  };
  window.getSalesFilters=function(){return {query:currentQuery,month:currentMonth,mode:currentMode}};
  Object.defineProperty(Element.prototype,'innerHTML',{configurable:original.configurable,enumerable:original.enumerable,get:original.get,set:function(value){
    const str=String(value);
    const isReturns=str.includes('data-return-row')||str.includes('returnsEmptyRow')||str.includes('data-deleted-sale-row')||str.includes('deletedSalesEmptyRow')||(this.closest&&(this.closest('.sales-table')?.dataset.returnsView==='1'||this.closest('.sales-table')?.dataset.deletedView==='1'));
    if(this.id==='saleRows' && !isReturns){
      tbody=this;
      cachedRows=str.includes('<tr')?rowParts(str):[];
      syncModeFromStorage();
      currentPage=1;
      render();
      return;
    }
    original.set.call(this,value);
  }});
  document.addEventListener('DOMContentLoaded',function(){
    tbody=document.getElementById('saleRows');
    if(!tbody)return;
    document.addEventListener('click',function(e){
      const page=e.target.closest('[data-sales-page]');
      if(page){currentPage=Math.max(1,currentPage+(page.dataset.salesPage==='next'?1:-1));render();scrollToListTop();return}
      const tab=e.target.closest('#salesTab,#usedTiresTab,#quotesTab');
      if(tab){
        const nextMode=tab.id==='quotesTab'?'quotes':(tab.id==='usedTiresTab'?'used_tires':'sales');
        localStorage.setItem('activeSalesTab',nextMode);
        window.setSalesPaginationMode(nextMode,true);
      }
    },true);
    setTimeout(render,0);
  });
})();
