const { randomInt } = require('crypto');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder } = require('discord.js');
const { stopPayload } = require('./stopImage');
const CATEGORIES = ['Nome', 'Animal', 'Comida', 'Lugar', 'Profissão', 'Objeto'];
const row=(...x)=>new ActionRowBuilder().addComponents(...x);
const button=(id,label,style=ButtonStyle.Primary)=>new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const norm=s=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ');
const safe=s=>s.replace(/[`*_~|<>@\\]/g,'').replace(/[\r\n]/g,' ').slice(0,40);
const mention=id=>`<@${id}>`;
function schedule(m,ms,fn) { clearTimeout(m.timer);m.timer=setTimeout(()=>Promise.resolve(fn()).catch(console.error),ms);m.timer.unref?.(); }
function activePayload(m) {
  return {embeds:[new EmbedBuilder().setColor('#5865F2').setTitle(`📝 Stop · Rodada ${m.round}/${m.rounds}`).setDescription(`**Letra: ${m.letter}**\nCategorias: ${CATEGORIES.join(' · ')}\n\n${m.players.map(id=>`${m.submitted.has(id)?'✅':'⏳'} ${mention(id)}`).join('\n')}\n\nPreencha as duas partes em particular e confirme. Seus rascunhos ficam salvos para corrigir. Após a primeira confirmação, restam 30 segundos. No final, os jogadores votam na validade.`)],components:[row(button(`party_partone_${m.id}`,'✏️ Parte 1'),button(`party_parttwo_${m.id}`,'✏️ Parte 2'),button(`party_sendstop_${m.id}`,'✅ Confirmar respostas',ButtonStyle.Success))],allowedMentions:{parse:[]}};
}
async function showActive(m){await m.message.edit(await stopPayload(m,activePayload(m)));}
async function startRound(m,finish){
  m.round=(m.round||0)+1; m.status='active'; m.answers={}; m.submitted=new Set(); m.votes={}; m.stopArt=null; m.stopStarted=false;
  const available=[...'ABCDEFGHIJLMNOPRSTUV'].filter(x=>!m.usedLetters?.includes(x)); m.letter=available[randomInt(available.length)]; (m.usedLetters ||= []).push(m.letter);
  schedule(m,120000,()=>beginVote(m,finish)); await showActive(m);
}
function votingPayload(m) {
  const description=m.entries.map((entry,i)=>`**${i+1}. ${CATEGORIES[entry.cat]}** · ${mention(entry.user)}: ${safe(entry.value)}`).join('\n');
  const eligible=m.players.filter(id=>m.entries.some(entry=>entry.user!==id));
  return {embeds:[new EmbedBuilder().setColor('#F4B400').setTitle(`🗳️ Validação · Rodada ${m.round}/${m.rounds}`).setDescription(`**Letra ${m.letter}**\n\n${description}\n\nCada jogador avalia apenas as respostas dos outros. Selecione as inválidas ou aceite todas. Maioria dos votos recebidos decide; empate ou ausência de votos não pontua. Prazo: 60 segundos.\n\nVotaram: **${Object.keys(m.votes).length}/${eligible.length}**`)],components:[row(button(`party_votestop_${m.id}`,'🗳️ Avaliar respostas'))],attachments:[],allowedMentions:{parse:[]}};
}
async function beginVote(m,finish){
  if(m.status!=='active')return;
  m.status='voting'; clearTimeout(m.timer);
  m.entries=[];
  for(const id of m.players) if(m.submitted.has(id)) for(let cat=0;cat<CATEGORIES.length;cat++) m.entries.push({user:id,cat,value:m.answers[id][cat],key:`${id}-${cat}`});
  if(!m.entries.length)return finish(m,'Ninguém confirmou respostas a tempo.');
  m.votes={}; schedule(m,60000,()=>closeVote(m,finish)); await m.message.edit(votingPayload(m));
}
async function closeVote(m,finish){
  if(m.status!=='voting')return;
  m.status='scoring'; clearTimeout(m.timer);
  const accepted=m.entries.filter(entry=>{
    const ballots=Object.entries(m.votes).filter(([id])=>id!==entry.user);
    const yes=ballots.filter(([, rejected])=>!rejected.includes(entry.key)).length;
    return yes>ballots.length/2;
  });
  const byCategory=Array.from({length:CATEGORIES.length},()=>new Map());
  for(const entry of accepted){const map=byCategory[entry.cat],key=norm(entry.value);map.set(key,(map.get(key)||0)+1);}
  const points=Object.fromEntries(m.players.map(id=>[id,0]));
  const details=m.entries.map((entry,i)=>{const valid=accepted.includes(entry);const p=valid?(byCategory[entry.cat].get(norm(entry.value))>1?5:10):0;points[entry.user]+=p;return `**${i+1}.** ${mention(entry.user)} · ${CATEGORIES[entry.cat]}: ${safe(entry.value)} — ${valid?`+${p}`:'inválida/sem votos'}`;});
  for(const id of m.players)m.totals[id]+=points[id];
  const leaderboard=m.players.map(id=>`${mention(id)}: **${m.totals[id]} pontos** (+${points[id]})`).join('\n');
  const result=`**Letra ${m.letter}**\n${leaderboard}\n\n${details.join('\n')}`;
  if(m.round>=m.rounds){const best=Math.max(...Object.values(m.totals));const winners=m.players.filter(id=>m.totals[id]===best&&best>0);return finish(m,`${result}\n\n${winners.length===1?`${mention(winners[0])} venceu!`:best===0?'Nenhuma resposta pontuou.':'Empate: sem recompensa.'}`,winners.length===1?winners:[]);}
  m.status='between';
  const payload={embeds:[new EmbedBuilder().setColor('#22C55E').setTitle(`📝 Resultado da rodada ${m.round}/${m.rounds}`).setDescription(`${result}\n\nPróxima rodada em alguns segundos.`)],components:[],allowedMentions:{parse:[]},attachments:[]};
  await m.message.edit(payload); schedule(m,8000,()=>startRound(m,finish));
}
async function handle(m,i,action,finish){
  const uid=i.user.id, err=content=>i.reply({content,flags:MessageFlags.Ephemeral});
  if(m.status==='active'){
    if(action==='partone'||action==='parttwo'){
      const start=action==='partone'?0:3;const modal=new ModalBuilder().setCustomId(`party_${action==='partone'?'saveone':'savetwo'}_${m.id}`).setTitle(`Stop · ${m.letter} · Parte ${start===0?1:2}`);
      const draft=m.answers[uid]||Array(6).fill('');
      for(let n=start;n<start+3;n++){const field=new TextInputBuilder().setCustomId(`c${n}`).setLabel(CATEGORIES[n]).setStyle(TextInputStyle.Short).setMaxLength(40).setRequired(false);if(draft[n])field.setValue(draft[n]);modal.addComponents(row(field));}
      return i.showModal(modal);
    }
    if(action==='saveone'||action==='savetwo'){
      const start=action==='saveone'?0:3;const draft=m.answers[uid]||Array(6).fill('');for(let n=start;n<start+3;n++)draft[n]=i.fields.getTextInputValue(`c${n}`).trim();m.answers[uid]=draft;m.submitted.delete(uid);
      await i.reply({content:'Rascunho salvo! Use as partes para corrigir e depois confirme suas respostas.',flags:MessageFlags.Ephemeral}); await showActive(m);return true;
    }
    if(action==='sendstop'){
      const draft=m.answers[uid]||Array(6).fill('');const invalid=draft.map((s,n)=>!s||!norm(s).startsWith(m.letter)?CATEGORIES[n]:null).filter(Boolean);
      if(invalid.length)return err(`Revise: **${invalid.join(', ')}**. Todas devem começar com ${m.letter}; suas outras respostas continuam salvas.`);
      if(m.submitted.has(uid))return err('Você já confirmou. Para corrigir, reabra a parte desejada.');
      m.submitted.add(uid);await i.reply({content:'Respostas confirmadas! Você ainda pode corrigir antes de começar a votação.',flags:MessageFlags.Ephemeral});
      if(m.submitted.size===1&&!m.stopStarted){m.stopStarted=true;schedule(m,30000,()=>beginVote(m,finish));}
      if(m.submitted.size===m.players.length)await beginVote(m,finish);else await showActive(m);return true;
    }
  }
  if(m.status==='voting'){
    if(action==='votestop'){
      const candidates=m.entries.filter(e=>e.user!==uid); if(!candidates.length)return err('Não há respostas de outros jogadores para avaliar.');
      const select=new StringSelectMenuBuilder().setCustomId(`party_rejectstop_${m.id}`).setPlaceholder('Selecione respostas inválidas').setMinValues(1).setMaxValues(candidates.length).addOptions(candidates.map(e=>({label:`${CATEGORIES[e.cat]}: ${safe(e.value)}`.slice(0,100),description:`Resposta de jogador ${m.players.indexOf(e.user)+1}`,value:e.key})));
      return i.reply({content:'Selecione todas as respostas inválidas. Se todas estiverem corretas, clique em Aceitar todas.',components:[row(select),row(button(`party_approvestop_${m.id}`,'✅ Aceitar todas',ButtonStyle.Success))],flags:MessageFlags.Ephemeral});
    }
    if(action==='rejectstop'||action==='approvestop'){
      const allowed=new Set(m.entries.filter(e=>e.user!==uid).map(e=>e.key));const rejected=action==='rejectstop'?i.values:[];
      if(rejected.some(key=>!allowed.has(key)))return err('Essa seleção não é válida.');
      m.votes[uid]=rejected;await i.update({content:'Voto registrado!',components:[]});
      const eligible=m.players.filter(id=>m.entries.some(entry=>entry.user!==id));
      if(eligible.every(id=>Object.hasOwn(m.votes,id)))await closeVote(m,finish);else await m.message.edit(votingPayload(m));return true;
    }
  }
  return err('Esta etapa já terminou. Confira a mensagem da partida.');
}
module.exports={startRound,handle};
