const { randomUUID, randomInt } = require('crypto');
const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder } = require('discord.js');
const path = require('path');
const { addCoins } = require('../economy/economy');
const { blackjackPayload } = require('./blackjackImage');
const { unoPayload } = require('./unoImage');
const { recordGameVictory } = require('./gameRewards');
const stopGame = require('./stopGame');
const PARTY_WIN_REWARD = 800;
const SHUFFLE_GIF = path.join(__dirname, '../../assets/games/blackjack_shuffle.gif');

const matches = new Map();
const names = { blackjack: '🃏 Blackjack', colors: '🌈 UNO', stop: '📝 Stop / Adedonha' };
const colors = { r: '🔴 Vermelho', y: '🟡 Amarelo', g: '🟢 Verde', b: '🔵 Azul' };
const row = (...components) => new ActionRowBuilder().addComponents(...components);
const button = (id, label, style = ButtonStyle.Primary) => new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const cardText = c => `${colors[c[0]]} ${c.slice(1)}`;
const mention = id => `<@${id}>`;
function timer(m, ms, fn) { clearTimeout(m.timer); m.timer = setTimeout(() => Promise.resolve(fn()).catch(console.error), ms); m.timer.unref?.(); }
function finish(m, description, winners = []) {
  if (m.status === 'finished') return;
  m.status = 'finished'; clearTimeout(m.timer); clearTimeout(m.bumpTimer); matches.delete(m.id);
  let reward = '';
  for (const id of winners) { recordGameVictory(id, m.message.guild); try { addCoins(id, PARTY_WIN_REWARD); reward += `\n${mention(id)} recebeu **${PARTY_WIN_REWARD} Nanacoins** 🪙`; } catch (e) { console.error('Falha ao premiar jogo:', e); reward += `\nNão foi possível registrar a recompensa de ${mention(id)}.`; } }
  const payload = { content: null, embeds: [new EmbedBuilder().setColor('#F4B400').setTitle(names[m.type] + ' · Resultado').setDescription(description + reward)], components: [], allowedMentions: { parse: [] } };
  return Promise.all([refreshUnoHands(m, 'A partida terminou.'), blackjackPayload(m, payload, true).then(result => unoPayload(m, result, true)).then(result => m.message.edit(result))]).catch(console.error);
}
function expire(m) { return finish(m, m.status === 'lobby' ? 'A sala expirou sem iniciar.' : 'Partida encerrada por inatividade.'); }
function schedule(m) { timer(m, m.status === 'lobby' ? 120000 : 300000, () => expire(m)); }
function lobby(m) {
  const rules = { blackjack: 'Até 4 jogadores contra a banca. Compre ou pare; a banca compra até 17. Sem apostas. Cada vitória contra a banca vale 1 ponto.', colors: 'Combine cor ou número. Sem cartas especiais: se não puder jogar, compre uma carta. Esvazie a mão para vencer.', stop: 'Seis categorias; respostas são avaliadas pelos outros jogadores. Únicas aprovadas valem 10 pontos; repetidas aprovadas valem 5.' };
  const components=[row(button(`party_join_${m.id}`, 'Entrar', ButtonStyle.Success), button(`party_leave_${m.id}`, 'Sair', ButtonStyle.Secondary), button(`party_start_${m.id}`, 'Iniciar'), button(`party_cancel_${m.id}`, 'Cancelar', ButtonStyle.Danger))];
  if(m.type !== 'colors') components.push(row(...[['roundone',1],['roundthree',3],['roundfive',5]].map(([action,n])=>button(`party_${action}_${m.id}`, `${n} rodada${n>1?'s':''}`, m.rounds===n?ButtonStyle.Primary:ButtonStyle.Secondary))));
  return { embeds: [new EmbedBuilder().setColor('#5865F2').setTitle(names[m.type] + ' · Sala').setDescription(`${rules[m.type]}${m.type !== 'colors' ? `\n\n**Rodadas: ${m.rounds}** · somente o criador pode alterar.` : ''}\n\n**Jogadores (${m.players.length}/4)**\n${m.players.map(mention).join('\n')}\n\nO criador inicia com pelo menos 2 jogadores. A sala expira em 2 minutos.`)], components, allowedMentions: { parse: [] } };
}
function blackjackScore(hand) { let total = hand.reduce ( (s,c) => s + Math.min(c,10), 0); let aces = hand.filter(c => c === 1).length; while (aces-- && total + 10 <= 21) total += 10; return total; }
function bjHand(hand) { return hand.map(c => c === 1 ? 'A' : c === 11 ? 'J' : c === 12 ? 'Q' : c === 13 ? 'K' : String(c)).join(' · '); }
function current(m) { return m.players[m.turn]; }
function active(m) {
  const e = new EmbedBuilder().setColor('#5865F2').setTitle(names[m.type] + (m.type==='blackjack' ? ` · Rodada ${m.round}/${m.rounds}` : ''));
  let components;
  if (m.type === 'blackjack') {
    e.setDescription(`**Banca:** ${bjHand([m.dealer[0]])} · 🂠\n\n${m.players.map((id, index) => `${id === current(m) ? '➡️ ' : ''}Jogador ${index + 1} · ${mention(id)}: ${bjHand(m.hands[id])} **(${blackjackScore(m.hands[id])})**`).join('\n')}\n\nVez de ${mention(current(m))}.`);
    components = [row(button(`party_hit_${m.id}`, 'Comprar'), button(`party_stand_${m.id}`, 'Parar', ButtonStyle.Secondary))];
  } else if (m.type === 'colors') {
    e.setDescription(`**Mesa:** ${cardText(m.discard.at(-1))}\n\n${m.players.map((id, index) => `${id === current(m) ? '➡️ ' : ''}Jogador ${index + 1} · ${mention(id)}: **${m.hands[id].length} cartas**`).join('\n')}\n\nVez de ${mention(current(m))}. Abra sua mão em particular.`);
    if (m.notice) e.setFooter({ text: m.notice });
    components = [row(button(`party_hand_${m.id}`, 'Ver minha mão', ButtonStyle.Secondary), button(`party_draw_${m.id}`, '🃏 Comprar carta', ButtonStyle.Primary), button(`party_resign_${m.id}`, 'Desistir', ButtonStyle.Danger))];
  }
  return { content: null, embeds: [e], components, allowedMentions: { parse: [] } };
}
function advanceBlackjack(m) {
  while (m.turn < m.players.length && blackjackScore(m.hands[current(m)]) >= 21) m.turn++;
  if (m.turn < m.players.length) return false;
  while (blackjackScore(m.dealer) < 17) m.dealer.push(m.deck.pop());
  const ds = blackjackScore(m.dealer); const winners = [];
  const lines = m.players.map((id, index) => { const s = blackjackScore(m.hands[id]); const win = s <= 21 && (ds > 21 || s > ds); if (win) winners.push(id); return `Jogador ${index + 1} · ${mention(id)}: ${bjHand(m.hands[id])} **(${s})** — ${s > 21 ? 'estourou' : win ? 'venceu' : s === ds ? 'empate' : 'perdeu'}`; });
  for(const id of winners)m.totals[id]++;
  const standings=m.players.map(id=>`${mention(id)}: **${m.totals[id]} ponto(s)**`).join('\n');
  const result=`**Banca:** ${bjHand(m.dealer)} (${ds})\n\n${lines.join('\n')}\n\n**Placar**\n${standings}`;
  if(m.round>=m.rounds){const best=Math.max(...Object.values(m.totals));const champions=best>0?m.players.filter(id=>m.totals[id]===best):[];finish(m,result,champions);return true;}
  m.status='between';clearTimeout(m.timer);
  const payload={content:null,embeds:[new EmbedBuilder().setColor('#F4B400').setTitle(`🃏 Blackjack · Resultado ${m.round}/${m.rounds}`).setDescription(`${result}\n\nPróxima rodada em alguns segundos.`)],components:[],allowedMentions:{parse:[]}};
  blackjackPayload(m,payload,true).then(p=>m.message.edit(p)).then(()=>timer(m,8000,async()=>{if(m.status!=='between')return;start(m);if(m.status==='active')await m.message.edit(await blackjackPayload(m,active(m)));})).catch(console.error);
  return true;
}
function start(m) {
  m.status = 'active'; m.turn = 0; m.hands = {};
  if (m.type === 'blackjack') { m.round=(m.round||0)+1; m.totals ||= Object.fromEntries(m.players.map(id=>[id,0])); m.deck = shuffle(Array.from({ length: 104 }, (_, i) => i % 13 + 1)); for (const id of m.players) m.hands[id] = [m.deck.pop(), m.deck.pop()]; m.dealer = [m.deck.pop(), m.deck.pop()]; if (advanceBlackjack(m)) return; }
  if (m.type === 'colors') { m.deck = shuffle(Object.keys(colors).flatMap(c => Array.from({ length: 19 }, (_, i) => c + (i % 10)))); for (const id of m.players) m.hands[id] = Array.from({ length: 7 }, () => m.deck.pop()); m.discard = [m.deck.pop()]; m.passes = 0; }
  schedule(m);
}
function playable(m, c) { const top = m.discard.at(-1); return c[0] === top[0] || c.slice(1) === top.slice(1); }
function handPayload(m, id) {
  const isTurn = uidIsTurn(m, id);
  const unique = [...new Set(m.hands[id].filter(c => playable(m,c)))];
  const tip = !isTurn ? 'Aguarde sua vez; sua mão será atualizada aqui.' : unique.length ? 'Escolha uma carta válida.' : 'Nenhuma jogada válida. Clique no botão azul **🃏 Comprar carta** na mesa.';
  return { content: `Sua mão: ${m.hands[id].map(cardText).join(' · ')}\n\nMesa: **${cardText(m.discard.at(-1))}**. ${tip}`, components: isTurn && unique.length ? [row(new StringSelectMenuBuilder().setCustomId(`party_play_${m.id}`).setPlaceholder('Escolha uma carta').addOptions(unique.map(c => ({ label: cardText(c), value: c }))))] : [], flags: MessageFlags.Ephemeral };
}
function uidIsTurn(m, id) { return current(m) === id; }
function editableHand(m, id) { const { flags, ...payload } = handPayload(m, id); return payload; }
async function refreshUnoHands(m, finishedMessage = null) {
  if (m.type !== 'colors' || !m.handViews) return;
  await Promise.all([...m.handViews].map(async ([id, view]) => {
    try { await view.editReply(finishedMessage || !m.players.includes(id) ? { content: finishedMessage || 'Você saiu da partida.', components: [] } : editableHand(m, id)); }
    catch { m.handViews.delete(id); }
  }));
}
async function create(interaction, type) { const m = { id: randomUUID(), type, channelId: interaction.channelId, owner: interaction.user.id, players: [interaction.user.id], status: 'lobby', rounds: 1 }; matches.set(m.id, m); try { await interaction.reply(lobby(m)); m.message = await interaction.fetchReply(); schedule(m); } catch (e) { matches.delete(m.id); throw e; } return true; }
async function handleUnlocked(i) {
  const match = i.customId.match(/^party_([a-z]+)_([0-9a-f-]+)$/); if (!match) return false;
  const [, action, id] = match; const m = matches.get(id); const uid = i.user.id;
  const error = text => i.reply({ content: text, flags: MessageFlags.Ephemeral });
  if (!m || m.channelId !== i.channelId) return error('Esta partida já terminou ou expirou.');
  if (m.status === 'lobby') {
    if (m.type !== 'colors' && ['roundone','roundthree','roundfive'].includes(action)) {
      if (uid !== m.owner) return error('Só o criador pode escolher as rodadas.');
      m.rounds = { roundone:1, roundthree:3, roundfive:5 }[action]; return i.update(lobby(m));
    }
    if (action === 'join') { if (m.players.includes(uid)) return error('Você já está na sala.'); if (m.players.length >= 4) return error('A sala está cheia.'); m.players.push(uid); return i.update(lobby(m)); }
    if (action === 'leave') { if (uid === m.owner) return error('O criador pode cancelar a sala.'); if (!m.players.includes(uid)) return error('Você não está na sala.'); m.players = m.players.filter(x => x !== uid); return i.update(lobby(m)); }
    if (action === 'cancel') { if (uid !== m.owner) return error('Só o criador pode cancelar.'); await i.deferUpdate(); return finish(m, 'Sala cancelada.'); }
    if (action === 'start') {
      if (uid !== m.owner) return error('Só o criador pode iniciar.');
      if (m.players.length < 2) return error('São necessários pelo menos dois jogadores.');
      await i.deferUpdate();
      if (m.type === 'blackjack') {
        m.status = 'shuffling';
        clearTimeout(m.timer);
        try {
          await m.message.edit({ content: null, embeds: [new EmbedBuilder().setColor('#F4B400').setTitle('🃏 Embaralhando as cartas...').setImage('attachment://blackjack_shuffle.gif')], files: [new AttachmentBuilder(SHUFFLE_GIF, { name: 'blackjack_shuffle.gif' })], attachments: [], components: [], allowedMentions: { parse: [] } });
          timer(m, 7000, async () => { if (m.status !== 'shuffling') return; start(m); if (m.status === 'active') await m.message.edit(await blackjackPayload(m, active(m))); });
        } catch (err) { console.error('Falha na animação de embaralhamento:', err); await finish(m, 'Não foi possível iniciar a partida.'); }
      } else if (m.type === 'stop') { m.totals=Object.fromEntries(m.players.map(id=>[id,0])); await stopGame.startRound(m,finish); }
      else { start(m); if (m.status === 'active') await m.message.edit(await unoPayload(m, active(m))); }
      return true;
    }
    return error('A partida ainda não começou.');
  }
  if (!m.players.includes(uid)) return error('Você não está nesta partida.');
  if (m.type === 'colors' && ['hand', 'draw', 'resign'].includes(action) && i.message?.id && m.message?.id && i.message.id !== m.message.id) {
    return error('Esta mesa foi atualizada. Use a mensagem mais recente do UNO no canal.');
  }
  if (m.type === 'colors' && action === 'hand') {
    await i.reply(handPayload(m, uid));
    m.handViews ||= new Map(); m.handViews.set(uid, i);
    return true;
  }
  if (m.type === 'colors' && action === 'resign') {
    return i.reply({ content: 'Deseja mesmo desistir desta partida?', components: [row(button(`party_confirmresign_${m.id}`, 'Sim, desistir', ButtonStyle.Danger), button(`party_cancelresign_${m.id}`, 'Continuar jogando', ButtonStyle.Secondary))], flags: MessageFlags.Ephemeral });
  }
  if (m.type === 'colors' && action === 'cancelresign') return i.update({ content: 'Você continua na partida.', components: [] });
  if (m.type === 'colors' && action === 'confirmresign') {
    await i.update({ content: 'Você desistiu da partida.', components: [] });
    if (m.players.length === 2) {
      const winner = m.players.find(player => player !== uid);
      await finish(m, `${mention(uid)} desistiu. ${mention(winner)} venceu!`, [winner]);
    } else {
      const index = m.players.indexOf(uid);
      m.deck.push(...m.hands[uid]); shuffle(m.deck);
      m.players.splice(index, 1); delete m.hands[uid];
      if (index < m.turn) m.turn--;
      if (m.turn >= m.players.length) m.turn = 0;
      m.passes = 0; m.notice = `${i.user.username || 'Um jogador'} desistiu. A partida continua.`;
      schedule(m);
      await Promise.all([refreshUnoHands(m), unoPayload(m, active(m)).then(payload => m.message.edit(payload))]);
    }
    return true;
  }
  if (m.type === 'stop') return stopGame.handle(m,i,action,finish);
  if (uid !== current(m)) return error('Aguarde sua vez.');
  if (m.type === 'blackjack' && (action === 'hit' || action === 'stand')) { await i.deferUpdate(); if (action === 'hit') m.hands[uid].push(m.deck.pop()); if (action === 'stand') m.turn++; if (!advanceBlackjack(m)) { schedule(m); await m.message.edit(await blackjackPayload(m, active(m))); } return true; }
  if (m.type === 'colors') {
    if (action === 'play') {
      const c = i.values[0]; if (!m.hands[uid].includes(c) || !playable(m,c)) return error('Esta carta não pode mais ser jogada.');
      await i.deferUpdate(); m.hands[uid].splice(m.hands[uid].indexOf(c), 1); m.discard.push(c); m.passes = 0; m.notice = '';
      m.handViews ||= new Map(); m.handViews.set(uid, i);
      if (!m.hands[uid].length) await finish(m, `${mention(uid)} venceu!`, [uid]);
      else { m.turn = (m.turn + 1) % m.players.length; schedule(m); await Promise.all([refreshUnoHands(m), unoPayload(m, active(m)).then(payload => m.message.edit(payload))]); }
      return true;
    }
    if (action === 'draw') {
      if (m.hands[uid].some(c => playable(m,c))) return error('Você tem uma carta jogável; abra sua mão.');
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      if (!m.deck.length && m.discard.length > 1) { const top = m.discard.pop(); m.deck = shuffle(m.discard); m.discard = [top]; }
      if (m.deck.length) { m.hands[uid].push(m.deck.pop()); m.passes = 0; if (!m.hands[uid].some(c => playable(m,c))) m.turn = (m.turn + 1) % m.players.length; }
      else { m.passes++; m.turn = (m.turn + 1) % m.players.length; if (m.passes >= m.players.length) { await i.editReply({ content: 'Não há cartas disponíveis. A partida terminou empatada.' }); await finish(m, 'Jogo bloqueado: empate sem recompensa.'); return true; } }
      m.notice = ''; schedule(m); await refreshUnoHands(m);
      await i.editReply(editableHand(m, uid)); m.handViews ||= new Map(); m.handViews.set(uid, i);
      await m.message.edit(await unoPayload(m, active(m)));
      return true;
    }
  }
  return error('Ação indisponível.');
}
async function handle(i) {
  const id = i.customId.match(/^party_[a-z]+_([0-9a-f-]+)$/)?.[1];
  const m = matches.get(id);
  if (!m) return handleUnlocked(i);
  if (m.busy) return i.reply({ content: 'Aguarde a jogada anterior terminar.', flags: MessageFlags.Ephemeral });
  m.busy = true;
  try { return await handleUnlocked(i); } finally { m.busy = false; }
}

