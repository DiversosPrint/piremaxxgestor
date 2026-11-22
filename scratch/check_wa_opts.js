const fs = require('fs');
const content = fs.readFileSync('menu-lateral.js', 'utf8');
const start = content.indexOf('const overlay = document.createElement(\'div\');');
console.log(content.substring(start, start + 2500));
