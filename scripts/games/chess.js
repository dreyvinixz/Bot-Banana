const { randomUUID } = require("crypto");
const { Chess } = require("chess.js");
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  StringSelectMenuBuilder,
  MessageFlags
} = require("discord.js");
const { resolveUserFromInteraction } = require("../core/userResolver");
const { gameWinRewardText, awardGameWin } = require("./gameRewards");

const activeMatches = new Map(); // channelId -> match
const matchesById = new Map();
const channelReservations = new Set();
const inactivityTimeoutMs = 10 * 60 * 1000;

const PIECES = {
  w: { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" },
  b: { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" }
};
const PIECE_NAMES = { k: "Rei", q: "Dama", r: "Torre", b: "Bispo", n: "Cavalo", p: "Peão" };

function buildBoardText(game) {
  const rows = game.board().map((rank, rowIndex) => {
    const rankNumber = 8 - rowIndex;
    const cells = rank.map((piece) => piece ? PIECES[piece.color][piece.type] : "·").join(" ");
    return `${rankNumber} ${cells}`;
  });
  return `\`\`\`\n${rows.join("\n")}\n  a b c d e f g h\n\`\`\``;
}

function buildBoardEmbed(match, resultText = null, selectionText = null) {
  const game = match.game;
  const side = game.turn();
  const sideName = side === "w" ? "Brancas" : "Pretas";
  const playerId = side === "w" ? match.whiteId : match.blackId;
  const lastMove = game.history({ verbose: true }).at(-1);
  const embed = new EmbedBuilder()
    .setColor(game.isCheckmate() ? "#F4B400" : "#5865F2")
    .setTitle("♟️ Xadrez")
    .setDescription(buildBoardText(game))
    .addFields(
      { name: "♔ Brancas", value: `<@${match.whiteId}>`, inline: true },
      { name: "♚ Pretas", value: `<@${match.blackId}>`, inline: true }
    );

  if (resultText) {
    embed.addFields({ name: "🏁 Partida encerrada", value: resultText, inline: false });
  } else {
    embed.addFields({ name: "➡️ Vez", value: `<@${playerId}> · ${sideName}${game.isCheck() ? " · **Xeque!**" : ""}`, inline: true });
    if (lastMove) embed.addFields({ name: "Última jogada", value: lastMove.san, inline: true });
    if (selectionText) embed.addFields({ name: "Jogada", value: selectionText, inline: false });
    embed.setFooter({ text: "Use os seletores para escolher uma peça e o destino do lance." });
  }
  return embed;
}

function buildBoardButtons(match) {
  return [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`chess_choose_${match.id}`).setLabel("♟️ Escolher peça").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`chess_resign_${match.id}`).setLabel("🏳️ Desistir").setStyle(ButtonStyle.Secondary)
  )];
}

function buildPieceSelectionComponents(match) {
  const side = match.game.turn();
  const pieces = [...new Set(match.game.moves({ verbose: true }).map((move) => move.from))]
    .map((square) => {
      const piece = match.game.get(square);
      return {
        label: `${PIECES[side][piece.type]} ${square} · ${PIECE_NAMES[piece.type]}`,
        value: square,
        description: `Escolher a peça em ${square}`
      };
    });
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`chess_piece_${match.id}`)
    .setPlaceholder("Escolha qual peça mover")
    .addOptions(pieces);
  return [
    new ActionRowBuilder().addComponents(menu),
    new ActionRowBuilder().addComponents(new ButtonBuilder()
      .setCustomId(`chess_back_${match.id}`)
      .setLabel("↩️ Voltar ao tabuleiro")
      .setStyle(ButtonStyle.Secondary))
  ];
}

function buildDestinationComponents(match, from) {
  const side = match.game.turn();
  const piece = match.game.get(from);
  const destinations = [...new Map(
    match.game.moves({ square: from, verbose: true }).map((move) => [move.to, move])
  ).values()];
  const menus = [];
  for (let offset = 0; offset < destinations.length; offset += 25) {
    const page = destinations.slice(offset, offset + 25);
    const menu = new StringSelectMenuBuilder()
      .setCustomId(`chess_to_${match.id}_${from}_${menus.length}`)
      .setPlaceholder(destinations.length > 25 ? `Escolha o destino · ${menus.length + 1}/${Math.ceil(destinations.length / 25)}` : "Escolha a casa de destino")
      .addOptions(page.map((move) => ({
        label: `${PIECES[side][piece.type]} ${move.to}${move.captured ? " · captura" : ""}${move.promotion ? " · promoção a Dama" : ""}`,
        value: move.to,
        description: `${PIECE_NAMES[piece.type]} em ${from} → ${move.to}${move.captured ? " (captura)" : ""}`
      })));
    menus.push(new ActionRowBuilder().addComponents(menu));
  }
  menus.push(new ActionRowBuilder().addComponents(new ButtonBuilder()
    .setCustomId(`chess_back_${match.id}`)
    .setLabel("↩️ Voltar ao tabuleiro")
    .setStyle(ButtonStyle.Secondary)));
  return menus;
}

