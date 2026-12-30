import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import React from 'react';
import {renderToString} from 'react-dom/server';
import {resolveTournamentParticipants} from '../src/utils/tournamentEngine.js';
assert.equal(resolveTournamentParticipants(null),null);
assert.equal(resolveTournamentParticipants(undefined),null);
const event={id:'valid',rounds:[],status:'In Progress'};
assert.deepEqual(resolveTournamentParticipants(event),event);
const storage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
globalThis.localStorage=storage;globalThis.sessionStorage=storage;
globalThis.window={location:{pathname:'/admin',search:'',origin:'http://localhost'},localStorage:storage,sessionStorage:storage,matchMedia:()=>({matches:false})};
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const server=await createServer({root,server:{middlewareMode:true},appType:'custom'});
try {
 const {default:App}=await server.ssrLoadModule('/src/App.jsx');
 const fixture={data:{matchHistory:[],teamDatabase:[],playerDatabase:[],tournament:null,tournamentHistory:[],seasonStore:{version:22,activeSeasonId:null,seasons:[]},powerRankingSnapshots:[]}};
 const html=renderToString(React.createElement(App,{hostedBootstrap:fixture}));
 assert(html.includes('home-desk')&&html.includes('Create tournament'),'admin home renders without active tournament');
 if(process.env.REVIEW_PUBLIC_FILE){
  const live=JSON.parse(fs.readFileSync(process.env.REVIEW_PUBLIC_FILE));
  assert(renderToString(React.createElement(App,{hostedBootstrap:live})).includes('home-desk'));
 }
 console.log('✓ admin dashboard renders with no active tournament; valid tournaments still resolve');
} finally {await server.close();}
