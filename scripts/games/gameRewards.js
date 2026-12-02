const { addCoins } = require("../economy/economy");
const { recordGameWin } = require("../features/autoRoles");

const GAME_WIN_REWARD = 100;

function gameWinRewardText() {
  return `🏆 Recompensa da vitória: **+${GAME_WIN_REWARD} Nanacoins 🪙**.`;
}

function recordGameVictory(userId, guild = null) {
  const member = guild?.members?.cache?.get(userId) || null;
  recordGameWin(userId, member, guild).catch(error => console.error("Falha ao registrar vitória:", error.message));
}

function awardGameWin(userId, guild = null) {
  addCoins(userId, GAME_WIN_REWARD);
  recordGameVictory(userId, guild);
  return GAME_WIN_REWARD;
}

module.exports = { GAME_WIN_REWARD, gameWinRewardText, awardGameWin, recordGameVictory };
