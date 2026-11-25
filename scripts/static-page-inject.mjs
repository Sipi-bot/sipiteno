// Adds /static-page.css to committed static pages whose only CSS is /ux.css + /ux-polish.css (no inline <style>). Idempotent.
import fs from 'fs'; import {execSync} from 'child_process';
const files=execSync("git ls-files '*.html'").toString().split('\n').filter(f=>f&&!/^(public|embed|dist)\//.test(f));
let n=0;
for(const f of files){let s=fs.readFileSync(f,'utf8'); if(/<style/i.test(s)||s.includes('static-page.css')) continue;
 const links=(s.match(/<link[^>]+rel="stylesheet"[^>]*>/g)||[]); if(links.some(l=>!/\/ux(-polish)?\.css/.test(l))) continue;
 s=s.replace(/<\/head>/i,' <link rel="stylesheet" href="/static-page.css">\n <link rel="stylesheet" href="/ux-polish.css">\n</head>').replace(/(<link rel="stylesheet" href="\/ux-polish\.css">)([\s\S]*?<link rel="stylesheet" href="\/static-page\.css">)/,'$2');
 fs.writeFileSync(f,s); n++;}
console.log('static-page.css injected into',n,'files');
