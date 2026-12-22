create function portico.book(b portico.buildings, actor text, item jsonb, previous uuid, allow_duplicate boolean)
returns void language plpgsql set search_path = pg_catalog, portico, pg_temp as $$
declare
 u uuid := (item->>'unit')::uuid;
 day_paid date := (item->>'date')::date;
 applied date := ((item->>'period')||'-01')::date;
 val bigint := (item->>'amount')::bigint;
 cat text := item->>'category';
begin
 if day_paid<b.starts or day_paid>(now() at time zone 'America/Santo_Domingo')::date then raise exception 'P_PERIOD'; end if;
 if day_paid < b.closed+interval '1 month' then raise exception 'P_LOCKED';end if;
 if u is not null and not exists(select from units where building=b.id and id=u and
   (ends is null or applied<=ends) and (applied>=starts or applied<b.starts)) then raise exception 'P_UNIT';end if;
 if not allow_duplicate and exists (
  select from entries where building=b.id and voided_at is null and category=cat and amount=val and
   ((u is not null and unit=u and period=applied) or (u is null and day=day_paid and lower(description)=lower(item->>'description')))
 ) then raise exception 'P_DUP';end if;
 insert into entries(building,id,day,description,category,amount,unit,period,fine,author,replaces)
 values(b.id,(item->>'id')::uuid,day_paid,item->>'description',cat,val,u,applied,(item->>'fine')::bigint,actor,previous);
end $$;

