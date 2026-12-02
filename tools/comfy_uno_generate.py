"""Gera uma arte de mesa com ComfyUI local; requer SDXL Turbo instalado."""
import json
import sys
import time
import urllib.request
from pathlib import Path

url = 'http://127.0.0.1:8188'
prompt = {
  '1': {'class_type': 'CheckpointLoaderSimple', 'inputs': {'ckpt_name': 'sd_xl_turbo_1.0_fp16.safetensors'}},
  '2': {'class_type': 'CLIPTextEncode', 'inputs': {'text': 'a playful modern board game table viewed from above, dark midnight blue felt surface, subtle red yellow green and blue geometric decorations around the edges, soft ambient studio lighting, clean empty center, no objects, no cards, no letters, premium digital illustration', 'clip': ['1', 1]}},
  '3': {'class_type': 'CLIPTextEncode', 'inputs': {'text': 'playing cards, text, letters, numbers, people, hands, chips, watermark, logo, blurry, clutter', 'clip': ['1', 1]}},
  '4': {'class_type': 'EmptyLatentImage', 'inputs': {'width': 1024, 'height': 640, 'batch_size': 1}},
  '5': {'class_type': 'KSampler', 'inputs': {'model': ['1', 0], 'positive': ['2', 0], 'negative': ['3', 0], 'latent_image': ['4', 0], 'seed': 892181, 'steps': 4, 'cfg': 1.0, 'sampler_name': 'euler', 'scheduler': 'simple', 'denoise': 1.0}},
  '6': {'class_type': 'VAEDecode', 'inputs': {'samples': ['5', 0], 'vae': ['1', 2]}},
  '7': {'class_type': 'SaveImage', 'inputs': {'filename_prefix': 'banana_uno', 'images': ['6', 0]}}
}
def get(endpoint):
    with urllib.request.urlopen(url + endpoint, timeout=15) as response:
        return json.load(response)
start = time.monotonic()
request = urllib.request.Request(url + '/prompt', data=json.dumps({'prompt': prompt}).encode(), headers={'Content-Type': 'application/json'})
with urllib.request.urlopen(request, timeout=15) as response:
    job = json.load(response)['prompt_id']
print('job:', job, flush=True)
while time.monotonic() - start < 300:
    history = get('/history/' + job)
    if job in history:
        result = history[job]
        if result.get('status', {}).get('status_str') == 'error':
            raise RuntimeError(str(result['status']))
        images = result.get('outputs', {}).get('7', {}).get('images', [])
        if images:
            image = images[0]
            query = urllib.parse.urlencode({'filename': image['filename'], 'subfolder': image['subfolder'], 'type': image['type']})
            with urllib.request.urlopen(url + '/view?' + query, timeout=30) as response:
                data = response.read()
            output = Path(sys.argv[1] if len(sys.argv) > 1 else 'uno_table.png')
            output.parent.mkdir(parents=True, exist_ok=True)
            output.write_bytes(data)
            print('imagem:', output, 'segundos:', round(time.monotonic() - start, 2), flush=True)
            break
    time.sleep(1)
else:
    raise TimeoutError('ComfyUI não terminou em 300 segundos')



