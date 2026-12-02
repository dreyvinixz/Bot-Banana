const { EmbedBuilder } = require("discord.js");
const { getUserXpStats } = require("./xp");
const { getClass, CLASSES } = require("./classes");
const { getCoins, formatCoins } = require("../economy/economy");
const { getUserInventory } = require("../economy/inventory");
const { getActiveOrders } = require("../economy/market");
const { getUserStats } = require("./autoRoles");

async function handleProfileCommand(message, target) {
  const user = target || message.author || message.user;
  let member = user.id === message.author?.id ? message.member : null;
  if (!member) member = await message.guild?.members?.fetch(user.id).catch(() => null);
  const xp = getUserXpStats(user.id);
  const selected = getClass(user.id);
  const role = xp.roleName;
  const inventory = getUserInventory(user.id);
  const openOrders = getActiveOrders().filter((o) => o.sellerId === user.id).length;
  const wins = getUserStats(user.id).gameWins || 0;
  const classInfo = selected ? CLASSES[selected] : null;
  const embed = new EmbedBuilder().setColor("#D9A323").setTitle(`🪪 Perfil de ${user.username}`)
    .setThumbnail(user.displayAvatarURL({ extension: "png", size: 256 }))
    .addFields(
      { name: "⚡ PROGRESSO", value: `Nível **${xp.level}** · **${xp.xp} XP**\n${xp.progressBar}`, inline: false },
      { name: "🎭 CLASSE", value: classInfo ? `${classInfo.emoji} **${classInfo.name}**` : "Sem classe · escolha em `!classes`", inline: false },
      { name: "🏅 CARGO E RANKING", value: `${role} · posição **#${xp.rank}** em XP`, inline: false },
      { name: "🪙 NANACOINS", value: `**${formatCoins(getCoins(user.id))}**`, inline: false },
      { name: "🎮 JOGOS", value: `**${wins}** vitórias registradas`, inline: false },
      { name: "🎒 INVENTÁRIO", value: `**${Object.values(inventory.items).reduce((a, n) => a + n, 0)}** itens · **${inventory.weapons.length}** armas`, inline: false },
      { name: "📈 BOLSA", value: `**${openOrders}** ofertas ativas`, inline: false },
      { name: "💬 ATIVIDADE", value: `**${xp.messagesCount}** mensagens`, inline: false }
    ).setFooter({ text: "Escolha uma classe com !classes · acompanhe seu XP com !xp" });
  return message.reply({ embeds: [embed] });
}
module.exports = { handleProfileCommand };
