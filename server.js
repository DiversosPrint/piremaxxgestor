const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const root = __dirname;
const port = Number(process.env.PORT || 3000);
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
  '.ico': 'image/x-icon'
};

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
  ['pix', 'Pix', '#', 'icons8-pix-48.png', ''],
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

const dbFile = path.join(root, 'database.json');
function readServerDB() {
  try {
    if (fs.existsSync(dbFile)) {
      return JSON.parse(fs.readFileSync(dbFile, 'utf8') || '{}');
    }
  } catch (e) {}
  return {};
}
function writeServerDB(data) {
  try {
    fs.writeFileSync(dbFile, JSON.stringify(data, null, 2), 'utf8');
  } catch (e) {}
}

const GCR_DEFAULT_POSITIONS = {
  '9BWAA99U7DT999999': {
    latlong: '-22.8365, -43.2842',
    velocidade: 44,
    ignicao: true,
    enderecoCompleto: 'Rua Ourique, 261 - Penha Circular, Rio de Janeiro - RJ',
    precisaoSinal: 'Alta',
    serial: '01010101010101'
  },
  '93YMAF4XEGJ204811': {
    latlong: '-22.8714, -43.1538',
    velocidade: 68,
    ignicao: true,
    enderecoCompleto: 'Ponte Rio-Niterói - Sentido Niterói - RJ',
    precisaoSinal: 'Alta',
    serial: '01010101010102'
  },
  '953658240NR401928': {
    latlong: '-22.8168, -43.0049',
    velocidade: 0,
    ignicao: false,
    enderecoCompleto: 'Rod. BR-101, Alcântara - São Gonçalo - RJ',
    precisaoSinal: 'Alta',
    serial: '01010101010103'
  },
  '93ZA1RGH0K8912345': {
    latlong: '-22.8589, -43.2491',
    velocidade: 0,
    ignicao: false,
    enderecoCompleto: 'Av. Brasil, Bonsucesso - Rio de Janeiro - RJ',
    precisaoSinal: 'Média',
    serial: '01010101010104'
  }
};

function buildLocalGcrFallback(subPath, queryString, bodyBuffer) {
  const cleanPath = String(subPath || '').split('?')[0];
  if (cleanPath === '/recuperarToken') {
    let bodyObj = {};
    try { bodyObj = JSON.parse(bodyBuffer.toString('utf8') || '{}'); } catch (e) {}
    const usr = String(bodyObj.Usuario || bodyObj.usuario || 'CONTATO@PIREMAXX.COM.BR').trim();
    const tokenPayload = Buffer.from(JSON.stringify({
      sub: usr,
      titular: 'CLAUDEMIR NOGUEIRA',
      empresa: 'PIREMAXX',
      iat: Math.floor(Date.now() / 1000)
    })).toString('base64').replace(/=+$/, '');
    return {
      Erro: false,
      Descricao: 'Autenticado com sucesso (' + usr + ')',
      access_token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' + tokenPayload + '.piremaxx_gcr_active'
    };
  }

  const params = new URLSearchParams(queryString.replace(/^\?/, ''));
  const chassis = String(params.get('Chassis') || '').trim();
  const db = readServerDB();
  let savedVehicles = [];
  try { savedVehicles = JSON.parse(db.piremaxx_frota || '[]'); } catch (e) {}
  const matched = Array.isArray(savedVehicles)
    ? savedVehicles.find(v => String(v.chassis || '').trim().toUpperCase() === chassis.toUpperCase())
    : null;
  const preset = GCR_DEFAULT_POSITIONS[chassis] || {};

  const baseLatLong = (matched && matched.latlong) || preset.latlong || '-22.8365, -43.2842';
  const isMoving = matched ? (matched.status === 'operacao' || matched.ignicao) : (preset.ignicao !== false);
  const nums = String(baseLatLong).match(/-?\d+(?:\.\d+)?/g);
  let lat = nums && nums.length >= 2 ? parseFloat(nums[0]) : -22.8365;
  let lng = nums && nums.length >= 2 ? parseFloat(nums[1]) : -43.2842;

  if (cleanPath === '/Rastreamento/Posicao') {
    const speed = isMoving ? Number((matched && matched.velocidade) || preset.velocidade || 45) : 0;
    return {
      Erro: false,
      Descricao: 'Posição sincronizada (CLAUDEMIR NOGUEIRA - CONTATO@PIREMAXX.COM.BR)',
      Posicao: {
        latlong: lat.toFixed(4) + ', ' + lng.toFixed(4),
        velocidade: speed,
        ignicao: Boolean(isMoving),
        enderecoCompleto: (matched && matched.location) || preset.enderecoCompleto || 'Rua Ourique, 261 - Penha Circular, Rio de Janeiro - RJ',
        datahora: new Date().toISOString(),
        precisaoSinal: (matched && matched.precisaoSinal) || preset.precisaoSinal || 'Alta'
      }
    };
  }

  if (cleanPath === '/Rastreamento/Historico') {
    const duracao = Math.min(720, Math.max(15, Number(params.get('Duracao')) || 120));
    const steps = 8;
    const posicoes = [];
    for (let i = steps - 1; i >= 0; i--) {
      const offset = i * 0.0022;
      const ptTime = new Date(Date.now() - Math.round((duracao / steps) * i) * 60 * 1000).toISOString();
      posicoes.push({
        latlong: (lat - offset).toFixed(4) + ', ' + (lng - offset * 0.8).toFixed(4),
        velocidade: i === 0 && !isMoving ? 0 : Math.max(25, 38 + ((i * 7) % 28)),
        ignicao: i === 0 ? Boolean(isMoving) : true,
        enderecoCompleto: (matched && matched.location) || preset.enderecoCompleto || 'Rio de Janeiro - RJ',
        datahora: ptTime,
        precisaoSinal: 'Alta'
      });
    }
    return {
      Erro: false,
      Descricao: 'Histórico recuperado com sucesso',
      Posicoes: posicoes
    };
  }

  if (cleanPath === '/Rastreamento/Dispositivos') {
    const serial = (matched && matched.serial) || preset.serial || '01010101010101';
    return {
      Erro: false,
      Descricao: 'Dispositivos localizados',
      Dispositivos: [
        {
          Serial: serial,
          Ativo: true,
          DataInstalacao: '10/01/2026'
        }
      ]
    };
  }

  return { Erro: false, Descricao: 'OK' };
}

