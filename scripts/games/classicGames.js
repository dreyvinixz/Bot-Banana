const { randomUUID, randomInt } = require("crypto");
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle
} = require("discord.js");
const { resolveUserFromInteraction } = require("../core/userResolver");
const { gameWinRewardText, awardGameWin } = require("./gameRewards");
const { renderBoard, renderHand } = require("./dominoRenderer");

const gamesById = new Map();
const gamesByChannel = new Map();
const channelReservations = new Set();
const invitationTimeoutMs = 2 * 60 * 1000;
const turnTimeoutMs = 10 * 60 * 1000;
const WINNING_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

function activePlayerId(match) {
  return match.playerIds[match.turnIndex];
}

function clearTimer(match) {
  if (match.timer) clearTimeout(match.timer);
  match.timer = null;
}

function removeGame(match) {
  clearTimer(match);
  gamesById.delete(match.id);
  if (gamesByChannel.get(match.channelId) === match) gamesByChannel.delete(match.channelId);
}

function scheduleTimeout(match) {
  clearTimer(match);
  match.timer = setTimeout(() => {
    if (match.status !== "active" && match.status !== "pending") return;
    const wasPending = match.status === "pending";
    match.status = "finished";
    const result = wasPending
      ? "O convite expirou. A partida não foi iniciada."
      : "A partida terminou por inatividade. Nenhuma aposta foi feita.";
    const embed = wasPending
      ? new EmbedBuilder().setColor("#6B7280").setTitle("⌛ Convite expirado").setDescription(result)
      : buildEmbed(match, result);
    const payload = { embeds: [embed], components: [] };
    if (!wasPending && match.type === "domino") attachDominoBoard(match, payload);
    match.message.edit(payload).catch(() => null);
    removeGame(match);
  }, match.status === "pending" ? invitationTimeoutMs : turnTimeoutMs);
  match.timer.unref?.();
}

function gameName(type) {
  return type === "tictactoe" ? "Jogo da Velha" : "Dominó";
}

function buildInvitation(match) {
  const isTicTacToe = match.type === "tictactoe";
  const embed = new EmbedBuilder()
    .setColor(isTicTacToe ? "#22C55E" : "#F4B400")
    .setTitle(`${isTicTacToe ? "❎" : "🁣"} Convite para ${gameName(match.type)}`)
    .setDescription(`<@${match.playerIds[0]}> desafiou <@${match.playerIds[1]}>.\n\nA partida termina por vitória, empate, desistência ou inatividade.`);
  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`classic_accept_${match.id}`).setLabel("Aceitar partida").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`classic_decline_${match.id}`).setLabel("Recusar").setStyle(ButtonStyle.Secondary)
    )],
    allowedMentions: { users: match.playerIds }
  };
}

function buildTicTacToeEmbed(match, resultText = null) {
  const symbols = { X: "❌", O: "⭕" };
  const next = activePlayerId(match);
  const embed = new EmbedBuilder()
    .setColor("#22C55E")
    .setTitle("❎ Jogo da Velha")
    .setDescription(`❌ <@${match.playerIds[0]}>  ·  ⭕ <@${match.playerIds[1]}>\n\n${resultText ? `🏁 ${resultText}` : `➡️ Vez de ${symbols[match.turnIndex === 0 ? "X" : "O"]} <@${next}>`}`);
  return embed;
}

function buildTicTacToeComponents(match, finished = false) {
  const rows = [];
  for (let rowIndex = 0; rowIndex < 3; rowIndex++) {
    const row = new ActionRowBuilder();
    for (let columnIndex = 0; columnIndex < 3; columnIndex++) {
      const index = rowIndex * 3 + columnIndex;
      const mark = match.board[index];
      row.addComponents(new ButtonBuilder()
        .setCustomId(`ttt_move_${match.id}_${index}`)
        .setLabel(mark ? (mark === "X" ? "❌" : "⭕") : "·")
        .setStyle(mark ? ButtonStyle.Secondary : ButtonStyle.Primary)
        .setDisabled(finished || Boolean(mark)));
    }
    rows.push(row);
  }
  if (!finished) rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`ttt_resign_${match.id}`).setLabel("🏳️ Desistir").setStyle(ButtonStyle.Secondary)
  ));
  return rows;
}

