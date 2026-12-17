/* Test dell'estrazione nomi/verbi: node --test tests/words.test.js */
const test = require("node:test");
const assert = require("node:assert/strict");
const { extractMuteCandidates, titleMatchesMutedWord } = require("../words.js");

const labels = title => extractMuteCandidates(title).map(c => c.label);
const values = title => extractMuteCandidates(title).map(c => c.value);

test("titolo tipico: nomi e verbi sì, aggettivi e funzioni no", () => {
  const result = labels("Bari, inaugurato il nuovo parco giochi sul lungomare: alberi e panchine per le famiglie");
  assert.deepEqual(result, ["Bari", "inaugurato", "parco", "giochi", "lungomare", "alberi", "panchine", "famiglie"]);
  assert.ok(!result.includes("nuovo"));
});

test("avverbi, aggettivi e articoli esclusi", () => {
  const result = labels("La nazionale vince ancora: gol decisivo nel finale e festa in piazza");
  assert.deepEqual(result, ["vince", "gol", "finale", "festa", "piazza"]);
});

test("nomi propri con maiuscola conservata", () => {
  const result = labels("Maria Rossi conquista l'oro mondiale nei 100 metri");
  assert.deepEqual(result, ["Maria", "Rossi", "conquista", "oro", "metri"]);
});

test("ausiliari e modali mai suggeriti", () => {
  const result = values("Il governo ha approvato il decreto e vuole dare più fondi alle scuole");
  assert.ok(!result.includes("ha"));
  assert.ok(!result.includes("vuole"));
  assert.ok(result.includes("governo"));
  assert.ok(result.includes("approvato"));
  assert.ok(result.includes("decreto"));
  assert.ok(result.includes("scuole"));
});

test("aggettivi in -ale/-ico/-oso/-ivo/-abile esclusi, nomi omonimi no", () => {
  const result = values("Energia rinnovabile e tecnologia digitale: il pubblico applaude il medico in ospedale");
  for (const adjective of ["rinnovabile", "digitale"]) assert.ok(!result.includes(adjective), adjective);
  for (const noun of ["energia", "tecnologia", "pubblico", "medico", "ospedale"]) assert.ok(result.includes(noun), noun);
});

test("avverbi in -mente esclusi, il nome mente no", () => {
  const result = values("La mente dei bambini impara rapidamente giocando insieme agli amici");
  assert.ok(result.includes("mente"));
  assert.ok(!result.includes("rapidamente"));
  assert.ok(!result.includes("insieme"));
});

test("superlativi e comparativi esclusi", () => {
  const result = values("Scoperto un pianeta lontanissimo: è il più grande e il migliore mai osservato");
  assert.ok(!result.includes("lontanissimo"));
  assert.ok(!result.includes("grande"));
  assert.ok(!result.includes("migliore"));
  assert.ok(result.includes("scoperto"));
  assert.ok(result.includes("pianeta"));
});

test("elisioni risolte", () => {
  const result = values("L'intelligenza artificiale aiuta i medici dell'ospedale");
  assert.deepEqual(result, ["intelligenza", "aiuta", "medici", "ospedale"]);
});

test("deduplica, ordine del titolo, tetto di 8 chip", () => {
  const result = values("Parco parco parco: alberi fiori panchine giochi bambini famiglie cani gatti uccelli");
  assert.equal(result.filter(w => w === "parco").length, 1);
  assert.equal(result.length, 8);
  assert.equal(result[0], "parco");
});

test("titolo senza nomi o verbi: nessuna proposta", () => {
  assert.deepEqual(labels("Ecco perché è così importante"), []);
});

test("matching parola silenziata: prefisso di token, non sottostringa", () => {
  assert.equal(titleMatchesMutedWord("L'arte in piazza", "arte"), true);
  assert.equal(titleMatchesMutedWord("Artisti in piazza", "arte"), false);
  assert.equal(titleMatchesMutedWord("Gran parte della città", "arte"), false);
  assert.equal(titleMatchesMutedWord("Lo sportivo vince", "sport"), true);
  assert.equal(titleMatchesMutedWord("Trasporto pubblico", "sport"), false);
  assert.equal(titleMatchesMutedWord("Calcio e calciomercato", "calcio"), true);
});
