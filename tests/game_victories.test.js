const test=require('node:test');const assert=require('node:assert/strict');const fs=require('fs');const os=require('os');const path=require('path');const {execFileSync}=require('child_process');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'banana-wins-'));process.env.DATA_DIR=dir;process.env.ECONOMIA_PATH=path.join(dir,'economia.json');process.env.XP_PATH=path.join(dir,'xp.json');
const economy=require('../scripts/economy/economy');economy.addCoins=()=>{};
require('../scripts/games/unoImage').unoPayload=async(_m,p)=>p;
const stats=require('../scripts/features/autoRoles');const {awardGameWin}=require('../scripts/games/gameRewards');const party=require('../scripts/games/partyGames');const {handleProfileCommand}=require('../scripts/features/profile');

test('vitórias aparecem no perfil e são persistidas entre reinícios',async()=>{
 awardGameWin('1');assert.equal(stats.getUserStats('1').gameWins,1);
 let payload;const user={id:'1',username:'Pessoa',displayAvatarURL:()=> 'https://example.com/avatar.png'};
 await handleProfileCommand({author:user,member:{},guild:{},reply:async p=>{payload=p;}},user);
 const field=payload.embeds[0].toJSON().fields.find(f=>f.name.includes('JOGOS'));assert.match(field.value,/\*\*1\*\* vitórias/);
 const file=path.join(dir,'userStats.json');for(let n=0;n<60&&!fs.existsSync(file);n++)await new Promise(r=>setTimeout(r,100));
 assert.equal(JSON.parse(fs.readFileSync(file,'utf8'))['1'].gameWins,1);
 const script="const s=require('./scripts/features/autoRoles');process.stdout.write(String(s.getUserStats('1').gameWins))";
 assert.equal(execFileSync(process.execPath,['-e',script],{cwd:path.join(__dirname,'..'),env:process.env,encoding:'utf8'}),'1');
});

test('partida UNO conta uma vitória após desistência e não conta o perdedor',async()=>{
 let state;const msg={edit:async p=>{state=p;return msg;}};
 function i(user,customId){return{user:{id:user},channelId:'c',customId,reply:async p=>{if(p.embeds)state=p;return{};},fetchReply:async()=>msg,update:async p=>{if(p.embeds)state=p;return{};},deferUpdate:async()=>{}};}
 await party.create(i('3'),'colors');const id=state.components[0].toJSON().components[0].custom_id.split('_')[2];await party.handle(i('4',`party_join_${id}`));await party.handle(i('3',`party_start_${id}`));await party.handle(i('4',`party_confirmresign_${id}`));
 assert.equal(stats.getUserStats('3').gameWins,1);assert.equal(stats.getUserStats('4').gameWins,0);
 await party.handle(i('4',`party_confirmresign_${id}`));assert.equal(stats.getUserStats('3').gameWins,1);
});
