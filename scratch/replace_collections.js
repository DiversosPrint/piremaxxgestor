const fs = require('fs');

const html = fs.readFileSync('compras.html', 'utf8');
const lines = html.split('\n');

const before = lines.slice(0, 423).join('\n'); // up to line 423 (</style>)
const after = lines.slice(502).join('\n'); // from line 503 onwards

const newBlock = `<script>
` + fs.readFileSync('scratch/new_collections_block.js', 'utf8').trim() + `
</script>
<script>
/* Garante o acionamento do formulário completo mesmo após a reconstrução da barra. */
document.addEventListener('click',function(event){
  var button=event.target.closest&&event.target.closest('#collections-panel .collections-new');
  if(!button||document.querySelector('.collection-modal'))return;
  var panel=document.getElementById('collections-panel');
  if(panel&&panel.dataset.ready&&typeof window.openCollectionForm==='function')window.openCollectionForm();
});
</script>
<style id="collections-color">.purchase-tab[data-purchase-tab="collections"],.purchase-tab[data-purchase-tab="collections"].active{background:#3f86bd!important;color:#fff!important}.purchase-tab[data-purchase-tab="collections"]:hover{background:#3575a8!important}.collections-toolbar .collections-new{background:#3f86bd!important}.collections-toolbar .collections-new:hover{background:#3575a8!important}</style>`;

const updated = before + '\n' + newBlock + '\n' + after;
fs.writeFileSync('compras.html', updated, 'utf8');
console.log('compras.html updated successfully!');
