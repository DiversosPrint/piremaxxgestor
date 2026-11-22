const fs = require('fs');

const raw = fs.readFileSync('scratch/new_collections_block.js', 'utf8');

// Find the code between const block = ` and `;
const startMarker = 'const block = `';
const startIndex = raw.indexOf(startMarker) + startMarker.length;
const endIndex = raw.lastIndexOf('`;');

const browserJs = raw.substring(startIndex, endIndex).trim();

// Now update compras.html
const html = fs.readFileSync('compras.html', 'utf8');
const lines = html.split('\n');

const before = lines.slice(0, 423).join('\n'); // up to line 423 (</style>)
// Find where the block ends in compras.html: line that has </script> followed by the delegation script
// Let's locate the marker in compras.html
const startScript = html.indexOf('<script>\nconst fs = require(\'fs\');');
const endMarker = '</script>\n<script>\n/* Garante o acionamento do formulário completo mesmo após a reconstrução da barra. */';

let updatedHtml = '';
if (startScript !== -1) {
  const endScript = html.indexOf(endMarker);
  const part1 = html.substring(0, startScript);
  const part2 = html.substring(endScript);
  updatedHtml = part1 + '<script>\n' + browserJs + '\n' + part2;
} else {
  console.error('startScript not found!');
  process.exit(1);
}

fs.writeFileSync('compras.html', updatedHtml, 'utf8');
console.log('Cleaned compras.html successfully!');
