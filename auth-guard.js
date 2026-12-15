/*
 * Piremaxx Gestor - controle de acesso da sessão.
 *  - Valida sessão (incluindo cookie HttpOnly no servidor quando disponível).
 *  - Respeita "Manter conectado" e aplica bloqueio por inatividade (5 min quando não marcado).
 *  - Impede acesso direto por URL a módulos sem permissão.
 *  - Ao sair da conta ou fechar o sistema, lembra o usuário de fazer o backup.
 */
(function () {
  'use strict';

  var IDLE_LIMIT_MS = 5 * 60 * 1000;
  var CHECK_EVERY_MS = 15 * 1000;
  var SESSION_KEY = 'piremaxx_sessao';
  var TAB_KEY = 'piremaxx_tab_auth';
  var REMEMBER_KEY = 'piremaxx_remember_session';
  var ACTIVITY_KEY = 'piremaxx_last_activity';
  var CLOSED_KEY = 'piremaxx_closed_notice';
  var BACKUP_KEY = 'piremaxx_last_backup';

  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (['login.html', 'venda-pdf.html', 'offline.html'].indexOf(page) !== -1) return;

  function readSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch (e) { return null; }
  }
  function isRemembered() {
    try { return localStorage.getItem(REMEMBER_KEY) === '1'; } catch (e) { return false; }
  }
  function tabAuthenticated() {
    try {
      if (sessionStorage.getItem(TAB_KEY) === '1') return true;
      if (isRemembered() && readSession()) {
        sessionStorage.setItem(TAB_KEY, '1');
        return true;
      }
      return false;
    } catch (e) { return false; }
  }
  function lastActivity() {
    var n = Number(localStorage.getItem(ACTIVITY_KEY));
    return n > 0 ? n : 0;
  }

  function isAdmin(sess) {
    var s = sess || readSession();
    if (!s || typeof s !== 'object') return false;
    var role = String(s.perfil || '').trim().toLowerCase();
    return role === 'admin' || role === 'administrador' || role === 'master' || Boolean(s.permissoes && s.permissoes.configuracoes === true);
  }

  function isSeller(sess) {
    var s = sess || readSession();
    if (!s || typeof s !== 'object' || isAdmin(s)) return false;
    var role = String(s.perfil || '').trim().toLowerCase();
    if (role === 'comercial' || role === 'vendedor' || role === 'vendas') return true;
    if (role === 'financeiro' || role === 'operacional') return false;
    return true;
  }

  function pageToModuleKey(p) {
    if (p === '' || p === 'index.html') return 'home';
    if (p === 'financeiro.html' || p === 'financeiro-pagamentos.html' || p === 'pix.html') return 'financeiro';
    if (p === 'vendas.html') return 'vendas';
    if (p === 'compras.html') return 'compras';
    if (p === 'frota.html') return 'frota';
    if (p === 'clientes.html' || p === 'novo-cliente.html' || p === 'novo-comprador.html') return 'clientes';
    if (p === 'produtos.html' || p === 'novo-produto.html' || p === 'novo-servico.html') return 'produtos';
    if (p === 'relatorios.html') return 'relatorios';
    if (p === 'configuracoes.html' || p === 'usuarios.html' || p === 'conta-usuarios.html') return 'configuracoes';
    return '';
  }

  function firstAllowedPage(sess) {
    var p = (sess && sess.permissoes) || {};
    if (isAdmin(sess) || p.home !== false) return 'index.html';
    if (p.vendas) return 'vendas.html';
    if (p.financeiro) return 'financeiro.html';
    if (p.compras) return 'compras.html';
    if (p.frota) return 'frota.html';
    if (p.clientes) return 'clientes.html';
    if (p.produtos) return 'produtos.html';
    if (p.relatorios) return 'relatorios.html';
    if (p.configuracoes) return 'configuracoes.html';
    return 'login.html?motivo=permissao';
  }

  var leaving = false;
  function notifyServerLogout() {
    if (location.protocol === 'file:') return;
    try {
      fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', keepalive: true }).catch(function () {});
    } catch (e) {}
  }

  function goToLogin(reason) {
    leaving = true;
    notifyServerLogout();
    try { sessionStorage.removeItem(TAB_KEY); } catch (e) {}
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    location.replace('login.html' + (reason ? '?motivo=' + reason : ''));
  }

  var currentSess = readSession();
  // 1) Sem sessão válida nesta aba -> tela de login
  if (!tabAuthenticated() || !currentSess) {
    goToLogin();
    return;
  }
  // 2) Inatividade acumulada (respeita "Manter conectado" para não expulsar ao reabrir)
  if (!isRemembered() && lastActivity() && Date.now() - lastActivity() >= IDLE_LIMIT_MS) {
    goToLogin('inatividade');
    return;
  }
  // 3) Validação de permissão por rota (permite #conta em conta-usuarios.html para qualquer usuário ver sua própria conta)
  var modKey = pageToModuleKey(page);
  var isSelfAccountView = page === 'conta-usuarios.html' && location.hash === '#conta';
  if (modKey && !isSelfAccountView && !isAdmin(currentSess) && currentSess.permissoes && currentSess.permissoes[modKey] === false) {
    var target = firstAllowedPage(currentSess);
    if (target !== page) {
      leaving = true;
      location.replace(target);
      return;
    }
  }
  try { localStorage.setItem(ACTIVITY_KEY, String(Date.now())); } catch (e) {}

  // 4) Confirma sessão no servidor (HttpOnly cookie) quando rodando via HTTP(S)
  if (location.protocol !== 'file:') {
    fetch('/api/auth/session', { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        if (r.status === 401 && !leaving) {
          goToLogin('sessao');
          return null;
        }
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        if (!data || !data.authenticated || !data.user) return;
        try {
          var existing = readSession() || {};
          var merged = Object.assign({}, existing, data.user);
          localStorage.setItem(SESSION_KEY, JSON.stringify(merged));
          if (modKey && !isSelfAccountView && !isAdmin(merged) && merged.permissoes && merged.permissoes[modKey] === false) {
            var nextUrl = firstAllowedPage(merged);
            if (nextUrl !== page) {
              leaving = true;
              location.replace(nextUrl);
            }
          }
        } catch (e) {}
      })
      .catch(function () {});
  }

  // ---- Controle de inatividade ----
  var lastWrite = 0;
  function markActivity() {
    var now = Date.now();
    if (now - lastWrite < 1000) return;
    lastWrite = now;
    try { localStorage.setItem(ACTIVITY_KEY, String(now)); } catch (e) {}
  }
  ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart', 'click', 'wheel'].forEach(function (ev) {
    window.addEventListener(ev, markActivity, { passive: true, capture: true });
  });
  function checkIdle() {
    if (leaving || isRemembered()) return;
    if (Date.now() - lastActivity() >= IDLE_LIMIT_MS) goToLogin('inatividade');
  }
  setInterval(checkIdle, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkIdle(); });
  window.addEventListener('pageshow', checkIdle);
  window.addEventListener('storage', function (e) {
    if (e.key === SESSION_KEY && !e.newValue && !leaving) goToLogin();
  });

  // ---- Aviso de backup ao sair da conta ----
  function lastBackupText() {
    var n = Number(localStorage.getItem(BACKUP_KEY));
    if (!n) return 'Nenhum backup foi feito neste navegador ainda.';
    var d = new Date(n), p = function (x) { return String(x).padStart(2, '0'); };
    return 'Último backup: ' + p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' às ' + p(d.getHours()) + ':' + p(d.getMinutes()) + '.';
  }
  function performLogout() {
    leaving = true;
    notifyServerLogout();
    try { sessionStorage.removeItem(TAB_KEY); } catch (e) {}
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    try { localStorage.setItem(REMEMBER_KEY, '0'); } catch (e) {}
    location.href = 'login.html';
  }

  window.piremaxxRequestLogout = function () {
    if (isSeller()) {
      performLogout();
      return;
    }
    if (document.getElementById('pmxLogoutBackupModal')) return;
    var admin = isAdmin();
    var overlay = document.createElement('div');
    overlay.id = 'pmxLogoutBackupModal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:rgba(15,29,58,.62);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Arial,Helvetica,sans-serif';
    overlay.innerHTML =
      '<div style="width:min(460px,95vw);background:#fff;border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.35);overflow:hidden">' +
        '<div style="background:#1e3a47;color:#fff;padding:15px 20px;font-size:16px;font-weight:bold">💾 Faça o backup antes de sair</div>' +
        '<div style="padding:20px;color:#334e5b;font-size:14px;line-height:1.5">' +
          '<p style="margin:0 0 10px">Recomendamos fazer o <b>backup dos dados</b> antes de sair da conta, para evitar a perda de informações.</p>' +
          '<p style="margin:0 0 4px;font-size:12px;color:#6a828e" id="pmxLastBackup">' + lastBackupText() + '</p>' +
          (admin ? '' : '<p style="margin:8px 0 0;font-size:12px;color:#b45309">O backup completo é feito por um administrador.</p>') +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;padding:0 20px 20px">' +
          '<button type="button" data-act="cancel" style="padding:9px 14px;border:1px solid #cbd5dc;background:#fff;border-radius:6px;cursor:pointer;color:#334e5b">Cancelar</button>' +
          '<button type="button" data-act="leave" style="padding:9px 14px;border:0;background:#dc2626;color:#fff;border-radius:6px;cursor:pointer;font-weight:bold">Sair sem backup</button>' +
          (admin ? '<button type="button" data-act="backup" style="padding:9px 14px;border:0;background:#0b7285;color:#fff;border-radius:6px;cursor:pointer;font-weight:bold">Fazer backup e sair</button>' : '') +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);
    overlay.addEventListener('click', function (e) {
      var act = e.target.getAttribute && e.target.getAttribute('data-act');
      if (e.target === overlay || act === 'cancel') { overlay.remove(); return; }
      if (act === 'leave') { performLogout(); return; }
      if (act === 'backup') {
        try {
          if (typeof window.piremaxxDownloadBackup === 'function') window.piremaxxDownloadBackup();
        } catch (err) {}
        setTimeout(performLogout, 900);
      }
    });
  };

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-logout-link], a[href$="login.html"]');
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    window.piremaxxRequestLogout();
  }, true);

  // ---- Aviso ao fechar o sistema (compatível com Chromium, Firefox e Safari) ----
  var internalNav = false;
  function markInternalNav() {
    internalNav = true;
    clearTimeout(markInternalNav._t);
    markInternalNav._t = setTimeout(function () { internalNav = false; }, 4000);
  }
  var hasNavigationApi = !!(window.navigation && window.navigation.addEventListener);
  if (hasNavigationApi) {
    window.navigation.addEventListener('navigate', function (e) {
      try {
        var destUrl = e.destination ? String(e.destination.url || '') : '';
        if (destUrl.indexOf(location.origin) === 0 || (destUrl && !/^https?:/i.test(destUrl))) {
          markInternalNav();
        }
      } catch (err) {}
    });
  }
  // Fallback para Firefox / Safari: marca navegação interna ao clicar em links da mesma origem ou submeter formulários
  document.addEventListener('click', function (e) {
    var link = e.target && e.target.closest ? e.target.closest('a[href], button[onclick*="location"]') : null;
    if (!link) return;
    var href = link.getAttribute('href') || '';
    if (!href || href === '#' || href.indexOf('javascript:') === 0) {
      if (link.tagName === 'BUTTON') markInternalNav();
      return;
    }
    try {
      var resolved = new URL(href, location.href);
      if (resolved.origin === location.origin) markInternalNav();
    } catch (err) {}
  }, true);
  document.addEventListener('submit', markInternalNav, true);

  function externalAppSuppressed() {
    try { return Number(window.__piremaxxAllowExternalAppUntil || 0) > Date.now(); } catch (err) { return false; }
  }
  window.addEventListener('beforeunload', function (e) {
    if (internalNav || leaving || externalAppSuppressed() || isSeller()) return;
    var msg = 'Lembre-se de fazer o backup dos dados antes de fechar o sistema.';
    e.preventDefault();
    e.returnValue = msg;
    return msg;
  });
  window.addEventListener('pagehide', function (e) {
    if (e.persisted || internalNav || leaving || externalAppSuppressed()) return;
    try { localStorage.setItem(CLOSED_KEY, '1'); } catch (err) {}
  });
})();
