// Cloud save check, run by test/run.js in its own process (throwaway HOME and server data).
const fs=require('fs'),os=require('os'),path=require('path');
const data=fs.mkdtempSync(path.join(os.tmpdir(),'mp-srv-')), home=fs.mkdtempSync(path.join(os.tmpdir(),'mp-cli-'));
process.env.HOME=home; process.env.USERPROFILE=home; process.env.DATA_DIR=data; process.env.MP_NO_RECORD='1';
const R=path.join(__dirname,'..','src')+'/';
(async()=>{
  const srv=await require(R+'net/server').startServer({port:0,quiet:true});
  const ssh=await require(R+'net/ssh').startSsh({port:0,wsPort:srv.port,dataDir:data,log(){}});
  srv.setWebPlay(require(R+'net/web').attachWeb(ssh.host));
  process.env.HOLDEM_CLOUD='ws://127.0.0.1:'+srv.port;
  const dir=path.join(home,'.mini-poker');fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'profile.json'),JSON.stringify({bankroll:5000000,xp:900}));
  fs.writeFileSync(path.join(dir,'settings.json'),JSON.stringify({name:'Tester',clientId:'abc'}));
  const cloud=require(R+'cloud');
  console.log('missing  ', JSON.stringify(await cloud.link('tester1','1234',{})));
  console.log('create   ', JSON.stringify(await cloud.link('tester1','1234',{create:true,mode:'upload'})));
  const sv=fs.readdirSync(path.join(ssh.host.dataDir,'players'));console.log('server home', sv, fs.readFileSync(path.join(ssh.host.dataDir,'players',sv[0],'.mini-poker','profile.json'),'utf8').replace(/\s/g,''));
  console.log('wrong pin', JSON.stringify(await cloud.link('tester1','9999',{})));
  console.log('push none', JSON.stringify(await cloud.push()));
  // web play changes the save on the server
  await new Promise(r=>setTimeout(r,1200));
  fs.writeFileSync(path.join(ssh.host.dataDir,'players',sv[0],'.mini-poker','profile.json'),JSON.stringify({bankroll:7777777,xp:1000}));
  console.log('pull     ', JSON.stringify(await cloud.pull()), fs.readFileSync(path.join(dir,'profile.json'),'utf8'));
  console.log('backup exists', fs.existsSync(path.join(dir,'profile.before-cloud.json')));
  ssh.host.active.add('tester1'); fs.utimesSync(path.join(dir,'profile.json'),new Date(),new Date(Date.now()+5000));
  console.log('busy     ', JSON.stringify(await cloud.push())); ssh.host.active.delete('tester1');
  console.log('push     ', JSON.stringify(await cloud.push()));
  const l=cloud.readLink(); l.token='0'.repeat(64); fs.writeFileSync(path.join(dir,'cloud.json'),JSON.stringify(l));
  console.log('bad token', JSON.stringify(await cloud.push({force:true})), 'link gone:', !cloud.readLink());
  console.log('settings.json has no token:', !/token/.test(fs.readFileSync(path.join(dir,'settings.json'),'utf8')));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1)});
