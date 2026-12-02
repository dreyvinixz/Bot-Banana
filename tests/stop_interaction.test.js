const test=require('node:test');
const assert=require('node:assert/strict');
require('crypto').randomInt=()=>0;
require('../scripts/games/stopImage').stopPayload=async(_m,p)=>p;
const stop=require('../scripts/games/stopGame');
function setup(){let state,result;const m={id:'123',players:['1','2'],rounds:1,totals:{'1':0,'2':0},message:{edit:async p=>{state=p;}}};const finish=async(_m,text,winners=[])=>{m.status='finished';clearTimeout(m.timer);result={text,winners};};
 const interaction=(id,fields={},values=[])=>({user:{id},fields:{getTextInputValue:key=>fields[key]??''},values,reply:async function(p){this.response=p;return {};},update:async function(p){this.response=p;return {};},showModal:async function(modal){this.modal=modal;return {};}});
 return {m,finish,interaction,state:()=>state,result:()=>result};}
async function section(t,id,part,words){const fields=Object.fromEntries(words.map((word,i)=>[`c${i+(part==='one'?0:3)}`,word]));await stop.handle(t.m,t.interaction(id,fields),`save${part}`,t.finish);}
test('Stop salva rascunho, preserva respostas inválidas e decide duplicatas por votação',async()=>{
 const t=setup();await stop.startRound(t.m,t.finish);assert.equal(t.m.letter,'A');
 await section(t,'1','one',['Ana','Abelha','Arroz']);await section(t,'1','two',['Acre','Ator','Azul']);
 const invalid=t.interaction('1');await stop.handle(t.m,invalid,'sendstop',t.finish);assert.ok(t.m.submitted.has('1'));
 await section(t,'2','one',['Ana','Abelha','ERRADO']);await section(t,'2','two',['Acre','Ator','Azul']);
 const rejected=t.interaction('2');await stop.handle(t.m,rejected,'sendstop',t.finish);assert.match(rejected.response.content,/Comida/);
 const edit=t.interaction('2');await stop.handle(t.m,edit,'partone',t.finish);
 const inputs=edit.modal.toJSON().components.map(r=>r.components[0]);assert.equal(inputs[0].value,'Ana');assert.equal(inputs[2].value,'ERRADO');
 await section(t,'2','one',['Ana','Abelha','Arroz']);await stop.handle(t.m,t.interaction('2'),'sendstop',t.finish);assert.equal(t.m.status,'voting');
 await stop.handle(t.m,t.interaction('1'),'approvestop',t.finish);
 await stop.handle(t.m,t.interaction('2',{},['1-0']),'rejectstop',t.finish);
 assert.equal(t.m.status,'finished');assert.deepEqual(t.result().winners,['2']);assert.match(t.result().text,/<@1>: \*\*25 pontos\*\*/);assert.match(t.result().text,/<@2>: \*\*35 pontos\*\*/);
});

test('Stop impede jogador de votar na própria resposta',async()=>{
 const t=setup();await stop.startRound(t.m,t.finish);for(const id of ['1','2']){await section(t,id,'one',['Ana','Abelha','Arroz']);await section(t,id,'two',['Acre','Ator','Azul']);await stop.handle(t.m,t.interaction(id),'sendstop',t.finish);}
 const own=t.interaction('1',{},['1-0']);await stop.handle(t.m,own,'rejectstop',t.finish);assert.match(own.response.content,/não é válida/);assert.deepEqual(t.m.votes,{});clearTimeout(t.m.timer);
});

test('Stop inicia próxima rodada com outra letra e mantém placar',async()=>{
 const oldSet=global.setTimeout,oldClear=global.clearTimeout;const timers=[];
 global.setTimeout=(fn,ms)=>{const t={fn,ms,cancelled:false,unref(){}};timers.push(t);return t;};global.clearTimeout=t=>{if(t)t.cancelled=true;};
 try{const t=setup();t.m.rounds=3;await stop.startRound(t.m,t.finish);for(const id of ['1','2']){await section(t,id,'one',['Ana','Abelha','Arroz']);await section(t,id,'two',['Acre','Ator','Azul']);await stop.handle(t.m,t.interaction(id),'sendstop',t.finish);}for(const id of ['1','2'])await stop.handle(t.m,t.interaction(id),'approvestop',t.finish);
 assert.equal(t.m.status,'between');assert.equal(t.m.totals['1'],30);const next=timers.find(x=>x.ms===8000&&!x.cancelled);assert.ok(next);next.fn();await new Promise(setImmediate);assert.equal(t.m.round,2);assert.equal(t.m.letter,'B');assert.equal(t.m.stopStarted,false);assert.equal(t.m.totals['1'],30);
 }finally{global.setTimeout=oldSet;global.clearTimeout=oldClear;}
});