-- Las operaciones de un edificio se serializan sobre su fila, no sobre toda la cartera.
create function portico.command(uid text, root_email text, cmd jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, portico, pg_temp as $$
declare
 actor text;
 is_root boolean;
 op text := cmd->>'op';
 bid uuid := (cmd->>'building')::uuid;
 b buildings;
 m members;
 s date := ((cmd->>'since')||'-01')::date;
 first_month date := ((cmd->>'starts')||'-01')::date;
 last_month date := ((cmd->>'ends')||'-01')::date;
 this_month date := date_trunc('month',now() at time zone 'America/Santo_Domingo')::date;
 u uuid := (cmd->>'unit')::uuid;
 val bigint := (cmd->>'amount')::bigint;
 target uuid := (cmd->>'target')::uuid;
 terms_month date := ((cmd->'terms'->>'since')||'-01')::date;
 fine_month date := ((cmd->>'month')||'-01')::date;
 allowed uuid[];
 item jsonb;
 detail jsonb:=cmd-'op'-'building';
 old_entry entries;
 invoice payables;
 cash_id uuid;
begin
 select lower(email) into actor from neon_auth."user" where id::text=uid and "emailVerified" is true;
 if actor is null then raise exception 'P_LOGIN';end if;
 is_root:=coalesce(actor=lower(root_email),false);
 if op='session' then
   update members set subject=uid where email=actor and subject is null;
   return jsonb_build_object('email',actor,'root',is_root,'buildings',array(
     select jsonb_build_object('id',x.id,'name',x.name,'address',x.address,
       'starts',to_char(greatest(x.starts,a.since),'YYYY-MM'),'opening',case when a.role='admin' then x.opening else 0 end,
       'closed',to_char(x.closed,'YYYY-MM'),'role',a.role)
     from buildings x join members a on x.id=a.building where a.subject=uid and a.email=actor order by x.name,x.id
   ));
 end if;
 if op='create' and is_root then
   if first_month>this_month then raise exception 'P_PERIOD';end if;
   insert into buildings(name,address,starts,opening) values(cmd->>'name',cmd->>'address',first_month,(cmd->>'opening')::bigint) returning id into bid;
   insert into members(building,email,subject,role,since) values(bid,actor,uid,'admin',first_month);
   insert into rates values(bid,null,first_month,val);
 else
   if op='view' then select * into b from buildings where id=bid;
   else select * into b from buildings where id=bid for update;end if;
   select * into m from members where building=bid and email=actor and subject=uid for share;
   if not found then raise exception 'P_ACCESS';end if;
   if op='view' then return read_period(b,m,cmd->>'period');end if;
   if m.role<>'admin' then raise exception 'P_ACCESS';end if;
   case op
   when 'paidBills' then
     return to_jsonb(array(select jsonb_build_object('id',id,'vendor',vendor,'concept',concept,'category',category,
       'amount',amount,'due',due,'notice',notice,'paidOn',paid_on,'entryId',entry_id)
       from payables where building=bid and paid_on is not null and due>=fine_month and due<fine_month+interval '1 month'));
   when 'addBills','editBill' then
     for item in select value from jsonb_array_elements(coalesce(cmd->'bills',jsonb_build_array(cmd->'bill'))) loop
       target:=(item->>'id')::uuid;
       if exists(select from payables where building=bid and id<>target and lower(vendor)=lower(item->>'vendor')
          and lower(concept)=lower(item->>'concept') and due=(item->>'due')::date) then raise exception 'P_BILL_DUP';end if;
       if op='editBill' then
         delete from payables where building=bid and id=target and paid_on is null returning * into invoice;
         if not found then raise exception 'P_STALE';end if;
         detail:=detail||jsonb_build_object('previous',to_jsonb(invoice));
       end if;
       insert into payables(building,id,vendor,concept,category,amount,due,notice) values
         (bid,target,item->>'vendor',item->>'concept',item->>'category',(item->>'amount')::bigint,(item->>'due')::date,(item->>'notice')::integer);
     end loop;
   when 'removeBill' then
     delete from payables where building=bid and id=target and paid_on is null returning * into invoice;
     if not found then raise exception 'P_STALE';end if;
     detail:=detail||jsonb_build_object('previous',to_jsonb(invoice));
   when 'payBill' then
     select * into invoice from payables where building=bid and id=target and paid_on is null and amount=val;
     if not found then raise exception 'P_STALE';end if;
     cash_id:=gen_random_uuid();
     item:=jsonb_build_object('id',cash_id,'billId',target,'date',cmd->>'date','amount',-val,'category',invoice.category,
       'description',invoice.vendor||' · '||invoice.concept||' · '||to_char(invoice.due,'YYYY-MM-DD'));
     perform book(b,actor,item,null,false);
     update payables set entry_id=cash_id,paid_on=(cmd->>'date')::date where building=bid and id=target;
     detail:=detail||jsonb_build_object('entry',item);
   when 'rename' then
     update buildings set name=cmd->>'name',address=cmd->>'address' where id=bid;
   when 'unit' then
     if first_month<b.starts or first_month<=b.closed then raise exception 'P_PERIOD';end if;
     insert into units(building,label,starts) values(bid,upper(cmd->>'label'),first_month) returning id into u;
     if val is not null then insert into rates values(bid,u,first_month,val);end if;
     detail:=detail||jsonb_build_object('unit',u);
   when 'changeUnit' then
     if last_month<b.closed or exists(select from entries where building=bid and unit=u and period>last_month and voided_at is null)
       then raise exception 'P_PERIOD';end if;
     update units set label=upper(cmd->>'label'),ends=last_month where building=bid and id=u and (ends is null or ends>=b.closed or b.closed is null);
     if not found then raise exception 'P_UNIT'; end if;
   when 'setFine' then
     if fine_month<=b.closed then raise exception 'P_LOCKED';end if;
     if fine_month>this_month or not exists(select from units where building=bid and id=u and starts<=fine_month and (ends is null or ends>=fine_month)) then raise exception 'P_PERIOD';end if;
     detail:=detail||jsonb_build_object('previous',(select amount from fine_charges where building=bid and unit=u and period=fine_month));
     if val is null then
       delete from fine_charges where building=bid and unit=u and period=fine_month;
       if not found then raise exception 'P_STALE';end if;
     else
       insert into fine_charges values(bid,u,fine_month,val)
       on conflict(building,unit,period) do update set amount=excluded.amount;
     end if;
   when 'rate' then
     if s<greatest(b.starts,this_month) or s<=b.closed then raise exception 'P_RATE';end if;
     if u is not null and not exists(select from units where building=bid and id=u and starts<=s and (ends is null or ends>=s)) then raise exception 'P_UNIT';end if;
     insert into rates values(bid,u,s,val)
       on conflict(building,unit,since) do update set amount=excluded.amount;
   when 'grant','revoke' then
     if cmd->>'email'=actor or cmd->>'email'=lower(root_email) then raise exception 'P_PROTECTED'; end if;
     if op='revoke' then delete from members where building=bid and email=cmd->>'email';
     else
       allowed:=array(select distinct unnest_item::uuid from jsonb_array_elements_text(cmd->'units') ulist(unnest_item));
       if s>this_month then raise exception 'P_PERIOD';end if;
       if cardinality(allowed)<>(select count(*) from units where building=bid and id=any(allowed)) then raise exception 'P_UNIT';end if;
       insert into members(building,email,role,units,since)
       values(bid,cmd->>'email',cmd->>'role',allowed,case when cmd->>'role'='admin' then b.starts else greatest(s,b.starts) end)
       on conflict(building,email) do update set role=excluded.role,units=excluded.units,since=excluded.since;
     end if;
   when 'post' then
     for item in select value from jsonb_array_elements(cmd->'entries') loop
       perform book(b,actor,item,null,coalesce((cmd->>'allowDuplicate')::boolean,false));
     end loop;
     detail:=jsonb_build_object('ids',array(select j->>'id' from jsonb_array_elements(cmd->'entries') j));
   when 'opening' then
     if b.closed is not null then raise exception 'P_LOCKED';end if;
     if not exists(select from units where building=bid and id=u and starts=b.starts) then raise exception 'P_UNIT';end if;
     insert into opening_credits values(bid,gen_random_uuid(),u,val,null) returning id into target;
     detail:=detail||jsonb_build_object('credit',target);
   when 'removeOpening' then
     if b.closed is not null then raise exception 'P_LOCKED';end if;
     delete from opening_credits where building=bid and id=target returning to_jsonb(opening_credits.*) into item;
     if not found then raise exception 'P_STALE';end if;
     detail:=detail||jsonb_build_object('previous',item);
   when 'correct' then
     select * into old_entry from entries where building=bid and id=target and voided_at is null;
     if not found then raise exception 'P_STALE';end if;
     if old_entry.day < b.closed+interval '1 month' then raise exception 'P_LOCKED';end if;
     update payables set entry_id=null,paid_on=null where building=bid and entry_id=target;
     if found and jsonb_typeof(cmd->'entry')='object' then raise exception 'P_BILL_LINK';end if;
     if (cmd->>'inOpening')::boolean then
       if b.closed is not null then raise exception 'P_LOCKED';end if;
       if old_entry.day>=b.starts+interval '1 month' or old_entry.period is distinct from b.starts or
         not (old_entry.category='Cuota' or (old_entry.category='Cuota y mora' and old_entry.fine is not null))
         then raise exception 'P_PERIOD';end if;
       insert into opening_credits values(bid,target,old_entry.unit,old_entry.amount,old_entry.fine);
       op:='moveOpening';
     end if;
     update entries set voided_at=now(),voided_by=actor,reason=cmd->>'reason' where building=bid and id=target;
     if jsonb_typeof(cmd->'entry')='object' then perform book(b,actor,cmd->'entry',target,false);end if;
     detail:=detail||jsonb_build_object('previous',to_jsonb(old_entry));
   when 'close' then
     s:=((cmd->>'through')||'-01')::date;
     if s>=this_month or s<b.starts or s<=b.closed then raise exception 'P_PERIOD'; end if;
     update buildings set closed=s where id=bid;
   else raise exception 'P_ACCESS';
   end case;
   if op in ('unit','changeUnit') and terms_month is not null then
     update units set terms=terms||jsonb_build_object(cmd->'terms'->>'since',(cmd->'terms')-'since')
       where building=bid and id=u and terms_month>=starts and (ends is null or ends>=terms_month)
         and (b.closed is null or terms_month>b.closed);
     if not found then raise exception 'P_PERIOD';end if;
   end if;
 end if;
 insert into events(building,actor,action,detail) values(bid,actor,op,detail);
 return jsonb_build_object('id',bid);
end $$;

revoke all on all functions in schema portico from public;
grant usage on schema portico to portico_web;
grant execute on function portico.command(text,text,jsonb) to portico_web;
