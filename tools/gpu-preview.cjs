// Launch the opt-in transparent WebGL2 desktop shell with the runtime that
// ships with 1.2.1. Example: npm run gpu-preview -- --form Fire
const {spawn}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const root=path.join(__dirname,'..'),runtime=path.join(root,'runtime')
const dir=fs.readdirSync(runtime,{withFileTypes:true}).find(d=>d.isDirectory()&&d.name.startsWith('electron-'))
if(!dir)throw Error('Bundled Electron runtime not found')
const exe=path.join(runtime,dir.name,process.platform==='win32'?'electron.exe':'electron')
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE
const args=process.argv.slice(2),form=args.indexOf('--form')
if(form>=0&&args[form+1])env.LUX_GPU_FORM=args[form+1]
const main=path.join(root,'desktop','gpu-main.cjs'),child=spawn(exe,form>=0?[main,...args.slice(form+2)]:[main,...args],{cwd:root,env,stdio:'inherit'})
child.on('error',err=>{console.error(err);process.exitCode=1})
child.on('exit',(code,signal)=>{if(code)process.exitCode=code;else if(signal)process.exitCode=1})