function clearTimer(match) {
  if (match.timer) clearTimeout(match.timer);
  match.timer = null;
}

function removeMatch(match) {
  clearTimer(match);
  matchesById.delete(match.id);
  if (activeMatches.get(match.channelId) === match) activeMatches.delete(match.channelId);
}

function finishMatch(match, resultText, winnerId = null) {
  const description = winnerId ? `${resultText}\n\n${gameWinRewardText()}` : resultText;
  return match.message.edit({ embeds: [buildBoardEmbed(match, description)], components: [] }).then(() => {
    if (winnerId) awardGameWin(winnerId, match.message.guild);
    match.status = "finished";
    removeMatch(match);
  });
}

function scheduleInactivityTimeout(match) {
  clearTimer(match);
  match.timer = setTimeout(() => {
    if (match.status !== "active") return;
    finishMatch(match, "A partida foi encerrada por inatividade. Nenhuma aposta foi feita.").catch(() => null);
  }, inactivityTimeoutMs);
  match.timer.unref?.();
}

function getGameResult(match) {
  if (match.game.isCheckmate()) {
    const winnerId = match.game.turn() === "w" ? match.blackId : match.whiteId;
    return `<@${winnerId}> venceu por xeque-mate!`;
  }
  if (match.game.isStalemate()) return "Empate por afogamento.";
  if (match.game.isThreefoldRepetition()) return "Empate por repetição tripla.";
  if (match.game.isInsufficientMaterial()) return "Empate por material insuficiente.";
  if (match.game.isDraw()) return "Empate pelas regras do xadrez.";
  return null;
}

function parseMove(game, input) {
  const coords = input.trim().match(/^([a-h][1-8])\s*[- ]?\s*([a-h][1-8])([qrbn])?$/i);
  if (!coords) return game.move(input.trim()); // Permite SAN, como Nf3 ou O-O.

  const [, fromRaw, toRaw, promotionRaw] = coords;
  const from = fromRaw.toLowerCase();
  const to = toRaw.toLowerCase();
  const legalMoves = game.moves({ square: from, verbose: true }).filter((move) => move.to === to);
  if (legalMoves.length === 0) return null;
  const promotion = promotionRaw?.toLowerCase();
  const selected = promotion
    ? legalMoves.find((move) => move.promotion === promotion)
    : legalMoves.find((move) => move.promotion === "q") || legalMoves.find((move) => !move.promotion);
  if (!selected) return null;
  return game.move({ from, to, promotion: selected.promotion });
}

async function handleChessStart(interaction, ownerId) {
  const modal = new ModalBuilder()
    .setCustomId(`chess_invite_start_${ownerId}`)
    .setTitle("♟️ Novo desafio de xadrez");
  const targetInput = new TextInputBuilder()
    .setCustomId("chess_target")
    .setLabel("Nome, @menção ou ID do adversário")
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("Ex: @Zezinho ou ID Discord")
    .setRequired(true);
  modal.addComponents(new ActionRowBuilder().addComponents(targetInput));
  return interaction.showModal(modal);
}

