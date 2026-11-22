const fs = require('fs');
const content = fs.readFileSync('compras.html', 'utf8');
const start = content.indexOf('<footer><button type="button" class="collection-cancel">Voltar</button>');
console.log(content.substring(start, start + 1200));
