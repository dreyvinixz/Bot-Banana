const fs = require("fs");
const path = require("path");
const { randomUUID } = require("crypto");
const config = require("../core/config");
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, EmbedBuilder } = require("discord.js");
const { getCoins, addCoins, removeCoins, formatCoins } = require("../economy/economy");
const { resolveUserFromMessage, resolveUserFromInteraction } = require("../core/userResolver");
const { resolveDuel, parsePositiveAmount } = require("./duelRules");
const { choice, integerBetween } = require("../core/random");
const { getEquippedWeapon, consumeWeaponDurability, computeDuelWeaponModifier, formatWeaponLabel } = require("../economy/weapons");
const { recordGameVictory } = require("./gameRewards");

const {
  isPrisioneiro,
  prenderUsuario,
  getTempoPrisaoRestante,
  handleTimeoutCommand,
  handleFiancaCommand
} = require("./prison");

const {
  activateParrudo,
  isParrudo,
  getTempoParrudoRestante,
  handleRoubarCommand
} = require("./robbery");

const { hasItem, removeItem } = require("../economy/inventory");

const beijoCooldowns = new Map();
const activeDuels = new Map();
const DUEL_ACTIONS = ["Ataque", "Defesa", "Magia"];

function duelComponents(duel, phase) {
  if (phase === "challenge") {
    return [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`duel_accept_${duel.id}`).setLabel("Aceitar duelo").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`duel_decline_${duel.id}`).setLabel("Recusar").setStyle(ButtonStyle.Secondary)
    )];
  }

  return [new ActionRowBuilder().addComponents(...DUEL_ACTIONS.map((action) =>
    new ButtonBuilder()
      .setCustomId(`duel_pick_${duel.id}_${action.toLowerCase()}`)
      .setLabel(config.static.app.duel.actions[action].label)
      .setStyle(ButtonStyle[config.static.app.duel.actions[action].style] || ButtonStyle.Primary)
  ))];
}

function clearDuelTimer(duel) {
  if (duel.timer) clearTimeout(duel.timer);
  duel.timer = null;
}

function scheduleDuelTimeout(duel) {
  clearDuelTimer(duel);
  duel.timer = setTimeout(async () => {
    if (!activeDuels.has(duel.id)) return;
    activeDuels.delete(duel.id);
    const embed = new EmbedBuilder()
      .setColor("#6B7280")
      .setTitle("⌛ Duelo encerrado")
      .setDescription("O tempo para responder acabou. Nenhuma moeda foi movimentada.");
    await duel.message.edit({ embeds: [embed], components: [] }).catch(() => null);
  }, config.static.app.duel.timeoutMs || 120000);
  duel.timer.unref?.();
}

