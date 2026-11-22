const fs = require('fs');

const html = fs.readFileSync('compras.html', 'utf8');

console.log('compras.html loaded. Length:', html.length);
