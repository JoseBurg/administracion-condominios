-- El propietario de estas tablas solo ejecuta migraciones.
create schema portico;
revoke all on schema portico from public;
set local search_path = portico, pg_catalog;
alter default privileges in schema portico revoke execute on functions from public;

create table buildings (
 id uuid primary key default gen_random_uuid(), name text not null, address text not null,
 starts date not null, opening bigint not null, closed date,
 check(extract(day from starts)=1 and (closed is null or closed>=starts))
);
create table units (
 building uuid references buildings not null, id uuid default gen_random_uuid(),
 label text not null, starts date not null, ends date, terms jsonb not null default '{}',
 primary key(building,id), unique(building,label), check (ends is null or ends>=starts)
);
create table rates (
 building uuid not null references buildings, unit uuid, since date not null, amount bigint,
 foreign key(building,unit) references units,
 unique nulls not distinct (building,unit,since),
 check ((unit is not null or amount is not null) and amount>0)
);
create table members (
 building uuid not null references buildings, email text not null, subject text,
 role text not null check(role in ('admin','owner')), units uuid[] not null default '{}', since date not null,
 primary key(building,email), check ((role='owner')=(cardinality(units)>0))
);
create index access_by_email on members(email);
create table entries (
 building uuid not null references buildings, id uuid not null,
 seq bigint generated always as identity, day date not null,
 description text not null, category text not null, amount bigint not null check(amount<>0),
 unit uuid, period date, fine bigint, author text not null,
 created_at timestamptz not null default now(), voided_at timestamptz, voided_by text, reason text,
 replaces uuid,
 primary key(building,id), foreign key(building,unit) references units,
 foreign key(building,replaces) references entries(building,id),
 check((category in ('Cuota','Cuota y mora','Mora')) = (unit is not null)),
 check((period is null) = (unit is null)),
 check((amount>0) = (category in ('Cuota','Cuota y mora','Mora','Devolución','Otros ingresos'))),
 check(fine is null or (category='Cuota y mora' and fine>0 and fine<amount))
);
create index ledger_by_date on entries(building,day,seq) where voided_at is null;
create index ledger_by_period on entries(building,period,unit) where voided_at is null;
create table opening_credits (
 building uuid not null, id uuid not null, unit uuid not null,
 amount bigint not null check(amount>0), fine bigint check(fine>0 and fine<amount),
 primary key(building,id), foreign key(building,unit) references units
);
create table fine_charges(
 building uuid not null, unit uuid not null, period date not null,
 amount bigint not null check(amount>=0),primary key(building,unit,period),
 foreign key(building,unit) references units
);
create table events (
 seq bigint generated always as identity primary key, building uuid not null references buildings,
 actor text not null, action text not null, detail jsonb not null, at timestamptz not null default clock_timestamp()
);
create index event_history on events(building,seq desc);
-- Sin permisos de lectura ni escritura sobre las tablas para el rol web.
revoke all on all tables in schema portico from public;
