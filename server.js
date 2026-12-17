const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const stateStore = require('./db');

const root = __dirname;
const port = Number(process.env.PORT || 3000);
const ASSET_VERSION = '86';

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
  'db.js',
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
  const primaryProto = xfProto.split(',')[0].trim();
  return primaryProto === 'https' || Boolean(req.socket && req.socket.encrypted);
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

function normRoleText(v) {
  return String(v || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function isAdminUser(user) {
  if (!user || typeof user !== 'object') return false;
  const role = normRoleText(user.perfil);
  if (role === 'admin' || role === 'administrador' || role === 'master') return true;
  return Boolean(user.permissoes && user.permissoes.configuracoes === true);
}
const isMasterUser = isAdminUser;

function isSellerUser(user) {
  if (!user || typeof user !== 'object' || isMasterUser(user)) return false;
  const role = normRoleText(user.perfil);
  if (role === 'comercial' || role === 'vendedor' || role === 'vendas') return true;
  if (role === 'financeiro' || role === 'operacional') return false;
  return true;
}

function canUserDeleteRecords(user) {
  if (!user || typeof user !== 'object') return false;
  if (isMasterUser(user)) return true;
  return !(user.permissoes && user.permissoes.excluir === false);
}

function saleBelongsToUser(sale, user) {
  if (isMasterUser(user)) return true;
  if (!sale || typeof sale !== 'object' || !user || typeof user !== 'object') return false;
  const uLogin = normRoleText(user.login).replace(/\s+/g, '');
  const sLogin = normRoleText(sale.vendorLogin).replace(/\s+/g, '');
  if (uLogin && sLogin && uLogin === sLogin) return true;
  if (
    sale.vendorId != null &&
    user.id != null &&
    String(sale.vendorId).trim() !== '' &&
    Number(sale.vendorId) === Number(user.id)
  ) {
    return true;
  }
  const uName = normRoleText(user.nome);
  const sVendor = normRoleText(sale.vendor);
  if (!uName || !sVendor) return false;
  if (sVendor === uName) return true;
  const uParts = uName.split(/\s+/).filter(Boolean);
  const sParts = sVendor.split(/\s+/).filter(Boolean);
  if (
    uParts.length >= 2 &&
    sParts.length >= 2 &&
    uParts[0] === sParts[0] &&
    uParts[uParts.length - 1] === sParts[sParts.length - 1]
  ) {
    return true;
  }
  return false;
}

// Resolve a identidade do vendedor (login/id) a partir do nome gravado na venda,
// usando a lista de usuários do banco. Sem isso, venda lançada com o vendedor
// escolhido só pelo nome (ex.: "Diego") fica sem vendorLogin/vendorId e some
// para o próprio vendedor em qualquer outro dispositivo.
function resolveVendorIdentityMatchFromUsers(users, sale) {
  if (!sale || typeof sale !== 'object' || !Array.isArray(users)) return null;
  const sLogin = normRoleText(sale.vendorLogin).replace(/\s+/g, '');
  const byLogin = sLogin
    ? users.find(u => u && normRoleText(u.login).replace(/\s+/g, '') === sLogin)
    : null;
  const byId = (sale.vendorId != null && String(sale.vendorId).trim() !== '')
    ? users.find(u => u && u.id != null && Number(u.id) === Number(sale.vendorId))
    : null;
  if (byLogin && byId && Number(byLogin.id) !== Number(byId.id)) {
    // Login e id apontam para cadastros diferentes (ex.: login renomeado
    // no gerenciamento e cadastro antigo desativado): vale o ativo;
    // entre ativos, o id, que é a identidade estável do gerenciamento.
    if (byId.ativo !== false && byLogin.ativo === false) return { user: byId, via: 'id' };
    if (byLogin.ativo !== false && byId.ativo === false) return { user: byLogin, via: 'login' };
    return { user: byId, via: 'id' };
  }
  if (byLogin) return { user: byLogin, via: 'login' };
  if (byId) return { user: byId, via: 'id' };
  const sVendor = normRoleText(sale.vendor);
  if (!sVendor) return null;
  // Gerenciamento de usuários é a fonte: pelo nome, usuário ativo tem
  // prioridade sobre desativado/recriado com o mesmo nome.
  const activeUsers = users.filter(u => u && u.ativo !== false);
  const pools = activeUsers.length ? [activeUsers, users] : [users];
  for (const pool of pools) {
    const exact = pool.filter(u => u && normRoleText(u.nome) === sVendor);
    if (exact.length === 1) return { user: exact[0], via: 'nome' };
    if (exact.length > 1) continue;
    const byKeywords = pool.filter(u => u && normRoleText(u.palavrasChave) === sVendor);
    if (byKeywords.length === 1) return { user: byKeywords[0], via: 'nome' };
    const sParts = sVendor.split(/\s+/).filter(Boolean);
    if (sParts.length >= 2) {
      const firstLast = pool.filter(u => {
        const p = normRoleText(u && u.nome).split(/\s+/).filter(Boolean);
        return p.length >= 2 && p[0] === sParts[0] && p[p.length - 1] === sParts[sParts.length - 1];
      });
      if (firstLast.length === 1) return { user: firstLast[0], via: 'nome' };
      if (firstLast.length > 1) continue;
    }
    if (sParts.length === 1) {
      const firstOnly = pool.filter(u => {
        const p = normRoleText(u && u.nome).split(/\s+/).filter(Boolean);
        return p.length && p[0] === sParts[0];
      });
      if (firstOnly.length === 1) return { user: firstOnly[0], via: 'nome' };
    }
  }
  return null;
}

function resolveVendorIdentityFromUsers(users, sale) {
  const match = resolveVendorIdentityMatchFromUsers(users, sale);
  return match ? match.user : null;
}

// Alinha login/id da venda ao cadastro atual do gerenciamento quando o
// dono foi identificado por um dos dois (ex.: login renomeado, usuário
// recriado com novo id). Pelo nome, só preenche o que falta.
function applyVendorIdentityFromUsers(users, sale) {
  const match = resolveVendorIdentityMatchFromUsers(users, sale);
  if (!match || !match.user) return false;
  const owner = match.user;
  let changed = false;
  const hasLogin = Boolean(normRoleText(sale.vendorLogin));
  const hasId = sale.vendorId != null && String(sale.vendorId).trim() !== '';
  // Login/id gravados que não correspondem a NENHUM cadastro atual são
  // órfãos (usuário recriado/renomeado): se o dono foi identificado pelo
  // nome, realinha para o cadastro atual, senão a venda some para o
  // próprio vendedor em outro aparelho (filtro por login/id). Login/id
  // de OUTRO usuário existente nunca é roubado.
  const loginOrphan = hasLogin && !users.some(u => u &&
    normRoleText(u.login).replace(/\s+/g, '') === normRoleText(sale.vendorLogin).replace(/\s+/g, ''));
  const idOrphan = hasId && !users.some(u => u && u.id != null &&
    Number(u.id) === Number(sale.vendorId));
  if (owner.login && (!hasLogin || match.via === 'id' || (match.via === 'nome' && loginOrphan)) &&
      normRoleText(sale.vendorLogin) !== normRoleText(owner.login)) {
    sale.vendorLogin = String(owner.login).toLowerCase();
    changed = true;
  }
  if (owner.id != null && (!hasId || match.via === 'login' || (match.via === 'nome' && idOrphan)) &&
      Number(sale.vendorId) !== Number(owner.id)) {
    sale.vendorId = owner.id;
    changed = true;
  }
  if (match.via === 'nome' && owner.nome &&
      normRoleText(sale.vendor) !== normRoleText(owner.nome)) {
    sale.vendor = owner.nome;
    changed = true;
  }
  return changed;
}

function backfillSaleVendorIdentities(db) {
  if (!db || typeof db !== 'object') return false;
  const users = getUsersListFromDB(db);
  const sales = parseArr(db.localSales);
  let changed = false;
  sales.forEach(sale => {
    if (!sale || typeof sale !== 'object') return;
    if (applyVendorIdentityFromUsers(users, sale)) changed = true;
  });
  if (changed) db.localSales = JSON.stringify(sales);
  return changed;
}

const revokedTokens = new Set();
let cachedAuthSecret = '';

function getOrCreateAuthSecret(dbOpt) {
  if (process.env.AUTH_SECRET) return String(process.env.AUTH_SECRET);
  try {
    const db = dbOpt || readServerDB();
    if (db && typeof db.__authSecret === 'string' && db.__authSecret.length >= 32) {
      cachedAuthSecret = db.__authSecret;
      return cachedAuthSecret;
    }
    if (cachedAuthSecret) {
      if (db && typeof db === 'object') {
        db.__authSecret = cachedAuthSecret;
        try { writeServerDB(db); } catch (e) {}
      }
      return cachedAuthSecret;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    cachedAuthSecret = generated;
    if (db && typeof db === 'object') {
      db.__authSecret = generated;
      try { writeServerDB(db); } catch (e) {}
    }
    return cachedAuthSecret;
  } catch (e) {
    if (!cachedAuthSecret) cachedAuthSecret = crypto.randomBytes(32).toString('hex');
    return cachedAuthSecret;
  }
}

function issueSignedSessionToken(user, remember, expiresAt, dbOpt) {
  const secret = getOrCreateAuthSecret(dbOpt);
  const uid = String(user && user.id != null ? user.id : '');
  const ulogin = Buffer.from(String((user && user.login) || '').toLowerCase(), 'utf8').toString('base64url');
  const rem = remember ? '1' : '0';
  const exp = String(expiresAt);
  const payload = `v1.${uid}.${ulogin}.${rem}.${exp}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySignedSessionToken(token, db) {
  if (!token || typeof token !== 'string' || !token.startsWith('v1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 6) return null;
  const payload = parts.slice(0, 5).join('.');
  const sig = parts[5];
  const secret = getOrCreateAuthSecret(db);
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  const expiresAt = Number(parts[4]) || 0;
  if (!expiresAt || Date.now() > expiresAt) return null;
  const uid = parts[1];
  let ulogin = '';
  try { ulogin = Buffer.from(parts[2], 'base64url').toString('utf8'); } catch (e) { return null; }
  return {
    uid: uid !== '' ? Number(uid) : null,
    login: ulogin,
    remember: parts[3] === '1',
    expiresAt
  };
}

function getAuthSession(req) {
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE];
  if (!token || revokedTokens.has(token)) return null;

  let entry = sessions.get(token) || null;
  if (entry && Date.now() > entry.expiresAt) {
    sessions.delete(token);
    entry = null;
  }

  try {
    const db = readServerDB();
    const users = getUsersListFromDB(db);
    if (!entry) {
      const verified = verifySignedSessionToken(token, db);
      if (!verified) return null;
      const matched = users.find(u =>
        (verified.uid != null && !Number.isNaN(verified.uid) && Number(u.id) === Number(verified.uid)) ||
        normRoleText(u && u.login) === normRoleText(verified.login)
      );
      if (!matched || matched.ativo === false) return null;
      const safeUser = sanitizeUser(matched);
      try {
        const avMap = JSON.parse(db.piremaxx_avatares || '{}');
        const av = avMap && avMap[String(matched.login || '').toLowerCase()];
        if (av) safeUser.avatar = av;
      } catch (e) {}
      entry = {
        token,
        user: safeUser,
        remember: verified.remember,
        expiresAt: verified.expiresAt
      };
      sessions.set(token, entry);
      return entry;
    }

    const fresh = users.find(u =>
      (entry.user && entry.user.id != null && Number(u.id) === Number(entry.user.id)) ||
      normRoleText(u && u.login) === normRoleText(entry.user && entry.user.login)
    );
    if (fresh) {
      if (fresh.ativo === false) {
        sessions.delete(token);
        return null;
      }
      const prevAvatar = entry.user && entry.user.avatar;
      entry.user = sanitizeUser(fresh);
      if (prevAvatar && !entry.user.avatar) entry.user.avatar = prevAvatar;
    }
  } catch (e) {}
  return entry;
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

// Banco de dados FORA da pasta do sistema por padrão: no deploy automático
// pelo Git (Hostinger) a pasta do sistema pode ser limpa e rebaixada, e um
// database.json dentro dela sumiria junto (usuários/senhas voltariam ao
// padrão de fábrica). DB_FILE/DATA_DIR, se definidos, têm prioridade.
function resolveDbFile() {
  if (process.env.DB_FILE) return path.resolve(process.env.DB_FILE);
  if (process.env.DATA_DIR) {
    return path.join(path.resolve(process.env.DATA_DIR), 'database.json');
  }
  const legacyDbFile = path.join(root, 'database.json');
  const parentDir = path.dirname(root);
  if (!parentDir || parentDir === root) return legacyDbFile;
  const externalDbFile = path.join(parentDir, '.piremaxx-data', 'database.json');
  try {
    fs.mkdirSync(path.dirname(externalDbFile), { recursive: true });
    // Confirma que a pasta irmã é gravável de verdade (sonda de escrita).
    const probeFile = path.join(
      path.dirname(externalDbFile),
      `.write-test-${process.pid}-${Date.now()}`
    );
    fs.writeFileSync(probeFile, 'ok');
    fs.unlinkSync(probeFile);
    // Migração segura: copia (nunca move/apaga) o banco antigo da raiz para
    // fora, só se o novo ainda não existir. Se o novo já existe, ele manda.
    if (!fs.existsSync(externalDbFile) && fs.existsSync(legacyDbFile)) {
      fs.copyFileSync(legacyDbFile, externalDbFile, fs.constants.COPYFILE_EXCL);
    }
    return externalDbFile;
  } catch (e) {
    // Pasta irmã sem permissão etc.: volta ao comportamento antigo.
    return legacyDbFile;
  }
}
const dbFile = resolveDbFile();
try {
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
} catch (e) {}
let lastGoodDB = null;

// ---- Persistência no MySQL (quando DATABASE_URL está definida) ----
// O estado inteiro (mesmo JSON do database.json) vive em memória e é
// gravado na tabela piremaxx_state a cada escrita, de forma serializada.
// Sem DATABASE_URL, nada muda: continua o database.json em arquivo.
let memoryState = null;        // objeto do estado atual (modo MySQL)
let pendingPersist = null;     // JSON aguardando gravação no MySQL
let persistInFlight = false;
let persistChain = Promise.resolve();
let lastPersistErrorLogAt = 0;

function logPersistError(err) {
  const now = Date.now();
  if (now - lastPersistErrorLogAt < 60000) return;
  lastPersistErrorLogAt = now;
  // Nunca logar a DATABASE_URL/credenciais, só a mensagem do erro.
  console.error('Falha ao persistir estado no MySQL:', String((err && err.message) || err));
}

async function saveStateWithRetry(serialized) {
  const delays = [0, 500, 1500, 4000];
  let lastErr = null;
  for (const delay of delays) {
    if (delay) await new Promise(r => setTimeout(r, delay));
    try {
      await stateStore.saveState(serialized);
      return true;
    } catch (err) {
      lastErr = err;
    }
  }
  logPersistError(lastErr);
  // Não perde a escrita: tenta de novo mais tarde com o estado mais recente.
  const retryTimer = setTimeout(() => {
    if (memoryState) schedulePersistToMysql(JSON.stringify(memoryState, null, 2));
  }, 30000);
  if (retryTimer.unref) retryTimer.unref();
  return false;
}

function schedulePersistToMysql(serialized) {
  pendingPersist = serialized;
  if (persistInFlight) return;
  persistInFlight = true;
  persistChain = persistChain.then(async () => {
    try {
      while (pendingPersist) {
        const current = pendingPersist;
        pendingPersist = null;
        await saveStateWithRetry(current);
      }
    } finally {
      persistInFlight = false;
      if (pendingPersist) schedulePersistToMysql(pendingPersist);
    }
  });
}

// Relê o estado do MySQL antes de atender a API, para outra instância do
// servidor não trabalhar com cópia velha. Não relê se há escrita nossa
// ainda não persistida (evita sobrescrever a memória com dado antigo).
async function refreshStateFromMysql() {
  if (!stateStore.isEnabled() || pendingPersist || persistInFlight) return;
  try {
    const raw = await stateStore.loadState();
    if (raw == null || raw === '') return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      memoryState = parsed;
      lastGoodDB = parsed;
    }
  } catch (err) {
    logPersistError(err);
  }
}

function readStateFromFile() {
  if (!fs.existsSync(dbFile)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(dbFile, 'utf8') || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch (e) {}
  return null;
}

// Carrega o estado inicial antes de aceitar requisições. Se a tabela
// estiver vazia e houver database.json com dados, importa esse conteúdo
// (migração). Se o MySQL estiver inacessível, sobe com o arquivo local e
// as escritas tentam persistir depois — sem derrubar o servidor.
async function initStateStore() {
  if (!stateStore.isEnabled()) return;
  try {
    const raw = await stateStore.loadState();
    if (raw != null && raw !== '') {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Estado gravado no MySQL em formato inválido');
      }
      memoryState = parsed;
      lastGoodDB = parsed;
      console.log('Estado carregado do MySQL (piremaxx_state).');
      return;
    }
    const fromFile = readStateFromFile();
    memoryState = fromFile || {};
    lastGoodDB = memoryState;
    await stateStore.saveState(JSON.stringify(memoryState, null, 2));
    console.log(fromFile
      ? 'Estado migrado do database.json para o MySQL (piremaxx_state).'
      : 'Estado inicial criado no MySQL (piremaxx_state).');
  } catch (err) {
    logPersistError(err);
    memoryState = readStateFromFile() || {};
    lastGoodDB = memoryState;
    console.error('MySQL inacessível na inicialização; usando estado local temporariamente.');
    schedulePersistToMysql(JSON.stringify(memoryState, null, 2));
  }
}

function readServerDB(options) {
  const strict = Boolean(options && options.strict);
  if (stateStore.isEnabled() && memoryState) {
    lastGoodDB = memoryState;
    return Object.assign({}, memoryState);
  }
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
  if (stateStore.isEnabled()) {
    memoryState = Object.assign({}, data);
    lastGoodDB = memoryState;
    schedulePersistToMysql(serialized);
    try {
      fs.writeFileSync(dbFile, serialized, 'utf8');
    } catch (e) { /* espelho local é opcional no modo MySQL */ }
    return;
  }
  const tmpFile = `${dbFile}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 8)}`;
  try {
    fs.writeFileSync(tmpFile, serialized, 'utf8');
    try {
      fs.renameSync(tmpFile, dbFile);
    } catch (renameErr) {
      fs.writeFileSync(dbFile, serialized, 'utf8');
      try { if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile); } catch (e) {}
    }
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

const backupsDir = path.join(path.dirname(dbFile), 'backups');
let lastAutoSnapshotAt = 0;

function createServerSnapshot(db, reason, force) {
  try {
    const now = Date.now();
    if (!force && now - lastAutoSnapshotAt < 5 * 60 * 1000) return null;
    if (!db || typeof db !== 'object' || !Object.keys(db).length) return null;
    fs.mkdirSync(backupsDir, { recursive: true });
    const safeReason = String(reason || 'auto').replace(/[^a-z0-9_-]/gi, '_').slice(0, 32);
    const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
    const snapPath = path.join(backupsDir, `database-${stamp}-${safeReason}.json`);
    fs.writeFileSync(snapPath, JSON.stringify(db, null, 2), 'utf8');
    lastAutoSnapshotAt = now;
    const files = fs.readdirSync(backupsDir)
      .filter(f => f.startsWith('database-') && f.endsWith('.json'))
      .sort();
    while (files.length > 20) {
      const oldest = files.shift();
      try { fs.unlinkSync(path.join(backupsDir, oldest)); } catch (e) {}
    }
    return snapPath;
  } catch (e) {
    return null;
  }
}

function getDeletedSaleIdentity(entry) {
  if (!entry || typeof entry !== 'object') return '';
  const code = String(entry.code || '').trim();
  if (!code) return '';
  const created = String(entry.createdAt || '').trim();
  return created ? `${code}::${created}` : code;
}

// Protocolo pode estar gravado como '02', '2' ou número 2 conforme o
// aparelho/versão que criou o registro. Toda comparação de código de
// venda excluída precisa normalizar, senão a exclusão feita num aparelho
// não é reconhecida no servidor nem nos outros aparelhos.
function normSaleCodeKey(code) {
  const c = String(code == null ? '' : code).trim();
  return /^\d+$/.test(c) ? String(Number(c)) : c;
}
function saleCodeVariants(code) {
  const c = String(code == null ? '' : code).trim();
  if (!c) return [];
  const out = new Set([c]);
  if (/^\d+$/.test(c)) {
    out.add(String(Number(c)));
    out.add(String(Number(c)).padStart(2, '0'));
  }
  return Array.from(out);
}
function addCodeVariants(set, code) {
  saleCodeVariants(code).forEach(v => set.add(v));
}
// Normaliza um id de histórico ("02::createdAt", "2", "02") para
// comparar sem depender do formato do código.
function normHistoryIdKey(id) {
  const raw = String(id || '').trim();
  if (!raw) return '';
  const idx = raw.indexOf('::');
  if (idx < 0) return normSaleCodeKey(raw);
  return normSaleCodeKey(raw.slice(0, idx)) + '::' + raw.slice(idx + 2).trim();
}

// Uma venda ativa e um registro do histórico com o MESMO protocolo nem
// sempre são a mesma venda: no legado o número foi reutilizado e hoje
// podem coexistir a ativa 01 e a excluída 01. Bloquear pelo código puro
// esconde/apaga a ativa nos aparelhos que sincronizam. A identidade é o
// createdAt; sem ele dos dois lados, cliente claramente diferente ou
// criação posterior à exclusão também provam que é outra venda. Só no
// caso ambíguo (sem como distinguir) vale a exclusão, para a venda
// excluída de verdade não ressuscitar de aparelho desatualizado.
function normSaleIdentityText(v) {
  return String(v || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}
function isSameSaleAsDeletedHistory(sale, histEntry) {
  if (!sale || !histEntry) return false;
  const codeKey = normSaleCodeKey(sale.code);
  if (!codeKey || codeKey !== normSaleCodeKey(histEntry.code)) return false;
  // Registro de histórico "bare" (só código/deletedAt, sem nenhum campo
  // de identidade da venda) não prova ser a mesma venda: o fluxo real de
  // exclusão sempre arquiva o snapshot completo. Tratar bare como mesma
  // venda impedia a ativa legada distinta de subir do aparelho (sync
  // retornava 200 e descartava a venda em silêncio).
  const histHasIdentity = Boolean(
    String(histEntry.createdAt || '').trim() ||
    String(histEntry.client || histEntry.cliente || '').trim() ||
    String(histEntry.date || '').trim() ||
    Number(histEntry.total) > 0 ||
    String(histEntry.type || '').trim() ||
    String(histEntry.vendor || histEntry.vendorLogin || '').trim() ||
    (Array.isArray(histEntry.items) && histEntry.items.length)
  );
  if (!histHasIdentity) return false;
  const saleCreated = String(sale.createdAt || '').trim();
  const histCreated = String(histEntry.createdAt || '').trim();
  if (saleCreated && histCreated) return saleCreated === histCreated;
  if (saleCreated && histEntry.historyId &&
      normHistoryIdKey(histEntry.historyId) === codeKey + '::' + saleCreated) return true;
  const saleClient = normSaleIdentityText(sale.client || sale.cliente);
  const histClient = normSaleIdentityText(histEntry.client || histEntry.cliente);
  if (saleClient && histClient && saleClient !== histClient) return false;
  const deletedAt = String(histEntry.deletedAt || '').trim();
  if (saleCreated && deletedAt && saleCreated > deletedAt) return false;
  // Registro legado sem createdAt/cliente (ou ativa sem createdAt) caía no
  // caso ambíguo e bloqueava/apagava a ativa distinta que reutilizou o
  // protocolo. Sinais independentes de outra venda: atividade após a
  // exclusão, ou pelo menos dois campos divergentes (data, total, tipo,
  // nº de itens). Um campo só pode ser edição da mesma venda antes de
  // excluir, então um sinal isolado não basta para ressuscitar.
  const saleUpdated = String(sale.updatedAt || '').trim();
  if (saleUpdated && deletedAt && saleUpdated > deletedAt) return false;
  const saleDate = String(sale.date || '').trim().slice(0, 10);
  const histDate = String(histEntry.date || '').trim().slice(0, 10);
  if (saleDate && deletedAt && saleDate > deletedAt.slice(0, 10)) return false;
  let diffSignals = 0;
  if (saleDate && histDate && saleDate !== histDate) diffSignals++;
  const saleTotal = Number(sale.total), histTotal = Number(histEntry.total);
  if (Number.isFinite(saleTotal) && Number.isFinite(histTotal) && saleTotal > 0 && histTotal > 0 &&
      Math.abs(saleTotal - histTotal) > 0.005) diffSignals++;
  const saleType = normSaleIdentityText(sale.type), histType = normSaleIdentityText(histEntry.type);
  if (saleType && histType && saleType !== histType) diffSignals++;
  if (Array.isArray(sale.items) && Array.isArray(histEntry.items) &&
      sale.items.length && histEntry.items.length &&
      sale.items.length !== histEntry.items.length) diffSignals++;
  if (diffSignals >= 2) return false;
  return true;
}
function saleMatchesDeletedHistory(sale, historyList) {
  return (Array.isArray(historyList) ? historyList : []).some(h => isSameSaleAsDeletedHistory(sale, h));
}

// Um registro do histórico pode ser referenciado por ids diferentes
// conforme o aparelho/versão que o criou: historyId gravado, identidade
// "codigo::createdAt" ou, em vendas legadas sem createdAt, o front gera
// "codigo::timestampDaExclusao" enquanto o servidor normaliza para só o
// código. Sem aceitar essas variantes, o purge/restaurar não encontra o
// registro (purgedCount 0) e ele "não exclui". Com createdAt presente,
// exige a identidade exata para nunca atingir outra venda de mesmo código.
function historyEntryMatchesIds(item, idSet, codeSet) {
  if (!item || typeof item !== 'object') return false;
  const code = String(item.code || '').trim();
  if (!code) return false;
  const codeKey = normSaleCodeKey(code);
  if (codeSet) {
    for (const c of codeSet) if (normSaleCodeKey(c) === codeKey) return true;
  }
  if (!idSet || !idSet.size) return false;
  const normIds = new Set(Array.from(idSet).map(normHistoryIdKey));
  const hid = String(item.historyId || '').trim();
  const ident = getDeletedSaleIdentity(item);
  if (hid && normIds.has(normHistoryIdKey(hid))) return true;
  if (ident && normIds.has(normHistoryIdKey(ident))) return true;
  if (normIds.has(codeKey)) return true;
  if (!String(item.createdAt || '').trim()) {
    for (const id of normIds) {
      if (id.startsWith(codeKey + '::')) return true;
    }
  }
  return false;
}

function archiveSalesIntoHistory(db, salesToArchive, actorUser) {
  if (!Array.isArray(salesToArchive) || !salesToArchive.length) return [];
  const history = parseArr(db.piremaxx_vendas_excluidas);
  const purgedSet = new Set(parseArr(db.purgedDeletedSaleHistoryIds).map(x => String(x || '').trim()).filter(Boolean));
  const byIdentity = new Map();
  history.forEach(item => {
    if (!item || typeof item !== 'object') return;
    const key = normHistoryIdKey(item.historyId || getDeletedSaleIdentity(item) || '');
    if (key) byIdentity.set(key, item);
  });

  const nowIso = new Date().toISOString();
  const actorName = String((actorUser && (actorUser.nome || actorUser.login)) || 'Usuário');
  const actorLogin = String((actorUser && actorUser.login) || '').toLowerCase();
  const actorId = (actorUser && actorUser.id != null) ? actorUser.id : null;
  const archivedNow = [];

  salesToArchive.forEach(sale => {
    if (!sale || typeof sale !== 'object') return;
    const code = String(sale.code || '').trim();
    if (!code) return;
    const identity = getDeletedSaleIdentity(sale) || `${code}::${nowIso}`;
    // Se uma venda ativa está sendo excluída agora, garante que não fique bloqueada em purgedSet
    purgedSet.delete(identity);
    saleCodeVariants(code).forEach(v => purgedSet.delete(v));
    const prev = byIdentity.get(normHistoryIdKey(identity));
    const entry = Object.assign({}, prev || {}, sale, {
      // Venda cancelada mantém para sempre o número do protocolo:
      // registro já existente no histórico nunca é renumerado.
      code: prev && prev.code ? String(prev.code).trim() : code,
      historyId: prev && prev.historyId ? String(prev.historyId) : identity,
      deletedAt: (prev && prev.deletedAt) || sale.deletedAt || nowIso,
      deletedBy: (prev && prev.deletedBy) || sale.deletedBy || actorName,
      deletedByLogin: (prev && prev.deletedByLogin) || sale.deletedByLogin || actorLogin,
      deletedById: (prev && prev.deletedById != null) ? prev.deletedById : (sale.deletedById != null ? sale.deletedById : actorId)
    });
    purgedSet.delete(entry.historyId);
    byIdentity.set(normHistoryIdKey(entry.historyId), entry);
    archivedNow.push(entry);
  });

  const finalHistory = Array.from(byIdentity.values()).sort((a, b) =>
    String(b.deletedAt || '').localeCompare(String(a.deletedAt || ''))
  );
  db.piremaxx_vendas_excluidas = JSON.stringify(finalHistory);
  db.purgedDeletedSaleHistoryIds = JSON.stringify(Array.from(purgedSet));
  return archivedNow;
}

// Limpa códigos legados órfãos (ex.: 1..3477 de planilhas já removidas) que não possuem registro real
// no Histórico de Excluídos nem em purgedDeletedSaleHistoryIds, impedindo bloqueio entre dispositivos.
function sanitizeServerDeletedSales(db) {
  if (!db || typeof db !== 'object') return { set: new Set(), changed: false };
  const deletedHist = parseArr(db.piremaxx_vendas_excluidas)
    .filter(h => h && typeof h === 'object' && String(h.code || '').trim());
  const histByCodeKey = new Map();
  deletedHist.forEach(h => {
    const k = normSaleCodeKey(h.code);
    if (!histByCodeKey.has(k)) histByCodeKey.set(k, []);
    histByCodeKey.get(k).push(h);
  });

  // Venda ativa que é a MESMA do histórico (mesmo protocolo normalizado e
  // criada antes da exclusão) é ressurreição de aparelho desatualizado:
  // sai da lista ativa. Venda criada DEPOIS da exclusão (reuso legado de
  // protocolo) é outra venda e permanece.
  let changed = false;
  const activeSales = parseArr(db.localSales).filter(sale => {
    if (!sale || typeof sale !== 'object') return false;
    const entries = histByCodeKey.get(normSaleCodeKey(sale.code));
    if (!entries || !entries.length) return true;
    const sameDeleted = entries.some(h => isSameSaleAsDeletedHistory(sale, h));
    if (sameDeleted) changed = true;
    return !sameDeleted;
  });
  if (changed) db.localSales = JSON.stringify(activeSales);

  const activeCodeKeys = new Set(activeSales.map(s => normSaleCodeKey(s && s.code)).filter(Boolean));

  // Código com registro no histórico continua excluído mesmo se uma cópia
  // ativa ressuscitou em algum aparelho. Código só em purged com venda
  // ativa presente pode ser venda restaurada: não bloqueia.
  const backedDeleted = new Set();
  deletedHist.forEach(h => {
    if (!activeCodeKeys.has(normSaleCodeKey(h.code))) addCodeVariants(backedDeleted, h.code);
  });
  parseArr(db.purgedDeletedSaleHistoryIds).forEach(pid => {
    const c = String(pid || '').split('::')[0].trim();
    if (c && !activeCodeKeys.has(normSaleCodeKey(c))) addCodeVariants(backedDeleted, c);
  });

  const cleanSet = new Set(backedDeleted);
  const cleanJson = JSON.stringify(Array.from(cleanSet));
  if (db.deletedSaleCodes !== cleanJson || db.deletedSalesCodes !== cleanJson) {
    db.deletedSaleCodes = cleanJson;
    db.deletedSalesCodes = cleanJson;
    changed = true;
  }

  let realMax = 0;
  [...activeSales, ...deletedHist].forEach(s => {
    const n = Number(s && s.code);
    if (!Number.isNaN(n) && n > realMax) realMax = n;
  });
  // Protocolos purgados continuam aposentados: contam para o teto, senão
  // o sanitize rebaixava lastProtocolCode e o número voltava a ser gerado.
  parseArr(db.purgedDeletedSaleHistoryIds).forEach(pid => {
    const n = Number(String(pid || '').split('::')[0].trim());
    if (!Number.isNaN(n) && n > realMax) realMax = n;
  });
  const lastProto = Number.parseInt(String(db.lastProtocolCode || '0'), 10) || 0;
  if (lastProto > realMax + 10) {
    db.lastProtocolCode = realMax > 0 ? String(realMax).padStart(2, '0') : '00';
    changed = true;
  }

  return { set: cleanSet, changed };
}


// ---- Reset de protocolos (entrega limpa, a pedido do Odiman) ----
// Quando vendas E compras estão vazias e o reset ainda não foi feito,
// zera contadores/históricos para recomeçar do 01. A época
// (protocolEpoch) marca o corte: aparelho com estado anterior ao reset
// não consegue ressuscitar registros nem rebloquear códigos, porque o
// servidor ignora vendas/compras/históricos vindos sem a época atual.
// Usuários, produtos, clientes, fornecedores e configurações intactos.
function protocolEpochOf(db) {
  return Number.parseInt(String((db && db.protocolEpoch) || '0'), 10) || 0;
}
function maybeResetProtocolCounters(db) {
  if (!db || typeof db !== 'object' || protocolEpochOf(db) >= 1) return false;
  if (parseArr(db.localSales).length || parseArr(db.piremaxx_compras).length) return false;
  db.protocolEpoch = '1';
  db.protocolResetAt = new Date().toISOString();
  db.lastProtocolCode = '00';
  db.deletedSaleCodes = '[]';
  db.deletedSalesCodes = '[]';
  db.piremaxx_vendas_excluidas = '[]';
  db.purgedDeletedSaleHistoryIds = '[]';
  db.deletedPurchaseCodes = '[]';
  console.log('[ProtocolReset] Vendas e compras vazias: contadores zerados (epoch=1), protocolos recomeçam do 01.');
  return true;
}
// Registro criado antes do reset (ou sem data) vindo de aparelho sem a
// época atual é anterior à entrega limpa: não entra no servidor.
function isPreResetSale(sale, db) {
  if (protocolEpochOf(db) < 1) return false;
  if (Number(sale && sale.protocolEpoch) >= protocolEpochOf(db)) return false;
  const created = String((sale && (sale.createdAt || sale.updatedAt)) || '');
  const resetAt = String(db.protocolResetAt || '');
  return !(created && resetAt && created >= resetAt);
}

function returnBelongsToUser(ret, user, salesByCode) {
  if (isMasterUser(user)) return true;
  if (!ret || typeof ret !== 'object' || !user) return false;
  if (saleBelongsToUser(ret, user)) return true;
  const sc = String(ret.saleCode || '').trim();
  if (sc && salesByCode && salesByCode.has(sc)) {
    return saleBelongsToUser(salesByCode.get(sc), user);
  }
  return false;
}

function mergeSafeCollection(existingArr, incomingArr, deletedSet, getKeyFn) {
  const map = new Map();
  const put = (item, preferIncomingOnTie) => {
    if (!item || typeof item !== 'object') return;
    const key = String(getKeyFn(item) || '').trim();
    if (!key || (deletedSet && deletedSet.has(key))) return;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, item);
      return;
    }
    const prevTs = String(prev.updatedAt || prev.createdAt || prev.date || '');
    const nextTs = String(item.updatedAt || item.createdAt || item.date || '');
    if (nextTs && prevTs) {
      if (nextTs > prevTs || (preferIncomingOnTie && nextTs === prevTs)) {
        map.set(key, item);
      }
    } else if (preferIncomingOnTie) {
      map.set(key, item);
    }
  };
  (Array.isArray(existingArr) ? existingArr : []).forEach(it => put(it, false));
  (Array.isArray(incomingArr) ? incomingArr : []).forEach(it => put(it, true));
  return Array.from(map.values());
}

let dbMutationQueue = Promise.resolve();
function enqueueDbMutation(task) {
  const run = dbMutationQueue.then(task, task);
  dbMutationQueue = run.then(() => {}, () => {});
  return run;
}

function handleRequest(req, res) {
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

        const ttl = remember ? SESSION_TTL_REMEMBER_MS : SESSION_TTL_DEFAULT_MS;
        const expiresAt = Date.now() + ttl;
        const token = issueSignedSessionToken(safeUser, remember, expiresAt, db);
        sessions.set(token, {
          token,
          user: safeUser,
          remember,
          expiresAt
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
    if (cookies[SESSION_COOKIE]) {
      revokedTokens.add(cookies[SESSION_COOKIE]);
      sessions.delete(cookies[SESSION_COOKIE]);
    }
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
        maybeResetProtocolCounters(db);
        const { set: delSalesSet } = sanitizeServerDeletedSales(db);
        const sales = parseArr(db.localSales);
        const deletedHist = parseArr(db.piremaxx_vendas_excluidas);
        const purgedIds = parseArr(db.purgedDeletedSaleHistoryIds);
        const usedCodeKeys = new Set();
        [...sales, ...deletedHist].forEach(s => {
          const k = normSaleCodeKey(s && s.code);
          if (k) usedCodeKeys.add(k);
        });
        purgedIds.forEach(pid => {
          const k = normSaleCodeKey(String(pid || '').split('::')[0]);
          if (k) usedCodeKeys.add(k);
        });
        delSalesSet.forEach(c => {
          const k = normSaleCodeKey(c);
          if (k) usedCodeKeys.add(k);
        });

        let max = 0;
        [...sales, ...deletedHist].forEach(s => {
          const num = Number(s && s.code);
          if (!Number.isNaN(num) && num > max && (num < 500 || sales.length + deletedHist.length >= 40)) {
            max = num;
          }
        });
        purgedIds.forEach(pid => {
          const num = Number(String(pid || '').split('::')[0].trim());
          if (!Number.isNaN(num) && num > max && num < 500) max = num;
        });
        delSalesSet.forEach(c => {
          const num = Number(c);
          if (!Number.isNaN(num) && num > max && num < 500) max = num;
        });
        // lastProtocolCode é piso permanente, mesmo sem vendas/histórico
        // no servidor (ex.: tudo purgado): ignorá-lo quando sales estava
        // vazio fazia o próximo protocolo voltar para 01.
        // lastProtocolCode é o último protocolo EFETIVAMENTE salvo, nunca
        // uma reserva: consultar o próximo número (abrir Nova Venda) não
        // pode consumir número. Antes, esta rota gravava o candidato como
        // piso a cada abertura do formulário, então abrir e voltar sem
        // salvar queimava o número (01 -> 02 -> 03...).
        let lastSaved = Number.parseInt(String(db.lastProtocolCode || '0'), 10) || 0;
        // Recuperação única (v86): números queimados pela reserva antiga
        // sem nenhuma venda salva correspondente voltam a ficar livres.
        // Venda salva/excluída/purgada continua aposentada via max/used.
        if (!db.protocolBurnedRollbackV86) {
          db.protocolBurnedRollbackV86 = '1';
          if (lastSaved > max) {
            db.lastProtocolCode = max > 0 ? String(max).padStart(2, '0') : '00';
            lastSaved = max;
          }
        }
        if (lastSaved > max && lastSaved <= max + 10) {
          max = lastSaved;
        } else if (lastSaved > max && max === 0 && lastSaved < 500) {
          max = lastSaved;
        }
        let candidate = max + 1;
        let guard = 0;
        while (guard < 10000 && usedCodeKeys.has(String(candidate))) {
          candidate++;
          guard++;
        }
        const nextCode = String(candidate).padStart(2, '0');
        // Consulta apenas: NÃO grava o candidato. O piso só avança quando
        // a venda é salva (/api/sales/save e merge de sync).
        writeServerDB(db);
        sendJson(res, 200, { ok: true, nextCode, maxCode: candidate - 1 });
      } catch (err) {
        sendJson(res, 500, { ok: false, error: 'Erro ao reservar número de protocolo: ' + String(err.message || err) });
      }
      return;
    }

    // ---- Atomic single sale/quote save (prevents deletedSaleCodes drop & multi-seller protocol collision) ----
    if (requested === '/api/sales/save') {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }
      readRequestBuffer(req, res, 5 * 1024 * 1024, buf => {
        try {
          const payload = JSON.parse(buf.toString('utf8') || '{}');
          const rawSale = payload && payload.sale && typeof payload.sale === 'object' ? payload.sale : null;
          if (!rawSale) {
            sendJson(res, 400, { ok: false, error: 'Dados da venda/orçamento inválidos.' });
            return;
          }
          const isNew = Boolean(payload.isNewRecord);
          const master = isMasterUser(authSess.user);
          const db = readServerDB({ strict: true });
          maybeResetProtocolCounters(db);
          // Venda anterior ao reset de protocolos (aparelho antigo
          // tentando reenviar): não ressuscita na entrega limpa.
          if (isPreResetSale(rawSale, db)) {
            sendJson(res, 200, { ok: true, cancelled: true, sale: Object.assign({}, rawSale, { isPendingSync: false }), deletedSaleCodes: [] });
            return;
          }
          const { set: delSet } = sanitizeServerDeletedSales(db);
          const existingSales = parseArr(db.localSales);
          const deletedHist = parseArr(db.piremaxx_vendas_excluidas);

          let maxNum = 0;
          [...existingSales, ...deletedHist].forEach(s => {
            const n = Number(s && s.code);
            if (!Number.isNaN(n) && n > maxNum && (n < 500 || existingSales.length + deletedHist.length >= 40)) {
              maxNum = n;
            }
          });
          const nRaw = Number(rawSale.code);
          if (!Number.isNaN(nRaw) && nRaw > maxNum && (nRaw < 500 || existingSales.length + deletedHist.length >= 40)) {
            maxNum = nRaw;
          }

          const salesMap = new Map();
          existingSales.forEach(s => {
            const c = String(s && s.code || '').trim();
            if (c) salesMap.set(normSaleCodeKey(c), s);
          });

          const sale = Object.assign({}, rawSale);
          let code = String(sale.code || '').trim();
          if (!code) {
            maxNum++;
            code = String(maxNum).padStart(2, '0');
          }

          const existing = salesMap.get(normSaleCodeKey(code));
          // Protocolo de venda cancelada/excluída NUNCA é reutilizado:
          // venda nova que chega com esse número (aparelho desatualizado)
          // é realocada para o próximo número livre. A cancelada mantém
          // o número dela no histórico, sem alteração.
          const cancelledCodes = new Set();
          deletedHist.forEach(h => {
            const hc = String((h && h.code) || '').trim();
            if (hc) { cancelledCodes.add(hc); const hn = Number(hc); if (!Number.isNaN(hn) && hn > 0) { cancelledCodes.add(String(hn)); cancelledCodes.add(String(hn).padStart(2, '0')); } }
          });
          parseArr(db.purgedDeletedSaleHistoryIds).forEach(pid => {
            const pc = String(pid || '').split('::')[0].trim();
            if (pc) { cancelledCodes.add(pc); const pn = Number(pc); if (!Number.isNaN(pn) && pn > 0) { cancelledCodes.add(String(pn)); cancelledCodes.add(String(pn).padStart(2, '0')); } }
          });
          const sameCancelledSale = saleMatchesDeletedHistory(sale, deletedHist);
          // Vale mesmo sem isNewRecord: se não há venda ativa com esse
          // código, não é edição de venda existente — é venda nova (ou a
          // própria cancelada sincronizando tarde) e o número de uma
          // cancelada/purgada não pode ser reutilizado.
          if (!existing && sameCancelledSale) {
            // É a própria venda cancelada sincronizando tarde: ela
            // continua cancelada, com o número dela, e não volta
            // para a lista ativa.
            sendJson(res, 200, { ok: true, sale: Object.assign({}, sale, { code, isPendingSync: false }), deletedSaleCodes: Array.from(delSet), cancelled: true });
            return;
          }
          if (!existing && (cancelledCodes.has(code) || delSet.has(code))) {
            let candidate = maxNum + 1;
            let guard = 0;
            while (
              guard < 10000 &&
              (
                salesMap.has(String(candidate).padStart(2, '0')) ||
                salesMap.has(String(candidate)) ||
                cancelledCodes.has(String(candidate).padStart(2, '0')) ||
                cancelledCodes.has(String(candidate)) ||
                delSet.has(String(candidate).padStart(2, '0')) ||
                delSet.has(String(candidate))
              )
            ) { candidate++; guard++; }
            sale.conflictReassignedFrom = code;
            code = String(candidate).padStart(2, '0');
            maxNum = Math.max(maxNum, candidate);
          }
          // Venda NOVA com protocolo já ativo: só é a mesma venda se for
          // retry idêntico (mesmo createdAt, cliente, total e vendedor).
          // createdAt herdado da venda antiga pelo front fazia a nova
          // sobrescrever a ativa existente com o mesmo número.
          const isExactRetryOfExisting = Boolean(
            existing && sale.createdAt && existing.createdAt &&
            String(existing.createdAt) === String(sale.createdAt) &&
            normSaleIdentityText(existing.client) === normSaleIdentityText(sale.client) &&
            Math.abs((Number(existing.total) || 0) - (Number(sale.total) || 0)) <= 0.005 &&
            normSaleIdentityText(existing.vendor) === normSaleIdentityText(sale.vendor)
          );
          const isNewCollisionWithExisting = Boolean(isNew && existing && !isExactRetryOfExisting);
          if (!master) {
            if (!isNew && existing && !saleBelongsToUser(existing, authSess.user)) {
              sendJson(res, 403, { ok: false, error: 'Você só pode alterar vendas/orçamentos do seu próprio usuário.' });
              return;
            }
            if (existing && !saleBelongsToUser(existing, authSess.user)) {
              // Protocolo já pertence a outro vendedor: realoca automaticamente para o próximo código livre
              let candidate = maxNum + 1;
              let guard = 0;
              while (
                guard < 10000 &&
                (
                  salesMap.has(String(candidate).padStart(2, '0')) ||
                  salesMap.has(String(candidate)) ||
                  delSet.has(String(candidate).padStart(2, '0')) ||
                  delSet.has(String(candidate))
                )
              ) {
                candidate++;
                guard++;
              }
              const oldCode = code;
              code = String(candidate).padStart(2, '0');
              sale.conflictReassignedFrom = oldCode;
              maxNum = Math.max(maxNum, candidate);
            } else if (isNewCollisionWithExisting) {
              // Nova venda com protocolo já usado por venda própria antiga
              // (lista local desatualizada): realoca em vez de sobrescrever.
              let candidate = maxNum + 1;
              let guard = 0;
              while (
                guard < 10000 &&
                (
                  salesMap.has(String(candidate).padStart(2, '0')) ||
                  salesMap.has(String(candidate)) ||
                  delSet.has(String(candidate).padStart(2, '0')) ||
                  delSet.has(String(candidate))
                )
              ) {
                candidate++;
                guard++;
              }
              const oldCode = code;
              code = String(candidate).padStart(2, '0');
              sale.conflictReassignedFrom = oldCode;
              maxNum = Math.max(maxNum, candidate);
            }
            sale.vendor = authSess.user.nome || sale.vendor || '';
            sale.vendorLogin = String(authSess.user.login || '').toLowerCase();
            sale.vendorId = authSess.user.id;
          } else if (isNewCollisionWithExisting) {
            let candidate = maxNum + 1;
            let guard = 0;
            while (
              guard < 10000 &&
              (
                salesMap.has(String(candidate).padStart(2, '0')) ||
                salesMap.has(String(candidate)) ||
                delSet.has(String(candidate).padStart(2, '0')) ||
                delSet.has(String(candidate))
              )
            ) {
              candidate++;
              guard++;
            }
            const oldCode = code;
            code = String(candidate).padStart(2, '0');
            sale.conflictReassignedFrom = oldCode;
            maxNum = Math.max(maxNum, candidate);
          }

          if (master) {
            applyVendorIdentityFromUsers(getUsersListFromDB(db), sale);
          }
          const nowIso = new Date().toISOString();
          sale.code = code;
          sale.source = 'userOverride';
          sale.createdAt = (existing && !isNew && existing.createdAt) || sale.createdAt || nowIso;
          sale.updatedAt = nowIso;
          sale.isPendingSync = false;

          // Remove o protocolo salvo de qualquer lista antiga de excluídos
          delSet.delete(code);
          const numericCode = Number(code);
          if (!Number.isNaN(numericCode) && numericCode > 0) {
            delSet.delete(String(numericCode));
            delSet.delete(String(numericCode).padStart(2, '0'));
          }

          salesMap.set(normSaleCodeKey(code), sale);
          const mergedSales = Array.from(salesMap.values()).sort((a, b) => (Number(b.code) || 0) - (Number(a.code) || 0));
          db.localSales = JSON.stringify(mergedSales);
          const delJson = JSON.stringify(Array.from(delSet));
          db.deletedSaleCodes = delJson;
          db.deletedSalesCodes = delJson;
          if (maxNum > 0 && maxNum < 500 &&
              maxNum > (Number.parseInt(String(db.lastProtocolCode || '0'), 10) || 0)) {
            db.lastProtocolCode = String(maxNum).padStart(2, '0');
          }
          writeServerDB(db);
          console.log(`[Sales] save ok user=${String(authSess.user.login || authSess.user.id || 'unknown')} code=${code} totalSales=${mergedSales.length}`);
          sendJson(res, 200, { ok: true, sale, deletedSaleCodes: Array.from(delSet) });
        } catch (err) {
          console.error('[Sales] save failed:', String(err && err.message || err));
          sendJson(res, 500, { ok: false, error: String(err.message || err) });
        }
      });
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
          if (!isMasterUser(authSess.user)) {
            const existingSale = parseArr(db.localSales).find(s => String(s && s.code || '').trim() === saleCode);
            if (existingSale && !saleBelongsToUser(existingSale, authSess.user)) {
              sendJson(res, 403, { ok: false, error: 'Você não tem permissão para alterar lançamentos de vendas de outro vendedor.' });
              return;
            }
          }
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

    // ---- Anti-fraud soft delete of sales (moves to Histórico de Excluídos) ----
    if (requested === '/api/sales/delete') {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }
      readRequestBuffer(req, res, 5 * 1024 * 1024, buf => {
        try {
          const payload = JSON.parse(buf.toString('utf8') || '{}');
          const reqCodes = Array.from(new Set(
            (Array.isArray(payload.codes) ? payload.codes : [])
              .map(c => String(c || '').trim())
              .filter(Boolean)
          ));
          if (!reqCodes.length) {
            sendJson(res, 400, { ok: false, error: 'Nenhum protocolo informado para exclusão.' });
            return;
          }

          const db = readServerDB({ strict: true });
          const existingSales = parseArr(db.localSales);
          // Código pode vir '02' do aparelho e estar '2' no servidor (ou
          // vice-versa): casar pelo protocolo normalizado, senão a venda
          // é arquivada no histórico mas continua ativa no servidor e
          // reaparece nos outros aparelhos.
          const existingByCode = new Map(existingSales.map(s => [normSaleCodeKey(s && s.code), s]));
          const snapshots = Array.isArray(payload.salesSnapshots) ? payload.salesSnapshots : [];
          const snapByCode = new Map(snapshots.map(s => [normSaleCodeKey(s && s.code), s]));

          const allowedCodes = new Set();
          const toArchive = [];
          const deniedCodes = [];

          reqCodes.forEach(code => {
            const srvSale = existingByCode.get(normSaleCodeKey(code));
            let target = srvSale || snapByCode.get(normSaleCodeKey(code));
            if (!target) return;
            if (!isMasterUser(authSess.user)) {
              if (srvSale && !saleBelongsToUser(srvSale, authSess.user)) {
                deniedCodes.push(code);
                return;
              }
              if (!srvSale) {
                target = Object.assign({}, target, {
                  vendor: authSess.user.nome || target.vendor || '',
                  vendorLogin: String(authSess.user.login || '').toLowerCase(),
                  vendorId: authSess.user.id
                });
              }
            }
            allowedCodes.add(code);
            if (target && target.code != null) allowedCodes.add(String(target.code).trim());
            toArchive.push(target);
          });

          if (!allowedCodes.size && deniedCodes.length) {
            sendJson(res, 403, { ok: false, error: 'Você só pode excluir vendas realizadas pelo seu próprio usuário.' });
            return;
          }

          createServerSnapshot(db, 'sale-soft-delete', false);
          archiveSalesIntoHistory(db, toArchive, authSess.user);

          const allowedKeys = new Set(Array.from(allowedCodes).map(normSaleCodeKey));
          db.localSales = JSON.stringify(existingSales.filter(s => !allowedKeys.has(normSaleCodeKey(s && s.code))));
          const delSet = new Set([
            ...parseArr(db.deletedSaleCodes),
            ...parseArr(db.deletedSalesCodes)
          ].map(x => String(x || '').trim()).filter(Boolean));
          allowedCodes.forEach(c => addCodeVariants(delSet, c));
          const delJson = JSON.stringify(Array.from(delSet));
          db.deletedSaleCodes = delJson;
          db.deletedSalesCodes = delJson;

          // Remove receivables tied to soft-deleted sales
          const currentRecs = parseArr(db.piremaxx_contas_receber);
          const recDelSet = new Set(parseArr(db.deletedReceivableCodes).map(x => String(x || '').trim()).filter(Boolean));
          const keptRecs = currentRecs.filter(item => {
            if (!item || typeof item !== 'object') return false;
            const sc = String(item.saleCode || '').trim();
            const desc = String(item.description || item.descricao || '');
            const descMatch = desc.match(/(?:c[óo]digo|venda\s*#?)\s*(\d+)/i);
            const matchedCode = sc || (descMatch ? String(descMatch[1]).trim() : '');
            if (matchedCode && allowedKeys.has(normSaleCodeKey(matchedCode))) {
              const idStr = String(item.id ?? item.code ?? '').trim();
              if (idStr) recDelSet.add(idStr);
              return false;
            }
            return true;
          });
          db.piremaxx_contas_receber = JSON.stringify(keptRecs);
          db.deletedReceivableCodes = JSON.stringify(Array.from(recDelSet));

          writeServerDB(db);
          const allHistory = parseArr(db.piremaxx_vendas_excluidas);
          const visibleHistory = isMasterUser(authSess.user)
            ? allHistory
            : allHistory.filter(h => saleBelongsToUser(h, authSess.user));
          sendJson(res, 200, {
            ok: true,
            deletedCodes: Array.from(allowedCodes),
            deniedCodes,
            history: visibleHistory
          });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: String(err.message || err) });
        }
      });
      return;
    }

    // ---- Permanent purge from Histórico de Excluídos (STRICTLY MASTER ONLY) ----
    if (requested === '/api/deleted-sales/purge') {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }
      if (!isMasterUser(authSess.user)) {
        sendJson(res, 403, { ok: false, error: 'Apenas usuários com controle total (Master) podem excluir registros do histórico de excluídos.' });
        return;
      }
      readRequestBuffer(req, res, 5 * 1024 * 1024, buf => {
        try {
          const payload = JSON.parse(buf.toString('utf8') || '{}');
          const idSet = new Set(
            (Array.isArray(payload.historyIds) ? payload.historyIds : [])
              .map(x => String(x || '').trim())
              .filter(Boolean)
          );
          const codeSet = new Set(
            (Array.isArray(payload.codes) ? payload.codes : [])
              .map(x => String(x || '').trim())
              .filter(Boolean)
          );
          // Registros completos selecionados na tela. Eles podem existir
          // só no aparelho (exclusão que nunca chegou ao servidor): nesse
          // caso o purge aposenta o protocolo e tira a venda ativa do
          // servidor, em vez de responder "não localizado".
          const entries = (Array.isArray(payload.entries) ? payload.entries : [])
            .filter(e => e && typeof e === 'object' && String(e.code || '').trim());
          entries.forEach(e => {
            codeSet.add(String(e.code).trim());
            if (e.historyId) idSet.add(String(e.historyId).trim());
            const ident = getDeletedSaleIdentity(e);
            if (ident) idSet.add(ident);
          });
          if (!idSet.size && !codeSet.size) {
            sendJson(res, 400, { ok: false, error: 'Selecione ao menos um registro do histórico para excluir definitivamente.' });
            return;
          }

          const db = readServerDB({ strict: true });
          createServerSnapshot(db, 'before-history-purge', true);

          const history = parseArr(db.piremaxx_vendas_excluidas);
          const purgedSet = new Set(parseArr(db.purgedDeletedSaleHistoryIds).map(x => String(x || '').trim()).filter(Boolean));
          // Protocolo de venda excluída nunca é reutilizado, nem após a
          // exclusão definitiva do histórico: o código permanece em
          // deletedSaleCodes (e a identidade em purgedDeletedSaleHistoryIds).
          const delSet = new Set([
            ...parseArr(db.deletedSaleCodes),
            ...parseArr(db.deletedSalesCodes)
          ].map(x => String(x || '').trim()).filter(Boolean));

          // Fallback por código só quando há UM registro daquele protocolo
          // no histórico: nunca atinge outra venda de mesmo código.
          const histCountByKey = new Map();
          history.forEach(item => {
            if (!item || typeof item !== 'object') return;
            const k = normSaleCodeKey(item.code);
            histCountByKey.set(k, (histCountByKey.get(k) || 0) + 1);
          });
          const uniqueCodeSet = new Set(
            Array.from(codeSet).filter(c => histCountByKey.get(normSaleCodeKey(c)) === 1)
          );

          let purgedCount = 0;
          const matchedKeys = new Set();
          let activeSales = parseArr(db.localSales);
          const remaining = history.filter(item => {
            if (!item || typeof item !== 'object') return false;
            if (historyEntryMatchesIds(item, idSet, uniqueCodeSet.size ? uniqueCodeSet : null)) {
              const hid = String(item.historyId || '').trim();
              if (hid) purgedSet.add(hid);
              const ident = getDeletedSaleIdentity(item);
              if (ident) purgedSet.add(ident);
              const c = String(item.code || '').trim();
              if (c) {
                // Se existe venda ATIVA distinta com o mesmo protocolo
                // (reuso legado), bloquear o código puro esconderia a
                // ativa nos outros aparelhos: aposenta só a identidade
                // da excluída, sem tocar no número da ativa.
                const hasDistinctActive = activeSales.some(s =>
                  normSaleCodeKey(s && s.code) === normSaleCodeKey(c) &&
                  !isSameSaleAsDeletedHistory(s, item));
                if (!hasDistinctActive) {
                  addCodeVariants(purgedSet, c);
                  addCodeVariants(delSet, c);
                }
                matchedKeys.add(normSaleCodeKey(c));
              }
              purgedCount++;
              return false;
            }
            return true;
          });

          // Registros selecionados que não estavam no histórico do
          // servidor: aposenta o protocolo e remove a venda ativa
          // correspondente (mesma venda), para a exclusão propagar para
          // todos os aparelhos em vez de falhar com "não localizado".
          entries.forEach(entry => {
            const c = String(entry.code || '').trim();
            const key = normSaleCodeKey(c);
            if (matchedKeys.has(key)) return;
            if (remaining.some(h => normSaleCodeKey(h && h.code) === key)) return;
            const activeIdx = activeSales.findIndex(s => normSaleCodeKey(s && s.code) === key);
            let hasDistinctActive = false;
            if (activeIdx >= 0) {
              if (!isSameSaleAsDeletedHistory(activeSales[activeIdx], entry)) {
                // Venda ativa de outro registro com o mesmo protocolo
                // (reuso legado): não apaga a ativa nem bloqueia o
                // número dela; o purge vale só para este registro.
                hasDistinctActive = true;
              } else {
                activeSales.splice(activeIdx, 1);
              }
            }
            const hid = String(entry.historyId || '').trim();
            if (hid) purgedSet.add(hid);
            const ident = getDeletedSaleIdentity(entry);
            if (ident) purgedSet.add(ident);
            if (!hasDistinctActive) {
              addCodeVariants(purgedSet, c);
              addCodeVariants(delSet, c);
            }
            matchedKeys.add(key);
            purgedCount++;
          });
          db.localSales = JSON.stringify(activeSales);

          db.piremaxx_vendas_excluidas = JSON.stringify(remaining);
          db.purgedDeletedSaleHistoryIds = JSON.stringify(Array.from(purgedSet));
          const delJson = JSON.stringify(Array.from(delSet));
          db.deletedSaleCodes = delJson;
          db.deletedSalesCodes = delJson;
          writeServerDB(db);
          sendJson(res, 200, { ok: true, purgedCount, history: remaining, deletedSaleCodes: Array.from(delSet) });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: String(err.message || err) });
        }
      });
      return;
    }


    // ---- Restore deleted sales from Histórico de Excluídos (STRICTLY MASTER ONLY) ----
    if (requested === '/api/deleted-sales/restore') {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }
      if (!isMasterUser(authSess.user)) {
        sendJson(res, 403, { ok: false, error: 'Apenas usuários com controle total (Master) podem restaurar vendas excluídas.' });
        return;
      }
      readRequestBuffer(req, res, 5 * 1024 * 1024, buf => {
        try {
          const payload = JSON.parse(buf.toString('utf8') || '{}');
          const idSet = new Set(
            (Array.isArray(payload.historyIds) ? payload.historyIds : [])
              .map(x => String(x || '').trim())
              .filter(Boolean)
          );
          const codeSet = new Set(
            (Array.isArray(payload.codes) ? payload.codes : [])
              .map(x => String(x || '').trim())
              .filter(Boolean)
          );
          (Array.isArray(payload.entries) ? payload.entries : []).forEach(e => {
            if (!e || typeof e !== 'object' || !String(e.code || '').trim()) return;
            codeSet.add(String(e.code).trim());
            if (e.historyId) idSet.add(String(e.historyId).trim());
            const ident = getDeletedSaleIdentity(e);
            if (ident) idSet.add(ident);
          });
          if (!idSet.size && !codeSet.size) {
            sendJson(res, 400, { ok: false, error: 'Selecione ao menos um registro do histórico para restaurar.' });
            return;
          }

          const db = readServerDB({ strict: true });
          const history = parseArr(db.piremaxx_vendas_excluidas);
          const sales = parseArr(db.localSales);
          const purgedSet = new Set(parseArr(db.purgedDeletedSaleHistoryIds).map(x => String(x || '').trim()).filter(Boolean));
          const delSalesSet = new Set([
            ...parseArr(db.deletedSaleCodes),
            ...parseArr(db.deletedSalesCodes)
          ].map(x => String(x || '').trim()).filter(Boolean));

          let maxNum = 0;
          [...sales, ...history].forEach(s => {
            const n = Number(s && s.code);
            if (!Number.isNaN(n) && n > maxNum) maxNum = n;
          });
          const salesMap = new Map(sales.map(s => [normSaleCodeKey(s && s.code), s]));
          const histCountByKey = new Map();
          history.forEach(item => {
            if (!item || typeof item !== 'object') return;
            const k = normSaleCodeKey(item.code);
            histCountByKey.set(k, (histCountByKey.get(k) || 0) + 1);
          });
          const uniqueCodeSet = new Set(
            Array.from(codeSet).filter(c => histCountByKey.get(normSaleCodeKey(c)) === 1)
          );
          const restoredSales = [];
          const nowIso = new Date().toISOString();

          const remainingHistory = history.filter(item => {
            if (!item || typeof item !== 'object') return false;
            const hid = String(item.historyId || getDeletedSaleIdentity(item) || '').trim();
            if (!historyEntryMatchesIds(item, idSet, uniqueCodeSet.size ? uniqueCodeSet : null)) return true;

            const copy = Object.assign({}, item);
            delete copy.historyId;
            delete copy.deletedAt;
            delete copy.deletedBy;
            delete copy.deletedByLogin;
            delete copy.deletedById;
            const code = String(copy.code || '').trim();
            if (salesMap.has(normSaleCodeKey(code))) {
              const cur = salesMap.get(normSaleCodeKey(code));
              if (String(cur.createdAt || '') !== String(copy.createdAt || '')) {
                // Venda cancelada mantém o número do protocolo: em caso
                // de colisão legada, ela NÃO é renumerada nem restaurada;
                // permanece no histórico com o número original.
                return true;
              }
            }
            copy.updatedAt = nowIso;
            saleCodeVariants(code).forEach(v => delSalesSet.delete(v));
            purgedSet.add(hid);
            const ident = getDeletedSaleIdentity(item);
            if (ident) purgedSet.add(ident);
            salesMap.set(normSaleCodeKey(code), copy);
            restoredSales.push(copy);
            return false;
          });

          const mergedSales = Array.from(salesMap.values()).sort((a, b) => (Number(b.code) || 0) - (Number(a.code) || 0));
          db.localSales = JSON.stringify(mergedSales);
          const delJson = JSON.stringify(Array.from(delSalesSet));
          db.deletedSaleCodes = delJson;
          db.deletedSalesCodes = delJson;
          db.piremaxx_vendas_excluidas = JSON.stringify(remainingHistory);
          db.purgedDeletedSaleHistoryIds = JSON.stringify(Array.from(purgedSet));
          writeServerDB(db);
          sendJson(res, 200, { ok: true, restoredSales, history: remainingHistory });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: String(err.message || err) });
        }
      });
      return;
    }

    // ---- Master-only Backup Restore endpoint ----
    if (requested === '/api/backup/restore') {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false, error: 'Method not allowed' }); return; }
      if (!isMasterUser(authSess.user)) {
        sendJson(res, 403, { ok: false, error: 'Somente usuários Master podem restaurar backups.' });
        return;
      }
      readRequestBuffer(req, res, 35 * 1024 * 1024, buf => {
        try {
          const body = JSON.parse(buf.toString('utf8') || '{}');
          const mode = body.mode === 'full' ? 'full' : 'merge';
          const incomingData = body.data && typeof body.data === 'object' ? body.data : null;
          if (!incomingData) {
            sendJson(res, 400, { ok: false, error: 'Dados de backup inválidos.' });
            return;
          }

          const db = readServerDB({ strict: true });
          createServerSnapshot(db, `before-restore-${mode}`, true);

          Object.entries(incomingData).forEach(([k, rawVal]) => {
            if (typeof k !== 'string') return;
            const valStr = typeof rawVal === 'string' ? rawVal : JSON.stringify(rawVal);
            if (k === 'piremaxx_usuarios') {
              const existingUsers = getUsersListFromDB(db);
              const existingById = new Map(existingUsers.map(u => [Number(u.id), u]));
              const existingByLogin = new Map(existingUsers.map(u => [String(u.login || '').toLowerCase(), u]));
              const incUsers = parseArr(valStr);
              if (!incUsers.length) return;
              const mergedUsers = incUsers.map(u => {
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
            if (mode === 'full') {
              db[k] = valStr;
            } else {
              const curStr = db[k];
              if (!curStr || curStr === '[]' || curStr === '{}') {
                db[k] = valStr;
              } else {
                try {
                  const curParsed = JSON.parse(curStr);
                  const incParsed = JSON.parse(valStr);
                  if (Array.isArray(curParsed) && Array.isArray(incParsed)) {
                    const merged = mergeSafeCollection(
                      curParsed,
                      incParsed,
                      null,
                      it => it && (it.historyId ?? it.code ?? it.id ?? it.login ?? it.placa ?? it.nome ?? it.name ?? JSON.stringify(it))
                    );
                    db[k] = JSON.stringify(merged);
                  } else if (curParsed && incParsed && typeof curParsed === 'object' && typeof incParsed === 'object') {
                    db[k] = JSON.stringify(Object.assign({}, incParsed, curParsed));
                  }
                } catch (e) {}
              }
            }
          });

          writeServerDB(db);
          sendJson(res, 200, { ok: true, mode });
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
            if (!canUserDeleteRecords(authSess.user)) {
              sendJson(res, 403, { ok: false, error: 'Seu usuário não tem permissão para excluir lançamentos financeiros.' });
              return;
            }
            const ids = new Set(
              (Array.isArray(payload.ids) ? payload.ids : [])
                .map(x => String(x == null ? '' : x).replace('♨', '').trim().split(/\s+/)[0])
                .filter(Boolean)
            );
            if (!ids.size) {
              sendJson(res, 400, { ok: false, error: 'Nenhum código informado para exclusão.' });
              return;
            }
            createServerSnapshot(db, 'finance-delete', false);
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
          const protocolReset = maybeResetProtocolCounters(db);
          const identitiesFixed = backfillSaleVendorIdentities(db);
          const cleaned = sanitizeServerDeletedSales(db);
          if (cleaned.changed || identitiesFixed || protocolReset) {
            try { writeServerDB(db); } catch (e) {}
          }
          const params = new URL(req.url, 'http://localhost').searchParams;
          const excludeParam = String(params.get('exclude') || '').trim();
          const excludeSet = excludeParam
            ? new Set(excludeParam.split(',').map(s => s.trim()).filter(Boolean))
            : new Set();

          const master = isMasterUser(authSess.user);
          const allSalesList = !master ? parseArr(db.localSales) : null;
          const allSalesByCode = !master
            ? new Map(allSalesList.map(s => [String(s && s.code || '').trim(), s]))
            : null;

          const responseObj = {};
          // Send only the sanitized authenticated identity so the frontend
          // can refresh a stale local session before applying visibility
          // filters. The server remains the authority for the data scope.
          responseObj.__sessionUser = sanitizeUser(authSess.user);
          Object.entries(db).forEach(([k, v]) => {
            if (k === '__authSecret' || excludeSet.has(k)) return;
            if (k === 'piremaxx_usuarios') {
              const sanitized = parseArr(v).map(sanitizeUser).filter(Boolean);
              responseObj[k] = JSON.stringify(sanitized);
              return;
            }
            if (!master && k === 'localSales') {
              const ownSales = parseArr(v).filter(s => saleBelongsToUser(s, authSess.user));
              responseObj[k] = JSON.stringify(ownSales);
              return;
            }
            if (!master && k === 'piremaxx_vendas_excluidas') {
              const ownDeleted = parseArr(v).filter(h => saleBelongsToUser(h, authSess.user));
              responseObj[k] = JSON.stringify(ownDeleted);
              return;
            }
            if (!master && k === 'localReturns') {
              const ownReturns = parseArr(v).filter(r => returnBelongsToUser(r, authSess.user, allSalesByCode));
              responseObj[k] = JSON.stringify(ownReturns);
              return;
            }
            responseObj[k] = v;
          });
          const returnedSales = responseObj.localSales ? parseArr(responseObj.localSales) : [];
          console.log(`[Storage] GET user=${String(authSess.user.login || authSess.user.id || 'unknown')} master=${master} totalSales=${parseArr(db.localSales).length} returnedSales=${returnedSales.length} codes=${returnedSales.map(s => String(s && s.code || '') + ':' + String(s && s.type || '')).join(',')}`);
          sendJson(res, 200, responseObj);
        } catch (err) {
          console.error('[Storage] GET failed:', String(err && err.message || err));
          sendJson(res, 500, { ok: false, error: 'Erro ao ler banco de dados: ' + String(err.message || err) });
        }
        return;
      }

      if (req.method === 'POST') {
        readRequestBuffer(req, res, 25 * 1024 * 1024, buf => {
          try {
            const payload = JSON.parse(buf.toString('utf8') || '{}');
            const db = readServerDB({ strict: true });
            maybeResetProtocolCounters(db);
            // Aparelho anterior ao reset de protocolos: ignora vendas,
            // compras, histórico e códigos excluídos dele, para não
            // ressuscitar lançamentos nem rebloquear o 01.
            if (protocolEpochOf(db) >= 1 &&
                !(Number(payload.piremaxx_protocol_epoch) >= protocolEpochOf(db))) {
              ['localSales', 'piremaxx_compras', 'piremaxx_vendas_excluidas',
               'deletedSaleCodes', 'deletedSalesCodes',
               'purgedDeletedSaleHistoryIds', 'deletedPurchaseCodes']
                .forEach(k => { delete payload[k]; });
            }
            delete payload.piremaxx_protocol_epoch;
            const master = isMasterUser(authSess.user);
            const canDelete = canUserDeleteRecords(authSess.user);
            const allFinDeletedKeys = new Set(Object.values(FINANCE_STORE_MAP).map(p => p[1]));
            const allFinStoreKeys = new Map(Object.values(FINANCE_STORE_MAP).map(p => [p[0], p[1]]));
            const generalDeletedKeys = new Set([
              'deletedProductCodes',
              'deletedServiceCodes',
              'deletedContactCodes',
              'deletedCollectionCodes',
              'deletedPurchaseCodes',
              'deletedReturnCodes'
            ]);

            const mergeDeletedSet = (key, incomingRaw) => {
              const cur = parseArr(db[key]);
              if (!canDelete) {
                return new Set(cur.map(x => String(x || '').trim()).filter(Boolean));
              }
              const inc = parseArr(incomingRaw);
              return new Set([...cur, ...inc].map(x => String(x || '').trim()).filter(Boolean));
            };

            // 1) Sanitiza códigos excluídos legados (1..3477 sem histórico).
            // Exclusões reais de vendas ocorrem via /api/sales/delete ou snapshots autenticados em piremaxx_vendas_excluidas
            // (nunca por lista bruta deletedSaleCodes de outro navegador desatualizado).
            backfillSaleVendorIdentities(db);
            const { set: existingServerDelSales } = sanitizeServerDeletedSales(db);

            if (Object.prototype.hasOwnProperty.call(payload, 'piremaxx_vendas_excluidas') && canDelete) {
              const incomingHist = parseArr(payload.piremaxx_vendas_excluidas).filter(item => {
                if (!item || typeof item !== 'object' || !item.deletedAt) return false;
                return master || saleBelongsToUser(item, authSess.user);
              });
              const purgedSet = new Set(parseArr(db.purgedDeletedSaleHistoryIds).map(x => String(x || '').trim()).filter(Boolean));
              const purgedNorm = new Set(Array.from(purgedSet).map(normHistoryIdKey));
              const filteredHist = incomingHist.filter(item => {
                const hid = String(item.historyId || getDeletedSaleIdentity(item) || '').trim();
                const ident = getDeletedSaleIdentity(item);
                return !(purgedNorm.has(normHistoryIdKey(hid)) || (ident && purgedNorm.has(normHistoryIdKey(ident))));
              });
              if (filteredHist.length) {
                const currentSales = parseArr(db.localSales);
                const salesByCode = new Map(currentSales.map(s => [normSaleCodeKey(s && s.code), s]));
                let removedAnyActive = false;
                filteredHist.forEach(item => {
                  const c = String(item.code || '').trim();
                  if (!c) return;
                  const activeSale = salesByCode.get(normSaleCodeKey(c));
                  if (activeSale) {
                    if (!master && !saleBelongsToUser(activeSale, authSess.user)) return;
                    const activeCreated = String(activeSale.createdAt || '');
                    const delTs = String(item.deletedAt || '');
                    // Só exclui se o registro do histórico for a MESMA
                    // venda (identidade, não só protocolo/data): histórico
                    // antigo de outra venda que reutilizou o número no
                    // legado não pode apagar a venda ativa atual, mesmo
                    // com deletedAt posterior à criação dela.
                    const sameSale = isSameSaleAsDeletedHistory(activeSale, item);
                    if (sameSale && (!activeCreated || !delTs || delTs >= activeCreated)) {
                      salesByCode.delete(normSaleCodeKey(c));
                      addCodeVariants(existingServerDelSales, c);
                      removedAnyActive = true;
                    }
                  } else {
                    addCodeVariants(existingServerDelSales, c);
                  }
                });
                if (removedAnyActive) {
                  createServerSnapshot(db, 'offline-sale-delete', false);
                  db.localSales = JSON.stringify(Array.from(salesByCode.values()));
                }
                archiveSalesIntoHistory(db, filteredHist, authSess.user);
                const mergedDelStr = JSON.stringify(Array.from(existingServerDelSales));
                db.deletedSaleCodes = mergedDelStr;
                db.deletedSalesCodes = mergedDelStr;
              }
            }

            // Mapa da última data de exclusão por código para impedir que cache antigo ressuscite vendas excluídas
            const deletedAtByCode = new Map();
            parseArr(db.piremaxx_vendas_excluidas).forEach(h => {
              if (!h || typeof h !== 'object') return;
              const c = String(h.code || '').trim();
              const dAt = String(h.deletedAt || '');
              if (c && dAt && (!deletedAtByCode.has(c) || dAt > deletedAtByCode.get(c))) {
                deletedAtByCode.set(c, dAt);
              }
            });

            Object.entries(payload).forEach(([k, v]) => {
              if (typeof k !== 'string') return;
              if (
                k === '__authSecret' ||
                k === 'deletedSaleCodes' ||
                k === 'deletedSalesCodes' ||
                k === 'deletedSales' ||
                k === 'purgedDeletedSaleHistoryIds' ||
                k === 'piremaxx_vendas_excluidas'
              ) {
                return;
              }
              if (k === 'piremaxx_usuarios') {
                if (!master) return;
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
                const deletedHistList = parseArr(db.piremaxx_vendas_excluidas);
                let maxNum = 0;
                [...existingSales, ...incomingSales, ...deletedHistList].forEach(s => {
                  const n = Number(s && s.code);
                  if (!Number.isNaN(n) && n > maxNum && (n < 500 || existingSales.length + deletedHistList.length >= 40)) {
                    maxNum = n;
                  }
                });
                const map = new Map();
                existingSales.forEach(s => {
                  const c = String(s && s.code || '').trim();
                  // Ativa ja existente no servidor nao some so porque o
                  // codigo consta em deletedSaleCodes (purge/reuso legado):
                  // sync de aparelho desatualizado apagava a venda nova.
                  // So sai se for a MESMA venda do historico de excluidos.
                  if (c && !saleMatchesDeletedHistory(s, deletedHistList)) map.set(normSaleCodeKey(c), s);
                });
                let unblockedAnyDeleted = false;
                incomingSales.forEach(rawSale => {
                  if (!rawSale || typeof rawSale !== 'object') return;
                  let s = Object.assign({}, rawSale, { source: 'userOverride', isPendingSync: false });
                  let c = String(s.code || '').trim();
                  if (!c) return;

                  // Para vendedores não-Master: impede falsificar vendedor ou alterar venda de terceiro
                  if (!master) {
                    const claimedLogin = normRoleText(rawSale.vendorLogin).replace(/\s+/g, '');
                    const myLogin = normRoleText(authSess.user.login).replace(/\s+/g, '');
                    const claimedId = rawSale.vendorId;
                    const loginMismatch = Boolean(claimedLogin && myLogin && claimedLogin !== myLogin);
                    const idMismatch = Boolean(
                      claimedId != null && String(claimedId).trim() !== '' &&
                      authSess.user.id != null && Number(claimedId) !== Number(authSess.user.id)
                    );
                    // Login igual = venda do próprio vendedor, mesmo se o
                    // vendorId for antigo (usuário recriado com outro id).
                    const belongsToOther = loginMismatch || (!claimedLogin && idMismatch);
                    if (belongsToOther && !rawSale.isPendingSync) {
                      // Lista antiga de outro aparelho/usuário: ignora em vez de
                      // realocar o protocolo e trocar o dono da venda.
                      return;
                    }
                    const existing = map.get(normSaleCodeKey(c));
                    if (existing && !saleBelongsToUser(existing, authSess.user)) {
                      // Vendedor não recebe vendas de outros vendedores: qualquer colisão de código aqui é nova venda do vendedor
                      let candidate = maxNum + 1;
                      let guard = 0;
                      while (
                        guard < 10000 &&
                        (
                          map.has(String(candidate).padStart(2, '0')) ||
                          map.has(String(candidate)) ||
                          existingServerDelSales.has(String(candidate).padStart(2, '0')) ||
                          existingServerDelSales.has(String(candidate))
                        )
                      ) {
                        candidate++;
                        guard++;
                      }
                      const oldCode = c;
                      c = String(candidate).padStart(2, '0');
                      maxNum = Math.max(maxNum, candidate);
                      s.code = c;
                      s.conflictReassignedFrom = oldCode;
                    }
                    s.vendor = authSess.user.nome || s.vendor || '';
                    s.vendorLogin = String(authSess.user.login || '').toLowerCase();
                    s.vendorId = authSess.user.id;
                  }

                  if (master) {
                    applyVendorIdentityFromUsers(getUsersListFromDB(db), s);
                  }

                  // Protocolo de venda cancelada/excluída NUNCA é
                  // reutilizado nem renumerado. Venda nova que chega com
                  // esse número (aparelho desatualizado) é realocada para
                  // o próximo número livre; a cancelada continua no
                  // histórico com o número dela. A própria venda cancelada
                  // sincronizando tarde continua cancelada (não ressuscita).
                  const cancelledHistCodes = new Set();
                  deletedHistList.forEach(h => {
                    const hc = String((h && h.code) || '').trim();
                    if (hc) { cancelledHistCodes.add(hc); const hn = Number(hc); if (!Number.isNaN(hn) && hn > 0) { cancelledHistCodes.add(String(hn)); cancelledHistCodes.add(String(hn).padStart(2, '0')); } }
                  });
                  parseArr(db.purgedDeletedSaleHistoryIds).forEach(pid => {
                    const pc = String(pid || '').split('::')[0].trim();
                    if (pc) { cancelledHistCodes.add(pc); const pn = Number(pc); if (!Number.isNaN(pn) && pn > 0) { cancelledHistCodes.add(String(pn)); cancelledHistCodes.add(String(pn).padStart(2, '0')); } }
                  });
                  const existingBeforeCancelledCheck = map.get(normSaleCodeKey(c));
                  // Já é a venda ativa existente (mesma identidade ou mesmo
                  // cliente, em registro legado sem createdAt): respeita o
                  // número dela, mesmo coexistindo histórico antigo de
                  // outra venda com o mesmo protocolo.
                  const isExistingActiveSale = Boolean(
                    existingBeforeCancelledCheck &&
                    ((existingBeforeCancelledCheck.createdAt && s.createdAt &&
                      String(existingBeforeCancelledCheck.createdAt) === String(s.createdAt)) ||
                     (!s.createdAt && !existingBeforeCancelledCheck.createdAt &&
                      normSaleIdentityText(existingBeforeCancelledCheck.client) &&
                      normSaleIdentityText(existingBeforeCancelledCheck.client) === normSaleIdentityText(s.client)))
                  );
                  if (!isExistingActiveSale && (cancelledHistCodes.has(c) || existingServerDelSales.has(c))) {
                    const sameDeletedSale = saleMatchesDeletedHistory(s, deletedHistList);
                    if (sameDeletedSale) {
                      // Mesma venda cancelada sincronizando tarde: não
                      // ressuscita e não toma o número.
                      return;
                    }
                    if (!rawSale.isPendingSync) {
                      // Venda ativa legada distinta da excluída (reuso
                      // antigo de protocolo), já existente num aparelho:
                      // respeita o número dela, não apaga nem renumera.
                      // Só venda NOVA (pendente de sync) reutilizando
                      // número de cancelada é realocada abaixo.
                    } else {
                    // Venda nova distinta com número de cancelada: realoca
                    // só ela, para número livre que não seja de ativa,
                    // cancelada, excluída ou purgada.
                    let candidate = maxNum + 1;
                    let guard = 0;
                    while (
                      guard < 10000 &&
                      (
                        map.has(String(candidate).padStart(2, '0')) ||
                        map.has(String(candidate)) ||
                        cancelledHistCodes.has(String(candidate).padStart(2, '0')) ||
                        cancelledHistCodes.has(String(candidate)) ||
                        existingServerDelSales.has(String(candidate).padStart(2, '0')) ||
                        existingServerDelSales.has(String(candidate))
                      )
                    ) { candidate++; guard++; }
                    s.conflictReassignedFrom = c;
                    c = String(candidate).padStart(2, '0');
                    s.code = c;
                    maxNum = Math.max(maxNum, candidate);
                    }
                  }

                  const existing = map.get(normSaleCodeKey(c));
                  if (existing) {
                    const bothHaveCreated = Boolean(existing.createdAt && s.createdAt);
                    const isDistinctOfflineSale =
                      (bothHaveCreated && String(existing.createdAt) !== String(s.createdAt)) ||
                      (!bothHaveCreated && Boolean(rawSale.isPendingSync) && String(existing.client || '').trim().toLowerCase() !== String(s.client || '').trim().toLowerCase());

                    if (isDistinctOfflineSale) {
                      // Realoca só a venda nova, para número livre que
                      // também não seja de venda cancelada/excluída.
                      let candidate = maxNum + 1;
                      let guard = 0;
                      while (
                        guard < 10000 &&
                        (
                          map.has(String(candidate).padStart(2, '0')) ||
                          map.has(String(candidate)) ||
                          cancelledHistCodes.has(String(candidate).padStart(2, '0')) ||
                          cancelledHistCodes.has(String(candidate)) ||
                          existingServerDelSales.has(String(candidate).padStart(2, '0')) ||
                          existingServerDelSales.has(String(candidate))
                        )
                      ) { candidate++; guard++; }
                      maxNum = candidate;
                      const oldCode = c;
                      c = String(maxNum).padStart(2, '0');
                      s = Object.assign({}, s, { code: c, conflictReassignedFrom: oldCode, isPendingSync: false });
                      map.set(normSaleCodeKey(c), s);
                    } else {
                      // É a MESMA venda (possivelmente editada): preserva a versão com updatedAt mais recente sem duplicar protocolo
                      const srvTs = String(existing.updatedAt || existing.createdAt || '');
                      const incTs = String(s.updatedAt || s.createdAt || '');
                      if (!srvTs || (incTs && incTs >= srvTs)) {
                        map.set(normSaleCodeKey(c), Object.assign({}, existing, s, { code: c, isPendingSync: false }));
                      }
                    }
                    return;
                  }

                  map.set(normSaleCodeKey(c), s);
                });
                if (unblockedAnyDeleted) {
                  const delJson = JSON.stringify(Array.from(existingServerDelSales));
                  db.deletedSaleCodes = delJson;
                  db.deletedSalesCodes = delJson;
                }
                const mergedSales = Array.from(map.values()).sort((a, b) => (Number(b.code) || 0) - (Number(a.code) || 0));
                db.localSales = JSON.stringify(mergedSales);
                if (maxNum > 0 && maxNum < 500 && maxNum > (Number.parseInt(String(db.lastProtocolCode || '0'), 10) || 0)) {
                  db.lastProtocolCode = String(maxNum).padStart(2, '0');
                }
                return;
              }
              if (k === 'piremaxx_compras') {
                const deletedPurchaseSet = mergeDeletedSet('deletedPurchaseCodes', payload.deletedPurchaseCodes);
                const normPurchaseCode = (x) => { const t = String(x || '').trim(); return /^\d+$/.test(t) ? String(Number.parseInt(t, 10)) : t; };
                const isDeletedPurchase = (code) => deletedPurchaseSet.has(String(code || '').trim()) || deletedPurchaseSet.has(normPurchaseCode(code));
                db.deletedPurchaseCodes = JSON.stringify(Array.from(deletedPurchaseSet));
                const existingPurchases = parseArr(db.piremaxx_compras).filter(p => !isDeletedPurchase(p && p.code));
                const incomingPurchases = parseArr(v).filter(p => !isDeletedPurchase(p && p.code));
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
                    const bothHaveCreated = Boolean(existing.createdAt && p.createdAt);
                    const isDistinctPurchase =
                      (bothHaveCreated && String(existing.createdAt) !== String(p.createdAt)) ||
                      (!bothHaveCreated && Boolean(p.isPendingSync) && String(existing.supplier || '').trim().toLowerCase() !== String(p.supplier || '').trim().toLowerCase());
                    if (isDistinctPurchase) {
                      maxP++;
                      const oldCode = c;
                      c = String(maxP).padStart(2, '0');
                      p = Object.assign({}, p, { code: c, conflictReassignedFrom: oldCode });
                      pMap.set(c, p);
                    } else {
                      const srvTs = String(existing.updatedAt || existing.createdAt || '');
                      const incTs = String(p.updatedAt || p.createdAt || '');
                      if (!srvTs || (incTs && incTs >= srvTs)) {
                        pMap.set(c, Object.assign({}, existing, p, { code: c }));
                      }
                    }
                    return;
                  }
                  pMap.set(c, p);
                });
                db.piremaxx_compras = JSON.stringify(Array.from(pMap.values()));
                return;
              }
              if (generalDeletedKeys.has(k)) {
                db[k] = JSON.stringify(Array.from(mergeDeletedSet(k, v)));
                return;
              }
              if (allFinDeletedKeys.has(k)) {
                db[k] = JSON.stringify(Array.from(mergeDeletedSet(k, v)));
                return;
              }
              if (allFinStoreKeys.has(k)) {
                const delKey = allFinStoreKeys.get(k);
                const delSet = mergeDeletedSet(delKey, payload[delKey]);
                const existingArr = parseArr(db[k]);
                const incomingArr = parseArr(v);
                const mergedArr = mergeSafeCollection(
                  existingArr,
                  incomingArr,
                  delSet,
                  it => it && (it.id ?? it.code)
                );
                db[k] = JSON.stringify(mergedArr);
                return;
              }
              if (
                k === 'localProducts' ||
                k === 'localServices' ||
                k === 'localReturns' ||
                k === 'piremaxx_contatos' ||
                k === 'piremaxx_fornecedores' ||
                k === 'piremaxx_clientes_compras' ||
                k === 'piremaxx_coletas' ||
                k === 'piremaxx_frota'
              ) {
                const delKeyByStore = {
                  localProducts: 'deletedProductCodes',
                  localServices: 'deletedServiceCodes',
                  localReturns: 'deletedReturnCodes',
                  piremaxx_contatos: 'deletedContactCodes',
                  piremaxx_fornecedores: 'deletedContactCodes',
                  piremaxx_clientes_compras: 'deletedContactCodes',
                  piremaxx_coletas: 'deletedCollectionCodes'
                };
                const delKey = delKeyByStore[k];
                const delSet = delKey ? mergeDeletedSet(delKey, payload[delKey]) : null;
                const existingArr = parseArr(db[k]);
                let incomingArr = parseArr(v);
                if (!master && k === 'localReturns') {
                  const salesMap = new Map(parseArr(db.localSales).map(s => [String(s && s.code || '').trim(), s]));
                  incomingArr = incomingArr.filter(r => returnBelongsToUser(r, authSess.user, salesMap));
                }
                const mergedArr = mergeSafeCollection(
                  existingArr,
                  incomingArr,
                  delSet,
                  it => it && (it.code ?? it.id ?? it.placa ?? it.chassis ?? it.nome ?? it.name)
                );
                db[k] = JSON.stringify(mergedArr);
                return;
              }
              if ((k === 'piremaxx_config_geral' || k === 'piremaxx_permissoes_usuarios') && !master) {
                return;
              }
              db[k] = v;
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
            console.log(`[Storage] POST ok user=${String(authSess.user.login || authSess.user.id || 'unknown')} incomingSales=${Object.prototype.hasOwnProperty.call(payload, 'localSales') ? parseArr(payload.localSales).length : 0} totalSales=${parseArr(db.localSales).length}`);
            sendJson(res, 200, { ok: true });
          } catch (err) {
            console.error('[Storage] POST failed:', String(err && err.message || err));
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
  if (segments.some(seg => seg.startsWith('.') || seg === '..' || seg.toLowerCase() === 'backups')) {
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
        // Força versão atualizada (cache-busting unificado) em todos os scripts e CSS críticos em todas as páginas HTML
        body = body.replace(
          /((?:src|href)=["']\/?(?:menu-lateral|conta-usuarios-menu|vendas|vendas-performance|pwa|auth-guard)\.js)(?:\?v=[^"']*)?(["'])/gi,
          `$1?v=${ASSET_VERSION}$2`
        );
        body = body.replace(
          /(href=["']\/?(?:styles|vendas|mobile|conta-usuarios)\.css)(?:\?v=[^"']*)?(["'])/gi,
          `$1?v=${ASSET_VERSION}$2`
        );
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
}

const server = http.createServer((req, res) => {
  let pathname = '/';
  try { pathname = decodeURIComponent((req.url || '/').split('?')[0]); } catch (e) {}
  const isApi = pathname.startsWith('/api/');
  if (!isApi) {
    handleRequest(req, res);
    return;
  }
  enqueueDbMutation(async () => {
    await refreshStateFromMysql();
    return new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    res.once('finish', finish);
    res.once('close', finish);
    try {
      handleRequest(req, res);
    } catch (err) {
      try {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err) }));
      } catch (e) {}
      finish();
    }
    });
  });
});

initStateStore().then(() => {
  try {
    const bootDb = readServerDB();
    if (maybeResetProtocolCounters(bootDb)) writeServerDB(bootDb);
  } catch (e) {}
  server.listen(port, '0.0.0.0', () => {
    console.log(`Piremaxx Gestor listening on port ${port}`);
  });
});