function handleBeijarMuroCommand(message) {
  const userId = message.author.id;
  if (isPrisioneiro(userId)) {
    return message.reply(`🚓 Você está na prisão e a parede da cela é fria demais para beijar.`);
  }

  if (beijoCooldowns.has(userId)) {
    const expire = beijoCooldowns.get(userId);
    if (Date.now() < expire) {
      const mins = Math.ceil((expire - Date.now()) / 60000);
      return message.reply(`👄 Seus lábios estão doendo! Espere **${mins} minutos** para usar o comando de novo.`);
    }
  }

  const isTestChannel = message.channel && message.channel.id === '1348716118981742592';
  const kissCooldown = isTestChannel ? 10 * 1000 : (config.static?.app?.duel?.kissCooldownMs || 600000);
  beijoCooldowns.set(userId, Date.now() + kissCooldown);

  const { hasItem, removeItem } = require("../economy/inventory");
  const hasCoelho = hasItem(userId, 'pe_coelho') || hasItem(userId, 'pe_de_coelho');
  const embeds = [];

  if (hasCoelho) {
    const itemKey = hasItem(userId, 'pe_coelho') ? 'pe_coelho' : 'pe_de_coelho';
    removeItem(userId, itemKey, 1);
    const coelhoEmbed = new EmbedBuilder()
      .setColor('#FFFFFF')
      .setTitle('🐰 PÉ DE COELHO!')
      .setDescription(`A sorte está ao lado de **${message.author.username}** neste beijo! (Imune a cadeia/azar)`);
    embeds.push(coelhoEmbed);
  }

  const rng = hasCoelho ? Math.random() * 0.49 : Math.random();
  const gifBom = "https://media.giphy.com/media/Pk3ljzIDb4R0j3zpMU/giphy.gif";
  const gifRuim = "https://media.giphy.com/media/RbAJaIKpGMQLlciHnn/giphy.gif";

  const resultEmbed = new EmbedBuilder();

  if (rng < 0.25) {
    const { getGameMultiplier } = require("../economy/boosts");
    const mult = getGameMultiplier ? getGameMultiplier(userId) : 1;
    const baseReward = config.static?.app?.duel?.kissRewards?.big || 600;
    const premio = baseReward * mult;
    addCoins(userId, premio);
    resultEmbed.setColor('#FFD700') // Dourado
      .setTitle('💋 BEIJO DA SORTE GRANDE!')
      .setDescription('Você beijou o muro com paixão e encontrou um tesouro escondido!')
      .addFields({ name: '💰 Prêmio', value: `\`+ ${premio} Nanacoins\`` })
      .setImage(gifBom);
  } else if (rng < 0.51) {
    const { getGameMultiplier } = require("../economy/boosts");
    const mult = getGameMultiplier ? getGameMultiplier(userId) : 1;
    const baseReward = config.static?.app?.duel?.kissRewards?.small || 250;
    const premio = baseReward * mult;
    addCoins(userId, premio);
    resultEmbed.setColor('#FFFF00') // Amarelo
      .setTitle('💋 BEIJO DA SORTE!')
      .setDescription('Você deu um beijinho no muro e achou uma carteira caída no chão!')
      .addFields({ name: '💰 Prêmio', value: `\`+ ${premio} Nanacoins\`` })
      .setImage(gifBom);
  } else if (rng < 0.75) {
    const smallPenalty = config.static?.app?.duel?.kissRewards?.smallPenalty || 100;
    const penalty = Math.min(getCoins(userId), smallPenalty);
    if (penalty > 0) removeCoins(userId, penalty);
    resultEmbed.setColor('#FFA500') // Laranja
      .setTitle('🧱💥 BATEU A CARA!')
      .setDescription('O muro revidou! Você quebrou um dente e deixou cair moedas do bolso.')
      .addFields({ name: '🩸 Perda', value: `\`- ${penalty} Nanacoins\`` })
      .setImage(gifRuim);
  } else if (rng < 0.90) {
    const bigPenalty = config.static?.app?.duel?.kissRewards?.bigPenalty || 200;
    const penalty = Math.min(getCoins(userId), bigPenalty);
    if (penalty > 0) removeCoins(userId, penalty);
    resultEmbed.setColor('#8B0000') // Vermelho Escuro
      .setTitle('🤢 QUE NOJO!')
      .setDescription('Você beijou a boca de uma barata que estava no muro. A consulta no posto custou caro!')
      .addFields({ name: '💸 Despesas Médicas', value: `\`- ${penalty} Nanacoins\`` })
      .setImage(gifRuim);
  } else {
    const jailMins = config.static?.app?.duel?.kissJailMinutes || 5;
    prenderUsuario(userId, jailMins);
    resultEmbed.setColor('#FF0000') // Vermelho
      .setTitle('🚓🚨 PEGO NO ATO!')
      .setDescription('A polícia passou na hora, achou que você estava vandalizando o muro e te levou preso!')
      .addFields({ name: '⚖️ Sentença', value: `${jailMins} minutos de cadeia.` })
      .setImage(gifRuim);
  }

  embeds.push(resultEmbed);
  return message.reply({ embeds });
}

