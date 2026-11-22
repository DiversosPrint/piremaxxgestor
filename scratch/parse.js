const fs=require('fs');
const dir='C:/Users/Pixel Midia 3D/.gemini/antigravity/brain/d6bb5bae-2933-4e2c-96d0-8bdd01e264c7/.user_uploaded/';
const files={contatos:'media_1794276444367_184ee12c.xls',produtos:'media_1794276444367_06d45db7.xls',categ:'media_1794276444369_831a6431.xls',vendas:'media_1794276444373_35e20760.xls',itens:'media_1794276444373_3498cc5c.xls'};
const dec=s=>s.replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&#(\d+);/g,(m,n)=>String.fromCharCode(n));
for(const [k,f] of Object.entries(files)){
  const t=fs.readFileSync(dir+f).toString('latin1');
  const rows=[...t.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(m=>[...m[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(c=>dec(c[1])));
  const h=rows.shift();
  const out=rows.map(r=>{const o={};h.forEach((c,i)=>o[c]=r[i]??'');return o});
  fs.writeFileSync('g:/Clone/scratch/'+k+'.json',JSON.stringify(out));
  console.log(k,out.length,h.join('|'));
  console.log(JSON.stringify(out[0]));
}
