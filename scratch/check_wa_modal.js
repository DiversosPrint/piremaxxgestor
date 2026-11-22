const fs = require('fs');
fs.readdirSync('.').forEach(f => {
  if (f.endsWith('.js') || f.endsWith('.html')) {
    const c = fs.readFileSync(f, 'utf8');
    if (c.includes('openPiremaxxWhatsAppModal')) {
      console.log('Found in:', f);
    }
  }
});
