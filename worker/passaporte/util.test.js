// Testes das funções puras: node --test worker/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codigoConcerto, codigoSeisDigitos, iguais, normalizarEmail, normalizarNome, idAleatorio, lerCookie } from './util.js';

test('o código de um concerto é estável e muda com o slug, o ano e o segredo', async () => {
  const a = await codigoConcerto('s', 2027, 'concerto-ano-novo-2027');
  assert.equal(a, await codigoConcerto('s', 2027, 'concerto-ano-novo-2027'));
  assert.equal(a.length, 10);
  assert.notEqual(a, await codigoConcerto('s', 2027, 'filarfest-2027'));
  assert.notEqual(a, await codigoConcerto('s', 2028, 'concerto-ano-novo-2027'));
  assert.notEqual(a, await codigoConcerto('outro', 2027, 'concerto-ano-novo-2027'));
});

test('o código de acesso tem sempre 6 dígitos', () => {
  for (let i = 0; i < 200; i++) assert.match(codigoSeisDigitos(), /^\d{6}$/);
});

test('ids aleatórios não se repetem', () => {
  const s = new Set(Array.from({ length: 500 }, () => idAleatorio()));
  assert.equal(s.size, 500);
});

test('comparação de códigos', () => {
  assert.ok(iguais('123456', '123456'));
  assert.ok(!iguais('123456', '123457'));
  assert.ok(!iguais('123', '123456'));
  assert.ok(!iguais(undefined, '1'));
});

test('emails e nomes são normalizados', () => {
  assert.equal(normalizarEmail('  Ana@Exemplo.PT '), 'ana@exemplo.pt');
  assert.equal(normalizarEmail('ana@exemplo'), null);
  assert.equal(normalizarEmail('sem arroba'), null);
  assert.equal(normalizarEmail(42), null);
  assert.equal(normalizarNome('  Maria \n José '), 'Maria José');
  assert.equal(normalizarNome('   '), null);
  assert.equal(normalizarNome('x'.repeat(100)).length, 40);
});

test('lê cookies', () => {
  const r = new Request('https://x/', { headers: { Cookie: 'a=1; pp_sessao=abc%3D; b=2' } });
  assert.equal(lerCookie(r, 'pp_sessao'), 'abc=');
  assert.equal(lerCookie(r, 'nada'), null);
});
