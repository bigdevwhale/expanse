// node cdp.mjs <port> <file.js> : runs an async function body in the page of the test build and prints its result
import fs from 'fs';
const [,, port, file] = process.argv;
const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(), tab = tabs.find(t => /appassets/.test(t.url));
if (!tab) { console.log('no page', JSON.stringify(tabs)); process.exit(1); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((y, n) => { ws.onopen = y; ws.onerror = n; });
let id = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m); };
const send = (method, params) => new Promise(y => { wait.set(++id, y); ws.send(JSON.stringify({ id, method, params })); });
const r = await send('Runtime.evaluate', { expression: `(async()=>{${fs.readFileSync(file, 'utf8')}})()`, awaitPromise: true, returnByValue: true, userGesture: true });
console.log(JSON.stringify(r.result.exceptionDetails?.exception?.description ?? r.result.result.value, null, 1)); ws.close();
