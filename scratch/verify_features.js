const fs = require('fs');
const content = fs.readFileSync('compras.html', 'utf8');
console.log('File length:', content.length);
console.log('setupCombobox present:', content.includes('function setupCombobox'));
console.log('getPurchaseMeasures present:', content.includes('function getPurchaseMeasures'));
console.log('DEFAULT_MEASURES present:', content.includes('DEFAULT_MEASURES'));
console.log('cf-client present:', content.includes('id="cf-client"'));
console.log('ci-measure present:', content.includes('ci-measure'));
