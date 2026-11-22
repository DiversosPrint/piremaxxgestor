const fs = require('fs');
const content = fs.readFileSync('vendas.html', 'utf8');
const start = content.indexOf('Observações gerais');
console.log(content.substring(start, start + 800));
