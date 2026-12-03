// Ejemplo ficticio: no es una importación ni un estado de cuenta oficial.
export function demoData(){
 const fees={'2A':7700,'2C':8300,'3A':6900,'3B':6900,'3C':8300,'4A':6900,'4B':6900,'4C':8300,'5A':6900,'5B':6900,'5C':8300,'6A':9700,'6B':9700,'6C':8300};
 const apartments=Object.entries(fees).map(([code,monthly_fee])=>({id:code,code,monthly_fee,active:true,owner_name:''}));
 const charges=apartments.flatMap(a=>['2026-10-01','2026-11-01'].map(period=>({id:`${a.id}-${period}`,apartment_id:a.id,period,kind:'monthly',description:'Cuota ordinaria',amount:a.monthly_fee,active:true})));
 const entries=apartments.slice(0,10).map((a,i)=>({id:`p${i}`,entry_date:`2026-10-${String(i+2).padStart(2,'0')}`,kind:'income',category:'Cuotas ordinarias',description:'Pago de cuota',amount:a.monthly_fee,charge_id:`${a.id}-2026-10-01`,apartment_id:a.id,shared:false,active:true}));
 entries.push(...[['Nómina','Pago de nómina',19755],['Electricidad','Servicio eléctrico',7200],['Gas','Factura de gas',10890],['Limpieza','Insumos de limpieza',2850],['Reparaciones','Revisión de cámaras',1000]].map(([category,description,amount],i)=>({id:`e${i}`,entry_date:`2026-10-${15+i}`,kind:'expense',category,description,amount,shared:category!=='Nómina',active:true})));
 const budgets=[['Nómina',39510],['Electricidad',7500],['Gas',11000],['Gasoil',12000],['Limpieza',3000],['Reparaciones',5000]].map(([category,amount],i)=>({id:`b${i}`,period:'2026-10-01',kind:'expense',category,amount}));
 return {apartments,charges,entries,budgets,settings:{id:1,opening_date:'2026-10-01',opening_balance:2731.85}};
}