function handleParrudoCommand(message) {
  const args = message.content.split(/\s+/).slice(1);
  if (!args[0]) {
    const minutes = Math.max(0, getTempoParrudoRestante(message.author.id));
    const status = minutes > 0
      ? `🛡️ Sua proteção Parrudo termina aproximadamente <t:${Math.floor((Date.now() + minutes * 60000) / 1000)}:R>.`
      : '🛡️ Você não tem proteção Parrudo ativa.';
    return message.reply(`${status}\n💡 Para comprar proteção, use \`!parrudo <1h|2h|5h|10h>\`.`);
  }

  const input = args[0].toLowerCase();
  const hours = parseInt(input.replace("h", ""), 10);

  if (isNaN(hours) || ![1, 2, 5, 10].includes(hours)) {
    return message.reply("❌ Escolha um tempo válido: `1h`, `2h`, `5h` ou `10h`!");
  }

  const priceMap = { 1: 150, 2: 280, 5: 650, 10: 1200 };
  const cost = priceMap[hours];
  const myCoins = getCoins(message.author.id);

  if (myCoins < cost) {
    return message.reply(`❌ Você precisa de **${cost} Nanacoins 🪙** para comprar ${hours}h de Proteção Parrudo! (Saldo: ${myCoins})`);
  }

  removeCoins(message.author.id, cost);
  activateParrudo(message.author.id, hours);

  const parrudoGif = "https://media.discordapp.net/attachments/1365312105279914055/1544159403484254248/b2285a7879e7497e9bee0aa89b8681db.gif?ex=6b004d42&is=6afefbc2&hm=d986a07d6f44bed657380ac36dfb13745679d1a63133ab550e70feb4e3a70522";
  const embed = new EmbedBuilder()
    .setColor("#22C55E")
    .setDescription(`🛡️ **PROTEÇÃO PARRUDO ATIVADA!** <@${message.author.id}> está imune a roubos pelas próximas **${hours} hora(s)**!`)
    .setImage(parrudoGif);
  return message.reply({ embeds: [embed], allowedMentions: { users: [message.author.id] } });
}

async function handleButtonInteraction(interaction) {
  const match = interaction.customId?.match(/^duel_(accept|decline|pick)_([\w-]+)(?:_(ataque|defesa|magia))?$/);
  if (!match) return false;

  const [, action, duelId, selectedAction] = match;
  const duel = activeDuels.get(duelId);
  if (!duel) {
    await interaction.reply({ content: "Este duelo não está mais ativo.", flags: MessageFlags.Ephemeral });
    return true;
  }

  if (action === "accept" || action === "decline") {
    if (interaction.user.id !== duel.targetId) {
      await interaction.reply({ content: "Só a pessoa desafiada pode responder a este duelo.", flags: MessageFlags.Ephemeral });
      return true;
    }
    if (duel.status !== "pending") {
      await interaction.reply({ content: "Este convite já foi respondido.", flags: MessageFlags.Ephemeral });
      return true;
    }

    await interaction.deferUpdate();
    if (action === "decline") {
      activeDuels.delete(duel.id);
      clearDuelTimer(duel);
      const embed = new EmbedBuilder().setColor("#6B7280").setTitle("Duelo recusado").setDescription(`<@${duel.targetId}> recusou o desafio de <@${duel.challengerId}>.`);
      await duel.message.edit({ content: "", embeds: [embed], components: [] }).catch(() => null);
      return true;
    }

    duel.status = "choosing";
    duel.choices = {};
    scheduleDuelTimeout(duel);
    const embed = new EmbedBuilder()
      .setColor("#F4B400")
      .setTitle("⚔️ Duelo aceito")
      .setDescription(`<@${duel.challengerId}> e <@${duel.targetId}>, escolham sua ação. A escolha fica oculta até ambos confirmarem.\nAposta: **${formatCoins(duel.amount)} Nanacoins** para cada jogador.`);
    await duel.message.edit({ embeds: [embed], components: duelComponents(duel, "choices") }).catch(() => null);
    return true;
  }

  const playerId = interaction.user.id;
  if (![duel.challengerId, duel.targetId].includes(playerId)) {
    await interaction.reply({ content: "Este duelo é apenas para os dois jogadores envolvidos.", flags: MessageFlags.Ephemeral });
    return true;
  }
  if (duel.status !== "choosing" || duel.choices[playerId]) {
    await interaction.reply({ content: "Sua escolha já foi registrada ou o duelo terminou.", flags: MessageFlags.Ephemeral });
    return true;
  }

  duel.choices[playerId] = DUEL_ACTIONS.find((item) => item.toLowerCase() === selectedAction);
  await interaction.reply({ content: "Escolha registrada. Aguarde o outro jogador.", flags: MessageFlags.Ephemeral });
  if (Object.keys(duel.choices).length < 2) return true;

  clearDuelTimer(duel);
  activeDuels.delete(duel.id);
  const playerOne = { id: duel.challengerId, choice: duel.choices[duel.challengerId] };
  const playerTwo = { id: duel.targetId, choice: duel.choices[duel.targetId] };
  const result = resolveDuel(playerOne, playerTwo);
  let resultDescription;

  if (!result.winner) {
    resultDescription = `Empate! Ambos escolheram **${playerOne.choice}**. Nenhuma moeda foi movimentada.`;
  } else if (getCoins(duel.challengerId) < duel.amount || getCoins(duel.targetId) < duel.amount) {
    resultDescription = "Duelo cancelado: um dos jogadores não tem mais Nanacoins suficientes para cobrir a aposta. Nenhuma moeda foi movimentada.";
  } else {
    removeCoins(duel.challengerId, duel.amount);
    removeCoins(duel.targetId, duel.amount);
    addCoins(result.winner.id, duel.amount * 2);
    recordGameVictory(result.winner.id, interaction.guild);
    resultDescription = `<@${result.winner.id}> venceu! ${result.reason}.\nPrêmio: **${formatCoins(duel.amount * 2)} Nanacoins**.`;
  }

  const resultEmbed = new EmbedBuilder()
    .setColor(result.winner ? "#22C55E" : "#6B7280")
    .setTitle("🏆 Resultado do duelo")
    .setDescription(`${resultDescription}\n\n<@${duel.challengerId}>: **${playerOne.choice}** · <@${duel.targetId}>: **${playerTwo.choice}**`);
  await duel.message.edit({ embeds: [resultEmbed], components: [] }).catch(() => null);
  return true;
}