const UNO_BUMP_MESSAGES = 3;
const UNO_BUMP_INTERVAL_MS = 12000;
function scheduleUnoBump(m, channel, delay) {
  if (m.bumpTimer || m.status !== 'active') return;
  m.bumpTimer = setTimeout(async () => {
    m.bumpTimer = null;
    if (m.status !== 'active' || m.type !== 'colors' || (m.bumpCount || 0) < UNO_BUMP_MESSAGES) return;
    if (m.busy) { scheduleUnoBump(m, channel, 1000); return; }
    m.busy = true;
    const old = m.message;
    try {
      const payload = await unoPayload(m, active(m));
      if (m.status !== 'active') return;
      delete payload.attachments;
      const updated = await channel.send(payload);
      if (m.status !== 'active') { await updated.delete().catch(() => null); return; }
      m.message = updated;
      m.bumpCount = 0;
      m.lastBump = Date.now();
      try { await old.delete(); }
      catch { await old.edit({ content: 'A mesa atualizada está abaixo.', components: [] }).catch(() => null); }
    } catch (err) {
      m.bumpCount = 0;
      m.lastBump = Date.now();
      console.error('Não foi possível atualizar a posição da mesa de UNO:', err.message);
    } finally { m.busy = false; }
  }, delay);
  m.bumpTimer.unref?.();
}
function onChannelMessage(message) {
  if (message.author?.bot || !message.guild || !message.channel?.send) return;
  for (const m of matches.values()) {
    if (m.type !== 'colors' || m.status !== 'active' || m.channelId !== message.channelId) continue;
    m.bumpCount = (m.bumpCount || 0) + 1;
    if (m.bumpCount >= UNO_BUMP_MESSAGES) {
      const delay = Math.max(0, UNO_BUMP_INTERVAL_MS - (Date.now() - (m.lastBump || 0)));
      scheduleUnoBump(m, message.channel, delay);
    }
  }
}
module.exports = { create, handle, onChannelMessage };
