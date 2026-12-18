// npm run passaporte:dev — testa o Passaporte Filarmónico localmente.
// Compila o site, prepara a base D1 local, regista um administrador de teste,
// mostra os links dos QR e arranca o Worker em http://localhost:8787.
// Os códigos de acesso aparecem neste terminal (não se enviam emails).
//
// npm run passaporte:demo (= --edicao 2025) — simula edições anteriores já preenchidas: compila com os
// concertos desde esse ano como se tivesse havido passaporte (2025 com um concerto de teste por filarmónica,
// para um passaporte completo; 2026 com os concertos reais) e cria a conta demo@teste.local com todos
// esses concertos carimbados, mais alguns da edição em curso (para ver «Os meus passaportes»).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { codigoConcerto } from '../worker/passaporte/util.js';

const CONFIG = 'wrangler.dev.jsonc';
const iEdicao = process.argv.indexOf('--edicao');
const EDICAO_DEMO = iEdicao > 0 ? Number(process.argv[iEdicao + 1]) : null;
if (EDICAO_DEMO !== null && !(EDICAO_DEMO >= 2000 && EDICAO_DEMO <= 2100)) {
  console.error('Use --edicao com um ano, por exemplo: --edicao 2026');
  process.exit(1);
}
const EMAIL_DEMO = 'demo@teste.local';
const PORTA = Number(process.env.PORTA) || 8787; // PORTA=8788 npm run passaporte:dev, se a 8787 estiver ocupada
const VARS = '.dev.vars';
const PADRAO = `# Só para testes locais (npm run passaporte:dev). Não vai para o git.
AMBIENTE=dev
PASSAPORTE_SEGREDO=segredo-de-teste
DEV_ADMIN_EMAIL=eu@teste.local
# Simula a hora (UTC) para o QR estar dentro da janela do concerto. Apague a linha para usar a hora real.
AGORA_TESTE=2027-01-10T11:30:00Z
`;

const wrangler = (args, opcoes = {}) =>
  spawnSync('npx', ['--yes', 'wrangler@4', ...args, '-c', CONFIG], { stdio: 'inherit', ...opcoes });

function passo(titulo) {
  console.log(`\n\x1b[36m▸ ${titulo}\x1b[0m`);
}

// 1. Variáveis locais: cria .dev.vars na primeira vez; depois respeita o que lá estiver.
if (!existsSync(VARS)) {
  writeFileSync(VARS, PADRAO);
  passo(`Criei ${VARS} com valores de teste`);
}
const vars = Object.fromEntries(
  readFileSync(VARS, 'utf8').split('\n').filter((l) => /^\s*[A-Z_]+=/.test(l)).map((l) => {
    const i = l.indexOf('=');
    return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
  }),
);
if (vars.AMBIENTE !== 'dev' || !vars.PASSAPORTE_SEGREDO) {
  console.error(`${VARS} precisa de AMBIENTE=dev e PASSAPORTE_SEGREDO. Apague o ficheiro para o recriar.`);
  process.exit(1);
}

// 2. Compilar o site (o Worker serve dist/ e lê dist/passaporte/concertos.json).
// PASSAPORTE_TESTE junta concertos fictícios de filarmónicas (src/lib/passaporte.ts), só nesta compilação local.
// Com --edicao, compila antes essa edição com os concertos reais (sem os de teste).
passo(EDICAO_DEMO ? `A compilar o site (com edições simuladas desde ${EDICAO_DEMO} e concertos de teste)` : 'A compilar o site (com concertos de teste das filarmónicas)');
const ambiente = EDICAO_DEMO ? { PASSAPORTE_PRIMEIRA: String(EDICAO_DEMO), PASSAPORTE_TESTE: 'true' } : { PASSAPORTE_TESTE: 'true' };
if (spawnSync('npm', ['run', 'build', '--silent'], { stdio: 'inherit', env: { ...process.env, ...ambiente } }).status !== 0) process.exit(1);

