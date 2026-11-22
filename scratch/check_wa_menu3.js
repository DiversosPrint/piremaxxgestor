const fs = require('fs');
const content = fs.readFileSync('menu-lateral.js', 'utf8');
const start = content.indexOf('window.openPiremaxxWhatsAppModal');
console.log(content.substring(start + 3500, start + 7000));
