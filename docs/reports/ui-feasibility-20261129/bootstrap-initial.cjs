const fs=require('node:fs/promises');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const { _electron }=require('C:/Users/bagma/AppData/Local/npm-cache/_npx/41b79885fbdb2a18/node_modules/playwright');
const root='C:/Users/bagma/AppData/Local/Temp/selfreview-ui-resume-20261129';
const artifacts='C:/Users/bagma/Documents/SelfReview-VSCode/docs/reports/ui-feasibility-20261129';
const source='C:/Users/bagma/Documents/SelfReview-VSCode-worktrees/foundation';
function run(args,cwd){const r=cp.spawnSync(args[0],args.slice(1),{cwd,encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error('Fixture command failed: '+args[0]+': '+r.stderr);return r.stdout.trim();}
async function hash(p){return crypto.createHash('sha256').update(await fs.readFile(p)).digest('hex');}
(async()=>{let app;let window;let video;const result={kind:'real-vscode-foundation-smoke',productEvidence:true,finalFeatureVerification:false,source,startedAt:new Date().toISOString(),status:'failed',actions:[],console:[]};
try{
 await fs.mkdir(root,{recursive:true});await fs.mkdir(artifacts,{recursive:true});
 const extension=path.join(root,'extension-snapshot');await fs.mkdir(extension,{recursive:true});
 for(const name of ['package.json','LICENSE','extension-icon.png','out','media'])await fs.cp(path.join(source,name),path.join(extension,name),{recursive:true});
 result.sourceCommit=run(['git','rev-parse','HEAD'],source);result.sourceDirty=run(['git','status','--short'],source);result.extensionBundleSha256=await hash(path.join(extension,'out/extension.js'));result.webviewBundleSha256=await hash(path.join(extension,'media/webview.js'));result.lockfileSha256=await hash(path.join(source,'package-lock.json'));
 const fixture=path.join(root,'fixture');await fs.mkdir(fixture,{recursive:true});
 try{await fs.access(path.join(fixture,'.git'));}catch{run(['git','init','--initial-branch=main'],fixture);run(['git','config','user.name','Review Fixture'],fixture);run(['git','config','user.email','review@example.test'],fixture);await fs.writeFile(path.join(fixture,'sample.ts'),'export function greet(name: string): string {\n  return `Hello ${name}`;\n}\n');run(['git','add','sample.ts'],fixture);run(['git','commit','-m','test: initialize review fixture'],fixture);}
 await fs.writeFile(path.join(fixture,'sample.ts'),'export function greet(name: string): string {\n  return `Hello, ${name.trim()}!`;\n}\n');
 const profile=path.join(root,'profile'),extensions=path.join(root,'extensions');await fs.mkdir(path.join(profile,'User'),{recursive:true});await fs.mkdir(extensions,{recursive:true});
 await fs.writeFile(path.join(profile,'User/settings.json'),JSON.stringify({'telemetry.telemetryLevel':'off','update.mode':'none','extensions.autoCheckUpdates':false,'extensions.autoUpdate':false,'workbench.startupEditor':'none','window.titleBarStyle':'custom','workbench.colorTheme':'Default Dark Modern'}));
 result.vscodeVersion=JSON.parse(await fs.readFile('C:/Users/bagma/AppData/Local/Programs/Microsoft VS Code/661626d0e7/resources/app/package.json','utf8')).version;
 app=await _electron.launch({executablePath:'C:/Users/bagma/AppData/Local/Programs/Microsoft VS Code/Code.exe',args:['--new-window','--user-data-dir='+profile,'--extensions-dir='+extensions,'--skip-welcome','--skip-release-notes','--extensionDevelopmentPath='+extension,fixture],recordVideo:{dir:path.join(artifacts,'video'),size:{width:1440,height:900}},timeout:30000});
 window=await app.firstWindow({timeout:20000});window.on('pageerror',e=>result.console.push(String(e.message)));window.on('console',m=>{if(m.type()==='error')result.console.push(m.text().slice(0,1000));});video=window.video();
 await window.waitForFunction(()=>document.title.includes('fixture'),{timeout:30000});result.windowTitle=await window.title();
 await window.screenshot({path:path.join(artifacts,'01-workbench.png')});result.actions.push('Actual workbench loaded');
 const trustButton=window.getByRole('button',{name:/Yes, I trust the authors/});
 if(await trustButton.count()){await trustButton.click();result.actions.push('Trusted generated fixture via normal trust dialog');}
 else {result.workbenchText=(await window.locator('body').innerText()).slice(0,7000);}
 await window.keyboard.press('Control+Shift+P');await window.keyboard.type('SelfReview: Open Review');
 await window.getByRole('option',{name:/SelfReview: Open Review/}).first().waitFor({timeout:15000});
 await window.keyboard.press('Enter');result.actions.push('Invoked contributed command through command palette');
 let reviewFrame;
 for(let attempt=0;attempt<50;attempt++){
  for(const frame of window.frames()){try{if(await frame.getByRole('heading',{name:'SelfReview',exact:true}).count()){reviewFrame=frame;break;}}catch{}}
  if(reviewFrame)break;
  await new Promise(r=>setTimeout(r,200));
 }
 if(!reviewFrame)throw Error('SelfReview heading not found in real webview');
 await reviewFrame.getByRole('heading',{name:'SelfReview',exact:true}).waitFor({state:'visible',timeout:15000});
 result.webviewText=await reviewFrame.locator('body').innerText();result.frameUrlScheme=new URL(reviewFrame.url()).protocol;
 await window.screenshot({path:path.join(artifacts,'02-selfreview-shell.png')});result.actions.push('Rendered actual SelfReview Svelte webview heading');
 result.status='passed';
}catch(e){result.error=String(e.stack||e).slice(0,6500);if(window){try{result.failureText=(await window.locator('body').innerText()).slice(0,7000);await window.screenshot({path:path.join(artifacts,'failure.png')});}catch{}}}
finally{if(app)await app.close();if(video){try{result.videoPath=await video.path();result.videoBytes=(await fs.stat(result.videoPath)).size;}catch(e){result.videoError=String(e.message);}}result.finishedAt=new Date().toISOString();await fs.writeFile(path.join(artifacts,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(result.status!=='passed')process.exitCode=1;}})();