function createDominoSet() {
  const tiles = [];
  for (let left = 0; left <= 6; left++) {
    for (let right = left; right <= 6; right++) tiles.push({ left, right });
  }
  for (let index = tiles.length - 1; index > 0; index--) {
    const swapIndex = randomInt(index + 1);
    [tiles[index], tiles[swapIndex]] = [tiles[swapIndex], tiles[index]];
  }
  return tiles;
}

function pipCount(match, playerId) {
  return match.hands[playerId].reduce((sum, tileIndex) => {
    const tile = match.tiles[tileIndex];
    return sum + tile.left + tile.right;
  }, 0);
}

function hasPlayableTile(match, playerId) {
  if (!match.chain.length) return match.openingTile?.playerId === playerId && match.hands[playerId].includes(match.openingTile.tileIndex);
  const leftEnd = match.chain[0].left;
  const rightEnd = match.chain[match.chain.length - 1].right;
  return match.hands[playerId].some((index) => {
    const { left, right } = match.tiles[index];
    return left === leftEnd || right === leftEnd || left === rightEnd || right === rightEnd;
  });
}

function formatTile(tile) {
  return `${tile.left}│${tile.right}`;
}

function formatDominoChain(match) {
  if (!match.chain.length) return "A mesa está vazia. A peça de abertura vai iniciar o tabuleiro.";
  return `As peças se conectam em um caminho que serpenteia pela mesa.\nPontas abertas: **${match.chain[0].left}** e **${match.chain.at(-1).right}**`;
}

function attachDominoBoard(match, payload) {
  payload.embeds[0].setImage("attachment://domino-board.png");
  payload.files = [new AttachmentBuilder(renderBoard(match), { name: "domino-board.png" })];
  payload.attachments = [];
  return payload;
}

function buildDominoEmbed(match, resultText = null, extra = null) {
  const current = activePlayerId(match);
  const embed = new EmbedBuilder()
    .setColor("#F4B400")
    .setTitle("🁣 Dominó · Dupla")
    .setDescription(formatDominoChain(match))
    .addFields(
      { name: "Jogador 1", value: `<@${match.playerIds[0]}> · ${match.hands[match.playerIds[0]]?.length ?? 7} peças`, inline: true },
      { name: "Jogador 2", value: `<@${match.playerIds[1]}> · ${match.hands[match.playerIds[1]]?.length ?? 7} peças`, inline: true },
      { name: "Monte", value: `${match.boneyard.length} peças`, inline: true }
    );
  if (resultText) embed.addFields({ name: "🏁 Partida encerrada", value: resultText, inline: false });
  else {
    embed.addFields({ name: "➡️ Vez", value: `<@${current}>`, inline: true });
    if (extra) embed.addFields({ name: "Jogada", value: extra, inline: false });
    embed.setFooter({ text: "A mão fica privada. Se não houver jogada, compre até conseguir jogar ou o monte acabar." });
  }
  embed.setImage("attachment://domino-board.png");
  return embed;
}

function buildDominoComponents(match, finished = false) {
  if (finished) return [];
  const playerId = activePlayerId(match);
  const canPlay = hasPlayableTile(match, playerId);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`domino_open_${match.id}`).setLabel("🁣 Ver mão e jogar").setStyle(ButtonStyle.Primary).setDisabled(!canPlay),
    new ButtonBuilder().setCustomId(`domino_draw_${match.id}`).setLabel("➕ Comprar").setStyle(ButtonStyle.Secondary).setDisabled(canPlay || match.boneyard.length === 0),
    new ButtonBuilder().setCustomId(`domino_pass_${match.id}`).setLabel("⏭️ Passar").setStyle(ButtonStyle.Secondary).setDisabled(canPlay || match.boneyard.length > 0),
    new ButtonBuilder().setCustomId(`domino_resign_${match.id}`).setLabel("🏳️ Desistir").setStyle(ButtonStyle.Danger)
  );
  return [row];
}

