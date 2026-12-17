// Persistência do estado do Piremaxx Gestor no MySQL (Hostinger).
//
// Quando DATABASE_URL está definida no ambiente, o estado inteiro do
// sistema (o mesmo JSON que antes ia para o database.json) fica guardado
// numa tabela única, piremaxx_state, linha id=1. Assim os dados sobrevivem
// a deploy/reinício e são os mesmos para todos os aparelhos — sem banco
// configurado, cada instância/aparelho enxergava só os próprios dados.
//
// Sem DATABASE_URL, este módulo fica desativado e o server.js continua
// usando o database.json (desenvolvimento local/testes).
// Nenhuma credencial fica no código: tudo vem de process.env.DATABASE_URL.

// Hostinger exposes MySQL credentials with different names depending on the
// application/runtime setup. Normalize the common variants here so the app
// does not silently fall back to a per-process JSON file (which makes each
// device see a different set of sales when the deploy has more than one
// instance).
function resolveDatabaseUrl() {
  const direct = [
    process.env.DATABASE_URL,
    process.env.MYSQL_URL,
    process.env.MYSQL_URI,
    process.env.MYSQL_CONNECTION_STRING
  ].find(value => String(value || '').trim());
  if (direct) return String(direct).trim();

  const host = String(process.env.MYSQL_HOST || '').trim();
  const user = String(process.env.MYSQL_USER || '').trim();
  const password = String(process.env.MYSQL_PASSWORD || '').trim();
  const database = String(process.env.MYSQL_DATABASE || '').trim();
  if (!host || !user || !database) return '';

  const port = String(process.env.MYSQL_PORT || '3306').trim();
  const auth = `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`;
  return `mysql://${auth}${host}:${port}/${encodeURIComponent(database)}`;
}

const DATABASE_URL = resolveDatabaseUrl();

let pool = null;

function isEnabled() {
  return Boolean(DATABASE_URL);
}

function getPool() {
  if (!isEnabled()) return null;
  if (!pool) {
    // require preguiçoso: sem DATABASE_URL o mysql2 nem é carregado,
    // então o modo arquivo funciona mesmo sem a dependência instalada.
    const mysql = require('mysql2/promise');
    const parsed = new URL(DATABASE_URL);
    const database = decodeURIComponent(String(parsed.pathname || '').replace(/^\/+/, ''));
    pool = mysql.createPool({
      host: parsed.hostname,
      port: Number(parsed.port || 3306),
      user: decodeURIComponent(parsed.username || ''),
      password: decodeURIComponent(parsed.password || ''),
      database,
      connectionLimit: 5,
      waitForConnections: true,
      enableKeepAlive: true,
      charset: 'utf8mb4'
    });
  }
  return pool;
}

async function ensureTable(conn) {
  await conn.query(
    'CREATE TABLE IF NOT EXISTS piremaxx_state (' +
      'id TINYINT NOT NULL PRIMARY KEY, ' +
      'data LONGTEXT NOT NULL, ' +
      'updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ' +
        'ON UPDATE CURRENT_TIMESTAMP' +
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
  );
}

// Retorna a string JSON do estado gravado, ou null se ainda não há linha.
async function loadState() {
  const p = getPool();
  if (!p) return null;
  const conn = await p.getConnection();
  try {
    await ensureTable(conn);
    const [rows] = await conn.query(
      'SELECT data FROM piremaxx_state WHERE id = 1 LIMIT 1'
    );
    if (!rows || !rows.length) return null;
    const data = rows[0].data;
    return typeof data === 'string' ? data : String(data || '');
  } finally {
    conn.release();
  }
}

// Grava (insert ou update) o estado inteiro na linha id=1.
async function saveState(serialized) {
  const p = getPool();
  if (!p) return false;
  const conn = await p.getConnection();
  try {
    await ensureTable(conn);
    await conn.query(
      'INSERT INTO piremaxx_state (id, data) VALUES (1, ?) ' +
        'ON DUPLICATE KEY UPDATE data = VALUES(data)',
      [serialized]
    );
    return true;
  } finally {
    conn.release();
  }
}

async function close() {
  if (pool) {
    const p = pool;
    pool = null;
    await p.end();
  }
}

module.exports = { isEnabled, loadState, saveState, close };
