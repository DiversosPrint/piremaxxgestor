const fs = require('fs');
const vm = require('vm');

const code = `
function esc(v){
  return String(v == null ? '' : v).replace(/[&<>"']/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

function getPurchaseMeasures() {
  var list = [];
  try {
    list = JSON.parse(localStorage.getItem('piremaxx_medidas_compras') || '[]');
  } catch(e) {}
  return list;
}

console.log('Functions compile cleanly');
`;

new vm.Script(code);
console.log('Test passed successfully!');
