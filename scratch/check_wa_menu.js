const fs = require('fs');
const content = fs.readFileSync('menu-lateral.js', 'utf8');
const start = content.indexOf('openPiremaxxWhatsAppModal');
console.log(content.substring(start - 50, start + 1800));
