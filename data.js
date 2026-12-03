import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './config.js';
import {demoData} from './demo.js';
import {summary,uuid} from './model.js';
export const online=Boolean(SUPABASE_URL&&SUPABASE_PUBLISHABLE_KEY);
let client;
const key='carlitin-demo-v1';
let demo=(()=>{try{return JSON.parse(localStorage.getItem(key))||demoData();}catch{return demoData();}})();
const persist=()=>{try{localStorage.setItem(key,JSON.stringify(demo));}catch{ /* El navegador puede bloquear almacenamiento local; la demo conserva los cambios en memoria. */ }};
const checked=({data,error})=>{if(error)throw new Error(error.message);return data;};
export async function init(){if(online){const {createClient}=await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm');client=createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY);}}
export async function session(){return online?checked(await client.auth.getSession()).session:null;}
export async function login(email,password){return checked(await client.auth.signInWithPassword({email,password}));}
export async function logout(){if(online)checked(await client.auth.signOut());}
export async function profile(id){return checked(await client.from('profiles').select('*').eq('id',id).maybeSingle());}
async function all(table){let out=[],start=0;for(;;){const r=checked(await client.from(table).select('*').order('id').range(start,start+499));out.push(...r);if(r.length<500)return out;start+=500;}}
export async function load(role,apt){if(online){const [apartments,charges,entries,budgets,settings]=await Promise.all(['apartments','charges','entries','budgets','settings'].map(all));if(!settings.length)throw Error('No se encontró la configuración inicial.');return {apartments,charges,entries,budgets,settings:settings[0]};}const d=structuredClone(demo);if(role==='owner'){d.apartments=d.apartments.filter(a=>a.id===apt);d.charges=d.charges.filter(c=>c.apartment_id===apt&&c.active);d.entries=d.entries.filter(e=>e.active&&(e.apartment_id===apt||e.shared&&!e.apartment_id));}return d;}
export async function monthSummary(m){return online?checked(await client.rpc('month_summary',{p_month:m})):summary(demo,m);}
export async function save(table,row){if(online){const exists=row.id;return checked(await (exists?client.from(table).update(row).eq('id',row.id):client.from(table).insert(row)).select().single());}const a=table==='settings'?[demo.settings]:demo[table];const id=row.id||uuid();const i=a.findIndex(r=>r.id===id);const next={...(i>=0?a[i]:{}),...row,id};if(table==='settings')demo.settings=next;else if(i>=0)a[i]=next;else a.push(next);persist();return next;}
export async function insertMany(table,rows){if(!rows.length)return;if(online)return checked(await client.from(table).insert(rows));demo[table].push(...rows.map(r=>({...r,id:uuid()})));persist();}
export async function upload(id,file){if(!online)throw Error('Los comprobantes se guardan únicamente en el proyecto Supabase real.');const ext={ 'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];if(!ext||file.size>10485760)throw Error('Utiliza PDF, JPG, PNG o WEBP de hasta 10 MB.');const path=`${id}/${uuid()}.${ext}`;checked(await client.storage.from('receipts').upload(path,file,{contentType:file.type}));return path;}
export async function removeReceipt(path){if(online&&path)checked(await client.storage.from('receipts').remove([path]));}
export async function receiptUrl(path){return checked(await client.storage.from('receipts').createSignedUrl(path,90)).signedUrl;}
export async function createEntry(row){if(online)return checked(await client.from('entries').insert(row).select().single());const next={...row,id:row.id||uuid()};demo.entries.push(next);persist();return next;}
