const http = require('http');
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATABASE_URL = process.env.DATABASE_URL;
let pool;

function getPool() {
  if (!pool && DATABASE_URL) pool = mysql.createPool(DATABASE_URL);
  return pool;
}

async function ensureTable() {
  const db = getPool();
  if (!db) return;
  await db.execute(`CREATE TABLE IF NOT EXISTS piremaxx_app_state (
    state_key VARCHAR(190) NOT NULL PRIMARY KEY,
    state_json LONGTEXT NOT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
}

const allowedKey = key => /^(piremaxx_|localSales$|localProducts$)/.test(key);

async function readState() {
  const db = getPool();
  if (!db) return {};
  const [rows] = await db.execute('SELECT state_key, state_json FROM piremaxx_app_state');
  const state = {};
  for (const row of rows) {
    try { state[row.state_key] = JSON.parse(row.state_json); } catch (_) {}
  }
  return state;
}

async function writeState(state) {
  const db = getPool();
  if (!db) throw new Error('DATABASE_URL is not configured');
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    for (const [key, value] of Object.entries(state || {})) {
      if (!allowedKey(key)) continue;
      await connection.execute(
        `INSERT INTO piremaxx_app_state (state_key, state_json) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE state_json = VALUES(state_json)`,
        [key, JSON.stringify(value)]
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally { connection.release(); }
}

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(data);
}

function inject(html) {
  if (html.includes('/sync-client.js')) return html;
  const tag = '<script src="/sync-client.js"></script>';
  return html.includes('</head>') ? html.replace('</head>', `${tag}</head>`) : `${tag}${html}`;
}

async function handler(req, res) {
  try {
    if (req.url === '/api/state' && req.method === 'GET') return json(res, 200, { state: await readState() });
    if (req.url === '/api/state' && req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk; if (body.length > 5_000_000) req.destroy(); });
      req.on('end', async () => {
        try { await writeState(JSON.parse(body).state || {}); json(res, 200, { ok: true }); }
        catch (error) { json(res, 500, { ok: false, error: 'state_write_failed' }); }
      });
      return;
    }

    const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
    const requested = pathname === '/' ? '/index.html' : pathname;
    const file = path.resolve(ROOT, `.${requested}`);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return json(res, 404, { error: 'not_found' });
    const ext = path.extname(file).toLowerCase();
    const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
    let content = fs.readFileSync(file);
    if (ext === '.html') content = Buffer.from(inject(content.toString('utf8')));
    res.writeHead(200, { 'Content-Type': `${types[ext] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-store' });
    res.end(content);
  } catch (_) { json(res, 500, { error: 'server_error' }); }
}

ensureTable().catch(() => {});
http.createServer(handler).listen(PORT, () => console.log(`Piremaxx server listening on ${PORT}`));
