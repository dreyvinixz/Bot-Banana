const fs = require("fs");
const path = require("path");
const { ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, AttachmentBuilder, MessageFlags } = require("discord.js");
const config = require("../core/config");

const PATH = path.join(config.paths.data, "classes.json");
const CLASSES = {
  guerreiro: { name: "Guerreiro", emoji: "⚔️", bonus: "+10% de dano contra bosses e +5% de Nanacoins em roubos", image: "guerreiro.png" },
  ladino: { name: "Ladino", emoji: "🗡️", bonus: "+5 pontos percentuais na chance de roubo e +5% de dano contra bosses", image: "ladino.png" },
  mercador: { name: "Mercador", emoji: "💰", bonus: "Taxa da Bolsa -2 pontos percentuais e +10% de recompensa em Nanacoins de bosses", image: "mercador.png" },
  ferreiro: { name: "Ferreiro", emoji: "⚒️", bonus: "Craft -5% em Nanacoins e +10% de dano de arma contra bosses", image: "ferreiro.png" },
  aventureiro: { name: "Aventureiro", emoji: "🧭", bonus: "+5% de XP por mensagem e +5% de dano contra bosses", image: "aventureiro.png" }
};
let data = {};
try { data = JSON.parse(fs.readFileSync(PATH, "utf8")); } catch {}
function getClass(userId) { return CLASSES[data[userId]] ? data[userId] : null; }
function setClass(userId, classId) {
  if (!CLASSES[classId]) return false;
  data[userId] = classId;
  fs.mkdirSync(path.dirname(PATH), { recursive: true });
  fs.writeFileSync(PATH, JSON.stringify(data, null, 2));
  return true;
}
function createView(userId, classId = null) {
  const selected = CLASSES[classId] ? classId : (getClass(userId) || "guerreiro");
  const role = CLASSES[selected];
  const imagePath = path.join(config.ROOT_DIR, "assets", "classes", role.image);
  const attachment = new AttachmentBuilder(imagePath, { name: role.image });
  const embed = new EmbedBuilder().setColor("#D99A22").setTitle(`${role.emoji} ${role.name}`)
    .setDescription(`**Bônus:** ${role.bonus}\n\nEscolha uma classe no seletor para ver sua arte e vantagem.`)
    .setImage(`attachment://${role.image}`).setFooter({ text: `Classe atual: ${getClass(userId) ? CLASSES[getClass(userId)].name : "nenhuma"}` });
  const select = new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId(`class_pick_${userId}`).setPlaceholder("Escolha uma classe para visualizar...").addOptions(Object.entries(CLASSES).map(([value, item]) => ({ label: item.name, value, emoji: item.emoji, description: item.bonus }))));
  const buttons = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`class_confirm_${userId}_${selected}`).setLabel(getClass(userId) ? "Trocar para esta classe" : "Escolher esta classe").setEmoji("✅").setStyle(ButtonStyle.Success));
  return { embeds: [embed], components: [select, buttons], files: [attachment] };
}
async function handleClassesCommand(message) {
  const user = message.author || message.user;
  return message.reply(createView(user.id));
}
async function handleClassInteraction(interaction) {
  if (!interaction.customId?.startsWith("class_")) return false;
  const [prefix, action, ownerId, ...rest] = interaction.customId.split("_");
  if (interaction.user.id !== ownerId) { await interaction.reply({ content: "Este painel pertence a outra pessoa.", flags: MessageFlags.Ephemeral }); return true; }
  if (action === "pick" && interaction.isStringSelectMenu()) return interaction.update(createView(ownerId, interaction.values[0]));
  if (action === "confirm" && interaction.isButton()) {
    const classId = rest.join("_");
    if (!setClass(ownerId, classId)) return true;
    await interaction.update(createView(ownerId, classId));
    return true;
  }
  return false;
}
module.exports = { CLASSES, getClass, setClass, handleClassesCommand, handleClassInteraction };
