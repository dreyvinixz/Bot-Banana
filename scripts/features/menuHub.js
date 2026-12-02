const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, MessageFlags } = require("discord.js");
const { formatCoins, getCoins, getTopPlayers } = require("../economy/economy");
const { getUserXpStats, createProgressBar } = require("./xp");

function buildMenuEmbed(user) {
  return new EmbedBuilder()
    .setColor("#FFD700")
    .setTitle("🍌 Menu Banana")
    .setDescription(`Olá, **${user.username}**! Escolha uma opção abaixo.`)
    .addFields(
      { name: "🎮 Jogar", value: "Games e desafios", inline: true },
      { name: "🏪 Loja", value: "Itens e melhorias", inline: true },
      { name: "🎒 Inventário", value: "Itens e armas", inline: true },
      { name: "📈 Bolsa", value: "Comprar e vender", inline: true },
      { name: "💳 Saldo", value: "Suas Nanacoins", inline: true },
      { name: "⚡ Nível", value: "XP e progresso", inline: true }
    )
    .setFooter({ text: "Use os botões ou escolha uma seção no menu." });
}

function buildMenuComponents(ownerId) {
  const rowButtons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`menu_btn_home_${ownerId}`).setLabel("🏠 Início").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`menu_btn_games_${ownerId}`).setLabel("🎮 Jogos").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`menu_btn_loja_${ownerId}`).setLabel("🏪 Loja").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`menu_btn_inv_${ownerId}`).setLabel("🎒 Inventário").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`menu_btn_saldo_${ownerId}`).setLabel("💳 Saldo").setStyle(ButtonStyle.Secondary)
  );

  const rowSelect = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`menu_select_${ownerId}`)
      .setPlaceholder("Abrir uma seção...")
      .addOptions([
        { label: "Início", value: "home", description: "Voltar ao menu", emoji: "🏠" },
        { label: "Jogos", value: "games", description: "Abrir os jogos", emoji: "🎮" },
        { label: "Loja", value: "loja", description: "Itens e melhorias", emoji: "🏪" },
        { label: "Inventário e Forja", value: "inv", description: "Ver itens e armas", emoji: "🎒" },
        { label: "Bolsa", value: "bolsa", description: "Comprar e vender itens", emoji: "📈" },
        { label: "Saldo", value: "saldo", description: "Ver suas Nanacoins", emoji: "💳" },
        { label: "Nível e XP", value: "xp", description: "Ver seu progresso", emoji: "⚡" },
        { label: "Reels", value: "reels", description: "Abrir o painel de reels", emoji: "🎬" },
        { label: "Comandos", value: "help", description: "Ver todos os comandos", emoji: "📜" }
      ])
  );

  return [rowButtons, rowSelect];
}

async function handleMenuCommand(message) {
  const ownerId = message.author?.id || message.user?.id;
  const embed = buildMenuEmbed(message.author || message.user);
  const components = buildMenuComponents(ownerId);

  const payload = { content: "", embeds: [embed], components };

  if (message.update) return message.update(payload);
  return message.reply(payload);
}