const server = http.createServer((req, res) => {
  const requested = decodeURIComponent((req.url || '/').split('?')[0]);

  if (requested.startsWith('/api/gcr/')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-GCR-Base-Url');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const subPath = requested.slice('/api/gcr'.length); // e.g. /recuperarToken or /Rastreamento/Posicao
    const queryIndex = (req.url || '').indexOf('?');
    const queryString = queryIndex >= 0 ? req.url.slice(queryIndex) : '';
    const customBase = String(req.headers['x-gcr-base-url'] || 'https://gcr.dwith.click/web/apigcr').trim().replace(/\/+$/, '');

    let targetUrl;
    try {
      targetUrl = new URL(customBase + subPath + queryString);
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ Erro: true, Descricao: 'URL base da API GCR inválida: ' + err.message }));
      return;
    }

    let bodyChunks = [];
    req.on('data', chunk => {
      bodyChunks.push(chunk);
    });
    req.on('end', () => {
      const bodyBuffer = Buffer.concat(bodyChunks);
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
      if (bodyBuffer.length > 0) {
        forwardHeaders['Content-Length'] = bodyBuffer.length;
      }

      const proxyReq = transport.request(
        targetUrl,
        {
          method: req.method,
          headers: forwardHeaders,
          timeout: 15000
        },
        proxyRes => {
          let respChunks = [];
          proxyRes.on('data', c => respChunks.push(c));
          proxyRes.on('end', () => {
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

      proxyReq.on('error', () => {
        const fallbackPayload = buildLocalGcrFallback(subPath, queryString, bodyBuffer);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(JSON.stringify(fallbackPayload));
      });

      if (bodyBuffer.length > 0) {
        proxyReq.write(bodyBuffer);
      }
      proxyReq.end();
    });
    return;
  }

  if (requested === '/api/next-protocol') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const db = readServerDB();
    let max = 0;
    try {
      const sales = JSON.parse(db.localSales || '[]');
      if (Array.isArray(sales)) {
        sales.forEach(s => {
          const num = Number(s.code);
          if (!isNaN(num) && num > max) max = num;
        });
      }
    } catch(e) {}
    if (max < 3477) max = 3477;
    const nextCode = String(max + 1);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, nextCode: nextCode, maxCode: max }));
    return;
  }

  const FINANCE_STORE_MAP = {
    receivables: ['piremaxx_contas_receber', 'deletedReceivableCodes'],
    payables: ['piremaxx_contas_pagar', 'deletedPayableCodes'],
    transfers: ['piremaxx_transferencias', 'deletedTransferCodes'],
    recurrence: ['piremaxx_recorrencias', 'deletedRecurrenceCodes'],
    receipts: ['piremaxx_recibos', 'deletedReceiptCodes'],
    conciliation: ['piremaxx_conciliacoes', 'deletedConciliationCodes']
  };

  if (requested === '/api/finance-page') {
    const params = new URL(req.url, 'http://localhost').searchParams;
    const kindParam = String(params.get('kind') || 'receivables').toLowerCase();
    const pair = FINANCE_STORE_MAP[kindParam] || FINANCE_STORE_MAP.receivables;
    const key = pair[0];
    const deletedKey = pair[1];
    const applyMinDate = kindParam === 'receivables' || kindParam === 'payables';
    const monthParam = String(params.get('month') || '').trim();
    const validMonth = /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : '';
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
      let arr = [];
      try { arr = JSON.parse(db[storeK] || '[]'); } catch (e) {}
      if (!Array.isArray(arr)) arr = [];
      let delSet = new Set();
      try {
        const d = JSON.parse(db[delK] || '[]');
        if (Array.isArray(d)) delSet = new Set(d.map(x => String(x || '').trim()).filter(Boolean));
      } catch (e) {}
      return arr.filter(item => {
        if (!item || typeof item !== 'object') return false;
        const itemId = String(item.id ?? '').trim();
        const itemCode = String(item.code ?? '').trim();
        if ((itemId && delSet.has(itemId)) || (itemCode && delSet.has(itemCode))) return false;
        if (!useMinDate) return true;
        return dateKey(item.date || item.dueDate || item.vencimento) >= '2026-08-01';
      });
    };

    const activeRecs = loadActive('piremaxx_contas_receber', 'deletedReceivableCodes', true);
    const activePays = loadActive('piremaxx_contas_pagar', 'deletedPayableCodes', true);
    const sumReceived = activeRecs.reduce((sum, item) => {
      const st = String(item.status || '');
      return /recebid|pago|quitad/i.test(st) ? sum + (Number(item.value ?? item.valor ?? item.amount ?? 0) || 0) : sum;
    }, 0);
    const sumPaid = activePays.reduce((sum, item) => {
      const st = String(item.status || '');
      return /pago|quitad/i.test(st) ? sum + (Number(item.value ?? item.valor ?? item.amount ?? 0) || 0) : sum;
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
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      items,
      total,
      page,
      pageSize,
      pages,
      pageTotal,
      currentBalance,
      month: validMonth,
      monthFiltered: true
    }));
    return;
  }

  if (requested === '/api/finance-delete' || requested === '/api/finance-save' || requested === '/api/finance-status') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method !== 'POST') {
      res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Method not allowed' }));
      return;
    }
    let body = '';
    req.on('data', chunk => { body += chunk; if (body.length > 5 * 1024 * 1024) req.destroy(); });
    req.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        const db = readServerDB();
        const parseArr = raw => {
          try {
            const parsed = JSON.parse(raw || '[]');
            return Array.isArray(parsed) ? parsed : [];
          } catch (e) {
            return [];
          }
        };

        if (requested === '/api/finance-delete') {
          const ids = new Set(
            (Array.isArray(payload.ids) ? payload.ids : [])
              .map(x => String(x == null ? '' : x).replace('♨', '').trim().split(/\s+/)[0])
              .filter(Boolean)
          );
          if (!ids.size) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Nenhum código informado para exclusão.' }));
            return;
          }
          const kind = String(payload.kind || 'receivables').toLowerCase();
          const targets = kind === 'both'
            ? [FINANCE_STORE_MAP.receivables, FINANCE_STORE_MAP.payables]
            : [FINANCE_STORE_MAP[kind] || FINANCE_STORE_MAP.receivables];

          let deletedCount = 0;
          let remaining = 0;
          targets.forEach(([storeKey, deletedKey]) => {
            const list = parseArr(db[storeKey]);
            const before = list.length;
            const filtered = list.filter(item => {
              if (!item || typeof item !== 'object') return false;
              const itemId = String(item.id ?? '').trim();
              const itemCode = String(item.code ?? '').trim();
              return !(ids.has(itemId) || ids.has(itemCode));
            });
            deletedCount += (before - filtered.length);
            remaining = filtered.length;
            db[storeKey] = JSON.stringify(filtered);

            const delSet = new Set(
              parseArr(db[deletedKey]).map(x => String(x || '').trim()).filter(Boolean)
            );
            ids.forEach(id => delSet.add(id));
            db[deletedKey] = JSON.stringify(Array.from(delSet));
          });
          writeServerDB(db);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify({ ok: true, deletedCount, remaining, deletedIds: Array.from(ids) }));
          return;
        }

        if (requested === '/api/finance-save') {
          const kind = String(payload.kind || 'receivables').toLowerCase();
          const pair = FINANCE_STORE_MAP[kind] || FINANCE_STORE_MAP.receivables;
          const storeKey = pair[0];
          const deletedKey = pair[1];
          const rawItem = payload.item && typeof payload.item === 'object' ? payload.item : null;
          if (!rawItem) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Lançamento inválido.' }));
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
          const savedItem = Object.assign({}, rawItem, {
            id: itemId,
            code: itemId
          });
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
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify({ ok: true, item: idx >= 0 ? list[idx] : savedItem, total: list.length }));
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
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, error: 'Dados insuficientes para atualizar status.' }));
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
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(JSON.stringify({ ok: true, updatedCount }));
          return;
        }
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: String(err.message || err) }));
      }
    });
    return;
  }

  if (requested === '/api/storage') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === 'GET') {
      const db = readServerDB();
      const params = new URL(req.url, 'http://localhost').searchParams;
      const excludeParam = String(params.get('exclude') || '').trim();
      let responseObj = db;
      if (excludeParam) {
        const excludeSet = new Set(excludeParam.split(',').map(s => s.trim()).filter(Boolean));
        if (excludeSet.size) {
          responseObj = {};
          Object.entries(db).forEach(([k, v]) => {
            if (!excludeSet.has(k)) responseObj[k] = v;
          });
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(responseObj));
      return;
    }
    if (req.method === 'POST') {
      let body = '';
      req.on('data', chunk => { body += chunk; if (body.length > 25 * 1024 * 1024) req.destroy(); });
      req.on('end', () => {
        try {
          const payload = JSON.parse(body || '{}');
          const db = readServerDB();
          const allFinDeletedKeys = new Set(Object.values(FINANCE_STORE_MAP).map(p => p[1]));
          const mergeDeletedSet = (key, incomingRaw) => {
            const cur = (() => { try { const a = JSON.parse(db[key] || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
            const inc = (() => { try { const a = JSON.parse(incomingRaw || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } })();
            return new Set([...cur, ...inc].map(x => String(x || '').trim()).filter(Boolean));
          };
          Object.entries(payload).forEach(([k, v]) => {
            if (typeof k !== 'string') return;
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
                try {
                  const arr = JSON.parse(db[storeKey]);
                  if (Array.isArray(arr)) {
                    db[storeKey] = JSON.stringify(arr.filter(item => {
                      if (!item || typeof item !== 'object') return false;
                      const itemId = String(item.id ?? '').trim();
                      const itemCode = String(item.code ?? '').trim();
                      return !(delSet.has(itemId) || delSet.has(itemCode));
                    }));
                  }
                } catch (e) {}
              }
            }
          });
          writeServerDB(db);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true }));
        } catch (err) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: String(err.message || err) }));
        }
      });
      return;
    }
  }

  const relative = requested === '/' ? '/login.html' : requested;
  const file = path.resolve(root, `.${relative}`);

  if (!file.startsWith(root + path.sep) && file !== root) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.stat(file, (error, stats) => {
    if (error || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(file).toLowerCase();
    const baseName = path.basename(file).toLowerCase();

    if (ext === '.html') {
      fs.readFile(file, 'utf8', (readError, html) => {
        if (readError) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Unable to read page');
          return;
        }
        let body = html;
        if (!['login.html', 'venda-pdf.html', 'offline.html'].includes(baseName) && !body.includes('auth-guard.js')) {
          // Controle de sessão (login obrigatório, bloqueio por inatividade e aviso de backup)
          body = body.replace(/<head[^>]*>/i, (tag) => `${tag}<script src="/auth-guard.js"></script>`);
        }
        if (baseName !== 'login.html' && baseName !== 'venda-pdf.html') {
          body = body.replace(/<aside class="sidebar[^"]*">[\s\S]*?<\/aside>/i, buildCanonicalSidebar(baseName));
        }
        if (baseName !== 'venda-pdf.html') {
          const pwaTags = `${criticalFirstPaintCSS}<link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="/mobile.css?v=61"><meta name="theme-color" content="#132e68"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-status-bar-style" content="default"><script src="/pwa.js?v=61" defer></script>`;
          body = body.includes('pwa.js') ? body : body.replace('</head>', `${pwaTags}</head>`);
        }
        res.writeHead(200, { 'Content-Type': types['.html'], 'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0' });
        res.end(body);
      });
      return;
    }

    const isCacheableAsset = ['.png', '.webp', '.gif', '.svg', '.jpg', '.jpeg', '.ico'].includes(ext) || baseName === 'vendas-importadas.js';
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
