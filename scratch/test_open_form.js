const fs = require('fs');
const vm = require('vm');

const elements = new Map();
function makeElement(tag) {
  return {
    tagName: tag.toUpperCase(),
    className: '',
    classList: {
      _classes: new Set(),
      add: function(c){ this._classes.add(c); },
      remove: function(c){ this._classes.delete(c); },
      contains: function(c){ return this._classes.has(c); },
      toggle: function(c, v){ if(v===undefined) v=!this._classes.has(c); if(v) this.add(c); else this.remove(c); return v; }
    },
    innerHTML: '',
    value: '',
    dataset: {},
    style: {},
    appendChild: function(child){ this._children = this._children || []; this._children.push(child); return child; },
    remove: function(){},
    querySelector: function(sel){ return makeElement('div'); },
    querySelectorAll: function(sel){ return []; },
    addEventListener: function(){},
    dispatchEvent: function(){}
  };
}

const dom = {
  readyState: 'complete',
  addEventListener: () => {},
  head: { appendChild: () => {} },
  body: { appendChild: () => {} },
  getElementById: (id) => makeElement('div'),
  createElement: (tag) => makeElement(tag),
  querySelector: () => makeElement('div'),
  querySelectorAll: () => []
};

const sandbox = {
  window: {},
  document: dom,
  localStorage: { getItem: () => '[]', setItem: () => {} },
  setTimeout: (fn) => fn(),
  console: console,
  Event: function(type){ this.type = type; }
};
sandbox.window = sandbox;

const html = fs.readFileSync('compras.html', 'utf8');
const scriptRegex = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
let match;
let count = 0;
while ((match = scriptRegex.exec(html)) !== null) {
  count++;
  try {
    vm.runInNewContext(match[1], sandbox);
  } catch(e) {
    // ignore harmless mock dom errors in other scripts
  }
}

console.log('window.openCollectionForm type:', typeof sandbox.window.openCollectionForm);
if (typeof sandbox.window.openCollectionForm === 'function') {
  try {
    sandbox.window.openCollectionForm();
    console.log('openCollectionForm executed successfully without errors!');
  } catch(err) {
    console.error('Error in openCollectionForm:', err);
  }
}
