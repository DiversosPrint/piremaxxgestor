const fs = require('fs');
const content = fs.readFileSync('vendas.html', 'utf8');
const start = content.indexOf('Adicionar 5 parcelas');
console.log(content.substring(start, start + 800));
