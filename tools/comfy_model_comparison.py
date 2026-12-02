"""Comparação local de SDXL Turbo e FLUX.2 Klein no ComfyUI."""
import json, os, subprocess, sys, threading, time, urllib.parse, urllib.request
from pathlib import Path

URL=os.environ.get('COMFY_BENCH_URL','http://127.0.0.1:8188')
PROMPTS={
 'forca':'A single ripe pineapple on a clean table, bright studio lighting, clear subject, no text',
 'trivia':'The solar system with the sun and eight planets, educational colorful science illustration, no text',
 'improviso':'A whimsical cartoon astronaut cat pushing a shopping cart in a supermarket, colorful funny scene, no text'
}
def workflow(model,prompt):
 if model=='sdxl':
  return {'1':{'class_type':'CheckpointLoaderSimple','inputs':{'ckpt_name':'sd_xl_turbo_1.0_fp16.safetensors'}},'2':{'class_type':'CLIPTextEncode','inputs':{'text':prompt,'clip':['1',1]}},'3':{'class_type':'CLIPTextEncode','inputs':{'text':'text, watermark, blurry, low quality','clip':['1',1]}},'4':{'class_type':'EmptyLatentImage','inputs':{'width':768,'height':768,'batch_size':1}},'5':{'class_type':'KSampler','inputs':{'model':['1',0],'positive':['2',0],'negative':['3',0],'latent_image':['4',0],'seed':42,'steps':4,'cfg':1.0,'sampler_name':'euler','scheduler':'simple','denoise':1.0}},'6':{'class_type':'VAEDecode','inputs':{'samples':['5',0],'vae':['1',2]}},'7':{'class_type':'PreviewImage','inputs':{'images':['6',0]}}}
 return {'1':{'class_type':'UNETLoader','inputs':{'unet_name':'flux-2-klein-4b.safetensors','weight_dtype':'default'}},'2':{'class_type':'CLIPLoader','inputs':{'clip_name':'qwen_3_4b_fp4_flux2.safetensors','type':'flux2','device':'default'}},'3':{'class_type':'VAELoader','inputs':{'vae_name':'flux2-vae.safetensors'}},'4':{'class_type':'CLIPTextEncode','inputs':{'text':prompt,'clip':['2',0]}},'5':{'class_type':'ConditioningZeroOut','inputs':{'conditioning':['4',0]}},'6':{'class_type':'CFGGuider','inputs':{'model':['1',0],'positive':['4',0],'negative':['5',0],'cfg':1.0}},'7':{'class_type':'RandomNoise','inputs':{'noise_seed':42}},'8':{'class_type':'KSamplerSelect','inputs':{'sampler_name':'euler'}},'9':{'class_type':'Flux2Scheduler','inputs':{'steps':4,'width':768,'height':768}},'10':{'class_type':'EmptyFlux2LatentImage','inputs':{'width':768,'height':768,'batch_size':1}},'11':{'class_type':'SamplerCustomAdvanced','inputs':{'noise':['7',0],'guider':['6',0],'sampler':['8',0],'sigmas':['9',0],'latent_image':['10',0]}},'12':{'class_type':'VAEDecode','inputs':{'samples':['11',0],'vae':['3',0]}},'13':{'class_type':'PreviewImage','inputs':{'images':['12',0]}}}
def req(endpoint,body=None):
 r=urllib.request.Request(URL+endpoint,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json'})
 try:
  with urllib.request.urlopen(r,timeout=20) as x: return json.load(x)
 except urllib.error.HTTPError as e: raise RuntimeError('HTTP '+str(e.code)+' '+e.read(1200).decode(errors='replace')) from e
def generate(model,name,prompt,out):
 peak=[0]; done=threading.Event()
 def monitor():
  while not done.is_set():
   try: peak[0]=max(peak[0],int(subprocess.check_output(['nvidia-smi','--query-gpu=memory.used','--format=csv,noheader,nounits'],text=True).strip()))
   except Exception: pass
   done.wait(.5)
 threading.Thread(target=monitor,daemon=True).start(); start=time.monotonic()
 try:
  job=req('/prompt',{'prompt':workflow(model,prompt)})['prompt_id']
  while time.monotonic()-start<240:
   j=req('/history/'+job).get(job)
   if j and j.get('status',{}).get('status_str')=='error': raise RuntimeError(str(j['status'])[:1600])
   key='7' if model=='sdxl' else '13'
   images=(j or {}).get('outputs',{}).get(key,{}).get('images',[])
   if images:
    item=images[0]; query=urllib.parse.urlencode({k:item[k] for k in ['filename','subfolder','type']})
    with urllib.request.urlopen(URL+'/view?'+query,timeout=30) as response: (out/(model+'-'+name+'.png')).write_bytes(response.read())
    elapsed=round(time.monotonic()-start,2);print(json.dumps({'model':model,'scenario':name,'seconds':elapsed,'peak_total_vram_mib':peak[0]}),flush=True);return
   time.sleep(.5)
  raise TimeoutError('Geração ultrapassou 240 segundos')
 finally: done.set()
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
for model in ([sys.argv[2]] if len(sys.argv)>2 else ['sdxl','flux']):
 for name,prompt in PROMPTS.items():generate(model,name,prompt,out)