async function handleInviteSubmit(interaction) {
  const ownerId = interaction.customId.slice("chess_invite_start_".length);
  if (interaction.user.id !== ownerId) {
    return interaction.reply({ content: "Só quem abriu o convite pode enviá-lo.", flags: MessageFlags.Ephemeral });
  }

  const channelId = interaction.channelId;
  if (activeMatches.has(channelId) || channelReservations.has(channelId)) {
    return interaction.reply({ content: "Já existe uma partida de xadrez ativa neste canal.", flags: MessageFlags.Ephemeral });
  }
  channelReservations.add(channelId);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const rawQuery = interaction.fields.getTextInputValue("chess_target").trim();
    const query = rawQuery.startsWith("@") && !rawQuery.startsWith("<@") ? rawQuery.slice(1) : rawQuery;
    const target = await resolveUserFromInteraction(interaction, query);
    if (!target) return interaction.editReply("Não encontrei essa pessoa neste servidor. Informe uma menção ou ID válido.");
    if (target.id === interaction.user.id) return interaction.editReply("Você não pode jogar contra si mesmo.");
    if (target.bot) return interaction.editReply("Você não pode desafiar um bot.");
    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    if (!member) return interaction.editReply("O adversário precisa estar neste servidor.");

    const match = {
      id: randomUUID(),
      channelId,
      challengerId: interaction.user.id,
      targetId: target.id,
      whiteId: interaction.user.id,
      blackId: target.id,
      status: "pending",
      game: null,
      message: null,
      timer: null
    };
    const embed = new EmbedBuilder()
      .setColor("#5865F2")
      .setTitle("♟️ Convite para uma partida de xadrez")
      .setDescription(`<@${match.challengerId}> desafiou <@${match.targetId}>.\n\nBrancas: <@${match.whiteId}>\nPretas: <@${match.blackId}>\n\nA partida termina por xeque-mate, empate, desistência ou inatividade.`);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`chess_accept_${match.id}`).setLabel("Aceitar partida").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`chess_decline_${match.id}`).setLabel("Recusar").setStyle(ButtonStyle.Secondary)
    );
    match.message = await interaction.channel.send({
      embeds: [embed],
      components: [row],
      allowedMentions: { users: [match.challengerId, match.targetId] }
    });
    activeMatches.set(channelId, match);
    matchesById.set(match.id, match);
    match.timer = setTimeout(() => {
      if (match.status !== "pending") return;
      removeMatch(match);
      match.message.edit({ embeds: [embed.setDescription("O convite expirou. Nenhuma partida foi iniciada.")], components: [] }).catch(() => null);
    }, 120000);
    match.timer.unref?.();
    return interaction.editReply(`Convite de xadrez enviado para <@${target.id}>.`);
  } catch (error) {
    console.error("Erro ao criar convite de xadrez:", error.message || error);
    return interaction.editReply("Não consegui enviar o convite. Confira as permissões do bot neste canal e tente novamente.");
  } finally {
    channelReservations.delete(channelId);
  }
}

