const test=require('node:test');const assert=require('node:assert/strict');const fs=require('fs');const os=require('os');const path=require('path');
process.env.GOOGLE_APPLICATION_CREDENTIALS='';process.env.EDGE_TTS_VOICE='pt-BR-ThalitaMultilingualNeural';process.env.EDGE_TTS_PITCH='+6%';process.env.EDGE_TTS_RATE='+3%';
const {MsEdgeTTS}=require('msedge-tts');const original={setMetadata:MsEdgeTTS.prototype.setMetadata,toFile:MsEdgeTTS.prototype.toFile,close:MsEdgeTTS.prototype.close};
test('voz escolhida usa o mesmo tom e velocidade da amostra',async()=>{
 let metadata,options,closed=false;
 MsEdgeTTS.prototype.setMetadata=async function(voice){metadata=voice;};
 MsEdgeTTS.prototype.toFile=async function(dir,text,opts){options=opts;const file=path.join(dir,'voice.mp3');fs.writeFileSync(file,'audio');return {audioFilePath:file};};
 MsEdgeTTS.prototype.close=function(){closed=true;};
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'banana-tts-test-'));
 try{const {generateSpeech}=require('../scripts/voice/tts');const file=path.join(dir,'out.mp3');assert.equal(await generateSpeech('Olá',file),'Microsoft Edge TTS');assert.equal(metadata,'pt-BR-ThalitaMultilingualNeural');assert.deepEqual(options,{pitch:'+6%',rate:'+3%'});assert.equal(fs.readFileSync(file,'utf8'),'audio');assert.ok(closed);}finally{Object.assign(MsEdgeTTS.prototype,original);fs.rmSync(dir,{recursive:true,force:true});}
});
