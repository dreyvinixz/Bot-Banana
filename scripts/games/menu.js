const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags } = require("discord.js");

function buildGamesHome(userId) {
  const embed = new EmbedBuilder()
    .setColor("#F4B400")
    .setTitle("🎮 Central de Jogos")
    .setDescription("Escolha uma categoria para encontrar seu próximo jogo.")
    .addFields(
      { name: "⚔️ Duels", value: "Desafie alguém ou confira os jogos de duelo que estão chegando.", inline: true },
      { name: "👥 Multiplayer", value: "Jogue com outras pessoas em partidas e aventuras compartilhadas.", inline: true }
    )
    .setImage("https://media.giphy.com/media/l41YkxvU8c7J7Bba0/giphy.gif")
    .setFooter({ text: "Selecione uma categoria abaixo." });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`games_category_duels_${userId}`).setLabel("⚔️ Duels").setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId(`games_category_multiplayer_${userId}`).setLabel("👥 Multiplayer").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`menu_btn_home_${userId}`).setLabel("🏠 Início").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row] };
}

function buildGamesCategory(userId, category) {
  const isDuels = category === "duels";
  const embed = new EmbedBuilder()
    .setColor(isDuels ? "#EF4444" : "#5865F2")
    .setTitle(isDuels ? "⚔️ Duels" : "👥 Multiplayer")
    .setDescription(isDuels
      ? "Desafie outro jogador ou confira os duelos que estão chegando."
      : "Jogos para participar com outras pessoas no servidor.")
    .setFooter({ text: "Use Voltar para escolher outra categoria." });

  const row = new ActionRowBuilder();
  const backRow = new ActionRowBuilder().addComponents(new ButtonBuilder()
    .setCustomId(`games_category_home_${userId}`)
    .setLabel("↩️ Voltar")
    .setStyle(ButtonStyle.Secondary));

  if (isDuels) {
    embed.addFields(
      { name: "⚔️ Duelo Clandestino", value: "Desafie uma pessoa para um duelo tático valendo Nanacoins." },
      { name: "♟️ Xadrez", value: "Desafie alguém para uma partida com regras oficiais e jogadas validadas." },
      { name: "❎ Jogo da Velha", value: "Dispute uma partida rápida em um tabuleiro interativo." },
      { name: "🁣 Dominó", value: "Monte a sequência, compre peças quando necessário e tente esvaziar sua mão." }
    );
    row.addComponents(
      new ButtonBuilder().setCustomId(`games_menu_duelo_${userId}`).setLabel("⚔️ Duelo Clandestino").setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`games_menu_chess_${userId}`).setLabel("♟️ Xadrez").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`games_menu_tictactoe_${userId}`).setLabel("❎ Jogo da Velha").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`games_menu_domino_${userId}`).setLabel("🁣 Dominó").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`games_coming_pool_${userId}`).setLabel("🎱 Sinuca · Em breve").setStyle(ButtonStyle.Secondary).setDisabled(true)
    );
  } else {
    embed.addFields(
      { name: "🎮 Forca", value: "Uma partida coletiva para descobrir a palavra antes que acabem as vidas." },
      { name: "🎭 Improviso", value: "A IA cria o cenário e VOCÊS escrevem as ações. As melhores respostas ganham pontos!" },
      { name: "🧠 Show do Milhão (Trivia)", value: "Escolham um tema e respondam às perguntas para disputar a pontuação." },
      { name: "🃏 Blackjack", value: "Enfrentem a banca tentando chegar a 21." },
      { name: "🌈 UNO", value: "Combine cores e números para esvaziar sua mão." },
      { name: "📝 Stop / Adedonha", value: "Escreva palavras por categoria com a letra sorteada." }
    );
    row.addComponents(
      new ButtonBuilder().setCustomId(`games_menu_forca_${userId}`).setLabel("🎮 Forca").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`games_menu_improviso_${userId}`).setLabel("🎭 Improviso").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`games_menu_trivia_${userId}`).setLabel("🧠 Show do Milhão").setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`games_menu_blackjack_${userId}`).setLabel("🃏 Blackjack").setStyle(ButtonStyle.Primary)
    );
  }

  if (isDuels) return { embeds: [embed], components: [row, backRow] };
  const extraRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`games_menu_colors_${userId}`).setLabel("🌈 UNO").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`games_menu_stop_${userId}`).setLabel("📝 Stop / Adedonha").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`games_category_home_${userId}`).setLabel("↩️ Voltar").setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row, extraRow] };
}

async function handleGamesCommand(message) {
  const payload = buildGamesHome(message.author.id);
  if (message.update) return message.update(payload);
  return message.reply(payload);
}

function getOwnerId(customId, prefix) {
  return customId.slice(prefix.length);
}