async function handleMatchButton(interaction) {
  const [, action, matchId] = interaction.customId.match(/^chess_(accept|decline|choose|back|resign)_([\w-]+)$/) || [];
  if (!action) return false;
  const match = matchesById.get(matchId);
  if (!match) {
    await interaction.reply({ content: "Esta partida não está mais ativa.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "accept" || action === "decline") {
    if (interaction.user.id !== match.targetId) {
      await interaction.reply({ content: "Só a pessoa desafiada pode responder ao convite.", flags: MessageFlags.Ephemeral });
      return true;
    }
    if (match.status !== "pending") {
      await interaction.reply({ content: "Este convite já foi respondido.", flags: MessageFlags.Ephemeral });
      return true;
    }
    if (action === "decline") {
      await interaction.deferUpdate();
      match.status = "declined";
      removeMatch(match);
      await match.message.edit({ embeds: [new EmbedBuilder().setColor("#6B7280").setTitle("Convite recusado").setDescription(`<@${match.targetId}> recusou a partida de xadrez.`)], components: [] }).catch(() => null);
      return true;
    }

    match.status = "active";
    match.game = new Chess();
    scheduleInactivityTimeout(match);
    try {
      await interaction.update({ embeds: [buildBoardEmbed(match)], components: buildBoardButtons(match) });
    } catch (error) {
      removeMatch(match);
      console.error("Erro ao abrir tabuleiro de xadrez:", error.message || error);
      throw error;
    }
    return true;
  }

  if (match.status !== "active") {
    await interaction.reply({ content: "Esta partida não está ativa.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (![match.whiteId, match.blackId].includes(interaction.user.id)) {
    await interaction.reply({ content: "Esta partida é privada para os dois jogadores.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "back") {
    await interaction.update({ embeds: [buildBoardEmbed(match)], components: buildBoardButtons(match) });
    return true;
  }

  if (action === "resign") {
    await interaction.deferUpdate();
    const winnerId = interaction.user.id === match.whiteId ? match.blackId : match.whiteId;
    await finishMatch(match, `<@${interaction.user.id}> desistiu. <@${winnerId}> venceu!`, winnerId).catch((error) => {
      console.error("Erro ao encerrar partida de xadrez:", error.message || error);
    });
    return true;
  }

  const expectedPlayer = match.game.turn() === "w" ? match.whiteId : match.blackId;
  if (interaction.user.id !== expectedPlayer) {
    await interaction.reply({ content: "Ainda não é a sua vez.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "choose") {
    await interaction.update({
      embeds: [buildBoardEmbed(match, null, "Escolha uma peça no seletor. Depois, escolha uma das casas legais para movê-la.")],
      components: buildPieceSelectionComponents(match)
    });
    return true;
  }

  return false;
}

async function handlePieceSelection(interaction) {
  const matchId = interaction.customId.slice("chess_piece_".length);
  const match = matchesById.get(matchId);
  if (!match || match.status !== "active") {
    return interaction.reply({ content: "Esta partida não está mais ativa.", flags: MessageFlags.Ephemeral });
  }
  const expectedPlayer = match.game.turn() === "w" ? match.whiteId : match.blackId;
  if (interaction.user.id !== expectedPlayer) {
    return interaction.reply({ content: "Ainda não é a sua vez.", flags: MessageFlags.Ephemeral });
  }

  const from = interaction.values[0];
  const piece = match.game.get(from);
  if (!piece || piece.color !== match.game.turn() || match.game.moves({ square: from }).length === 0) {
    return interaction.reply({ content: "Essa peça não tem jogadas legais. Escolha outra peça.", flags: MessageFlags.Ephemeral });
  }
  const pieceName = PIECE_NAMES[piece.type];
  return interaction.update({
    embeds: [buildBoardEmbed(match, null, `${PIECES[piece.color][piece.type]} ${pieceName} em **${from}** · agora escolha o destino.`)],
    components: buildDestinationComponents(match, from)
  });
}

async function handleDestinationSelection(interaction) {
  const parsedId = interaction.customId.match(/^chess_to_([\w-]+)_([a-h][1-8])_\d+$/);
  if (!parsedId) return false;
  const [, matchId, from] = parsedId;
  const match = matchesById.get(matchId);
  if (!match || match.status !== "active") {
    return interaction.reply({ content: "Esta partida não está mais ativa.", flags: MessageFlags.Ephemeral });
  }
  const expectedPlayer = match.game.turn() === "w" ? match.whiteId : match.blackId;
  if (interaction.user.id !== expectedPlayer) {
    return interaction.reply({ content: "Ainda não é a sua vez.", flags: MessageFlags.Ephemeral });
  }

  let move;
  try {
    move = parseMove(match.game, `${from}${interaction.values[0]}`);
  } catch (error) {
    move = null;
  }
  if (!move) return interaction.reply({ content: "Esse destino não é válido para a peça escolhida.", flags: MessageFlags.Ephemeral });

  const result = getGameResult(match);
  const winnerId = match.game.isCheckmate()
    ? (match.game.turn() === "w" ? match.blackId : match.whiteId)
    : null;
  try {
    if (result) {
      const resultText = winnerId ? `${result}\n\n${gameWinRewardText()}` : result;
      await interaction.update({ embeds: [buildBoardEmbed(match, resultText)], components: [] });
      if (winnerId) awardGameWin(winnerId, match.message.guild);
      match.status = "finished";
      removeMatch(match);
    } else {
      scheduleInactivityTimeout(match);
      await interaction.update({ embeds: [buildBoardEmbed(match)], components: buildBoardButtons(match) });
    }
  } catch (error) {
    match.game.undo();
    scheduleInactivityTimeout(match);
    console.error("Erro ao atualizar o tabuleiro de xadrez:", error.message || error);
    throw error;
  }
  return true;
}

async function handleChessInteraction(interaction) {
  if (interaction.isModalSubmit() && interaction.customId.startsWith("chess_invite_start_")) return handleInviteSubmit(interaction);
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith("chess_piece_")) return handlePieceSelection(interaction);
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith("chess_to_")) return handleDestinationSelection(interaction);
  if (interaction.isButton() && interaction.customId.startsWith("chess_")) return handleMatchButton(interaction);
  return false;
}

module.exports = { handleChessStart, handleChessInteraction, buildBoardText, buildBoardEmbed, parseMove };
