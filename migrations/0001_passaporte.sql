-- Passaporte Filarmónico: base de dados D1 (binding PASSAPORTE_DB).
-- Aplicar: npx wrangler@4 d1 migrations apply afcl-passaporte --remote   (ou --local para testes)
-- Os dados pessoais (emails) vivem só aqui, nunca no repositório (que é público).

-- Quem tem passaporte. Conta obrigatória, identificada pelo email.
CREATE TABLE pessoas (
  id TEXT PRIMARY KEY,                 -- aleatório
  email TEXT NOT NULL UNIQUE,          -- em minúsculas
  nome TEXT,                           -- primeiro nome, opcional
  novidades INTEGER NOT NULL DEFAULT 0,-- consentimento para receber novidades da AFCL
  lingua TEXT NOT NULL DEFAULT 'pt',   -- 'pt' | 'en' (língua dos emails)
  privacidade_em TEXT NOT NULL,        -- quando aceitou a política de privacidade
  criado_em TEXT NOT NULL,
  atividade_em TEXT NOT NULL           -- última atividade: contas paradas 2 anos são apagadas
);

-- Sessões (cookie HttpOnly de 1 ano). Guarda-se só o hash do token.
CREATE TABLE sessoes (
  token_hash TEXT PRIMARY KEY,
  pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
  criado_em TEXT NOT NULL,
  expira_em TEXT NOT NULL
);
CREATE INDEX sessoes_pessoa ON sessoes(pessoa_id);

-- Leitura de um QR por quem ainda não tem sessão: fixa a hora da leitura
-- enquanto a pessoa confirma o email (24 h; 48 h se o envio do código ficou adiado).
CREATE TABLE leituras (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  lido_em TEXT NOT NULL,
  expira_em TEXT NOT NULL
);

-- Pedidos de código de acesso enviados por email.
CREATE TABLE pedidos (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  codigo_hash TEXT NOT NULL,
  nome TEXT,
  novidades INTEGER NOT NULL DEFAULT 0,
  lingua TEXT NOT NULL DEFAULT 'pt',
  leitura_id TEXT,                     -- leitura de QR a carimbar quando confirmar
  ip_hash TEXT NOT NULL,               -- só para limitar abusos (hash com segredo)
  envio TEXT NOT NULL,                 -- 'enviado' | 'adiado' | 'falhou'
  tentativas INTEGER NOT NULL DEFAULT 0,
  usado INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL,
  expira_em TEXT NOT NULL
);
CREATE INDEX pedidos_email ON pedidos(email, criado_em);
CREATE INDEX pedidos_ip ON pedidos(ip_hash, criado_em);
CREATE INDEX pedidos_envio ON pedidos(envio);

-- Carimbos: um por pessoa e concerto (ler o QR outra vez não repete).
CREATE TABLE carimbos (
  pessoa_id TEXT NOT NULL REFERENCES pessoas(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  ano INTEGER NOT NULL,
  filarmonica TEXT,                    -- null = carimbo especial (AFCL, FilarFest)
  lido_em TEXT NOT NULL,
  origem TEXT NOT NULL DEFAULT 'qr',   -- 'qr' | 'manual'
  PRIMARY KEY (pessoa_id, slug)
);
CREATE INDEX carimbos_slug ON carimbos(slug);
CREATE INDEX carimbos_ano ON carimbos(ano, filarmonica);

-- Contagem anónima por concerto: fica mesmo quando a conta é apagada.
CREATE TABLE contagens (
  slug TEXT PRIMARY KEY,
  ano INTEGER NOT NULL,
  total INTEGER NOT NULL DEFAULT 0
);

-- Emails enviados por dia (UTC), para respeitar o limite diário do Resend.
CREATE TABLE envios (
  dia TEXT PRIMARY KEY,
  total INTEGER NOT NULL DEFAULT 0,
  aviso INTEGER NOT NULL DEFAULT 0     -- 1 = a AFCL já foi avisada hoje
);

-- Quem entra na administração (além do Cloudflare Access): AFCL vê tudo, uma filarmónica só os seus.
CREATE TABLE administradores (
  email TEXT PRIMARY KEY,
  filarmonica TEXT                     -- null = AFCL (vê tudo)
);

-- Registo das ações manuais na administração.
CREATE TABLE auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quando TEXT NOT NULL,
  quem TEXT NOT NULL,
  acao TEXT NOT NULL,
  detalhe TEXT NOT NULL
);
