const test=require('node:test');
const assert=require('node:assert/strict');
const { generateGameImage, stripPngMetadata }=require('../scripts/ai/comfyGames');
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
function chunk(type,text=''){const data=Buffer.from(text);const length=Buffer.alloc(4);length.writeUInt32BE(data.length);return Buffer.concat([length,Buffer.from(type),data,Buffer.alloc(4)]);}
const png=Buffer.concat([signature,chunk('IHDR','headers'),chunk('tEXt','secret prompt resposta'),chunk('iTXt','resposta'),chunk('IDAT','pixels'),chunk('IEND')]);
test('remove metadados que podem revelar a resposta sem remover pixels',()=>{const clean=stripPngMetadata(png);assert.equal(clean.includes(Buffer.from('resposta')),false);assert.ok(clean.includes(Buffer.from('pixels')));assert.throws(()=>stripPngMetadata(png.subarray(0,png.length-5)),/incompleta/);});
test('envia solicitações em fila e retorna PNG sem prompt',async()=>{
 const previous=global.fetch;const submitted=[];let current=0,max=0;
 global.fetch=async(url,options={})=>{
  if(url.endsWith('/prompt')){current++;max=Math.max(max,current);const prompt=JSON.parse(options.body).prompt['2'].inputs.text;submitted.push(prompt);return{ok:true,json:async()=>({prompt_id:prompt})};}
  if(url.includes('/history/')){const id=decodeURIComponent(url.split('/').at(-1));return{ok:true,json:async()=>({[id]:{outputs:{'7':{images:[{filename:'x.png',subfolder:'',type:'temp'}]}}}})};}
  if(url.includes('/view?')){current--;return{ok:true,arrayBuffer:async()=>png};}
  throw Error('rota inesperada');
 };
 try{const [a,b]=await Promise.all([generateGameImage('primeiro'),generateGameImage('segundo')]);assert.deepEqual(submitted,['primeiro','segundo']);assert.equal(max,1);assert.equal(a.attachment.includes(Buffer.from('resposta')),false);assert.ok(b.attachment.includes(Buffer.from('pixels')));}finally{global.fetch=previous;}
});
test('falha do gerador não bloqueia solicitações posteriores',async()=>{
 const previous=global.fetch;let first=true;
 global.fetch=async url=>{if(first){first=false;throw new Error('offline');}if(url.endsWith('/prompt'))return{ok:true,json:async()=>({prompt_id:'ok'})};if(url.includes('/history/'))return{ok:true,json:async()=>({ok:{outputs:{'7':{images:[{filename:'x.png',subfolder:'',type:'temp'}]}}}})};return{ok:true,arrayBuffer:async()=>png};};
 try{await assert.rejects(generateGameImage('primeiro'),/offline/);const image=await generateGameImage('segundo');assert.ok(image.attachment.includes(Buffer.from('pixels')));}finally{global.fetch=previous;}
});
test('FLUX usa os componentes e saída corretos no ComfyUI',async()=>{
 const previous=global.fetch;let submitted;
 global.fetch=async(url,options={})=>{if(url.endsWith('/prompt')){submitted=JSON.parse(options.body).prompt;return{ok:true,json:async()=>({prompt_id:'flux'})};}if(url.includes('/history/'))return{ok:true,json:async()=>({flux:{outputs:{'13':{images:[{filename:'x.png',subfolder:'',type:'temp'}]}}}})};return{ok:true,arrayBuffer:async()=>png};};
 try{const image=await generateGameImage('anime colorido',{model:'flux'});assert.equal(submitted['1'].class_type,'UNETLoader');assert.equal(submitted['2'].inputs.type,'flux2');assert.equal(submitted['4'].inputs.text,'anime colorido');assert.ok(image.attachment.includes(Buffer.from('pixels')));}finally{global.fetch=previous;}
});
