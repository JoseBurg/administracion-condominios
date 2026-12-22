-- Función interna. El punto de entrada valida la identidad y pasa su membresía real.
create function portico.read_period(b portico.buildings, m portico.members, p text)
returns jsonb language plpgsql set search_path = pg_catalog, portico, pg_temp as $$
declare
 yr boolean := length(p)=4;
 first_day date := (p || case when yr then '-01-01' else '-01' end)::date;
 last_day date := (first_day + case when yr then interval '1 year' else interval '1 month' end)::date;
 is_admin boolean := m.role='admin';
 result jsonb;
begin
 if not is_admin and last_day<=m.since then raise exception 'P_ACCESS'; end if;
 first_day:=greatest(first_day,b.starts,case when not is_admin then m.since else b.starts end);
 if first_day>=last_day then raise exception 'P_PERIOD'; end if;
 with
 visible as (
   select * from units where building=b.id and (is_admin or id=any(m.units))
 ),
 cash as (
   select * from entries where building=b.id and day>=first_day and day<last_day and voided_at is null
 ),
 movements as (
   select id,day,seq,unit,amount,category,fine,period,
    case when is_admin then description else category end as description
   from cash where is_admin or (unit=any(m.units) and period>=m.since)
 ),
 actual as (
   select case when yr then to_char(day,'YYYY-MM') else to_char(day,'YYYY-MM-DD') end as key,
     sum(greatest(amount,0)) as income, -sum(least(0,amount)) as expense
   from cash group by 1
 ),
 series as (
   select * from actual where not yr
   union all
   select to_char(d,'YYYY-MM'),coalesce(a.income,0),coalesce(a.expense,0)
   from generate_series(first_day::timestamp,least((last_day-1)::timestamp,now() at time zone 'America/Santo_Domingo'),interval '1 month') s(d)
   left join actual a on a.key=to_char(d,'YYYY-MM')
   where yr
 ),
 parts as (
   select case when fine is not null then 'Cuota' else category end as category,
     amount-coalesce(fine,0) as amount from cash
   union all
   select 'Mora',fine from cash where fine is not null
 ),
 groups as (
   select category as key,sum(greatest(amount,0)) as income,-sum(least(0,amount)) as expense
   from parts group by 1
 ),
 dues as (
   select u.id as unit,d::date as mon,
    coalesce((select amount from rates where building=b.id and unit=u.id and since<=d order by since desc limit 1),
             (select amount from rates where building=b.id and unit is null and since<=d order by since desc limit 1)) as expected
   from visible u cross join generate_series(first_day::timestamp,(last_day-1)::timestamp, interval '1 month') s(d)
   where d>=u.starts and (u.ends is null or d<=u.ends)
     and (not yr or d<=now() at time zone 'America/Santo_Domingo')
 ),
 opening_payments as (
   select unit,sum(amount-coalesce(fine,0)) as paid,sum(coalesce(fine,0)) as fine,
     jsonb_agg(jsonb_build_object('id',id,'unit',unit,'amount',amount,'fine',fine) order by id) as credits
   from opening_credits where building=b.id and first_day=b.starts and (is_admin or unit=any(m.units)) group by unit
 ),
 applied as (
   select e.unit,e.period,
     jsonb_agg(jsonb_build_object('date',day,'value',amount-coalesce(fine,0)))
       filter(where category='Cuota' or fine is not null) as installments,
     sum(case when category='Cuota' then amount when fine is not null then amount-fine else 0 end) as paid,
     sum(case when category='Mora' then amount else coalesce(fine,0) end) as fine,
     sum(case when category='Cuota y mora' and fine is null then amount else 0 end) as pending,
     sum(case when day<period and category<>'Mora' then amount-coalesce(fine,0) else 0 end) as early,
     sum(case when day>=period+interval '1 month' and category<>'Mora' then amount-coalesce(fine,0) else 0 end) as late
   from entries e where e.building=b.id and e.period>=first_day and e.period<last_day and e.voided_at is null
     and (is_admin or (e.unit=any(m.units) and e.day>=m.since))
   group by e.unit,e.period
 )
 select jsonb_build_object(
   'from',first_day,'until',last_day-1,'role',m.role,
   'opening',b.opening+coalesce((select sum(amount) from entries where building=b.id and day<first_day and voided_at is null),0),
   'units',array(select jsonb_build_object('id',id,'label',label,'starts',to_char(starts,'YYYY-MM'),'ends',to_char(ends,'YYYY-MM'),'terms',terms) from visible order by length(label),label),
   'payables',array(select jsonb_build_object('id',id,'vendor',vendor,'concept',concept,'category',category,
     'amount',amount,'due',due,'notice',notice,'paidOn',paid_on,'entryId',entry_id)
     from payables where building=b.id and is_admin and paid_on is null),
   'entries',array(select jsonb_build_object('id',id,'date',day,'unit',unit,'amount',amount,'description',description,'category',category,'fine',fine,'period',to_char(period,'YYYY-MM'))
     || coalesce((select jsonb_build_object('billId',p.id) from payables p where is_admin and p.building=b.id and p.entry_id=movements.id),'{}'::jsonb)
     from movements order by day desc,seq desc),
   'buckets',array(select to_jsonb(s) from series s order by key),
   'groups',array(select to_jsonb(g) from groups g order by g.expense+g.income desc),
   'dues',array(select jsonb_build_object('unit',d.unit,'month',to_char(mon,'YYYY-MM'),'expected',expected,
     'installments',coalesce(a.installments,'[]'::jsonb),'manual',f.amount,
     'paid',coalesce(a.paid,0)+coalesce(o.paid,0),'fine',coalesce(a.fine,0)+coalesce(o.fine,0),'pending',coalesce(a.pending,0),
     'early',coalesce(a.early,0)+coalesce(o.paid,0),'late',coalesce(a.late,0),'openingCredits',coalesce(o.credits,'[]'::jsonb))
     from dues d left join applied a on a.unit=d.unit and a.period=d.mon
     left join opening_payments o on d.unit=o.unit and d.mon=b.starts
     left join fine_charges f on f.building=b.id and f.unit=d.unit and f.period=d.mon order by mon desc,d.unit),
   'rates',array(select jsonb_build_object('unit',unit,'since',to_char(since,'YYYY-MM'),'amount',amount) from rates where building=b.id and is_admin order by since desc,unit nulls first),
   'members',array(select jsonb_build_object('email',email,'role',role,'since',to_char(since,'YYYY-MM'),'units',units,'bound',subject is not null) from members where building=b.id and is_admin order by role,email),
   'history',array(select jsonb_build_object('actor',actor,'at',at,'action',action,'detail',detail) from events where building=b.id and is_admin order by seq desc limit 100)
 ) into result;
 return result;
end $$;