async function handleDueloModalSubmit(interaction) {
  if (!interaction.customId.startsWith("modal_duelo_")) return false;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const targetQuery = interaction.fields.getTextInputValue("duelo_target").trim();
  const amountText = interaction.fields.getTextInputValue("duelo_amount").trim();
  const amount = /^\d+$/.test(amountText) ? parsePositiveAmount(amountText) : null;
  const target = await resolveUserFromInteraction(interaction, targetQuery);

  if (!target) return interaction.editReply("Não encontrei esse usuário neste servidor. Tente mencionar a pessoa ou informar o ID Discord.");
  if (target.id === interaction.user.id) return interaction.editReply("Você não pode desafiar a si mesmo.");
  if (target.bot) return interaction.editReply("Você não pode desafiar um bot.");
  if (!amount) return interaction.editReply("Informe uma aposta inteira maior que zero.");
  if (getCoins(interaction.user.id) < amount) return interaction.editReply(`Você não tem Nanacoins suficientes. Seu saldo é ${formatCoins(getCoins(interaction.user.id))}.`);

  const duel = {
    id: randomUUID(),
    challengerId: interaction.user.id,
    targetId: target.id,
    amount,
    status: "pending",
    choices: {},
    message: null,
    timer: null
  };
  const embed = new EmbedBuilder()
    .setColor("#F4B400")
    .setTitle("⚔️ Desafio de duelo")
    .setDescription(`<@${duel.challengerId}> desafiou <@${duel.targetId}> para um duelo!\nAposta: **${formatCoins(amount)} Nanacoins** para cada jogador.\n<@${duel.targetId}>, aceite para escolher suas ações.`);

  try {
    duel.message = await interaction.channel.send({
      embeds: [embed],
      components: duelComponents(duel, "challenge"),
      allowedMentions: { users: [duel.challengerId, duel.targetId] }
    });
    activeDuels.set(duel.id, duel);
    scheduleDuelTimeout(duel);
    return interaction.editReply(`Desafio enviado para <@${target.id}>. A aposta só será cobrada se o duelo for concluído.`);
  } catch (error) {
    console.error("Falha ao criar duelo:", error.message || error);
    return interaction.editReply("Não consegui publicar o desafio neste canal. Confira se o bot pode enviar mensagens e usar componentes.");
  }
}

module.exports = {
  isPrisioneiro,
  isParrudo,
  activateParrudo,
  prenderUsuario,
  getTempoPrisaoRestante,
  getTempoParrudoRestante,
  handleRoubarCommand,
  handleTimeoutCommand,
  handleFiancaCommand,
  handleParrudoCommand,
  handleButtonInteraction,
  handleBeijarMuroCommand,
  handleDueloModalSubmit
};
