const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const { AttachmentBuilder } = require('discord.js');

async function blackjackAttachment(match, reveal = false) {
  const python = process.env.BLACKJACK_PYTHON || path.join(os.homedir(), 'ComfyUI', '.venv', 'bin', 'python');
  const script = path.join(__dirname, 'blackjack_renderer.py');
  const score = hand => { let total = hand.reduce((sum, card) => sum + Math.min(card, 10), 0); let aces = hand.filter(card => card === 1).length; while (aces-- && total + 10 <= 21) total += 10; return total; };
  const state = {
    dealer: reveal ? match.dealer : [match.dealer[0], null],
    dealerScore: reveal ? score(match.dealer) : null,
    players: match.players.map(id => ({ hand: match.hands[id], score: score(match.hands[id]) })),
    turn: reveal ? -1 : match.turn
  };
  const bytes = await new Promise((resolve, reject) => {
    const child = spawn(python, [script], { stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = []; const errors = []; let size = 0;
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Tempo limite ao montar mesa')); }, 8000);
    child.stdout.on('data', data => { size += data.length; if (size > 8 * 1024 * 1024) child.kill(); else chunks.push(data); });
    child.stderr.on('data', data => errors.push(data));
    child.on('error', error => { clearTimeout(timeout); reject(error); });
    child.on('close', code => { clearTimeout(timeout); if (code !== 0 || !chunks.length) return reject(new Error(Buffer.concat(errors).toString().slice(0, 300) || 'Falha ao montar mesa')); resolve(Buffer.concat(chunks)); });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(state));
  });
  return new AttachmentBuilder(bytes, { name: 'blackjack.png' });
}
async function blackjackPayload(match, payload, reveal = false) {
  if (match.type !== 'blackjack' || !match.dealer || !match.hands) return payload;
  try { const file = await blackjackAttachment(match, reveal); payload.embeds[0].setImage('attachment://blackjack.png'); payload.files = [file]; payload.attachments = []; }
  catch (error) { console.error('Mesa visual indisponível:', error.message); payload.attachments = []; }
  return payload;
}
module.exports = { blackjackPayload };