function buildEmbed(match, resultText = null) {
  return match.type === "tictactoe"
    ? buildTicTacToeEmbed(match, resultText)
    : buildDominoEmbed(match, resultText);
}

function buildActiveComponents(match, finished = false) {
  return match.type === "tictactoe"
    ? buildTicTacToeComponents(match, finished)
    : buildDominoComponents(match, finished);
}

async function finishGame(match, resultText, winnerId = null) {
  match.status = "finished";
  try {
    const description = winnerId ? `${resultText}\n\n${gameWinRewardText()}` : resultText;
    const payload = { embeds: [buildEmbed(match, description)], components: buildActiveComponents(match, true) };
    if (match.type === "domino") attachDominoBoard(match, payload);
    await match.message.edit(payload);
    if (winnerId) awardGameWin(winnerId, match.message.guild);
  } finally {
    removeGame(match);
  }
}

function startTicTacToe(match) {
  match.board = Array(9).fill(null);
  match.turnIndex = 0;
}

function startDomino(match) {
  match.tiles = createDominoSet();
  match.hands = { [match.playerIds[0]]: [], [match.playerIds[1]]: [] };
  match.chain = [];
  match.consecutivePasses = 0;
  for (let index = 0; index < 7; index++) {
    match.hands[match.playerIds[0]].push(index);
    match.hands[match.playerIds[1]].push(index + 7);
  }
  match.boneyard = Array.from({ length: 14 }, (_, index) => index + 14);
  let starter = match.playerIds[0];
  let openingTile = null;
  let highestDouble = -1;
  for (const playerId of match.playerIds) {
    for (const index of match.hands[playerId]) {
      const tile = match.tiles[index];
      if (tile.left === tile.right && tile.left > highestDouble) {
        highestDouble = tile.left;
        starter = playerId;
        openingTile = index;
      }
    }
  }
  if (highestDouble < 0) {
    let highestScore = -1;
    for (const playerId of match.playerIds) {
      for (const index of match.hands[playerId]) {
        const tile = match.tiles[index];
        const score = tile.left + tile.right;
        if (score > highestScore) {
          highestScore = score;
          starter = playerId;
          openingTile = index;
        }
      }
    }
  }
  match.openingTile = { playerId: starter, tileIndex: openingTile };
  match.turnIndex = match.playerIds.indexOf(starter);
}

async function handleGameStart(interaction, ownerId, type) {
  const isTicTacToe = type === "tictactoe";
  const prefix = isTicTacToe ? "ttt" : "domino";
  const modal = new ModalBuilder()
    .setCustomId(`${prefix}_invite_start_${ownerId}`)
    .setTitle(`${isTicTacToe ? "❎" : "🁣"} Novo desafio: ${gameName(type)}`);
  const target = new TextInputBuilder()
    .setCustomId(`${prefix}_target`)
    .setLabel("Nome, @menção ou ID do adversário")
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("Ex: @Zezinho")
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(target));
  return interaction.showModal(modal);
}

