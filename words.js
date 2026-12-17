/*
 * Estrazione di parole "da silenziare" da un titolo di notizia.
 *
 * Obiettivo: suggerire SOLO nomi e verbi. Niente aggettivi, avverbi,
 * articoli, preposizioni, pronomi, congiunzioni o ausiliari.
 *
 * Strategia (euristica offline, nessuna libreria esterna):
 *  1. Tokenizzazione italiana con gestione delle elisioni (l'oro -> oro).
 *  2. Esclusione per liste: parole funzione, avverbi comuni, ausiliari e
 *     modali deboli, aggettivi comuni (con varianti di genere/numero).
 *  3. Esclusione per desinenze tipicamente aggettivali/avverbiali
 *     (-mente, -issimo, -abile/-ibile, -oso, -ivo, -ico, -ale, -ile,
 *     -ante/-ente, -ario, -orio, -evole), con una whitelist di nomi comuni
 *     che condividono quelle desinenze (ospedale, presidente, medico...).
 *  4. Tutto il resto passa: in un titolo italiano ciò che resta dopo le
 *     esclusioni è quasi sempre un nome (anche proprio) o un verbo
 *     (infiniti, gerundi, participi e forme flesse non hanno desinenze
 *     aggettivali). Meglio poche parole giuste che tante sbagliate:
 *     in caso di dubbio la parola viene esclusa.
 *
 * Funziona sia nel browser (window.GoodNewsWords) sia in Node per i test.
 */
