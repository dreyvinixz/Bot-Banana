const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const { AttachmentBuilder } = require('discord.js');
async function unoPayload(match, payload, finished = false) {
  if (match.type !== 'colors' || !match.discard?.length || !match.hands) return payload;
  const state = { discard: match.discard.slice(-5), deck_count: match.deck.length, players: match.players.map(id => ({ count: match.hands[id].length })), turn: finished ? -1 : match.turn };
  try {
    const bytes = await new Promise((resolve, reject) => {
      const child = spawn(process.env.BLACKJACK_PYTHON || path.join(os.homedir(), 'ComfyUI', '.venv', 'bin', 'python'), [path.join(__dirname, 'uno_renderer.py')], { stdio: ['pipe', 'pipe', 'pipe'] });
      const chunks = [], errors = []; let size = 0;
      const timeout = setTimeout(() => { child.kill(); reject(new Error('Tempo limite ao montar mesa')); }, 8000);
      child.stdout.on('data', chunk => { size += chunk.length; if (size > 8*1024*1024) child.kill(); else chunks.push(chunk); });
      child.stderr.on('data', chunk => errors.push(chunk));
      child.on('error', error => { clearTimeout(timeout); reject(error); });
      child.on('close', code => { clearTimeout(timeout); if (code !== 0 || !chunks.length) return reject(new Error(Buffer.concat(errors).toString().slice(0,300) || 'Falha ao montar mesa')); resolve(Buffer.concat(chunks)); });
      child.stdin.on('error', () => {}); child.stdin.end(JSON.stringify(state));
    });
    payload.embeds[0].setImage('attachment://uno.png'); payload.files = [new AttachmentBuilder(bytes, { name:'uno.png' })]; payload.attachments = [];
  } catch (error) { console.error('Mesa do UNO indisponível:', error.message); payload.attachments = []; }
  return payload;
}
module.exports = { unoPayload };
