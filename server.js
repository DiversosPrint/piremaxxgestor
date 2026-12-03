const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const root = __dirname;
const port = Number(process.env.PORT || 3000);
const ASSET_VERSION = '64';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

const BLOCKED_STATIC_NAMES = new Set([
  'database.json',
  'server.js',
  'package.json',
  'package-lock.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'readme.md',
  '.gitignore',
  '.env'
]);

const DEFAULT_USERS = [
  {
    id: 5,
    nome: 'ODIMAN COSTA',
    email: 'adorarpro@gmail.com',
    login: 'odiman',
    senha: '123456',
    palavrasChave: 'ODIMAN COSTA ADMIN',
    perfil: 'admin',
    permissaoLabel: 'Administrador (Acesso completo)',
    ativo: true,
    permissoes: {
      home: true, financeiro: true, vendas: true, compras: true,
      frota: true, clientes: true, produtos: true, relatorios: true,
      configuracoes: true, excluir: true, descontos: true, custos: true
    }
  },
  {
    id: 1,
    nome: 'Diego Miranda',
    email: 'diego.miranda@piremaxx.com.br',
    login: 'diego',
    senha: '123456',
    palavrasChave: 'DIEGO COMERCIAL',
    perfil: 'comercial',
    permissaoLabel: 'Comercial / Vendas',
    ativo: true,
    permissoes: {
      home: true, financeiro: true, vendas: true, compras: true,
      frota: true, clientes: true, produtos: true, relatorios: true,
      configuracoes: false, excluir: true, descontos: true, custos: true
    }
  },
  {
    id: 2,
    nome: 'Katia Maria',
    email: 'katia.castilho@piremaxx.com.br',
    login: 'katiacastilho',
    senha: '123456',
    palavrasChave: 'KATIA CASTILHO',
    perfil: 'financeiro',
    permissaoLabel: 'Financeiro',
    ativo: true,
    permissoes: {
      home: true, financeiro: true, vendas: true, compras: true,
      frota: true, clientes: true, produtos: true, relatorios: true,
      configuracoes: false, excluir: true, descontos: true, custos: true
    }
  },
  {
    id: 3,
    nome: 'Viviane Martins',
    email: 'administrativo@piremaxx.com.br',
    login: 'vivianemartins',
    senha: '123456',
    palavrasChave: 'viviane administrativo',
    perfil: 'admin',
    permissaoLabel: 'Administrador (Acesso completo)',
    ativo: true,
    permissoes: {
      home: true, financeiro: true, vendas: true, compras: true,
      frota: true, clientes: true, produtos: true, relatorios: true,
      configuracoes: true, excluir: true, descontos: true, custos: true
    }
  },
  {
    id: 4,
    nome: 'CLAUDEMIR NOGUEIRA',
    email: 'claudemir.nogueira@piremaxx.com.br',
    login: 'claudemirnogueira',
    senha: '123456',
    palavrasChave: 'claudemir nogueira',
    perfil: 'comercial',
    permissaoLabel: 'Comercial / Vendas',
    ativo: true,
    permissoes: {
      home: true, financeiro: true, vendas: true, compras: true,
      frota: true, clientes: true, produtos: true, relatorios: true,
      configuracoes: false, excluir: false, descontos: true, custos: false
    }
  }
];

const SESSION_COOKIE = 'pmx_session';
const SESSION_TTL_DEFAULT_MS = 12 * 60 * 60 * 1000;
const SESSION_TTL_REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;
const sessions = new Map();

function sanitizeUser(u) {
  if (!u || typeof u !== 'object') return null;
  const copy = Object.assign({}, u);
  delete copy.senha;
  return copy;
}

function timingSafeEqualStr(a, b) {
  const ha = crypto.createHash('sha256').update(String(a || '')).digest();
  const hb = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function parseCookies(req) {
  const out = {};
  const raw = String((req.headers && req.headers.cookie) || '');
  raw.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx <= 0) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch (e) { out[k] = v; }
  });
  return out;
}

function isSecureRequest(req) {
  const xfProto = String((req.headers && req.headers['x-forwarded-proto']) || '').toLowerCase();
  return xfProto === 'https' || Boolean(req.socket && req.socket.encrypted);
}

