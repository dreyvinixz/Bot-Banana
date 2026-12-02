const { randomUUID, randomBytes } = require('crypto');
const { AttachmentBuilder } = require('discord.js');

const COMFY_URL = process.env.COMFYUI_HOST || 'http://127.0.0.1:8188';
const MODEL = process.env.COMFYUI_GAME_MODEL || 'sd_xl_turbo_1.0_fp16.safetensors';
const MAX_PENDING = 8;
const DEADLINE_MS = 90000;
let pending = 0;
let tail = Promise.resolve();

// ComfyUI salva o prompt nos metadados PNG; na Forca isso revelaria a resposta.
function stripPngMetadata(buffer) {
  const magic = Buffer.from([137,80,78,71,13,10,26,10]);
  if (buffer.length < 20 || !buffer.subarray(0,8).equals(magic)) throw new Error('Imagem inválida do ComfyUI');
  const chunks = [magic]; let offset = 8; let ended = false;
  while (offset + 12 <= buffer.length) {
    const length = buffer.readUInt32BE(offset), end = offset + length + 12;
    if (end > buffer.length) throw new Error('Imagem PNG incompleta');
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    if (!['tEXt','zTXt','iTXt','eXIf'].includes(type)) chunks.push(buffer.subarray(offset, end));
    offset = end;
    if (type === 'IEND') { ended = true; break; }
  }
  if (!ended) throw new Error('Imagem PNG incompleta');
  return Buffer.concat(chunks);
}
function workflow(prompt, negative, model) {
  if (model === 'flux') return {
    '1': { class_type:'UNETLoader', inputs:{ unet_name:'flux-2-klein-4b.safetensors', weight_dtype:'default' } },
    '2': { class_type:'CLIPLoader', inputs:{ clip_name:'qwen_3_4b_fp4_flux2.safetensors', type:'flux2', device:'default' } },
    '3': { class_type:'VAELoader', inputs:{ vae_name:'flux2-vae.safetensors' } },
    '4': { class_type:'CLIPTextEncode', inputs:{ text:prompt, clip:['2',0] } },
    '5': { class_type:'ConditioningZeroOut', inputs:{ conditioning:['4',0] } },
    '6': { class_type:'CFGGuider', inputs:{ model:['1',0], positive:['4',0], negative:['5',0], cfg:1.0 } },
    '7': { class_type:'RandomNoise', inputs:{ noise_seed:randomBytes(6).readUIntBE(0,6) } },
    '8': { class_type:'KSamplerSelect', inputs:{ sampler_name:'euler' } },
    '9': { class_type:'Flux2Scheduler', inputs:{ steps:4, width:768, height:768 } },
    '10': { class_type:'EmptyFlux2LatentImage', inputs:{ width:768, height:768, batch_size:1 } },
    '11': { class_type:'SamplerCustomAdvanced', inputs:{ noise:['7',0], guider:['6',0], sampler:['8',0], sigmas:['9',0], latent_image:['10',0] } },
    '12': { class_type:'VAEDecode', inputs:{ samples:['11',0], vae:['3',0] } },
    '13': { class_type:'PreviewImage', inputs:{ images:['12',0] } }
  };
  return {
    '1': { class_type:'CheckpointLoaderSimple', inputs:{ ckpt_name:MODEL } },
    '2': { class_type:'CLIPTextEncode', inputs:{ text:prompt, clip:['1',1] } },
    '3': { class_type:'CLIPTextEncode', inputs:{ text:negative || 'text, watermark, blurry, low quality', clip:['1',1] } },
    '4': { class_type:'EmptyLatentImage', inputs:{ width:768, height:768, batch_size:1 } },
    '5': { class_type:'KSampler', inputs:{ model:['1',0], positive:['2',0], negative:['3',0], latent_image:['4',0], seed:randomBytes(6).readUIntBE(0,6), steps:4, cfg:1.0, sampler_name:'euler', scheduler:'simple', denoise:1.0 } },
    '6': { class_type:'VAEDecode', inputs:{ samples:['5',0], vae:['1',2] } },
    '7': { class_type:'PreviewImage', inputs:{ images:['6',0] } }
  };
}
async function request(url, options = {}) {
  const response = await fetch(url, { ...options, signal:AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`ComfyUI respondeu ${response.status}`);
  return response;
}
async function generate(prompt, negative, model, deadline) {
  if (Date.now() >= deadline) throw new Error('Tempo limite na fila de imagens');
  const queued = await request(`${COMFY_URL}/prompt`, { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ prompt:workflow(prompt, negative, model), client_id:randomUUID() }) });
  const info = await queued.json();
  if (!info.prompt_id) throw new Error('ComfyUI não aceitou a geração');
  while (Date.now() < deadline) {
    const response = await request(`${COMFY_URL}/history/${encodeURIComponent(info.prompt_id)}`);
    const history = await response.json();
    const job = history[info.prompt_id];
    if (job?.status?.status_str === 'error') throw new Error('ComfyUI não conseguiu gerar a imagem');
    const image = job?.outputs?.[model === 'flux' ? '13' : '7']?.images?.[0];
    if (image) {
      if (typeof image.filename !== 'string' || typeof image.subfolder !== 'string' || !['temp','output'].includes(image.type)) throw new Error('Imagem retornada inválida');
      const query = new URLSearchParams({ filename:image.filename, subfolder:image.subfolder, type:image.type });
      const result = await request(`${COMFY_URL}/view?${query}`);
      const bytes = Buffer.from(await result.arrayBuffer());
      if (bytes.length > 15 * 1024 * 1024) throw new Error('Imagem gerada grande demais');
      return stripPngMetadata(bytes);
    }
    await new Promise(resolve => setTimeout(resolve, 600));
  }
  throw new Error('Tempo limite ao gerar imagem');
}
function generateGameImage(prompt, { negative = '', name = 'imagem.png', model = 'sdxl' } = {}) {
  if (typeof prompt !== 'string' || !prompt.trim()) return Promise.reject(new Error('Prompt de imagem vazio'));
  if (!['sdxl', 'flux'].includes(model)) return Promise.reject(new Error('Modelo de imagem desconhecido'));
  if (pending >= MAX_PENDING) return Promise.reject(new Error('Fila de imagens cheia'));
  pending++;
  const deadline = Date.now() + DEADLINE_MS;
  const task = tail.then(() => generate(prompt.slice(0,2000), negative.slice(0,2000), model, deadline));
  tail = task.catch(() => {});
  return task.then(bytes => new AttachmentBuilder(bytes, { name })).finally(() => { pending--; });
}
module.exports = { generateGameImage, stripPngMetadata };