(function (global) {
  "use strict";

  const words = text => new Set(text.trim().split(/\s+/));

  /* Articoli, determinanti, preposizioni (anche articolate), pronomi,
     congiunzioni e altre parole funzione. */
  const FUNCTION_WORDS = words(`
    il lo la i gli le un uno una del dello della dei degli delle
    nel nello nella nei negli nelle al allo alla ai agli alle
    dal dallo dalla dai dagli dalle sul sullo sulla sui sugli sulle
    col coi pel pei di a da in con su per tra fra verso contro senza
    sotto sopra dentro fuori dietro davanti accanto oltre mediante
    durante nonostante secondo circa lungo attraverso presso entro
    io tu lui lei noi voi loro me te se ci vi si mi ti ne
    mio mia miei mie tuo tua tuoi tue suo sua suoi sue
    nostro nostra nostri nostre vostro vostra vostri vostre
    questo questa questi queste quello quella quelli quelle
    ciò che chi cui quale quali quanto quanta quanti quante
    ogni qualche alcuni alcune molti molte pochi poche tanti tante
    tutto tutta tutti tutte altro altra altri altre stesso stessa
    stessi stesse medesimo medesima nessuno nessuna ciascuno ciascuna
    qualsiasi qualunque tale tali qualcuno qualcosa niente nulla
    ognuno chiunque alcuno alcuna e ed o oppure ma però tuttavia
    quindi dunque perciò perché poiché quando mentre se come anche
    inoltre infatti invece anzi cioè ossia ovvero sia né tantomeno
    affinché benché sebbene qualora laddove purché finché giacché
    siccome dato visto nonostante malgrado invece piuttosto
    ecco via ora adesso oggi ieri domani stamattina stasera stanotte
    uno due tre quattro cinque sei sette otto nove dieci undici
    dodici tredici quattordici quindici sedici diciassette diciotto
    diciannove venti cento mille dell nell all dall sull coll quest
    quell sant bel buon gran grand miglior peggior maggior minor
    superior inferior ulterior anterior posterior esterior interior
    tal qual quant molt poc tant tropp
  `);

  /* Avverbi comuni (gli avverbi in -mente sono esclusi per desinenza). */
  const ADVERBS = words(`
    molto poco più meno già ancora sempre mai presto tardi bene male
    meglio peggio così tanto troppo abbastanza quasi forse probabilmente
    certamente davvero veramente sicuramente effettivamente infine prima
    dopo poi subito appena spesso raramente volentieri insieme almeno
    addirittura soprattutto specialmente particolarmente principalmente
    soltanto solamente neppure nemmeno neanche comunque pertanto qui
    qua lì là lassù laggiù giù lontano vicino intorno addosso assai
    parecchio alquanto affatto mica proprio appunto recentemente
    attualmente inizialmente finalmente improvvisamente lentamente
    rapidamente facilmente difficilmente chiaramente ovviamente
    naturalmente fortunatamente purtroppo gratis online
  `);

  /* Ausiliari (essere/avere), modali deboli (potere/volere/dovere/sapere)
     e stare in funzione ausiliare: non vanno mai suggeriti. */
  const AUXILIARIES = words(`
    sono sei siamo siete era ero eri eravamo eravate erano sarà sarai
    saremo sarete saranno sarebbe sarei saresti saremmo sareste
    sarebbero stato stata stati state essendo sia siano fossi fosse
    fossimo foste fossero fui fosti fu fummo furono
    ho hai ha abbiamo avete hanno avevo avevi aveva avevamo avevate
    avevano avrò avrai avrà avremo avrete avranno avrebbe avrei
    avresti avremmo avreste avrebbero avuto avendo abbia abbiano
    avessi avesse avessimo aveste avessero ebbi avesti ebbe avemmo
    posso puoi può possiamo potete possono potevo potevi poteva
    potevamo potevate potevano potrò potrai potrà potremo potrete
    potranno potrebbe potrei potresti potuto potendo possa possano
    voglio vuoi vuole vogliamo volete vogliono volevo volevi voleva
    volevamo volevate volevano vorrò vorrai vorrà vorremo vorrete
    vorranno vorrebbe vorrei vorresti voluto volendo voglia vogliano
    devo devi deve dobbiamo dovete devono dovevo dovevi doveva
    dovevamo dovevate dovevano dovrò dovrai dovrà dovremo dovrete
    dovranno dovrebbe dovrei dovresti dovuto dovendo debba debbano
    so sai sa sappiamo sapete sanno sapevo sapevi sapeva sapevamo
    sapevate sapevano saprò saprai saprà sapremo saprete sapranno
    saprebbe saprei sapresti saputo sapendo sappia sappiano
    sto stai sta stiamo state stanno stavo stavi stava stavamo
    stavate stavano starò starai starà staremo starete staranno
    starebbe starei staresti stando
  `);

  /* Aggettivi comuni: si elencano le forme base e le varianti di
     genere/numero vengono generate (nuovo -> nuova, nuovi, nuove;
     grande -> grandi). */
  const ADJECTIVE_BASES = words(`
    nuovo grande piccolo buono cattivo bello brutto vero falso certo
    sicuro chiaro scuro forte debole alto basso lungo corto breve
    pieno vuoto vecchio unico solo pronto vivo libero gratuito serio
    grave lieve semplice felice infelice veloce feroce atroce capace
    audace ricco povero stanco contento attento delicato salato
    asciutto secco fresco dolce amaro raro insolito strano umano sano
    lontano vicino quotidiano moderno antico intero singolo doppio
    triplo mezzo particolare generale centrale personale totale locale
    ufficiale speciale normale naturale digitale sociale artificiale
    nazionale internazionale mondiale europeo privato pubblico
    importante possibile impossibile necessario famoso noto
    primo secondo terzo quarto quinto sesto settimo ottavo nono
    decimo ultimo prossimo scorso precedente seguente
    maggiore minore migliore peggiore superiore inferiore anteriore
    posteriore ulteriore esteriore interiore
    rosso verde blu giallo nero bianco rosa viola arancione grigio
    marrone azzurro celeste dorato argentato
    super extra ultra mega iper social smart green new top best live
    free open big full mini maxi
    largo stretto spesso leggero duro morbido rigido solido liquido
    denso profondo ampio vasto enorme immenso minuscolo eterno infinito
    completo perfetto esatto giusto corretto diverso opposto ovvio
    celebre illustre stupendo splendido ottimo pessimo massimo minimo
    supremo estremo sommo caro carino rozzo grezzo triste scontento
    allegro sereno tranquillo calmo furbo scemo stupido bravo sveglio
    lento rapido immediato istantaneo continuo temporaneo complicato
    complesso preciso tiepido gelido fresco saporito opaco violento
    regolare popolare familiare similare circolare perpendicolare
    intenso teso obbligatorio provvisorio transitorio illusorio
    pulito sporco sparso
  `);
  /* "pubblico", "europeo" e "quotidiano" sono anche nomi frequenti nei
     titoli (il pubblico, gli europei, il quotidiano): non escluderli. */
  ["pubblico", "europeo", "quotidiano", "ricco", "povero"].forEach(w => ADJECTIVE_BASES.delete(w));

  const ADJECTIVES = new Set();
  ADJECTIVE_BASES.forEach(base => {
    ADJECTIVES.add(base);
    if (base.endsWith("o")) {
      ADJECTIVES.add(base.slice(0, -1) + "a");
      ADJECTIVES.add(base.slice(0, -1) + "i");
      ADJECTIVES.add(base.slice(0, -1) + "e");
    } else if (base.endsWith("e")) {
      ADJECTIVES.add(base.slice(0, -1) + "i");
    }
  });
  /* Forme irregolari o non generate sopra. */
  ["buone", "grandi", "belle", "belli", "nuove", "nuovi", "vecchie",
   "vecchi", "ultime", "ultimi", "prossime", "prossimi", "scorse",
   "scorsi", "prime", "primi", "seconde", "secondi", "terze", "terzi",
   "altre", "altri", "stesse", "stessi", "tutte", "tutti", "molte",
   "molti", "poche", "pochi", "tante", "tanti", "alcune", "alcuni",
   "bianche", "bianchi", "lunghe", "lunghi", "larghe", "larghi",
   "stanca", "stanche", "stanchi", "contenta", "contente", "contenti",
   "attenta", "attente", "attenti", "pronta", "pronte", "pronti",
   "viva", "vive", "vivi", "sola", "sole", "soli", "unica", "uniche",
   "unici", "vera", "vere", "veri", "falsa", "false", "falsi",
   "certa", "certe", "certi", "sicura", "sicure", "sicuri",
   "chiara", "chiare", "chiari", "scura", "scure", "scuri",
   "troppa", "troppi", "troppe", "solari", "propria", "propri", "proprie",
   "altrui", "lenta", "lente", "lenti", "tristi", "enormi",
  ].forEach(w => ADJECTIVES.add(w));
  /* "sole" è anche il nome (il sole): non escluderlo. */
  ADJECTIVES.delete("sole");

  /* Nomi comuni con desinenze altrimenti aggettivali: passano comunque. */
  const NOUN_WHITELIST = words(`
    mente automobile sposo sposa sposi spose riposo arrivo arrivi motivo
    motivi obiettivo obiettivi obbiettivo preventivo preventivi
    incentivo incentivi dispositivo dispositivi medico medici medica
    mediche tecnico tecnici tecnica tecniche politico politici
    pubblica pubbliche pubblico pubblici traffico carico carichi amico
    amici amica amiche nemico nemici ospedale ospedali giornale
    giornali capitale capitali animale animali canale canali segnale
    segnali materiale materiali natale finale finali sale aprile stile
    stili fucile fucili cortile cortili campanile campanili barile
    barili presidente presidenti studente studenti paziente pazienti
    ambiente ambienti incidente incidenti dirigente dirigenti cantante
    cantanti insegnante insegnanti rappresentante rappresentanti
    corrente correnti gente dente denti serpente serpenti lente lenti
    parente parenti cliente clienti agente agenti utente utenti
    assistente assistenti ristorante ristoranti abitante abitanti
    partecipante partecipanti commerciante commercianti sorgente
    sorgenti tangente tangenti patente patenti ente enti calendario
    calendari scenario scenari proprietario proprietari funzionario
    funzionari commissario commissari segretario segretari
    veterinario veterinari anniversario anniversari diario diari
    acquario planetario laboratorio laboratori territorio territori
    osservatorio dormitorio repertorio promontorio scale file ovile
    canile fienile porcile docente docenti discente discenti
    tirocinante tirocinanti praticante praticanti manifestante
    manifestanti scioperante scioperanti votante votanti contribuente
    contribuenti badante badanti consulente consulenti continente
    continenti occidente oriente vicepresidente vicepresidenti
    salario salari rosario rosari acquari planetari osservatori
    dormitori repertori promontori traffici aria malaria segretaria
    segretarie proprietaria proprietarie funzionaria commissaria
    veterinaria oliva olive saliva prospettiva prospettive iniziativa
    iniziative alternativa alternative direttiva direttive normativa
    cooperativa locomotiva comitiva aspettativa aspettative musica
    fisica chimica matematica informatica robotica politica pratica
    pratiche logica etica estetica genetica statistica linguistica
    carica cariche fabbrica fabbriche repubblica domenica manica
    maniche formica clinica cliniche basilica ceramica plastica
    grafica ottica acustica dinamica meccanica elettronica dedica
    critica indica comunica applica modifica verifica notifica
    classifica qualifica cattedrale cattedrali succursale filiale
    filiali biennale fili sante gigante giganti elefante elefanti
    diamante diamanti volante cosa cose prosa prose mimosa rose
    semente arriva deriva mari
  `);

  /* Desinenze tipicamente aggettivali o avverbiali. */
  const ADJECTIVAL_ENDINGS = [
    "mente", "issimo", "issima", "issimi", "issime",
    "abile", "abili", "ibile", "ibili", "ebile", "ebili", "evole", "evoli",
    "oso", "osa", "osi", "ose",
    "ivo", "iva", "ivi", "ive",
    "ico", "ica", "ici", "iche",
    "ale", "ali",
    "ile", "ili",
    "ante", "anti", "ente", "enti",
    "ario", "aria", "arie",
  ];

  function isExcluded(lower) {
    if (NOUN_WHITELIST.has(lower)) return false;
    if (FUNCTION_WORDS.has(lower)) return true;
    if (ADVERBS.has(lower)) return true;
    if (AUXILIARIES.has(lower)) return true;
    if (ADJECTIVES.has(lower)) return true;
    if (lower.endsWith("ari") && lower.length >= 7) return true;
    return ADJECTIVAL_ENDINGS.some(ending =>
      lower.length > ending.length && lower.endsWith(ending));
  }

  /*
   * Tokenizza conservando la forma originale e la posizione, per poter
   * riconoscere i nomi propri (maiuscola non a inizio frase).
   * Le elisioni vengono risolte: l'oro -> oro, dell'anno -> anno.
   */
  function tokenize(title) {
    const tokens = [];
    const pattern = /[\p{L}]+(?:['’][\p{L}]+)*/gu;
    let match;
    while ((match = pattern.exec(title)) !== null) {
      let text = match[0];
      const apostrophe = Math.max(text.lastIndexOf("'"), text.lastIndexOf("’"));
      if (apostrophe >= 0) text = text.slice(apostrophe + 1);
      if (!text) continue;
      const before = title.slice(0, match.index).trimEnd();
      const sentenceStart = before === "" || /[:.!?…]$/.test(before);
      tokens.push({ text, sentenceStart });
    }
    return tokens;
  }

  const isCapitalized = text =>
    /^\p{Lu}/u.test(text) && text !== text.toUpperCase();
  const isAcronym = text =>
    text.length >= 2 && text.length <= 6 &&
    text === text.toUpperCase() && /\p{L}/u.test(text);

  /*
   * Restituisce fino a `max` parole del titolo da proporre come chip:
   * solo nomi (propri inclusi) e verbi, nell'ordine del titolo,
   * deduplicate. `value` è la forma da salvare tra le parole silenziate
   * (minuscola), `label` quella da mostrare (i nomi propri conservano
   * la maiuscola).
   */
  function extractMuteCandidates(title, max = 8) {
    const tokens = tokenize(String(title || ""));
    /* Titolo tutto in maiuscolo: la maiuscola non segnala nomi propri. */
    const shouting = tokens.length > 2 &&
      tokens.filter(t => isAcronym(t.text) || t.text === t.text.toUpperCase()).length / tokens.length > 0.7;
    const seen = new Set();
    const candidates = [];
    tokens.forEach((token, index) => {
      if (candidates.length >= max) return;
      const lower = token.text.toLowerCase();
      if (lower.length < 3) return;
      if (seen.has(lower)) return;
      const next = tokens[index + 1];
      const proper = !shouting && isCapitalized(token.text) &&
        (!token.sentenceStart || (next && isCapitalized(next.text)));
      const acronym = !shouting && isAcronym(token.text);
      if (!proper && !acronym && isExcluded(lower)) return;
      if ((proper || acronym) && FUNCTION_WORDS.has(lower)) return;
      seen.add(lower);
      candidates.push({ value: lower, label: !shouting && (isCapitalized(token.text) || acronym) ? token.text : lower });
    });
    return candidates;
  }

  /*
   * Una parola silenziata blocca un titolo se un token del titolo inizia
   * con quella parola: "arte" blocca "arte" e "artista" ma non "parte",
   * "sport" blocca anche "sportivo". Le espressioni con spazi (inserite
   * a mano nelle impostazioni) restano una ricerca di sottostringa.
   */
  function titleMatchesMutedWord(title, mutedWord) {
    const needle = String(mutedWord || "").trim().toLowerCase();
    if (!needle) return false;
    const haystack = String(title || "").toLowerCase();
    if (needle.includes(" ")) return haystack.includes(needle);
    return tokenize(haystack).some(token => token.text.startsWith(needle));
  }

  const api = { extractMuteCandidates, titleMatchesMutedWord, tokenize };
  global.GoodNewsWords = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