async function handleGamesInteraction(interaction) {
  if ((interaction.isButton() || interaction.isModalSubmit() || interaction.isStringSelectMenu()) && interaction.customId.startsWith("party_")) {
    return require("./partyGames").handle(interaction);
  }
  if (interaction.isButton()) {
    const partyMenu = interaction.customId.match(/^games_menu_(blackjack|colors|stop)_(\d+)$/);
    if (partyMenu) {
      if (interaction.user.id !== partyMenu[2]) return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu.", flags: MessageFlags.Ephemeral });
      return require("./partyGames").create(interaction, partyMenu[1]);
    }
    const categoryMatch = interaction.customId.match(/^games_category_(duels|multiplayer|home)_(\d+)$/);
    if (categoryMatch) {
      const [, category, ownerId] = categoryMatch;
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu. Abra o seu com `!games`.", flags: MessageFlags.Ephemeral });
      }
      const payload = category === "home" ? buildGamesHome(ownerId) : buildGamesCategory(ownerId, category);
      return interaction.update(payload);
    }

    if (interaction.customId.startsWith("games_menu_forca_")) {
      const prefix = "games_menu_forca_";
      const ownerId = getOwnerId(interaction.customId, prefix);
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu. Abra o seu com `!games`.", flags: MessageFlags.Ephemeral });
      }
      const { promptForcaRounds } = require("./forca");
      return promptForcaRounds(interaction, ownerId);
    }

    if (interaction.customId.startsWith("games_menu_lootbox_")) {
      const ownerId = getOwnerId(interaction.customId, "games_menu_lootbox_");
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu.", flags: MessageFlags.Ephemeral });
      }
      const { handleBoostCommand } = require("../economy/boosts");
      return handleBoostCommand({ author: interaction.user, user: interaction.user, update: (payload) => interaction.update(payload) });
    }

    if (interaction.customId.startsWith("games_menu_aventura_")) {
      const ownerId = getOwnerId(interaction.customId, "games_menu_aventura_");
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu. Abra o seu com `!games`.", flags: MessageFlags.Ephemeral });
      }
      const { handleAventuraCommandMenu } = require("./rpg");
      return handleAventuraCommandMenu(interaction, ownerId);
    }

    if (interaction.customId.startsWith("games_menu_improviso_")) {
      const ownerId = getOwnerId(interaction.customId, "games_menu_improviso_");
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu. Abra o seu com `!games`.", flags: MessageFlags.Ephemeral });
      }
      const { handleAventuraCommandMenu } = require("./rpg");
      return handleAventuraCommandMenu(interaction, ownerId, "improviso");
    }

    if (interaction.customId.startsWith("games_menu_trivia_")) {
      const ownerId = getOwnerId(interaction.customId, "games_menu_trivia_");
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu. Abra o seu com `!games`.", flags: MessageFlags.Ephemeral });
      }
      const { handleAventuraCommandMenu } = require("./rpg");
      return handleAventuraCommandMenu(interaction, ownerId, "trivia");
    }

    if (interaction.customId.startsWith("games_menu_duelo_")) {
      const ownerId = getOwnerId(interaction.customId, "games_menu_duelo_");
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu. Abra o seu com `!games`.", flags: MessageFlags.Ephemeral });
      }

      const modal = new ModalBuilder()
        .setCustomId("modal_duelo_start")
        .setTitle("⚔️ Novo Duelo Clandestino");
      const targetInput = new TextInputBuilder()
        .setCustomId("duelo_target")
        .setLabel("Nome, @Menção ou ID do oponente")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("Ex: Zezinho")
        .setRequired(true);
      const amountInput = new TextInputBuilder()
        .setCustomId("duelo_amount")
        .setLabel("Valor da Aposta (Nanacoins)")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("Ex: 100")
        .setRequired(true);
      modal.addComponents(
        new ActionRowBuilder().addComponents(targetInput),
        new ActionRowBuilder().addComponents(amountInput)
      );
      return interaction.showModal(modal);
    }

    if (interaction.customId.startsWith("games_menu_chess_")) {
      const ownerId = getOwnerId(interaction.customId, "games_menu_chess_");
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu. Abra o seu com `!games`.", flags: MessageFlags.Ephemeral });
      }
      const { handleChessStart } = require("./chess");
      return handleChessStart(interaction, ownerId);
    }

    if (interaction.customId.startsWith("games_menu_tictactoe_") || interaction.customId.startsWith("games_menu_domino_")) {
      const isTicTacToe = interaction.customId.startsWith("games_menu_tictactoe_");
      const prefix = isTicTacToe ? "games_menu_tictactoe_" : "games_menu_domino_";
      const ownerId = getOwnerId(interaction.customId, prefix);
      if (interaction.user.id !== ownerId) {
        return interaction.reply({ content: "❌ Apenas quem abriu `!games` pode usar este menu. Abra o seu com `!games`.", flags: MessageFlags.Ephemeral });
      }
      return require("./classicGames").handleGameStart(interaction, ownerId, isTicTacToe ? "tictactoe" : "domino");
    }

    if (interaction.customId.startsWith("chess_")) {
      return require("./chess").handleChessInteraction(interaction);
    }

    if (interaction.customId.startsWith("ttt_") || interaction.customId.startsWith("domino_") || interaction.customId.startsWith("classic_")) {
      return require("./classicGames").handleInteraction(interaction);
    }
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith("chess_")) {
    return require("./chess").handleChessInteraction(interaction);
  }
  if (interaction.isStringSelectMenu() && interaction.customId.startsWith("chess_")) {
    return require("./chess").handleChessInteraction(interaction);
  }

  if ((interaction.isModalSubmit() && (interaction.customId.startsWith("ttt_") || interaction.customId.startsWith("domino_")))
    || (interaction.isStringSelectMenu() && interaction.customId.startsWith("domino_"))) {
    return require("./classicGames").handleInteraction(interaction);
  }

  if (interaction.isModalSubmit() && interaction.customId === "modal_duelo_start") {
    const { handleDueloModalSubmit } = require("./duel");
    return handleDueloModalSubmit(interaction);
  }

  return false;
}

module.exports = { handleGamesCommand, handleGamesInteraction, buildGamesHome, buildGamesCategory };
