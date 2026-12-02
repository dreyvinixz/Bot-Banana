const { EmbedBuilder } = require("discord.js");

function buildHelpEmbed() {
  return new EmbedBuilder()
    .setColor('#FFD700')
    .setTitle('🤖 Comandos do Nana 🍌')
    .setDescription('Aqui está a lista de tudo que eu posso fazer por você no servidor!\nExplore os comandos por categoria abaixo.')
    .addFields(
      { name: '📈 Nível & XP (Progressão)', value: [
        '`!xp` / `!nivel` `[@user]` - ⚡ Veja seu cartão de nível, XP e progresso visual.',
        '`!xprank` - 🏆 Mostra o Hall da Fama com os membros de maior nível.',
        '`!perfil [@user]` - 🪪 Veja seu perfil completo ou o de outra pessoa.',
        '`!classes` - 🎭 Escolha sua classe e confira o bônus.',
        '`!começar` - 🧭 Veja os primeiros passos para começar.'
      ].join('\n') },
      { name: '💰 Economia, Mercado & Forja', value: [
        '`!daily` / `!diario` - 🎁 Receba sua recompensa diária.',
        '`!saldo` - 💵 Consulte seu saldo.',
        '`!rank` / `!top` - 🏆 Veja os maiores saldos.',
        '`!doar <@user> <valor>` - 💸 Transfira Nanacoins.',
        '`!bolsa` - 📈 Negocie itens na bolsa.',
        '`!loja` - 🏪 Loja, proteções e melhorias.',
        '`!inv` / `!inventario` - 🎒 Consulte seus itens e equipamentos.',
        '`!armas` - ⚒️ Abra a forja de armas.',
        '`!equipar` `<arma>` - 🗡️ Equipe uma arma do inventário.',
        '`!menu` - 🍌 Abra o painel central.'
      ].join('\n') },
      { name: '⚔️ Crime & Duelo', value: [
        '`!roubar <@user>` - 🥷 Tenta furtar Nanacoins de alguém.',
        '`!parrudo <horas>h` - 🛡️ Imunidade a roubos (também comprável na `!loja`).',
        '`!timeout` - 🚓 Verifica tempo de prisão.',
        '`!fianca [@user]` - 💸 Pague fiança ou solte alguém.',
        '`!beijarmuro` / `!bejarmuro` - 💋 Beija o muro e testa sua sorte.'
      ].join('\n') },
      { name: '🎮 Games, Boss & RPG', value: [
        '`!games` - 🎮 Escolha entre Duels e Multiplayer.',
        '`!fliperama` / `!lootbox` - 🎁 Jogue no fliperama e abra caixas.'
      ].join('\n') },
      { name: '🧠 IA & Utilidades', value: [
        '`!img <prompt>` - 🖼️ Gera uma imagem realista.',
        '`!anime <prompt>` - 🌸 Gera imagem em estilo anime.',
        '`!reels` / `!reel` - 🎬 Abra os reels.',
        '`!f <texto>` - 🔊 Fala no seu canal de voz.',
        '`!clear [cmd|cmds] [quantidade]` - 🧹 Apaga mensagens recentes.',
        '`!help` / `!ajuda` - 📖 Mostra esta lista.',
        '`!news` - ✨ Mostra as novidades do bot.'
      ].join('\n') }
    )
    .setFooter({ text: 'Comandos disponíveis no canal do bot. Use !help para consultar esta lista.' });
}

function buildNewsEmbed() {
  return new EmbedBuilder()
    .setColor('#F4B400')
    .setTitle('🍌 Novidades do Bot Banana')
    .setDescription('Confira o que há de novo e por onde começar:')
    .addFields(
      { name: '🧭 Chegou agora?', value: 'Use `!começar` para ver um guia rápido com os primeiros passos.' },
      { name: '🎭 Classes', value: 'Escolha uma classe com `!classes`. Cada classe oferece bônus próprios; veja seu perfil com `!perfil`.' },
      { name: '📈 Progresso', value: 'Acompanhe seu nível com `!xp` e confira o ranking usando `!xprank`.' },
      { name: '🎮 Jogos e economia', value: 'Abra os jogos com `!games`, resgate sua recompensa com `!daily` e explore itens com `!inv`, `!loja` e `!bolsa`.' }
    )
    .setFooter({ text: 'Use !help para consultar todos os comandos.' });
}

module.exports = { buildHelpEmbed, buildNewsEmbed };