async function handleMenuInteraction(interaction) {
  const isButton = interaction.isButton() && interaction.customId.startsWith("menu_btn_");
  const isSelect = interaction.isStringSelectMenu() && interaction.customId.startsWith("menu_select_");

  if (!isButton && !isSelect) return false;

  const parts = interaction.customId.split("_");
  const ownerId = parts.at(-1);

  if (interaction.user.id !== ownerId) {
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: "❌ Este menu foi aberto por outro jogador! Digite `!menu` no chat para abrir o seu.",
        flags: MessageFlags.Ephemeral
      }).catch(() => null);
    }
    return true;
  }

  let action = "";
  if (isButton) {
    action = parts[2];
  } else if (isSelect) {
    action = interaction.values[0];
  }

  // Acelerar resposta imediata ao Discord (evita erro "interação não respondeu a tempo")
  if (typeof interaction.deferUpdate === "function" && !interaction.deferred && !interaction.replied) {
    await interaction.deferUpdate().catch(() => null);
  }

  const sendOrUpdate = async (payload) => {
    const formatted = typeof payload === "string" ? { content: payload } : payload;
    if (typeof interaction.editReply === "function" && (interaction.deferred || interaction.replied)) {
      return interaction.editReply(formatted).catch(() => null);
    }
    if (typeof interaction.update === "function") {
      return interaction.update(formatted).catch(() => {
        if (typeof interaction.editReply === "function") return interaction.editReply(formatted).catch(() => null);
        if (typeof interaction.reply === "function") return interaction.reply(formatted).catch(() => null);
        return null;
      });
    }
    if (typeof interaction.editReply === "function") {
      return interaction.editReply(formatted).catch(() => null);
    }
    if (typeof interaction.reply === "function") {
      return interaction.reply(formatted).catch(() => null);
    }
    return null;
  };

  const mockMessage = {
    author: interaction.user,
    user: interaction.user,
    client: interaction.client,
    guild: interaction.guild,
    channel: interaction.channel,
    channelId: interaction.channelId,
    reply: sendOrUpdate,
    update: sendOrUpdate
  };

  try {
    if (action === "home") {
      await handleMenuCommand(mockMessage);
      return true;
    }

    if (action === "games") {
      const { handleGamesCommand } = require("../games/menu");
      await handleGamesCommand(mockMessage);
      return true;
    }

    if (action === "loja") {
      const { handleBoostCommand } = require("../economy/boosts");
      await handleBoostCommand(mockMessage);
      return true;
    }

    if (action === "inv") {
      const { handleInventoryCommand } = require("../economy/weapons");
      await handleInventoryCommand(mockMessage);
      return true;
    }

    if (action === "bolsa") {
      const { handleMarketCommand } = require("../economy/market");
      await handleMarketCommand(mockMessage);
      return true;
    }

    if (action === "reels") {
      const { handleReelsCommand } = require("../features/reels");
      await handleReelsCommand(mockMessage);
      return true;
    }

    if (action === "saldo") {
      const coins = getCoins(interaction.user.id);
      const topPlayers = getTopPlayers(100);
      const myRank = topPlayers.findIndex(p => p.id === interaction.user.id) + 1;
      const rankStr = myRank > 0 ? `#${myRank}` : 'Não rankeado';

      const embed = new EmbedBuilder()
        .setColor('#000000')
        .setTitle('💳 BANCO NANACOIN')
        .setDescription(`Extrato bancário de **${interaction.user.username}**`)
        .addFields(
          { name: '💵 Saldo Disponível', value: `\`🪙 ${formatCoins(coins)} Nanacoins\``, inline: true },
          { name: '🏆 Posição no Rank', value: `\`${rankStr}\``, inline: true }
        )
        .setFooter({ text: 'Dica: Use a loja para gastar ou roubar para tentar a sorte.' });

      await sendOrUpdate({ content: "", embeds: [embed], components: buildMenuComponents(ownerId) });
      return true;
    }

    if (action === "xp") {
      const { handleXpCommand } = require("./xp");
      await handleXpCommand(mockMessage, "");
      return true;
    }

    if (action === "help") {
      const { buildHelpEmbed } = require("../app/messageEmbeds");
      await sendOrUpdate({ content: "", embeds: [buildHelpEmbed()], components: buildMenuComponents(ownerId) });
      return true;
    }
  } catch (err) {
    console.error(`Erro ao processar acao '${action}' no menuHub:`, err);
    await sendOrUpdate({ content: "❌ Ocorreu um erro ao carregar esta página do menu." });
  }

  return true;
}

module.exports = {
  buildMenuEmbed,
  buildMenuComponents,
  handleMenuCommand,
  handleMenuInteraction
};
