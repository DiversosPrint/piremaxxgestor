const fs = require('fs');

let html = fs.readFileSync('compras.html', 'utf8');

// Replace style.textContent=\` with style.textContent=`
html = html.replace('style.textContent=\\`', 'style.textContent=`');
html = html.replace('\\`;\n    document.head.appendChild(style);', '`;\n    document.head.appendChild(style);');

fs.writeFileSync('compras.html', html, 'utf8');
console.log('Fixed backticks in compras.html!');
