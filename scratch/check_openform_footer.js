const fs = require('fs');
const content = fs.readFileSync('compras.html', 'utf8');
const start = content.indexOf('function openForm(item){');
console.log(content.substring(start, start + 2500));
