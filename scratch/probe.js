const {spawn}=require('child_process');
const srv=spawn('node',['server.js'],{cwd:'g:/Clone',env:{...process.env,PORT:'3999'}});
let out='';srv.stdout.on('data',d=>out+=d);srv.stderr.on('data',d=>out+=d);
const get=async p=>{const r=await fetch('http://127.0.0.1:3999'+p);return {status:r.status,text:await r.text()}};
setTimeout(async()=>{try{
 const root=await get('/');console.log('root: status',root.status,'title',(root.text.match(/<title>(.*?)<\/title>/)||[])[1],'guard',root.text.includes('auth-guard'));
 const cl=await get('/clientes.html');console.log('clientes: guard first=',/<head[^>]*><script src="\/auth-guard.js">/.test(cl.text));
 const pdf=await get('/venda-pdf.html');console.log('pdf guard',pdf.text.includes('auth-guard'));
 const nx=JSON.parse((await get('/api/next-protocol')).text);console.log('next',nx.nextCode);
 const db=JSON.parse((await get('/api/storage')).text);console.log('epoch',db.piremaxx_data_epoch,'sales',db.localSales);
 const g=await get('/auth-guard.js');console.log('guard',g.status,g.text.length);
}catch(e){console.log('ERR',e.message,out)}srv.kill();process.exit(0)},2000);

