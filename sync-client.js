(function () {
  const keyAllowed = key => /^(piremaxx_|localSales$|localProducts$)/.test(key);
  const keys = () => Object.keys(localStorage).filter(keyAllowed);
  const parse = value => { try { return JSON.parse(value); } catch (_) { return value; } };
  const merge = (localValue, serverValue) => {
    if (Array.isArray(localValue) && Array.isArray(serverValue)) {
      const result = [...serverValue];
      const identity = item => item && typeof item === 'object' ? (item.id || item.codigo || item.code || item.numero || JSON.stringify(item)) : String(item);
      const seen = new Set(result.map(identity));
      for (const item of localValue) if (!seen.has(identity(item))) { result.push(item); seen.add(identity(item)); }
      return result;
    }
    return localValue !== undefined && localValue !== null ? localValue : serverValue;
  };
  const snapshot = () => Object.fromEntries(keys().map(key => [key, parse(localStorage.getItem(key))]));
  const send = state => fetch('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state }), keepalive: true }).catch(() => {});
  try {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/state', false);
    xhr.send(null);
    const server = xhr.status === 200 ? (JSON.parse(xhr.responseText).state || {}) : {};
    const local = snapshot();
    const merged = { ...server };
    for (const key of new Set([...Object.keys(server), ...Object.keys(local)])) {
      const value = merge(local[key], server[key]);
      if (value !== undefined) { merged[key] = value; localStorage.setItem(key, JSON.stringify(value)); }
    }
    send(merged);
  } catch (_) {}
  const originalSet = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    originalSet.call(this, key, value);
    if (this === localStorage && keyAllowed(key)) send(snapshot());
  };
  window.addEventListener('beforeunload', () => send(snapshot()));
})();
