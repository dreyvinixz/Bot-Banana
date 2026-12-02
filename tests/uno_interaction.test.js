const test = require('node:test');
const assert = require('node:assert/strict');
require('crypto').randomInt = () => 0;
require('../scripts/features/autoRoles').__disableStatsSavingForTests(true);
const uno = require('../scripts/games/unoImage');
uno.unoPayload = async (_m, payload) => payload;
const paid = [];
require('../scripts/economy/economy').addCoins = (id, amount) => paid.push([id, amount]);
const games = require('../scripts/games/partyGames');

async function createMatch(count = 2) {
  let state;
  const publicMessage = { edit: async payload => { state = payload; return publicMessage; } };
  const views = [];
  function interaction(user, customId, values) {
    const i = { user: { id: user, username: user }, channelId: 'channel', customId, values, response: null,
      reply: async payload => { i.response = payload; if (payload.embeds) state = payload; views.push(i); return {}; },
      editReply: async payload => { i.response = payload; return {}; },
      fetchReply: async () => publicMessage,
      update: async payload => { if (payload.embeds) state = payload; else i.response = payload; return {}; },
      deferUpdate: async () => {}, deferReply: async () => {}
    }; return i;
  }
  await games.create(interaction('1'), 'colors');
  const id = state.components[0].toJSON().components[0].custom_id.split('_')[2];
  for (let n = 2; n <= count; n++) await games.handle(interaction(String(n), `party_join_${id}`));
  await games.handle(interaction('1', `party_start_${id}`));
  return { id, interaction, state: () => state, views };
}

test('UNO permite consultar mão fora da vez e atualiza após compra e jogadas', async () => {
  const m = await createMatch();
  const outside = m.interaction('2', `party_hand_${m.id}`); await games.handle(outside);
  assert.match(outside.response.content, /Sua mão:/); assert.equal(outside.response.components.length, 0);
  const outsider = m.interaction('3', `party_hand_${m.id}`); await games.handle(outsider);
  assert.match(outsider.response.content, /não está nesta partida/);
  let drew = false;
  for (let n = 0; n < 200 && m.state().components.length && !drew; n++) {
    const turn = m.state().embeds[0].toJSON().description.match(/Vez de <@(\d+)>/)[1];
    const hand = m.interaction(turn, `party_hand_${m.id}`); await games.handle(hand);
    const option = hand.response.components[0]?.toJSON().components[0].options[0].value;
    if (option) { const play = m.interaction(turn, `party_play_${m.id}`, [option]); await games.handle(play); }
    else { const draw = m.interaction(turn, `party_draw_${m.id}`); await games.handle(draw); assert.match(draw.response.content, /Sua mão:/); drew = true; }
  }
  assert.ok(drew, 'uma compra precisa atualizar a mão privada');
  if (m.state().components.length) { const resign = m.interaction('1', `party_confirmresign_${m.id}`); await games.handle(resign); }
});

test('UNO confirma desistência e concede vitória em duelo', async () => {
  paid.length = 0; const m = await createMatch();
  const request = m.interaction('2', `party_resign_${m.id}`); await games.handle(request);
  assert.match(request.response.content, /Deseja mesmo/);
  assert.ok(m.state().components.length);
  const confirm = m.interaction('2', `party_confirmresign_${m.id}`); await games.handle(confirm);
  assert.equal(m.state().components.length, 0); assert.match(m.state().embeds[0].toJSON().description, /desistiu/);
  assert.deepEqual(paid, [['1', 800]]);
});

test('UNO continua com três jogadores após desistência de um em partida de quatro', async () => {
  paid.length = 0; const m = await createMatch(4);
  const hand = m.interaction('3', `party_hand_${m.id}`); await games.handle(hand);
  await games.handle(m.interaction('3', `party_confirmresign_${m.id}`));
  assert.match(hand.response.content, /saiu da partida/);
  const description = m.state().embeds[0].toJSON().description;
  assert.doesNotMatch(description, /<@3>/); assert.match(description, /<@4>/); assert.deepEqual(paid, []);
  await games.handle(m.interaction('2', `party_confirmresign_${m.id}`));
  await games.handle(m.interaction('4', `party_confirmresign_${m.id}`));
});
