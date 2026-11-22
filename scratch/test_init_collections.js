const fs = require('fs');
const vm = require('vm');

const html = fs.readFileSync('compras.html', 'utf8');

// Find the initCollections script block
const scriptStart = html.indexOf('(function(){\n  function protocol(){');
const scriptEnd = html.indexOf('if(document.readyState===\'loading\')document.addEventListener(\'DOMContentLoaded\',function(){setTimeout(initCollections,0)});\n  else setTimeout(initCollections,0);\n})();') + 'if(document.readyState===\'loading\')document.addEventListener(\'DOMContentLoaded\',function(){setTimeout(initCollections,0)});\n  else setTimeout(initCollections,0);\n})();'.length;

const scriptContent = html.substring(scriptStart, scriptEnd);

console.log('Script length:', scriptContent.length);

// Let's create an accurate DOM mock
class MockElement {
  constructor(tag) {
    this.tagName = (tag || 'div').toUpperCase();
    this.dataset = {};
    this.style = {};
    this._classes = new Set();
    this.children = [];
    this._innerHTML = '';
  }
  get className() { return Array.from(this._classes).join(' '); }
  set className(v) { this._classes = new Set((v||'').split(/\s+/).filter(Boolean)); }
  get classList() {
    return {
      add: (c) => this._classes.add(c),
      remove: (c) => this._classes.delete(c),
      contains: (c) => this._classes.has(c),
      toggle: (c, v) => { if (v===undefined) v = !this._classes.has(c); if(v) this.add(c); else this.remove(c); return v; }
    };
  }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(v) { this._innerHTML = v; }
  appendChild(child) { this.children.push(child); return child; }
  remove() {}
  addEventListener() {}
  dispatchEvent() {}
  querySelector(sel) { return new MockElement('div'); }
  querySelectorAll(sel) { return [new MockElement('div')]; }
}

const mockDoc = {
  readyState: 'complete',
  createElement: (tag) => new MockElement(tag),
  getElementById: (id) => new MockElement('div'),
  querySelector: (sel) => new MockElement('div'),
  querySelectorAll: (sel) => [],
  head: new MockElement('head'),
  body: new MockElement('body'),
  addEventListener: () => {}
};

const sandbox = {
  window: {},
  document: mockDoc,
  localStorage: {
    getItem: () => '[]',
    setItem: () => {}
  },
  setTimeout: (fn) => fn(),
  console: console,
  Event: function(t){ this.type = t; }
};
sandbox.window = sandbox;

try {
  vm.runInNewContext(scriptContent, sandbox);
  console.log('Script ran without error!');
  console.log('window.openCollectionForm is:', typeof sandbox.window.openCollectionForm);
  if (typeof sandbox.window.openCollectionForm === 'function') {
    sandbox.window.openCollectionForm();
    console.log('openCollectionForm() called successfully!');
  }
} catch (err) {
  console.error('ERROR during execution:', err);
}
