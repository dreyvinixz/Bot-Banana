const test=require('node:test');const assert=require('node:assert/strict');
require('../scripts/features/autoRoles').__disableStatsSavingForTests(true);
require('../scripts/games/unoImage').unoPayload=async(_m,p)=>p;
require('../scripts/economy/economy').addCoins=()=>{};
const games=require('../scripts/games/partyGames');
test('mesa do UNO volta ao fim do canal sem recriar a partida',async()=>{
 const oldSet=global.setTimeout,oldClear=global.clearTimeout, timers=[];
 global.setTimeout=(fn,ms)=>{const t={fn,ms,cancelled:false,unref(){}};timers.push(t);return t;};global.clearTimeout=t=>{if(t)t.cancelled=true;};
 try {
  let state,deleted=false,sent=0;const old={id:'old',delete:async()=>{deleted=true;},edit:async p=>{state=p;}};
  const fresh={id:'new',delete:async()=>{},edit:async p=>{state=p;}};
  const channel={send:async p=>{sent++;state=p;return fresh;}};
  function interaction(user,customId,message){return{user:{id:user},channelId:'c',customId,message,reply:async function(p){this.response=p;if(p.embeds)state=p;return{};},fetchReply:async()=>old,update:async p=>{state=p;return{};},deferUpdate:async()=>{}};}
  await games.create(interaction('1'),'colors');const id=state.components[0].toJSON().components[0].custom_id.split('_')[2];
  await games.handle(interaction('2',`party_join_${id}`));await games.handle(interaction('1',`party_start_${id}`));
  const msg={author:{bot:false},guild:{},channelId:'c',channel};
  games.onChannelMessage({...msg,channelId:'other'});games.onChannelMessage({...msg,author:{bot:true}});
  games.onChannelMessage(msg);games.onChannelMessage(msg);assert.equal(sent,0);games.onChannelMessage(msg);
  const bump=timers.find(t=>t.ms===0&&!t.cancelled);assert.ok(bump);await bump.fn();
  assert.equal(sent,1);assert.equal(deleted,true);assert.match(state.embeds[0].toJSON().description,/Vez de/);
  const stale=interaction('1',`party_hand_${id}`,old);await games.handle(stale);assert.match(stale.response.content,/mesa foi atualizada/);
  const valid=interaction('2',`party_hand_${id}`,fresh);await games.handle(valid);assert.match(valid.response.content,/Sua mão/);
  const resign=interaction('2',`party_confirmresign_${id}`);await games.handle(resign);
 }finally{global.setTimeout=oldSet;global.clearTimeout=oldClear;}
});
