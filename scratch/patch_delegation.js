const fs = require('fs');

let html = fs.readFileSync('compras.html', 'utf8');

// 1. Export window.initCollections before initCollections is called
html = html.replace('function initCollections(){', 'window.initCollections=initCollections;\n  function initCollections(){');

// 2. Replace lines 1081-1104 with the robust delegation handler
const targetOld = `<script>
/* Garante o acionamento do formulário completo mesmo após a reconstrução da barra. */
document.addEventListener('click',function(event){
  var button=event.target.closest&&event.target.closest('#collections-panel .collections-new');
  if(!button||document.querySelector('.collection-modal'))return;
  var panel=document.getElementById('collections-panel');
  if(panel&&panel.dataset.ready&&typeof window.openCollectionForm==='function')window.openCollectionForm();
});
</script>
<style id="collections-color">.purchase-tab[data-purchase-tab="collections"],.purchase-tab[data-purchase-tab="collections"].active{background:#3f86bd!important;color:#fff!important}.purchase-tab[data-purchase-tab="collections"]:hover{background:#3575a8!important}.collections-toolbar .collections-new{background:#3f86bd!important}.collections-toolbar .collections-new:hover{background:#3575a8!important}</style>
<script>(function(){function fix(){var link=[].slice.call(document.querySelectorAll('.sidebar nav a')).find(function(a){return a.textContent.indexOf('Financeiro')>=0});if(link)link.href='financeiro.html'}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fix);else fix()})();</script>
<script>
/* Fallback do formulário de visitas para barras reconstruídas dinamicamente. */
(function(){
  function fallback(){
    if(document.querySelector('.collection-modal'))return;
    if(typeof window.openCollectionForm==='function'){
      window.openCollectionForm();
      return;
    }
  }
  document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('#collections-panel .collections-new');if(b&&!document.querySelector('.collection-modal'))setTimeout(fallback,0)});
})();
</script>`;

const replacement = `<script>
/* Garante o acionamento do formulário de visitas ao clicar em Nova / Nova visita. */
document.addEventListener('click',function(event){
  var button=event.target.closest&&event.target.closest('.collections-new');
  if(!button||document.querySelector('.collection-modal'))return;
  event.preventDefault();
  event.stopPropagation();
  if(typeof window.openCollectionForm==='function'){
    window.openCollectionForm();
  }else if(typeof window.initCollections==='function'){
    window.initCollections();
    if(typeof window.openCollectionForm==='function')window.openCollectionForm();
  }
},true);
</script>
<style id="collections-color">.purchase-tab[data-purchase-tab="collections"],.purchase-tab[data-purchase-tab="collections"].active{background:#3f86bd!important;color:#fff!important}.purchase-tab[data-purchase-tab="collections"]:hover{background:#3575a8!important}.collections-toolbar .collections-new{background:#3f86bd!important}.collections-toolbar .collections-new:hover{background:#3575a8!important}</style>
<script>(function(){function fix(){var link=[].slice.call(document.querySelectorAll('.sidebar nav a')).find(function(a){return a.textContent.indexOf('Financeiro')>=0});if(link)link.href='financeiro.html'}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',fix);else fix()})();</script>`;

if (html.includes(targetOld)) {
  html = html.replace(targetOld, replacement);
  fs.writeFileSync('compras.html', html, 'utf8');
  console.log('Replaced delegation listener successfully!');
} else {
  console.error('targetOld not found in compras.html!');
  process.exit(1);
}
