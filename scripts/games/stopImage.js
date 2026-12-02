const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const { AttachmentBuilder } = require('discord.js');
async function stopPayload(m, payload) {
  try {
    if (!m.stopArt) m.stopArt = new Promise((resolve, reject) => {
      const child = spawn(process.env.BLACKJACK_PYTHON || path.join(os.homedir(), 'ComfyUI', '.venv', 'bin', 'python'), [path.join(__dirname, 'stop_renderer.py')]);
      const chunks = []; const errors = []; let size=0;
      const timeout=setTimeout(()=>{ child.kill(); reject(new Error('Tempo limite')); },8000);
      child.stdout.on('data', x=>{size+=x.length;if(size>8*1024*1024)child.kill();else chunks.push(x);}); child.stderr.on('data',x=>errors.push(x));
      child.on('error',e=>{clearTimeout(timeout);reject(e);}); child.on('close',code=>{clearTimeout(timeout);if(code||!chunks.length)reject(new Error(Buffer.concat(errors).toString().slice(0,200)));else resolve(Buffer.concat(chunks));});
      child.stdin.on('error',()=>{}); child.stdin.end(JSON.stringify({letter:m.letter,round:m.round,total:m.rounds}));
    });
    const bytes=await m.stopArt; payload.embeds[0].setImage('attachment://stop.png');payload.files=[new AttachmentBuilder(bytes,{name:'stop.png'})];payload.attachments=[];
  } catch(e) { console.error('Imagem do Stop indisponível:',e.message); m.stopArt=null; payload.attachments=[]; }
  return payload;
}
module.exports={stopPayload};
