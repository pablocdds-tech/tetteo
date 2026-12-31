-- PROPOSTA de esquema (PostgreSQL). Nada disto foi criado em banco algum.
-- Pensado para multiempresa, multimarca e multiunidade, como o Tetteo.

create table marca (
  id uuid primary key, empresa_id uuid not null, nome text not null, slogan text,
  dominio text unique, tema jsonb not null default '{}', textos jsonb not null default '{}',
  redes jsonb not null default '{}', apoio jsonb not null default '{}', barra_fixa boolean not null default true
);
create table unidade (
  id uuid primary key, marca_id uuid not null references marca, ordem int not null default 0, ativa boolean not null default true,
  nome text not null, regiao text, foto text, selo text, inauguracao int, servicos text[] not null default '{}',
  fuso_horario text not null default 'America/Fortaleza', canais jsonb not null default '{}', chave_metricas text
);
create table horario_semanal (
  unidade_id uuid not null references unidade, dia smallint not null check (dia between 0 and 6),
  servico text not null check (servico in ('salao','delivery','retirada')), abre time not null, fecha time not null
);
create table data_especial (
  id uuid primary key, marca_id uuid not null references marca, unidade_id uuid references unidade, -- nulo = todas as unidades
  data date not null, tipo text not null check (tipo in ('fechado','horario')), intervalos jsonb, mensagem text
);
create table pausa (unidade_id uuid primary key references unidade, ativa boolean not null, ate timestamptz, mensagem text);
create table mensagem_mascote (
  id uuid primary key, marca_id uuid not null references marca, texto text not null, gatilho text not null, secao text, unidade_id uuid references unidade,
  prioridade int not null default 0, duracao_ms int, repeticao_min_ms int, horario_de time, horario_ate time, data_inicio date, data_fim date, acao text
);
create table sugestao (
  id uuid primary key, marca_id uuid not null references marca, criado_em timestamptz not null default now(),
  nome text not null, texto text not null, status text not null default 'nova', resposta text, respondido_em timestamptz
);
create table evento (
  id bigserial primary key, marca_id uuid not null references marca, quando timestamptz not null default now(), evento text not null,
  unidade text, secao text, botao text, origem text, midia text, campanha text, dispositivo text
); -- sem IP, nome ou telefone
create table pedido_evento ( -- alimenta os indicadores; origem: Saipos ou Tetteo
  id text primary key, unidade_id uuid not null references unidade, tipo text not null, cancelado boolean not null default false, agendado boolean not null default false,
  criado_em timestamptz, aceito_em timestamptz, pronto_em timestamptz, saiu_em timestamptz, entregue_em timestamptz
);
-- Reservas (não implementado). 30 mesas é só o valor inicial do Vitaliano: é dado, não código.
create table mesa (id uuid primary key, unidade_id uuid not null references unidade, nome text not null, lugares int not null, ambiente text, agrupavel_com uuid[]);
create table regra_reserva (
  unidade_id uuid primary key references unidade, ocupacao_media_min int not null, intervalo_min int not null,
  limite_simultaneo int, tolerancia_atraso_min int, antecedencia_max_dias int
);
create table bloqueio_reserva (id uuid primary key, unidade_id uuid not null references unidade, inicio timestamptz not null, fim timestamptz not null, motivo text);
create table reserva (
  id uuid primary key, codigo text unique not null, unidade_id uuid not null references unidade, inicio timestamptz not null, pessoas int not null,
  mesas uuid[] not null default '{}', nome text not null, telefone text not null, motivo text, observacoes text,
  status text not null default 'pendente', -- pendente, confirmada, cancelada, compareceu, nao_compareceu
  confirmada_por_whatsapp_em timestamptz, criado_em timestamptz not null default now()
);
-- Candidaturas (não implementado): dado pessoal sensível; acesso restrito e prazo de guarda definido.
create table candidatura (
  id uuid primary key, marca_id uuid not null references marca, unidade_id uuid references unidade, cargo text, nome text not null, telefone text not null,
  curriculo_arquivo text, consentimento_em timestamptz not null, status text not null default 'nova', criado_em timestamptz not null default now()
);
