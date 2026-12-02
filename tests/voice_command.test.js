const test = require('node:test');
const assert = require('node:assert/strict');
const { handleVoiceCommand } = require('../scripts/voice/voice');
function message({ deletionError = null } = {}) {
 const events=[];
 return { events, channel: { id:'channel', send:async text=>{events.push(['send',text]);return { delete:async()=>{} };} }, member:{voice:{channel:null}}, delete:async()=>{events.push(['delete']);if(deletionError)throw deletionError;} };
}
test('apaga o comando mesmo quando a pessoa não está em chamada',async()=>{
 const m=message();await handleVoiceCommand(m,'olá');assert.equal(m.events[0][0],'delete');assert.match(m.events[1][1],/canal de voz/);
});
test('mostra o uso correto ao receber comando sem texto',async()=>{
 const m=message();await handleVoiceCommand(m,'');assert.equal(m.events[0][0],'delete');assert.match(m.events[1][1],/!f Olá mundo/);
});
test('informa quando falta permissão para apagar mensagens',async()=>{
 const m=message({deletionError:{code:50013}});await handleVoiceCommand(m,'olá');assert.ok(m.events.some(e=>e[1]?.includes('Gerenciar mensagens')));
});
