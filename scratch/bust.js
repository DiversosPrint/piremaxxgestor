const fs = require('fs');
const root = 'g:/Clone/';
for (const f of ['clientes.html', 'compras.html', 'index.html', 'novo-cliente.html', 'novo-produto.html', 'produtos.html', 'venda-pdf.html']) {
  const t = fs.readFileSync(root + f, 'latin1');
  const n = t.replace(/vendas-importadas\.js(\?v=[^"']*)?/g, 'vendas-importadas.js?v=planilhas-20261109');
  fs.writeFileSync(root + f, n, 'latin1');
  console.log(f, t !== n);
}
let s = fs.readFileSync(root + 'sw.js', 'latin1');
s = s.replace('piremaxx-gestor-v44', 'piremaxx-gestor-v45').replace("  '/pwa.js',", "  '/pwa.js',\n  '/auth-guard.js',");
fs.writeFileSync(root + 'sw.js', s, 'latin1');
