const fs = require('fs');
const content = fs.readFileSync('venda-pdf.html', 'utf8');
console.log(content.substring(0, 1500));