// 3. Base de dados local: migrações (só aplica as que faltam) e administrador de teste.
passo('A preparar a base de dados local');
if (wrangler(['d1', 'migrations', 'apply', 'afcl-passaporte', '--local']).status !== 0) process.exit(1);
if (vars.DEV_ADMIN_EMAIL) {
  const email = vars.DEV_ADMIN_EMAIL.toLowerCase().replace(/'/g, "''");
  wrangler(['d1', 'execute', 'afcl-passaporte', '--local', '--command', `INSERT OR IGNORE INTO administradores (email, filarmonica) VALUES ('${email}', NULL)`], { stdio: 'ignore' });
}

// 4. Links dos QR (o que cada cartaz contém), para abrir no navegador.
const { concertos, edicao } = JSON.parse(readFileSync('dist/passaporte/concertos.json', 'utf8'));

// Edição simulada: conta de demonstração com todos os concertos dessa edição carimbados,
// à hora de início de cada um (ou a meio do dia, se só se conhece a data), e três da edição em curso.
const EM_CURSO_DEMO = ['concerto-ano-novo-2027', 'teste-maceira', 'teste-pousos'];
if (EDICAO_DEMO) {
  const demo = concertos.filter((c) => c.ano < edicao || EM_CURSO_DEMO.includes(c.slug));
  const q = (v) => (v === null ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
  const agora = new Date().toISOString();
  const id = `demo-${EDICAO_DEMO}`;
  const sql = [
    `INSERT OR IGNORE INTO pessoas (id, email, nome, novidades, lingua, privacidade_em, criado_em, atividade_em) VALUES (${q(id)}, ${q(EMAIL_DEMO)}, 'Joana', 0, 'pt', ${q(agora)}, ${q(agora)}, ${q(agora)})`,
    ...demo.map((c) => {
      const lido = new Date(c.inicio ? new Date(c.abre).getTime() + 3600_000 : new Date(c.abre).getTime() + 12 * 3600_000).toISOString();
      return `INSERT OR REPLACE INTO carimbos (pessoa_id, slug, ano, filarmonica, lido_em, origem) SELECT id, ${q(c.slug)}, ${c.ano}, ${q(c.filarmonica)}, ${q(lido)}, 'qr' FROM pessoas WHERE email = ${q(EMAIL_DEMO)}`;
    }),
    ...demo.map((c) => `INSERT OR IGNORE INTO contagens (slug, ano, total) VALUES (${q(c.slug)}, ${c.ano}, 1)`),
  ].join(';\n');
  writeFileSync('.wrangler/demo.sql', sql);
  if (wrangler(['d1', 'execute', 'afcl-passaporte', '--local', '--file', '.wrangler/demo.sql'], { stdio: 'ignore' }).status !== 0) process.exit(1);
  passo('Edições simuladas');
  for (let ano = EDICAO_DEMO; ano <= edicao; ano++) {
    const doAno = demo.filter((c) => c.ano === ano);
    const fils = new Set(doAno.map((c) => c.filarmonica).filter(Boolean));
    console.log(`  Passaporte de ${ano}: ${doAno.length} carimbos (${fils.size} de 11 filarmónicas${fils.size === 11 ? ', completo' : ''}).`);
  }
  console.log('  Troque de ano em «Os meus passaportes».');
  console.log(`  Abra http://localhost:${PORTA}/passaporte e entre com ${EMAIL_DEMO} (o código aparece neste terminal).`);
}
// ORIGEM=https://… para usar um túnel (telemóvel): é o endereço que o navegador vê.
const base = process.env.ORIGEM || `http://localhost:${PORTA}`;
passo('Passaporte Filarmónico — teste local');
console.log(`  O meu passaporte:  ${base}/passaporte`);
console.log(`  Administração:     ${base}/passaporte/admin`);
console.log(`  Tarefa horária:    curl "${base}/__scheduled?cron=15+*+*+*+*"`);
console.log('  Links dos QR:');
const agoraTeste = vars.AGORA_TESTE ? new Date(vars.AGORA_TESTE) : new Date();
for (const c of concertos) {
  const k = await codigoConcerto(vars.PASSAPORTE_SEGREDO, c.ano, c.slug);
  const aberto = agoraTeste >= new Date(c.abre) && agoraTeste <= new Date(c.fecha);
  const estado = aberto ? '\x1b[32m(dá para carimbar agora)\x1b[0m' : `(fora da janela: ${c.abre.slice(0, 16).replace('T', ' ')} UTC)`;
  console.log(`    ${c.titulo.pt} ${estado}\n      ${base}/passaporte/carimbo?e=${c.slug}&k=${k}`);
}
console.log(vars.AGORA_TESTE
  ? `  Hora simulada: ${vars.AGORA_TESTE} (AGORA_TESTE em ${VARS}).`
  : '  Sem hora simulada: o QR só funciona dentro da janela real do concerto.');
console.log('  Os concertos «[Teste]» só existem neste teste local (não aparecem na agenda nem no site).');
console.log('  Qualquer email serve; os códigos de acesso aparecem neste terminal. Para recomeçar do zero, apague .wrangler/.\n');

// 5. Arrancar o Worker (Ctrl+C para parar).
const dev = spawn('npx', ['--yes', 'wrangler@4', 'dev', '-c', CONFIG, '--port', String(PORTA), '--test-scheduled', '--var', `ORIGEM:${base}`], { stdio: 'inherit' });
dev.on('exit', (codigo) => process.exit(codigo ?? 0));