async function handleInviteSubmit(interaction, type) {
  const prefix = type === "tictactoe" ? "ttt" : "domino";
  const ownerId = interaction.customId.slice(`${prefix}_invite_start_`.length);
  if (interaction.user.id !== ownerId) {
    await interaction.reply({ content: "Só quem abriu o convite pode enviá-lo.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!interaction.guild) {
    await interaction.reply({ content: "Esses jogos só podem ser iniciados em um servidor.", flags: MessageFlags.Ephemeral });
    return true;
  }
  const channelId = interaction.channelId;
  if (gamesByChannel.has(channelId) || channelReservations.has(channelId)) {
    await interaction.reply({ content: "Já existe uma partida ativa neste canal.", flags: MessageFlags.Ephemeral });
    return true;
  }
  channelReservations.add(channelId);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const raw = interaction.fields.getTextInputValue(`${prefix}_target`).trim();
    const query = raw.startsWith("@") && !raw.startsWith("<@") ? raw.slice(1) : raw;
    const target = await resolveUserFromInteraction(interaction, query);
    if (!target) return interaction.editReply("Não encontrei essa pessoa neste servidor. Informe uma menção ou ID válido.");
    if (target.id === interaction.user.id) return interaction.editReply("Você não pode jogar contra si mesmo.");
    if (target.bot) return interaction.editReply("Você não pode desafiar um bot.");
    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) return interaction.editReply("O adversário precisa estar neste servidor.");
    const match = {
      id: randomUUID(),
      type,
      channelId,
      playerIds: [interaction.user.id, target.id],
      turnIndex: 0,
      status: "pending",
      message: null,
      timer: null
    };
    match.message = await interaction.channel.send(buildInvitation(match));
    gamesById.set(match.id, match);
    gamesByChannel.set(channelId, match);
    scheduleTimeout(match);
    return interaction.editReply(`Convite para ${gameName(type)} enviado para <@${target.id}>.`);
  } catch (error) {
    console.error(`Erro ao criar convite de ${gameName(type)}:`, error.message || error);
    return interaction.editReply("Não consegui enviar o convite. Confira as permissões do bot neste canal e tente novamente.");
  } finally {
    channelReservations.delete(channelId);
  }
}

