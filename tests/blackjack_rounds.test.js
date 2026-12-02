const test=require('node:test');const assert=require('node:assert/strict');
require('../scripts/features/autoRoles').__disableStatsSavingForTests(true);
require('crypto').randomInt=()=>0;
require('../scripts/games/blackjackImage').blackjackPayload=async(_m,p)=>p;
require('../scripts/games/unoImage').unoPayload=async(_m,p)=>p;
const awarded=[];require('../scripts/economy/economy').addCoins=(id,n)=>awarded.push([id,n]);
const party=require('../scripts/games/partyGames');
test('Blackjack seleciona e executa três rodadas com placar acumulado',async()=>{
 const originalSet=global.setTimeout,originalClear=global.clearTimeout;let queue=[];
 global.setTimeout=(fn,ms)=>{const h={fn,ms,cancelled:false,unref(){}};queue.push(h);return h;};global.clearTimeout=h=>{if(h)h.cancelled=true;};
 try{
 let state;const msg={edit:async p=>{state=p;return msg;}};
 function i(user,customId){return{user:{id:user},channelId:'c',customId,reply:async p=>{state=p;return{};},fetchReply:async()=>msg,update:async p=>{state=p;return{};},deferUpdate:async()=>{}};}
 const runTimer=async ms=>{for(let retry=0;retry<10;retry++){await new Promise(setImmediate);const h=queue.find(t=>!t.cancelled&&t.ms===ms);if(h){h.cancelled=true;h.fn();await new Promise(setImmediate);return;}}assert.fail('timer '+ms+' ausente');};
 await party.create(i('1'),'blackjack');const id=state.components[0].toJSON().components[0].custom_id.split('_')[2];
 await party.handle(i('2',`party_join_${id}`));await party.handle(i('1',`party_roundthree_${id}`));await party.handle(i('1',`party_start_${id}`));
 await runTimer(7000);
 for(let round=1;round<=3;round++){
   for(let k=0;k<4;k++){const d=state.embeds[0].toJSON().description||'';const turn=d.match(/Vez de <@(\d+)>/)?.[1];if(!turn)break;await party.handle(i(turn,`party_stand_${id}`));}
   await new Promise(setImmediate);
   if(round<3){assert.match(state.embeds[0].toJSON().title,new RegExp(`Resultado ${round}/3`));await runTimer(8000);}
 }
 assert.match(state.embeds[0].toJSON().title,/Resultado/);assert.match(state.embeds[0].toJSON().description,/Placar/);assert.ok(awarded.every(([,amount])=>amount===800));
 }finally{global.setTimeout=originalSet;global.clearTimeout=originalClear;}
});