function setSessionCookie(req, res, token, remember) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax'
  ];
  if (remember) {
    parts.push(`Max-Age=${Math.floor(SESSION_TTL_REMEMBER_MS / 1000)}`);
  }
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req, res) {
  const parts = [
    `${SESSION_COOKIE}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0'
  ];
  if (isSecureRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function getAuthSession(req) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return entry;
}

function isAdminUser(user) {
  return Boolean(user && (user.perfil === 'admin' || (user.permissoes && user.permissoes.configuracoes === true)));
}

function applyCors(req, res, methods, extraHeaders) {
  const origin = req.headers && req.headers.origin;
  const host = req.headers && req.headers.host;
  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host === host) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
      }
    } catch (e) {}
  }
  res.setHeader('Access-Control-Allow-Methods', methods || 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', extraHeaders || 'Content-Type');
}

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(obj));
}

function readRequestBuffer(req, res, maxBytes, onDone) {
  const chunks = [];
  let total = 0;
  let aborted = false;

  req.on('data', chunk => {
    if (aborted) return;
    total += chunk.length;
    if (total > maxBytes) {
      aborted = true;
      sendJson(res, 413, { ok: false, Erro: true, error: 'Payload excede o limite permitido.', Descricao: 'Payload excede o limite permitido.' });
      req.resume();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', () => {
    if (aborted) return;
    onDone(Buffer.concat(chunks));
  });

  req.on('error', () => {
    if (aborted) return;
    aborted = true;
    if (!res.headersSent) {
      sendJson(res, 400, { ok: false, error: 'Erro ao ler corpo da requisição.' });
    }
  });
}

function isAllowedGcrUrl(targetUrl) {
  if (!targetUrl || (targetUrl.protocol !== 'https:' && targetUrl.protocol !== 'http:')) return false;
  const defaultBase = String(process.env.GCR_BASE_URL || 'https://gcr.dwith.click/web/apigcr').trim();
  const allowedHosts = new Set(['gcr.dwith.click']);
  try {
    const defHost = new URL(defaultBase).hostname.toLowerCase();
    if (defHost) allowedHosts.add(defHost);
  } catch (e) {}
  String(process.env.GCR_ALLOWED_HOSTS || '')
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(Boolean)
    .forEach(h => allowedHosts.add(h));

  const host = String(targetUrl.hostname || '').toLowerCase();
  if (!host || !allowedHosts.has(host)) return false;

  // Reject private/loopback/link-local hosts explicitly
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    /^fc|^fd|^fe80:/i.test(host)
  ) {
    return false;
  }
  return true;
}

const menuItems = [
  ['home', 'Indicadores', 'index.html', 'icons8-home-48.png', 'dashboard-link'],
  ['financeiro', 'Financeiro', 'financeiro.html', 'icons8-financial-64.png', 'finance-link'],
  ['vendas', 'Vendas', 'vendas.html', 'icons8-buy-for-cash-48.png', ''],
  ['compras', 'Compras', 'compras.html', 'icons8-buy-48.png', ''],
  ['frota', 'Frota', 'frota.html', 'icons8-shipped-48.png', ''],
  ['clientes', 'Contatos', 'clientes.html', 'icons8-budget-48.png', ''],
  ['produtos', 'Produtos', 'produtos.html', 'icons8-product-48.png', ''],
  ['boletos', 'Boletos', '#', 'icons8-boleto-bancário-48.png', ''],
  ['cobrancas', 'Cobranças', '#', 'icons8-billing-32.png', ''],
  ['pix', 'Pix', 'pix.html', 'icons8-pix-48.png', ''],
  ['fiscal', 'NF-e / Fiscal', '#', 'icons8-fiscal-50.png', ''],
  ['relatorios', 'Relatórios', 'relatorios.html', 'icons8-business-report-94.png', ''],
  ['configuracoes', 'Configurações', 'configuracoes.html', 'icons8-settings-48.png', '']
];

function getActiveMenuKey(pageName) {
  const p = (pageName || 'index.html').toLowerCase();
  if (p === 'financeiro.html' || p === 'financeiro-pagamentos.html') return 'financeiro';
  if (p === 'frota.html') return 'frota';
  if (p === 'vendas.html') return 'vendas';
  if (p === 'compras.html') return 'compras';
  if (p === 'clientes.html' || p === 'novo-cliente.html' || p === 'novo-comprador.html') return 'clientes';
  if (p === 'produtos.html' || p === 'novo-produto.html' || p === 'novo-servico.html') return 'produtos';
  if (p === 'pix.html') return 'pix';
  if (p === 'relatorios.html') return 'relatorios';
  if (p === 'configuracoes.html' || p === 'usuarios.html' || p === 'conta-usuarios.html') return 'configuracoes';
  return 'home';
}

function buildCanonicalSidebar(pageName) {
  const active = getActiveMenuKey(pageName);
  const links = menuItems.map(x =>
    `<a class="${x[4]} ${x[0] === active ? 'active' : ''}" href="${x[2]}" data-menu-key="${x[0]}"><img src="public/icons/${x[3]}" alt=""><b>${x[1]}</b></a>`
  ).join('');
  return `<aside class="sidebar shared-sidebar" data-rendered="1"><div class="brand"><strong>Piremaxx Gestor</strong><small>Plano profissional</small></div><nav>${links}<a href="#" data-menu-key="backup" class="admin-only-feature"><span>💾</span><b>Backup / Dados</b></a><a href="#" data-menu-key="suporte"><span>❔</span><b>Suporte online</b></a></nav></aside>`;
}

const criticalFirstPaintCSS = `<style id="standard-layout-first-paint">.hidden{display:none!important}@media screen and (min-width: 769px){body .sidebar.shared-sidebar,body .sidebar{position:fixed!important;top:0!important;left:0!important;width:143px!important;min-width:143px!important;height:100vh!important;min-height:100vh!important;z-index:90!important;background:#344952!important}body .sidebar.shared-sidebar .brand,body .sidebar .brand{display:block!important;visibility:visible!important;width:143px!important;height:49px!important;min-height:49px!important;background-color:#eee!important;background-image:url("public/logo.webp")!important;background-position:center center!important;background-repeat:no-repeat!important;background-size:auto 26px!important;font-size:0!important;color:transparent!important;padding:0!important;margin:0!important}body .topbar .brand-mini,body .products-topbar .brand-mini{display:block!important;width:133px!important;min-width:133px!important;height:49px!important;min-height:49px!important;background-image:url("public/logo.png")!important;background-position:center center!important;background-repeat:no-repeat!important;background-size:auto 26px!important;font-size:0!important;color:transparent!important}body .sidebar.shared-sidebar nav a,body .sidebar nav a{height:31px!important;min-height:31px!important;display:flex!important;align-items:center!important;padding:9px 13px!important;color:#fff!important;text-decoration:none!important;font-size:12px!important;line-height:13px!important}body .sidebar.shared-sidebar nav a>img,body .sidebar nav a>img{width:16px!important;height:16px!important;max-width:16px!important;max-height:16px!important;object-fit:contain!important;margin-right:8px!important}body .sidebar.shared-sidebar nav a>span,body .sidebar nav a>span{width:16px!important;margin-right:8px!important;text-align:center!important}body .sidebar.shared-sidebar nav a b,body .sidebar nav a b{margin-left:0!important}body .sidebar.shared-sidebar nav a.active,body .sidebar.shared-sidebar nav a:hover,body .sidebar nav a.active,body .sidebar nav a:hover{background:#263840!important}body main{margin-left:143px!important;width:calc(100% - 143px)!important;padding:0!important;padding-top:98px!important}body main>.topbar,body main>.products-topbar{position:fixed!important;left:143px!important;top:0!important;width:calc(100% - 143px)!important;height:49px!important;min-height:49px!important;padding:0 10px!important;z-index:85!important;background:#eee!important;display:flex!important;align-items:center!important}body main>.titlebar,body main>.clients-title,body main>.purchase-header,body main>.dashboard-title,body main>.finance-title,body main>.fleet-title,body main>.products-title,body main>.reports-title,body main>.config-title{position:fixed!important;left:143px!important;top:49px!important;width:calc(100% - 143px)!important;height:49px!important;min-height:49px!important;z-index:80!important;background-color:#5e7d89!important;background-image:none!important;opacity:1!important}body .finance-form-overlay,body .transfer-form-overlay,body .recurrence-form-overlay,body .receipt-form-overlay,body .receipt-history-overlay,body .conciliation-upload-overlay,body .stock-adjust-modal,body .account-modal{left:143px!important;top:49px!important;right:0!important;bottom:0!important;width:calc(100% - 143px)!important;height:calc(100vh - 49px)!important;z-index:82!important}body .client-tabs{display:flex!important;align-items:flex-start!important;height:38px!important;min-height:38px!important;border-bottom:1px solid #20a9a8!important;margin:0!important}body .client-tabs button{height:38px!important;min-height:38px!important;box-sizing:border-box!important;padding:10px 16px!important;margin:0 4px 0 0!important;font-size:12px!important;line-height:18px!important;border-radius:4px 4px 0 0!important}}body .sales-tab-icon,body .finance-tab-icon,body .purchase-tab-icon,body .client-tabs button img,body .product-tabs button img{width:15px!important;height:15px!important;max-width:15px!important;max-height:15px!important;object-fit:contain!important;flex:0 0 15px!important}body .local-action-icon,body .finance-action-icon,body .purchase-action-icon,body .toolbar-icon{width:18px!important;height:18px!important;max-width:18px!important;max-height:18px!important;object-fit:contain!important}</style>`;

const dbFile = process.env.DB_FILE
  ? path.resolve(process.env.DB_FILE)
  : (process.env.DATA_DIR
      ? path.join(path.resolve(process.env.DATA_DIR), 'database.json')
      : path.join(root, 'database.json'));
try {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
} catch (e) {}
let lastGoodDB = null;

function readServerDB(options) {
  const strict = Boolean(options && options.strict);
  if (!fs.existsSync(dbFile)) {
    lastGoodDB = {};
    return {};
  }
  try {
    const raw = fs.readFileSync(dbFile, 'utf8');
    const parsed = JSON.parse(raw || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Formato inválido em database.json');
    }
    lastGoodDB = parsed;
    return Object.assign({}, parsed);
  } catch (err) {
    if (strict) throw err;
    if (lastGoodDB) return Object.assign({}, lastGoodDB);
    throw err;
  }
}

function writeServerDB(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Dados inválidos para persistência no banco.');
  }
  const serialized = JSON.stringify(data, null, 2);
  const tmpFile = `${dbFile}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  try {
    fs.writeFileSync(tmpFile, serialized, 'utf8');
    fs.renameSync(tmpFile, dbFile);
    lastGoodDB = Object.assign({}, data);
  } catch (err) {
    try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch (e) {}
    throw err;
  }
}

function getUsersListFromDB(db) {
  try {
    const parsed = JSON.parse(db.piremaxx_usuarios || '[]');
    if (Array.isArray(parsed) && parsed.length) return parsed;
  } catch (e) {}
  return DEFAULT_USERS.map(u => Object.assign({}, u, { permissoes: Object.assign({}, u.permissoes) }));
}

function parseArr(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

const FINANCE_STORE_MAP = {
  receivables: ['piremaxx_contas_receber', 'deletedReceivableCodes'],
  payables: ['piremaxx_contas_pagar', 'deletedPayableCodes'],
  transfers: ['piremaxx_transferencias', 'deletedTransferCodes'],
  recurrence: ['piremaxx_recorrencias', 'deletedRecurrenceCodes'],
  receipts: ['piremaxx_recibos', 'deletedReceiptCodes'],
  conciliation: ['piremaxx_conciliacoes', 'deletedConciliationCodes']
};

const server = http.createServer((req, res) => {
  let requested;
  try {
    requested = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch (err) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request: invalid URL encoding');
    return;
  }

  // ---- Auth endpoints ----
  if (requested === '/api/auth/login') {
    applyCors(req, res, 'POST, OPTIONS', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }

    readRequestBuffer(req, res, 64 * 1024, buf => {
      try {
        const payload = JSON.parse(buf.toString('utf8') || '{}');
        const rawLogin = String(payload.login || payload.username || '').trim().toLowerCase().replace(/\s+/g, '');
        const rawPass = String(payload.password || payload.senha || '').trim();
        const remember = Boolean(payload.remember);

        if (!rawLogin || !rawPass) {
          sendJson(res, 400, { ok: false, error: 'Informe o usuário e a senha.' });
          return;
        }

        const db = readServerDB({ strict: true });
        const users = getUsersListFromDB(db);
        const matched = users.find(u =>
          String(u.login || '').toLowerCase().replace(/\s+/g, '') === rawLogin ||
          String(u.email || '').toLowerCase().trim() === rawLogin ||
          String(u.nome || '').toLowerCase().replace(/\s+/g, '') === rawLogin
        );

        if (!matched) {
          sendJson(res, 401, { ok: false, error: 'Usuário não encontrado. Verifique o login ou e-mail informado.' });
          return;
        }
        if (matched.ativo === false) {
          sendJson(res, 403, { ok: false, error: 'O acesso deste usuário está bloqueado pelo administrador.' });
          return;
        }

        const expectedPass = String(matched.senha || '123456');
        if (!timingSafeEqualStr(rawPass, expectedPass)) {
          sendJson(res, 401, { ok: false, error: 'Senha incorreta. Tente novamente.' });
          return;
        }

        let avatarUrl = matched.avatar || '';
        try {
          const avMap = JSON.parse(db.piremaxx_avatares || '{}');
          if (avMap && avMap[String(matched.login || '').toLowerCase()]) {
            avatarUrl = avMap[String(matched.login || '').toLowerCase()];
          }
        } catch (e) {}

        const safeUser = sanitizeUser(matched);
        safeUser.avatar = avatarUrl;

        const token = crypto.randomBytes(32).toString('hex');
        const ttl = remember ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_DEFAULT_MS;
        sessions.set(token, {
          token,
          user: safeUser,
          remember,
          expiresAt: Date.now() + ttl
        });
        setSessionCookie(req, res, token, remember);

        sendJson(res, 200, {
          ok: true,
          user: safeUser,
          remember
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: 'Erro interno ao autenticar: ' + String(err.message || err) });
      }
    });
    return;
  }

  if (requested === '/api/auth/logout') {
    applyCors(req, res, 'POST, OPTIONS', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    const cookies = parseCookies(req);
    if (cookies[SESSION_COOKIE]) sessions.delete(cookies[SESSION_COOKIE]);
    clearSessionCookie(req, res);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (requested === '/api/auth/session') {
    applyCors(req, res, 'GET, OPTIONS', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    const sess = getAuthSession(req);
    if (!sess) {
      sendJson(res, 401, { authenticated: false });
      return;
    }
    sendJson(res, 200, { authenticated: true, user: sess.user, remember: sess.remember });
    return;
  }

  if (requested === '/api/auth/change-password') {
    applyCors(req, res, 'POST, OPTIONS', 'Content-Type');
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
    if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }
    const sess = getAuthSession(req);
    if (!sess) { sendJson(res, 401, { ok: false, error: 'Sessão expirada ou não autenticada.' }); return; }

    readRequestBuffer(req, res, 64 * 1024, buf => {
      try {
        const payload = JSON.parse(buf.toString('utf8') || '{}');
        const currentPassword = String(payload.currentPassword || '').trim();
        const newPassword = String(payload.newPassword || '').trim();
        const nome = String(payload.nome || '').trim();
        const email = String(payload.email || '').trim();
        const newLogin = String(payload.login || '').trim().toLowerCase().replace(/\s+/g, '');

        const db = readServerDB({ strict: true });
        const users = getUsersListFromDB(db);
        const idx = users.findIndex(u =>
          Number(u.id) === Number(sess.user.id) ||
          String(u.login || '').toLowerCase() === String(sess.user.login || '').toLowerCase()
        );
        if (idx < 0) {
          sendJson(res, 404, { ok: false, error: 'Usuário não encontrado.' });
          return;
        }
        if (newPassword) {
          if (!currentPassword || !timingSafeEqualStr(currentPassword, String(users[idx].senha || '123456'))) {
            sendJson(res, 403, { ok: false, error: 'Senha atual incorreta.' });
            return;
          }
          if (newPassword.length < 4) {
            sendJson(res, 400, { ok: false, error: 'A nova senha deve ter pelo menos 4 caracteres.' });
            return;
          }
          users[idx].senha = newPassword;
        }
        if (nome) users[idx].nome = nome;
        if (email) users[idx].email = email;
        if (newLogin && newLogin !== String(users[idx].login || '').toLowerCase()) {
          const dup = users.some((u, i) => i !== idx && String(u.login || '').toLowerCase() === newLogin);
          if (dup) {
            sendJson(res, 409, { ok: false, error: 'Já existe um usuário com este login.' });
            return;
          }
          users[idx].login = newLogin;
        }

        db.piremaxx_usuarios = JSON.stringify(users);
        writeServerDB(db);
        sess.user = sanitizeUser(users[idx]);
        sendJson(res, 200, { ok: true, user: sess.user });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: String(err.message || err) });
      }
    });
    return;
  }

  // ---- Short public link handler (/v/:code?k=...) — uses 200 HTML replace so Service Workers never fail on 302 ----
  const shortSaleMatch = requested.match(/^\/v\/([^/]+)$/);
  if (shortSaleMatch && req.method === 'GET') {
    const codeParam = decodeURIComponent(shortSaleMatch[1] || '').trim();
    const qUrl = new URL(req.url || '/', 'http://localhost');
    const keyParam = String(qUrl.searchParams.get('k') || qUrl.searchParams.get('key') || '').trim();
    const target = '/venda-pdf.html?code=' + encodeURIComponent(codeParam) + (keyParam ? ('&key=' + encodeURIComponent(keyParam)) : '');
    const html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Abrindo pedido...</title><script>location.replace(' + JSON.stringify(target) + ');</script><meta http-equiv="refresh" content="0;url=' + target.replace(/"/g, '&quot;') + '"></head><body style="font-family:sans-serif;padding:24px;color:#243746">Abrindo pedido...</body></html>';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return;
  }

  // ---- Public read-only single sale endpoint for WhatsApp PDF links ----
  if (requested === '/api/public-sale' && req.method === 'GET') {
    try {
      const qUrl = new URL(req.url || '/', 'http://localhost');
      const codeParam = String(qUrl.searchParams.get('code') || '').trim();
      const keyParam = String(qUrl.searchParams.get('key') || qUrl.searchParams.get('k') || '').trim();
      if (!codeParam || !keyParam) {
        sendJson(res, 400, { ok: false, error: 'Parâmetros inválidos.' });
        return;
      }
      const digits = codeParam.replace(/\D/g, '') || '3300';
      const expectedKey = 'pmx.' + digits.padStart(4, '0') + '.d8a4';
      if (!timingSafeEqualStr(keyParam, expectedKey)) {
        sendJson(res, 403, { ok: false, error: 'Chave inválida.' });
        return;
      }
      const db = readServerDB();
      const kindParam = String(qUrl.searchParams.get('kind') || '').trim().toLowerCase();
      let sale = null;
      if (kindParam === 'compra') {
        const purchasesList = parseArr(db.piremaxx_compras);
        const pHit = purchasesList.find(p => String(p && p.code || '').trim() === codeParam)
          || purchasesList.find(p => Number(p && p.code) === Number(codeParam));
        if (pHit) {
          const parseMoneyVal = v => typeof v === 'number' ? v : (Number(String(v || '0').replace(/\./g, '').replace(',', '.')) || 0);
          sale = {
            code: String(pHit.code || codeParam),
            voucher: pHit.voucher || '',
            type: pHit.type === 'Orçamento' ? 'Orçamento de Compra' : 'Compra',
            client: pHit.supplier || 'Fornecedor',
            vendor: pHit.buyer || 'Comprador Piremaxx',
            date: pHit.date || '',
            status: pHit.status || 'Finalizada',
            total: Number(pHit.totalNum) || parseMoneyVal(pHit.total),
            notes: pHit.notes || pHit.note || '',
            items: Array.isArray(pHit.items) ? pHit.items.map(it => ({
              type: 'Produto',
              name: it.product || it.name || 'Produto',
              qty: Number(String(it.quantity ?? it.qty ?? 1).replace(',', '.')) || 1,
              price: parseMoneyVal(it.unit ?? it.price ?? 0),
              discount: parseMoneyVal(it.discount ?? 0)
            })) : [],
            financial: Array.isArray(pHit.installments) ? pHit.installments.map(ins => ({
              value: parseMoneyVal(ins.value),
              date: ins.date || pHit.date || '',
              method: ins.paymentMethod || ins.method || 'Dinheiro',
              status: ins.status || 'A pagar'
            })) : []
          };
        }
      }
      if (!sale) {
        const salesList = parseArr(db.localSales);
        sale = salesList.find(s => String(s && s.code || '').trim() === codeParam)
          || salesList.find(s => Number(s && s.code) === Number(codeParam));
      }
      if (!sale) {
        sendJson(res, 404, { ok: false, error: 'Pedido não encontrado.' });
        return;
      }
      const enrichedSale = Object.assign({}, sale);
      if (enrichedSale.client && !enrichedSale.clientPhone && !enrichedSale.clientAddress) {
        const rawClient = String(enrichedSale.client).trim();
        const normClient = rawClient.toLowerCase();
        const cleanClient = normClient.replace(/^\d+\s*[-–|]\s*/, '').replace(/\s*\|\s*\d+$/, '').trim();
        const cMatch = rawClient.match(/^(\d+)\s*[-–|]/) || rawClient.match(/\|\s*(\d+)$/);
        const targetCode = cMatch ? String(cMatch[1]).trim() : '';
        const contactsPool = [
          ...parseArr(db.piremaxx_contatos),
          ...parseArr(db.piremaxx_fornecedores),
          ...parseArr(db.piremaxx_clientes_compras)
        ];
        const hitC = contactsPool.find(x => {
          if (!x || typeof x !== 'object') return false;
          const xCode = String(x.codigo || x.code || '').trim();
          if (targetCode && xCode && xCode === targetCode) return true;
          const dados = x.dados && typeof x.dados === 'object' ? x.dados : {};
          const names = [x.nome, x.name, x.fantasia, x.fantasy, dados['Nome'], dados['Nome fantasia']]
            .map(v => String(v || '').trim().toLowerCase()).filter(Boolean);
          return names.some(n => n === normClient || n === cleanClient || (cleanClient.length >= 4 && (n.includes(cleanClient) || cleanClient.includes(n))));
        });
        if (hitC) {
          const dados = hitC.dados && typeof hitC.dados === 'object' ? hitC.dados : {};
          const endObj = hitC.endereco && typeof hitC.endereco === 'object' ? hitC.endereco : {};
          enrichedSale.clientPhone = String(hitC.telefone || hitC.celular || hitC.fones || hitC.phones || hitC.phone || dados['Telefone(s)'] || dados['Telefone'] || '').trim();
          enrichedSale.clientEmail = String(hitC.email || dados['E-mail(s)'] || dados['E-mail'] || '').trim();
          enrichedSale.clientAddress = String((typeof hitC.endereco === 'string' ? hitC.endereco : '') || endObj['Endereço'] || endObj.endereco || endObj.logradouro || hitC.address || hitC.logradouro || '').trim();
          enrichedSale.clientNumber = String(hitC.numero || hitC.number || endObj['Número'] || endObj.numero || '').trim();
          enrichedSale.clientComplement = String(hitC.complemento || hitC.complement || endObj['Complemento'] || endObj.complemento || '').trim();
          enrichedSale.clientNeighborhood = String(hitC.bairro || hitC.neighborhood || endObj['Bairro'] || endObj.bairro || '').trim();
          enrichedSale.clientCity = String(hitC.cidade || hitC.city || endObj['Cidade'] || endObj.cidade || '').trim();
          enrichedSale.clientState = String(hitC.uf || hitC.estado || hitC.state || endObj['Estado'] || endObj.uf || '').trim();
          enrichedSale.clientZip = String(hitC.cep || hitC.zip || endObj['CEP'] || endObj.cep || '').trim();
        }
      }
      const returnsList = parseArr(db.localReturns).filter(r =>
        String(r && r.saleCode || '').trim() === String(sale.code || '').trim() ||
        String(r && r.code || '').startsWith('DEV-' + String(sale.code || '').trim() + '-')
      );
      let printConfig = null;
      try {
        const rawCfg = typeof db.piremaxx_config_geral === 'string'
          ? JSON.parse(db.piremaxx_config_geral || 'null')
          : db.piremaxx_config_geral;
        if (rawCfg && typeof rawCfg === 'object') {
          printConfig = {
            cabecalho: rawCfg.cabecalho || '',
            logomarca: rawCfg.logomarca || '',
            modoImpressao: rawCfg.modoImpressao || 'egestor'
          };
        }
      } catch (e) {}
      const logo = typeof db.piremaxx_logomarca_impressao === 'string' ? db.piremaxx_logomarca_impressao : '';
      sendJson(res, 200, { ok: true, sale: enrichedSale, returns: returnsList, printConfig, logo });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: 'Erro ao carregar pedido.' });
    }
    return;
  }

  // ---- Require session for all remaining /api/* routes ----
  if (requested.startsWith('/api/')) {
    applyCors(req, res, 'GET, POST, OPTIONS', 'Content-Type, Authorization, X-GCR-Base-Url');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const authSess = getAuthSession(req);
    if (!authSess) {
      sendJson(res, 401, { ok: false, Erro: true, error: 'Sessão expirada ou não autenticada.', Descricao: 'Sessão expirada ou não autenticada.' });
      return;
    }

    // ---- /api/gcr/* proxy (SSRF-hardened, no fake fallback) ----
    if (requested.startsWith('/api/gcr/')) {
      const subPath = requested.slice('/api/gcr'.length);
      const queryIndex = (req.url || '').indexOf('?');
      const queryString = queryIndex >= 0 ? req.url.slice(queryIndex) : '';
      const defaultBase = String(process.env.GCR_BASE_URL || 'https://gcr.dwith.click/web/apigcr').trim().replace(/\/+$/, '');
      const requestedBase = String(req.headers['x-gcr-base-url'] || defaultBase).trim().replace(/\/+$/, '');

      let targetUrl;
      try {
        targetUrl = new URL(requestedBase + subPath + queryString);
      } catch (err) {
        sendJson(res, 400, { Erro: true, Descricao: 'URL base da API GCR inválida: ' + err.message });
        return;
      }

      if (!isAllowedGcrUrl(targetUrl)) {
        sendJson(res, 403, { Erro: true, Descricao: 'Domínio/URL da API GCR não permitido por política de segurança.' });
        return;
      }

      readRequestBuffer(req, res, 1 * 1024 * 1024, bodyBuffer => {
        let finalBody = bodyBuffer;
        if (subPath === '/recuperarToken' && req.method === 'POST') {
          try {
            const parsed = JSON.parse(bodyBuffer.toString('utf8') || '{}');
            const usr = String(parsed.Usuario || parsed.usuario || process.env.GCR_USER || '').trim();
            const pwd = String(parsed.Senha || parsed.senha || process.env.GCR_PASS || '').trim();
            if (!usr || !pwd) {
              sendJson(res, 400, { Erro: true, Descricao: 'Credenciais da API GCR não configuradas. Informe usuário/senha na aba Integração ou configure GCR_USER/GCR_PASS no servidor.' });
              return;
            }
            finalBody = Buffer.from(JSON.stringify({ Usuario: usr, Senha: pwd }), 'utf8');
          } catch (e) {}
        }

        const isHttps = targetUrl.protocol === 'https:';
        const transport = isHttps ? https : http;
        const forwardHeaders = {
          'Accept': 'application/json',
          'User-Agent': 'Piremaxx-Gestor-GCR/1.0'
        };
        if (req.headers['content-type']) {
          forwardHeaders['Content-Type'] = req.headers['content-type'];
        } else if (req.method === 'POST') {
          forwardHeaders['Content-Type'] = 'application/json';
        }
        if (req.headers['authorization']) {
          forwardHeaders['Authorization'] = req.headers['authorization'];
        }
        if (finalBody.length > 0) {
          forwardHeaders['Content-Length'] = finalBody.length;
        }

        const MAX_UPSTREAM_BYTES = 5 * 1024 * 1024;
        let finished = false;
        const proxyReq = transport.request(
          targetUrl,
          {
            method: req.method,
            headers: forwardHeaders,
            timeout: 15000
          },
          proxyRes => {
            const respChunks = [];
            let respBytes = 0;
            proxyRes.on('data', c => {
              if (finished) return;
              respBytes += c.length;
              if (respBytes > MAX_UPSTREAM_BYTES) {
                finished = true;
                proxyReq.destroy();
                sendJson(res, 502, { Erro: true, offline: true, Descricao: 'Resposta da API GCR excedeu o tamanho máximo permitido.' });
                return;
              }
              respChunks.push(c);
            });
            proxyRes.on('end', () => {
              if (finished) return;
              finished = true;
              const rawText = Buffer.concat(respChunks).toString('utf8');
              res.writeHead(proxyRes.statusCode || 200, {
                'Content-Type': proxyRes.headers['content-type'] || 'application/json; charset=utf-8',
                'Cache-Control': 'no-store'
              });
              res.end(rawText);
            });
          }
        );

        proxyReq.on('timeout', () => {
          proxyReq.destroy(new Error('Tempo limite excedido ao conectar na API GCR (15s).'));
        });

        proxyReq.on('error', err => {
          if (finished) return;
          finished = true;
          sendJson(res, 502, {
            Erro: true,
            offline: true,
            Descricao: 'Falha ao conectar à API GCR: ' + String((err && err.message) || 'serviço indisponível')
          });
        });

        if (finalBody.length > 0) {
          proxyReq.write(finalBody);
        }
        proxyReq.end();
      });
      return;
    }

    // ---- Atomic protocol reservation ----
    if (requested === '/api/next-protocol') {
      try {
        const db = readServerDB({ strict: true });
        const sales = parseArr(db.localSales);
        let max = 0;
        sales.forEach(s => {
          const num = Number(s && s.code);
          if (!Number.isNaN(num) && num > max) max = num;
        });
        const lastSaved = Number.parseInt(String(db.lastProtocolCode || '0'), 10) || 0;
        if (sales.length > 0 && lastSaved > max && lastSaved <= max + 20) {
          max = lastSaved;
        }
        const nextCode = String(max + 1).padStart(2, '0');
        db.lastProtocolCode = nextCode;
        writeServerDB(db);
        sendJson(res, 200, { ok: true, nextCode, maxCode: max });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: 'Erro ao reservar número de protocolo: ' + String(err.message || err) });
      }
      return;
    }

    // ---- Atomic sale receivables sync (prevents overwriting unrelated receivables) ----
    if (requested === '/api/sale-receivables-sync') {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }
      readRequestBuffer(req, res, 2 * 1024 * 1024, buf => {
        try {
          const payload = JSON.parse(buf.toString('utf8') || '{}');
          const saleCode = String(payload.saleCode || '').trim();
          const incoming = Array.isArray(payload.receivables) ? payload.receivables : [];
          const removeSale = Boolean(payload.remove);
          if (!saleCode) {
            sendJson(res, 400, { ok: false, error: 'Código da venda não informado.' });
            return;
          }

          const db = readServerDB({ strict: true });
          const current = parseArr(db.piremaxx_contas_receber);
          const delSet = new Set(parseArr(db.deletedReceivableCodes).map(x => String(x || '').trim()).filter(Boolean));
          const removedIds = [];

          const kept = current.filter(item => {
            if (!item || typeof item !== 'object') return false;
            const bySaleCode = String(item.saleCode || '').trim() === saleCode;
            const desc = String(item.description || item.descricao || '');
            const descMatch = desc.match(/(?:c[óo]digo|venda\s*#?)\s*(\d+)/i);
            const byDesc = Boolean(descMatch && String(descMatch[1]).trim() === saleCode);
            if (bySaleCode || byDesc) {
              const idStr = String(item.id ?? item.code ?? '').trim();
              if (idStr) removedIds.push(idStr);
              return false;
            }
            return true;
          });

          if (removeSale) {
            removedIds.forEach(id => delSet.add(id));
          } else {
            incoming.forEach(item => {
              if (!item || typeof item !== 'object') return;
              const idStr = String(item.id ?? item.code ?? '').trim();
              if (idStr) delSet.delete(idStr);
              kept.unshift(item);
            });
          }

          db.piremaxx_contas_receber = JSON.stringify(kept);
          db.deletedReceivableCodes = JSON.stringify(Array.from(delSet));
          writeServerDB(db);
          sendJson(res, 200, { ok: true, count: kept.length, removedIds });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: String(err.message || err) });
        }
      });
      return;
    }

    // ---- Finance pagination & balance ----
    if (requested === '/api/finance-page') {
      try {
        const params = new URL(req.url, 'http://localhost').searchParams;
        const kindParam = String(params.get('kind') || 'receivables').toLowerCase();
        const pair = FINANCE_STORE_MAP[kindParam] || FINANCE_STORE_MAP.receivables;
        const key = pair[0];
        const deletedKey = pair[1];
        const monthParam = String(params.get('month') || '').trim();
        const validMonth = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : '';
        const includeHistorical = params.get('includeHistorical') === '1' || (validMonth && validMonth < '2026-08');
        const applyMinDate = !includeHistorical && (kindParam === 'receivables' || kindParam === 'payables');
        const queryParam = String(params.get('q') || '').trim().toLowerCase();
        const requestedPage = Math.max(1, Number.parseInt(params.get('page') || '1', 10) || 1);
        const allowedPageSizes = [10, 20, 30, 40, 50, 100];
        const requestedPageSize = Number.parseInt(params.get('pageSize') || '10', 10);
        const pageSize = allowedPageSizes.includes(requestedPageSize) ? requestedPageSize : 10;
        const dateKey = value => {
          const s = String(value || '').trim();
          let m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
          if (m) return `${m[3]}-${m[2]}-${m[1]}`;
          m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
          return m ? `${m[1]}-${m[2]}-${m[3]}` : '';
        };
        const db = readServerDB();
        const loadActive = (storeK, delK, useMinDate) => {
          const arr = parseArr(db[storeK]);
          const delSet = new Set(parseArr(db[delK]).map(x => String(x || '').trim()).filter(Boolean));
          return arr.filter(item => {
            if (!item || typeof item !== 'object') return false;
            const itemId = String(item.id ?? '').trim();
            const itemCode = String(item.code ?? '').trim();
            if ((itemId && delSet.has(itemId)) || (itemCode && delSet.has(itemCode))) return false;
            if (!useMinDate) return true;
            return dateKey(item.date || item.dueDate || item.vencimento) >= '2026-08-01';
          });
        };

        const activeRecs = loadActive('piremaxx_contas_receber', 'deletedReceivableCodes', !includeHistorical);
        const activePays = loadActive('piremaxx_contas_pagar', 'deletedPayableCodes', !includeHistorical);
        const sumReceived = activeRecs.reduce((sum, item) => {
          const st = String(item.status || '');
          return /recebid[oa]?|pag[oa]|quitad/i.test(st) ? sum + (Number(item.value ?? item.valor ?? item.amount ?? 0) || 0) : sum;
        }, 0);
        const sumPaid = activePays.reduce((sum, item) => {
          const st = String(item.status || '');
          return /pag[oa]|quitad/i.test(st) ? sum + (Number(item.value ?? item.valor ?? item.amount ?? 0) || 0) : sum;
        }, 0);
        const currentBalance = Number((sumReceived - sumPaid).toFixed(2));

        let records = kindParam === 'receivables'
          ? activeRecs.slice()
          : (kindParam === 'payables' ? activePays.slice() : loadActive(key, deletedKey, applyMinDate));

        if (validMonth) {
          records = records.filter(item => dateKey(item.date || item.dueDate || item.vencimento || item.startDate).startsWith(validMonth));
        }
        if (queryParam) {
          records = records.filter(item => {
            const hay = [
              item.id, item.code, item.description, item.descricao,
              item.contact, item.contato, item.client, item.account,
              item.status, item.reference, item.origin, item.destination, item.file
            ].map(v => String(v || '')).join(' ').toLowerCase();
            return hay.includes(queryParam);
          });
        }
        records.sort((a, b) => dateKey(b.date || b.dueDate || b.vencimento || b.startDate).localeCompare(dateKey(a.date || a.dueDate || a.vencimento || a.startDate)));
        const total = records.length;
        const pages = Math.max(1, Math.ceil(total / pageSize));
        const page = Math.min(requestedPage, pages);
        const items = records.slice((page - 1) * pageSize, page * pageSize);
        const pageTotal = items.reduce((sum, item) => sum + (Number(item.value ?? item.valor ?? item.amount ?? 0) || 0), 0);
        sendJson(res, 200, {
          items,
          total,
          page,
          pageSize,
          pages,
          pageTotal,
          currentBalance,
          month: validMonth,
          monthFiltered: true
        });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: String(err.message || err) });
      }
      return;
    }

    if (requested === '/api/finance-delete' || requested === '/api/finance-save' || requested === '/api/finance-status') {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }
      readRequestBuffer(req, res, 5 * 1024 * 1024, buf => {
        try {
          const payload = JSON.parse(buf.toString('utf8') || '{}');
          const db = readServerDB({ strict: true });

          if (requested === '/api/finance-delete') {
            const ids = new Set(
              (Array.isArray(payload.ids) ? payload.ids : [])
                .map(x => String(x == null ? '' : x).replace('♨', '').trim().split(/\s+/)[0])
                .filter(Boolean)
            );
            if (!ids.size) {
              sendJson(res, 400, { ok: false, error: 'Nenhum código informado para exclusão.' });
              return;
            }
            const kind = String(payload.kind || 'receivables').toLowerCase();
            const targetEntries = kind === 'both'
              ? [['receivables', FINANCE_STORE_MAP.receivables], ['payables', FINANCE_STORE_MAP.payables]]
              : [[kind, FINANCE_STORE_MAP[kind] || FINANCE_STORE_MAP.receivables]];

            let deletedCount = 0;
            let remaining = 0;
            const remainingByKind = {};
            targetEntries.forEach(([kName, [storeKey, deletedKey]]) => {
              const list = parseArr(db[storeKey]);
              const before = list.length;
              const filtered = list.filter(item => {
                if (!item || typeof item !== 'object') return false;
                const itemId = String(item.id ?? '').trim();
                const itemCode = String(item.code ?? '').trim();
                return !(ids.has(itemId) || ids.has(itemCode));
              });
              deletedCount += (before - filtered.length);
              remaining += filtered.length;
              remainingByKind[kName] = filtered.length;
              db[storeKey] = JSON.stringify(filtered);

              const delSet = new Set(parseArr(db[deletedKey]).map(x => String(x || '').trim()).filter(Boolean));
              ids.forEach(id => delSet.add(id));
              db[deletedKey] = JSON.stringify(Array.from(delSet));
            });
            writeServerDB(db);
            sendJson(res, 200, { ok: true, deletedCount, remaining, remainingByKind, deletedIds: Array.from(ids) });
            return;
          }

          if (requested === '/api/finance-save') {
            const kind = String(payload.kind || 'receivables').toLowerCase();
            const pair = FINANCE_STORE_MAP[kind] || FINANCE_STORE_MAP.receivables;
            const storeKey = pair[0];
            const deletedKey = pair[1];
            const rawItem = payload.item && typeof payload.item === 'object' ? payload.item : null;
            if (!rawItem) {
              sendJson(res, 400, { ok: false, error: 'Lançamento inválido.' });
              return;
            }
            const list = parseArr(db[storeKey]);
            const delSet = new Set(parseArr(db[deletedKey]).map(x => String(x || '').trim()).filter(Boolean));
            let itemId = String(rawItem.id ?? rawItem.code ?? '').trim();
            const isEdit = Boolean(payload.isEdit && itemId);
            if (!isEdit) {
              let maxNum = kind === 'receivables' ? 4758 : (kind === 'receipts' ? 10 : 0);
              list.forEach(x => {
                const n = Number.parseInt(String(x && (x.id ?? x.code) || ''), 10);
                if (!Number.isNaN(n) && n > maxNum) maxNum = n;
              });
              delSet.forEach(x => {
                const n = Number.parseInt(String(x || ''), 10);
                if (!Number.isNaN(n) && n > maxNum) maxNum = n;
              });
              itemId = String(maxNum + 1);
            }
            const savedItem = Object.assign({}, rawItem, { id: itemId, code: itemId });
            const idx = list.findIndex(x => x && (String(x.id ?? '').trim() === itemId || String(x.code ?? '').trim() === itemId));
            if (idx >= 0) {
              list[idx] = Object.assign({}, list[idx], savedItem);
            } else {
              list.unshift(savedItem);
            }
            if (delSet.delete(itemId)) {
              db[deletedKey] = JSON.stringify(Array.from(delSet));
            }
            db[storeKey] = JSON.stringify(list);
            writeServerDB(db);
            sendJson(res, 200, { ok: true, item: idx >= 0 ? list[idx] : savedItem, total: list.length });
            return;
          }

          if (requested === '/api/finance-status') {
            const kind = String(payload.kind || 'receivables').toLowerCase();
            const pair = FINANCE_STORE_MAP[kind] || FINANCE_STORE_MAP.receivables;
            const storeKey = pair[0];
            const ids = new Set(
              (Array.isArray(payload.ids) ? payload.ids : [])
                .map(x => String(x == null ? '' : x).replace('♨', '').trim().split(/\s+/)[0])
                .filter(Boolean)
            );
            const status = String(payload.status || '').trim();
            if (!ids.size || !status) {
              sendJson(res, 400, { ok: false, error: 'Dados insuficientes para atualizar status.' });
              return;
            }
            const list = parseArr(db[storeKey]);
            let updatedCount = 0;
            list.forEach(item => {
              if (!item || typeof item !== 'object') return;
              const itemId = String(item.id ?? '').trim();
              const itemCode = String(item.code ?? '').trim();
              if (ids.has(itemId) || ids.has(itemCode)) {
                item.status = status;
                updatedCount++;
              }
            });
            db[storeKey] = JSON.stringify(list);
            writeServerDB(db);
            sendJson(res, 200, { ok: true, updatedCount });
            return;
          }
        } catch (err) {
          sendJson(res, 500, { ok: false, error: String(err.message || err) });
        }
      });
      return;
    }

    if (requested === '/api/storage') {
      if (req.method === 'GET') {
        try {
          const db = readServerDB();
          const params = new URL(req.url, 'http://localhost').searchParams;
          const excludeParam = String(params.get('exclude') || '').trim();
          const excludeSet = excludeParam
            ? new Set(excludeParam.split(',').map(s => s.trim()).filter(Boolean))
            : new Set();

          const responseObj = {};
          Object.entries(db).forEach(([k, v]) => {
            if (excludeSet.has(k)) return;
            if (k === 'piremaxx_usuarios') {
              const sanitized = parseArr(v).map(sanitizeUser).filter(Boolean);
              responseObj[k] = JSON.stringify(sanitized);
              return;
            }
            responseObj[k] = v;
          });
          sendJson(res, 200, responseObj);
        } catch (err) {
          sendJson(res, 500, { ok: false, error: 'Erro ao ler banco de dados: ' + String(err.message || err) });
        }
        return;
      }

      if (req.method === 'POST') {
        readRequestBuffer(req, res, 25 * 1024 * 1024, buf => {
          try {
            const payload = JSON.parse(buf.toString('utf8') || '{}');
            const db = readServerDB({ strict: true });
            const allFinDeletedKeys = new Set(Object.values(FINANCE_STORE_MAP).map(p => p[1]));
            const mergeDeletedSet = (key, incomingRaw) => {
              const cur = parseArr(db[key]);
              const inc = parseArr(incomingRaw);
              return new Set([...cur, ...inc].map(x => String(x || '').trim()).filter(Boolean));
            };

            Object.entries(payload).forEach(([k, v]) => {
              if (typeof k !== 'string') return;
              if (k === 'piremaxx_usuarios') {
                if (!isAdminUser(authSess.user)) return;
                const existingUsers = getUsersListFromDB(db);
                const existingById = new Map(existingUsers.map(u => [Number(u.id), u]));
                const existingByLogin = new Map(existingUsers.map(u => [String(u.login || '').toLowerCase(), u]));
                const incomingUsers = parseArr(v);
                if (!incomingUsers.length) return;
                const mergedUsers = incomingUsers.map(u => {
                  if (!u || typeof u !== 'object') return u;
                  const prev = existingById.get(Number(u.id)) || existingByLogin.get(String(u.login || '').toLowerCase());
                  const incomingPass = typeof u.senha === 'string' ? u.senha.trim() : '';
                  const finalPass = incomingPass && incomingPass !== '••••••••'
                    ? incomingPass
                    : ((prev && prev.senha) || '123456');
                  return Object.assign({}, u, { senha: finalPass });
                });
                db[k] = JSON.stringify(mergedUsers);
                return;
              }
              if (k === 'localSales') {
                const existingSales = parseArr(db.localSales);
                const incomingSales = parseArr(v);
                const explicitDel = new Set([
                  ...parseArr(payload.deletedSaleCodes),
                  ...parseArr(payload.deletedSalesCodes)
                ].map(x => String(x || '').trim()).filter(Boolean));
                let maxNum = 0;
                [...existingSales, ...incomingSales].forEach(s => {
                  const n = Number(s && s.code);
                  if (!Number.isNaN(n) && n > maxNum) maxNum = n;
                });
                const map = new Map();
                existingSales.forEach(s => {
                  const c = String(s && s.code || '').trim();
                  if (c && !explicitDel.has(c)) map.set(c, s);
                });
                incomingSales.forEach(s => {
                  if (!s || typeof s !== 'object') return;
                  let c = String(s.code || '').trim();
                  if (!c || explicitDel.has(c)) return;
                  const existing = map.get(c);
                  if (existing) {
                    const sameCreated = Boolean(existing.createdAt && s.createdAt && String(existing.createdAt) === String(s.createdAt));
                    const sameClient = String(existing.client || '').trim().toLowerCase() === String(s.client || '').trim().toLowerCase();
                    if (!sameCreated && !sameClient) {
                      maxNum++;
                      const oldCode = c;
                      c = String(maxNum).padStart(2, '0');
                      s = Object.assign({}, s, { code: c, conflictReassignedFrom: oldCode, isPendingSync: false });
                    }
                  }
                  map.set(c, s);
                });
                const mergedSales = Array.from(map.values()).sort((a, b) => (Number(b.code) || 0) - (Number(a.code) || 0));
                db.localSales = JSON.stringify(mergedSales);
                if (maxNum > (Number.parseInt(String(db.lastProtocolCode || '0'), 10) || 0)) {
                  db.lastProtocolCode = String(maxNum).padStart(2, '0');
                }
                return;
              }
              if (k === 'piremaxx_compras') {
                const existingPurchases = parseArr(db.piremaxx_compras);
                const incomingPurchases = parseArr(v);
                // Se o payload tem menos itens que o servidor e não veio de exclusão explícita, faz merge seguro
                // (se o usuário excluiu uma compra, incomingPurchases.length < existingPurchases.length e não há novos códigos)
                const existingCodes = new Set(existingPurchases.map(p => String(p && p.code || '').trim()).filter(Boolean));
                const incomingHasNew = incomingPurchases.some(p => {
                  const c = String(p && p.code || '').trim();
                  return c && !existingCodes.has(c);
                });
                if (!incomingHasNew && incomingPurchases.length < existingPurchases.length) {
                  db.piremaxx_compras = JSON.stringify(incomingPurchases);
                  return;
                }
                let maxP = 0;
                [...existingPurchases, ...incomingPurchases].forEach(p => {
                  const raw = String(p && p.code || '').trim();
                  if (/^\d{1,5}$/.test(raw)) {
                    const n = Number.parseInt(raw, 10);
                    if (!Number.isNaN(n) && n > maxP) maxP = n;
                  }
                });
                const pMap = new Map();
                existingPurchases.forEach(p => {
                  const c = String(p && p.code || '').trim();
                  if (c) pMap.set(c, p);
                });
                incomingPurchases.forEach(p => {
                  if (!p || typeof p !== 'object') return;
                  let c = String(p.code || '').trim();
                  if (!c) return;
                  const existing = pMap.get(c);
                  if (existing) {
                    const sameSupplier = String(existing.supplier || '').trim().toLowerCase() === String(p.supplier || '').trim().toLowerCase();
                    const sameDate = String(existing.date || '').trim() === String(p.date || '').trim();
                    if (!sameSupplier && !sameDate) {
                      maxP++;
                      const oldCode = c;
                      c = String(maxP).padStart(2, '0');
                      p = Object.assign({}, p, { code: c, conflictReassignedFrom: oldCode });
                    }
                  }
                  pMap.set(c, p);
                });
                db.piremaxx_compras = JSON.stringify(Array.from(pMap.values()));
                return;
              }
              if (allFinDeletedKeys.has(k)) {
                db[k] = JSON.stringify(Array.from(mergeDeletedSet(k, v)));
              } else {
                db[k] = v;
              }
            });

            Object.values(FINANCE_STORE_MAP).forEach(([storeKey, deletedKey]) => {
              if (Object.prototype.hasOwnProperty.call(payload, storeKey) || Object.prototype.hasOwnProperty.call(payload, deletedKey)) {
                const delSet = mergeDeletedSet(deletedKey, db[deletedKey]);
                if (delSet.size && db[storeKey]) {
                  const arr = parseArr(db[storeKey]);
                  db[storeKey] = JSON.stringify(arr.filter(item => {
                    if (!item || typeof item !== 'object') return false;
                    const itemId = String(item.id ?? '').trim();
                    const itemCode = String(item.code ?? '').trim();
                    return !(delSet.has(itemId) || delSet.has(itemCode));
                  }));
                }
              }
            });

            writeServerDB(db);
            sendJson(res, 200, { ok: true });
          } catch (err) {
            sendJson(res, 500, { ok: false, error: String(err.message || err) });
          }
        });
        return;
      }

      sendJson(res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Endpoint de API não encontrado.' });
    return;
  }

  // ---- Static file serving with strict denylist & extension allowlist ----
  const relative = requested === '/' ? '/login.html' : requested;
  const segments = relative.split('/').filter(Boolean);
  if (segments.some(seg => seg.startsWith('.') || seg === '..')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const file = path.resolve(root, `.${relative}`);
  if (!file.startsWith(root + path.sep) && file !== root) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const baseName = path.basename(file).toLowerCase();
  const ext = path.extname(file).toLowerCase();
  if (
    BLOCKED_STATIC_NAMES.has(baseName) ||
    baseName.startsWith('database.json') ||
    !Object.prototype.hasOwnProperty.call(types, ext)
  ) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(file, (error, stats) => {
    if (error || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    if (ext === '.html') {
      fs.readFile(file, 'utf8', (readError, html) => {
        if (readError) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Unable to read page');
          return;
        }
        let body = html;
        if (!['login.html', 'venda-pdf.html', 'offline.html'].includes(baseName) && !body.includes('auth-guard.js')) {
          body = body.replace(/<head[^>]*>/i, (tag) => `${tag}<script src="/auth-guard.js?v=${ASSET_VERSION}"></script>`);
        }
        if (baseName !== 'login.html' && baseName !== 'venda-pdf.html') {
          body = body.replace(/<aside class="sidebar[^"]*">[\s\S]*?<\/aside>/i, buildCanonicalSidebar(baseName));
        }
        if (baseName !== 'venda-pdf.html') {
          if (!body.includes('standard-layout-first-paint')) {
            body = body.replace('</head>', `${criticalFirstPaintCSS}</head>`);
          }
          if (!body.includes('pwa.js')) {
            const pwaTags = `<link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="/mobile.css?v=${ASSET_VERSION}"><meta name="theme-color" content="#132e68"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default"><script src="/pwa.js?v=${ASSET_VERSION}" defer></script>`;
            body = body.replace('</head>', `${pwaTags}</head>`);
          }
        }
        res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0' });
        res.end(body);
      });
      return;
    }

    const isCacheableAsset = ['.png', '.webp', '.gif', '.svg', '.jpg', '.jpeg', '.ico', '.woff', '.woff2', '.ttf'].includes(ext) || baseName === 'vendas-importadas.js';
    res.writeHead(200, {
      'Content-Type': types[ext] || 'application/octet-stream',
      'Cache-Control': isCacheableAsset
        ? 'public, max-age=86400'
        : 'no-cache, no-store, must-revalidate, max-age=0'
    });
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Piremaxx Gestor listening on port ${port}`);
});