async function handleInviteAction(interaction, match, action) {
  if (interaction.user.id !== match.playerIds[1]) {
    await interaction.reply({ content: "Só a pessoa desafiada pode responder a este convite.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (match.status !== "pending") {
    await interaction.reply({ content: "Este convite já foi respondido.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (action === "decline") {
    match.status = "finished";
    await interaction.update({ embeds: [new EmbedBuilder().setColor("#6B7280").setTitle("Convite recusado").setDescription(`<@${match.playerIds[1]}> recusou o desafio de ${gameName(match.type)}.`)], components: [] });
    removeGame(match);
    return true;
  }
  match.status = "active";
  if (match.type === "tictactoe") startTicTacToe(match);
  else startDomino(match);
  scheduleTimeout(match);
  const payload = { embeds: [buildEmbed(match)], components: buildActiveComponents(match) };
  if (match.type === "domino") attachDominoBoard(match, payload);
  await interaction.update(payload);
  return true;
}

function isCurrentPlayer(interaction, match) {
  return match.playerIds.includes(interaction.user.id) && activePlayerId(match) === interaction.user.id;
}

async function handleTicTacToeMove(interaction, match, index) {
  if (match.status !== "active") {
    await interaction.reply({ content: "Esta partida não está mais ativa.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!isCurrentPlayer(interaction, match)) {
    await interaction.reply({ content: "Ainda não é a sua vez.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!Number.isInteger(index) || index < 0 || index > 8 || match.board[index]) {
    await interaction.reply({ content: "Essa casa não está disponível.", flags: MessageFlags.Ephemeral });
    return true;
  }
  match.board[index] = match.turnIndex === 0 ? "X" : "O";
  const winner = WINNING_LINES.some((line) => match.board[line[0]] && line.every((cell) => match.board[cell] === match.board[line[0]]))
    ? interaction.user.id
    : null;
  const isDraw = !winner && match.board.every(Boolean);
  if (winner || isDraw) {
    const result = winner
      ? `<@${winner}> venceu!\n\n${gameWinRewardText()}`
      : "Empate! O tabuleiro ficou completo.";
    match.status = "finished";
    await interaction.update({ embeds: [buildTicTacToeEmbed(match, result)], components: buildTicTacToeComponents(match, true) });
    if (winner) awardGameWin(winner, match.message.guild);
    removeGame(match);
    return true;
  }
  match.turnIndex = 1 - match.turnIndex;
  scheduleTimeout(match);
  await interaction.update({ embeds: [buildTicTacToeEmbed(match)], components: buildTicTacToeComponents(match) });
  return true;
}

async function handleResign(interaction, match) {
  if (match.status !== "active" || !match.playerIds.includes(interaction.user.id)) {
    await interaction.reply({ content: "Você não pode desistir desta partida.", flags: MessageFlags.Ephemeral });
    return true;
  }
  const winner = match.playerIds.find((playerId) => playerId !== interaction.user.id);
  await interaction.deferUpdate();
  await finishGame(match, `<@${interaction.user.id}> desistiu. <@${winner}> venceu!`, winner);
  return true;
}

function dominoSelection(match, playerId) {
  const hand = match.chain.length ? match.hands[playerId] : [match.openingTile.tileIndex];
  const options = hand.map((tileIndex) => {
    const tile = match.tiles[tileIndex];
    return { label: formatTile(tile), value: String(tileIndex), description: `${tile.left + tile.right} pontos` };
  });
  return [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
    .setCustomId(`domino_tile_${match.id}`)
    .setPlaceholder("Escolha uma peça da sua mão")
    .addOptions(options))];
}

function dominoPlacementOptions(match, tileIndex) {
  const tile = match.tiles[tileIndex];
  const leftEnd = match.chain[0]?.left;
  const rightEnd = match.chain.at(-1)?.right;
  const canLeft = !match.chain.length || tile.left === leftEnd || tile.right === leftEnd;
  const canRight = !match.chain.length || tile.left === rightEnd || tile.right === rightEnd;
  const buttons = [];
  if (canLeft) buttons.push(new ButtonBuilder().setCustomId(`domino_put_${match.id}_${tileIndex}_left`).setLabel(`⬅️ Esquerda · ponta ${match.chain.length ? leftEnd : "nova"}`).setStyle(ButtonStyle.Primary));
  if (canRight) buttons.push(new ButtonBuilder().setCustomId(`domino_put_${match.id}_${tileIndex}_right`).setLabel(`➡️ Direita · ponta ${match.chain.length ? rightEnd : "nova"}`).setStyle(ButtonStyle.Primary));
  return [new ActionRowBuilder().addComponents(...buttons)];
}

async function handleDominoOpen(interaction, match) {
  if (match.status !== "active" || !isCurrentPlayer(interaction, match)) {
    await interaction.reply({ content: "Você não está na vez desta partida.", flags: MessageFlags.Ephemeral });
    return true;
  }
  const handEmbed = new EmbedBuilder()
    .setColor("#0A684B")
    .setTitle("🁣 Sua mão")
    .setDescription("Escolha uma das suas peças no seletor abaixo.")
    .setImage("attachment://domino-hand.png");
  await interaction.reply({
    embeds: [handEmbed],
    components: dominoSelection(match, interaction.user.id),
    files: [new AttachmentBuilder(renderHand(match, interaction.user.id), { name: "domino-hand.png" })],
    flags: MessageFlags.Ephemeral
  });
  return true;
}

async function handleDominoTileChoice(interaction, match) {
  if (match.status !== "active" || !isCurrentPlayer(interaction, match)) {
    await interaction.reply({ content: "Você não está na vez desta partida.", flags: MessageFlags.Ephemeral });
    return true;
  }
  const tileIndex = Number(interaction.values[0]);
  if (!match.hands[interaction.user.id].includes(tileIndex)) {
    await interaction.reply({ content: "Essa peça não está na sua mão.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!match.chain.length && tileIndex !== match.openingTile.tileIndex) {
    await interaction.reply({ content: "A primeira peça precisa ser a peça de abertura da partida.", flags: MessageFlags.Ephemeral });
    return true;
  }
  const tile = match.tiles[tileIndex];
  const options = dominoPlacementOptions(match, tileIndex);
  if (!options[0].components.length) {
    await interaction.reply({ content: "Essa peça não encaixa em nenhuma ponta. Escolha outra.", flags: MessageFlags.Ephemeral });
    return true;
  }
  await interaction.update({ content: `Peça **${formatTile(tile)}** selecionada. Em qual ponta quer jogar?`, components: options });
  return true;
}

function placeDominoTile(match, tileIndex, side) {
  const tile = match.tiles[tileIndex];
  if (!match.chain.length) {
    match.chain.push({ left: tile.left, right: tile.right });
    return true;
  }
  if (side === "left") {
    const endpoint = match.chain[0].left;
    if (tile.right === endpoint) match.chain.unshift({ left: tile.left, right: tile.right });
    else if (tile.left === endpoint) match.chain.unshift({ left: tile.right, right: tile.left });
    else return false;
    return true;
  }
  const endpoint = match.chain.at(-1).right;
  if (tile.left === endpoint) match.chain.push({ left: tile.left, right: tile.right });
  else if (tile.right === endpoint) match.chain.push({ left: tile.right, right: tile.left });
  else return false;
  return true;
}

async function handleDominoPlace(interaction, match, tileIndex, side) {
  if (match.status !== "active" || !isCurrentPlayer(interaction, match)) {
    await interaction.reply({ content: "Você não está na vez desta partida.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!match.hands[interaction.user.id].includes(tileIndex)) {
    await interaction.reply({ content: "Essa peça não está mais na sua mão.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!match.chain.length && tileIndex !== match.openingTile.tileIndex) {
    await interaction.reply({ content: "A primeira peça precisa ser a peça de abertura da partida.", flags: MessageFlags.Ephemeral });
    return true;
  }
  const tile = match.tiles[tileIndex];
  if (!placeDominoTile(match, tileIndex, side)) {
    await interaction.reply({ content: "A peça não encaixa mais nessa ponta. Abra sua mão novamente.", flags: MessageFlags.Ephemeral });
    return true;
  }
  match.hands[interaction.user.id] = match.hands[interaction.user.id].filter((index) => index !== tileIndex);
  match.consecutivePasses = 0;
  if (match.hands[interaction.user.id].length === 0) {
    match.status = "finished";
    await interaction.deferUpdate();
    await finishGame(match, `<@${interaction.user.id}> baixou todas as peças e venceu!`, interaction.user.id);
    await interaction.editReply({ content: "✅ Peça jogada.", components: [] }).catch(() => null);
    return true;
  }
  match.turnIndex = 1 - match.turnIndex;
  scheduleTimeout(match);
  const payload = { embeds: [buildDominoEmbed(match, null, `<@${interaction.user.id}> jogou **${formatTile(tile)}**.`)], components: buildDominoComponents(match) };
  attachDominoBoard(match, payload);
  await match.message.edit(payload);
  await interaction.update({ content: "✅ Peça jogada.", components: [] });
  return true;
}

async function handleDominoDraw(interaction, match) {
  if (match.status !== "active" || !isCurrentPlayer(interaction, match)) {
    await interaction.reply({ content: "Você não está na vez desta partida.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (hasPlayableTile(match, interaction.user.id)) {
    await interaction.reply({ content: "Você já tem uma peça que pode jogar. Use o seletor da sua mão.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (!match.boneyard.length) {
    await interaction.reply({ content: "O monte acabou. Você pode passar a vez.", flags: MessageFlags.Ephemeral });
    return true;
  }
  let drawn = 0;
  do {
    match.hands[interaction.user.id].push(match.boneyard.pop());
    drawn++;
  } while (!hasPlayableTile(match, interaction.user.id) && match.boneyard.length > 0);
  scheduleTimeout(match);
  const payload = { embeds: [buildDominoEmbed(match, null, `<@${interaction.user.id}> comprou ${drawn} peça(s).`)], components: buildDominoComponents(match) };
  attachDominoBoard(match, payload);
  await interaction.update(payload);
  return true;
}

async function handleDominoPass(interaction, match) {
  if (match.status !== "active" || !isCurrentPlayer(interaction, match)) {
    await interaction.reply({ content: "Você não está na vez desta partida.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (match.boneyard.length || hasPlayableTile(match, interaction.user.id)) {
    await interaction.reply({ content: "Você ainda pode comprar ou jogar uma peça.", flags: MessageFlags.Ephemeral });
    return true;
  }
  match.consecutivePasses++;
  if (match.consecutivePasses >= 2) {
    const firstScore = pipCount(match, match.playerIds[0]);
    const secondScore = pipCount(match, match.playerIds[1]);
    let result;
    let winnerId = null;
    if (firstScore === secondScore) result = `Bloqueio! Empate com **${firstScore} pontos** restantes para cada jogador.`;
    else {
      winnerId = firstScore < secondScore ? match.playerIds[0] : match.playerIds[1];
      const loser = winnerId === match.playerIds[0] ? match.playerIds[1] : match.playerIds[0];
      result = `Bloqueio! <@${winnerId}> venceu com **${pipCount(match, winnerId)} pontos**, contra **${pipCount(match, loser)}**.`;
    }
    match.status = "finished";
    await interaction.deferUpdate();
    await finishGame(match, result, winnerId);
    return true;
  }
  const passedPlayer = interaction.user.id;
  match.turnIndex = 1 - match.turnIndex;
  scheduleTimeout(match);
  const payload = { embeds: [buildDominoEmbed(match, null, `<@${passedPlayer}> passou. O monte acabou.`)], components: buildDominoComponents(match) };
  attachDominoBoard(match, payload);
  await interaction.update(payload);
  return true;
}

async function handleInteraction(interaction) {
  if (interaction.isModalSubmit() && interaction.customId.startsWith("ttt_invite_start_")) return handleInviteSubmit(interaction, "tictactoe");
  if (interaction.isModalSubmit() && interaction.customId.startsWith("domino_invite_start_")) return handleInviteSubmit(interaction, "domino");
  if (interaction.isButton() && interaction.customId.startsWith("classic_")) {
    const [, action, matchId] = interaction.customId.match(/^classic_(accept|decline)_([a-f\d-]+)$/i) || [];
    const match = gamesById.get(matchId);
    if (!match) {
      await interaction.reply({ content: "Este convite não está mais ativo.", flags: MessageFlags.Ephemeral });
      return true;
    }
    return handleInviteAction(interaction, match, action);
  }
  if (interaction.isButton() && interaction.customId.startsWith("ttt_")) {
    const [, action, matchId, indexText] = interaction.customId.match(/^ttt_(move|resign)_([a-f\d-]+)(?:_(\d+))?$/i) || [];
    const match = gamesById.get(matchId);
    if (!match || match.type !== "tictactoe") {
      await interaction.reply({ content: "Esta partida não está mais ativa.", flags: MessageFlags.Ephemeral });
      return true;
    }
    if (action === "resign") return handleResign(interaction, match);
    return handleTicTacToeMove(interaction, match, Number(indexText));
  }
  if (interaction.isButton() && interaction.customId.startsWith("domino_")) {
    const put = interaction.customId.match(/^domino_put_([a-f\d-]+)_(\d+)_(left|right)$/i);
    const action = interaction.customId.match(/^domino_(open|draw|pass|resign)_([a-f\d-]+)$/i);
    const matchId = put?.[1] ?? action?.[2];
    const match = gamesById.get(matchId);
    if (!match || match.type !== "domino") {
      await interaction.reply({ content: "Esta partida não está mais ativa.", flags: MessageFlags.Ephemeral });
      return true;
    }
    if (put) return handleDominoPlace(interaction, match, Number(put[2]), put[3]);
    if (action?.[1] === "open") return handleDominoOpen(interaction, match);
    if (action?.[1] === "draw") return handleDominoDraw(interaction, match);
    if (action?.[1] === "pass") return handleDominoPass(interaction, match);
    if (action?.[1] === "resign") return handleResign(interaction, match);
    return false;
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith("domino_tile_")) {
    const match = gamesById.get(interaction.customId.slice("domino_tile_".length));
    if (!match || match.type !== "domino") {
      await interaction.reply({ content: "Esta partida não está mais ativa.", flags: MessageFlags.Ephemeral });
      return true;
    }
    return handleDominoTileChoice(interaction, match);
  }
  return false;
}

module.exports = { handleGameStart, handleInteraction };
