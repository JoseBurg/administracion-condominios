export const money = n => new Intl.NumberFormat('es-DO',{style:'currency',currency:'DOP',minimumFractionDigits:2}).format(Number(n)||0);
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santo_Domingo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const monthOf = d => d.slice(0,7)+'-01';
export const monthEnd = m => { const [y,n]=m.split('-').map(Number); return new Date(Date.UTC(y,n,0)).toISOString().slice(0,10); };
export const monthLabel = m => new Intl.DateTimeFormat('es-DO',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m+'T00:00:00Z'));
export const categories = {income:['Cuotas ordinarias','Cuotas extraordinarias','Mora','Otros ingresos'],expense:['Nómina','Electricidad','Agua','Gas','Gasoil','Basura','Ascensor','Seguridad','Limpieza','Reparaciones','Comisiones e impuestos','Otros gastos']};
export const typeLabel = {monthly:'Ordinaria',extra:'Extraordinaria',late:'Mora'};
export const chargeCategory = {monthly:'Cuotas ordinarias',extra:'Cuotas extraordinarias',late:'Mora'};
export const num = n => Math.round((Number(n)||0)*100)/100;
export const sum = a => num(a.reduce((s,n)=>s+Number(n||0),0));
export function paid(c,entries,cut='9999-12-31'){return sum(entries.filter(e=>e.active!==false&&e.charge_id===c.id&&e.entry_date<=cut).map(e=>e.amount));}
export function due(c,entries,cut){return Math.max(0,num(Number(c.amount)-paid(c,entries,cut)));}
export function summary(data,m){
 const end=monthEnd(m), s=data.settings, valid=s.opening_date<=end;
 const entries=data.entries.filter(e=>e.active!==false&&e.entry_date>=s.opening_date&&e.entry_date<=end);
 const current=entries.filter(e=>e.entry_date>=m), prev=entries.filter(e=>e.entry_date<m);
 const total=(a,k)=>sum(a.filter(e=>e.kind===k).map(e=>e.amount));
 const income=total(current,'income'),expense=total(current,'expense');
 const opening=valid?num(Number(s.opening_balance)+total(prev,'income')-total(prev,'expense')):0;
 const closing=num(opening+income-expense);
 const charges=data.charges.filter(c=>c.active!==false&&c.period===m), arrears=data.charges.filter(c=>c.active!==false&&c.period<m);
 const billed=sum(charges.map(c=>c.amount)), collected=sum(charges.map(c=>Math.min(Number(c.amount),paid(c,entries,end)))), pending=sum(charges.map(c=>due(c,entries,end))), overdue=sum(arrears.map(c=>due(c,entries,end)));
 const budgets=data.budgets.filter(b=>b.period===m);
 const remaining=k=>sum(budgets.filter(b=>b.kind===k).map(b=>Math.max(0,num(Number(b.amount)-sum(current.filter(e=>e.kind===k&&e.category===b.category).map(e=>e.amount))))));
 const budget_expense=sum(budgets.filter(b=>b.kind==='expense').map(b=>b.amount)), budget_other_income=sum(budgets.filter(b=>b.kind==='income').map(b=>b.amount));
 const remaining_expense=remaining('expense'),remaining_income=remaining('income');
 const by_category=[...new Set([...current.map(e=>e.kind+'|'+e.category),...budgets.map(b=>b.kind+'|'+b.category)])].map(k=>{const [kind,category]=k.split('|');return {kind,category,actual:sum(current.filter(e=>e.kind===kind&&e.category===category).map(e=>e.amount)),budget:sum(budgets.filter(b=>b.kind===kind&&b.category===category).map(b=>b.amount))};});
 return {valid,income,expense,net:num(income-expense),opening,closing,billed,collected,pending,overdue,budget_expense,budget_other_income,remaining_expense,remaining_income,forecast:num(closing+pending+remaining_income-remaining_expense),by_category};
}
export const csvCell=v=>{let s=String(v??'');if(/^[=+\-@\t\r]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};

export function uuid(){if(typeof crypto.randomUUID==="function")return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const x=Array.from(b,n=>n.toString(16).padStart(2,"0")).join("");return `${x.slice(0,8)}-${x.slice(8,12)}-${x.slice(12,16)}-${x.slice(16,20)}-${x.slice(20)}`;}
