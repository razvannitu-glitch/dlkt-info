const fold = (value) => value.normalize('NFKC').toLowerCase().normalize('NFKD')
    .replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').replace(/[’‘]/gu, "'").replace(/\s+/gu, ' ').trim();
/** A tie is a state, never an array-order tiebreaker. Inputs are bounded trusted rule outputs. */
export function resolveSubjectEvidence(input) {
    const evidence = Object.freeze(input.map(item => Object.freeze({ ...item })).sort((a, b) => a.clause - b.clause || a.category.localeCompare(b.category) || a.role.localeCompare(b.role) || a.rule.localeCompare(b.rule)));
    const primary = [...new Set(evidence.filter(item => item.role === 'development').map(item => item.category))];
    return Object.freeze({ state: primary.length === 1 ? 'resolved' : primary.length > 1 ? 'ambiguous' : 'insufficient',
        category: primary.length === 1 ? primary[0] ?? null : null, evidence });
}
const FRAMES = [
    { category: '02000000', rule: 'judicial-action', subject: /\b(?:police|prosecutors?|courts?|judges?|polit(?:ia|ie)|procuror\w*|tribunal\w*|judecator\w*)\b/u,
        development: /\b(?:investigat\w*|arrest\w*|convict\w*|sentenc\w*|charges?|rules?|upholds?|rejects?|hears?|anchet\w*|aresta\w*|condamna\w*|trimis in judecata)\b/u },
    { category: '03000000', rule: 'transport-incident', subject: /\b(?:bus|buses|cars?|trains?|planes?|aircraft|vehicles?|motorcycles?|autobuz\w*|autocar\w*|masin\w*|vehicul\w*|tren\w*|avion\w*|sofer\w*)\b/u,
        development: /\b(?:crashes|crashed|crashing|collides|collided|colliding|derails|derailed|derailing|overturns|overturned|overturning|rasturn\w*|derai\w*|prabus\w*)\b/u },
    { category: '03000000', rule: 'transport-incident-nominal', nominal: true, subject: /\b(?:bus|buses|cars?|trains?|planes?|aircraft|vehicles?|motorcycles?|autobuz\w*|autocar\w*|masin\w*|vehicul\w*|tren\w*|avion\w*|sofer\w*)\b/u,
        development: /\b(?:crash|collision|collisions|accident(?:ul|e|ele)?|coliziune)\b/u },
    { category: '03000000', rule: 'physical-collapse', subject: /\b(?:buildings?|bridges?|stadiums?|stands?|roofs?|tribun\w*|cladir\w*|pod(?:ul|uri)?|acoperis\w*)\b/u,
        development: /\b(?:collaps\w*|prabus\w*|surpat\w*)\b/u },
    { category: '03000000', rule: 'hazard-occurrence', subject: /\b(?:earthquakes?|tsunami|wildfires?|floods?|flooding|cutremur(?:ul(?:ui)?|e(?:le|lor)?)?|inundati\w*|incendi\w*)\b/u,
        development: /\b(?:hit|hits|struck|damag\w*|destroy\w*|evacuat\w*|lovit|distrus|afectat|evacue\w*)\b/u },
    { category: '03000000', rule: 'injurious-incident', nominal: true, subject: /\b(?:accident(?:ul|e|ele)?|collision|coliziune)\b/u,
        development: /\b(?:injur\w*|killed|ranit\w*|rani|cazut|spital|hospital|victim\w*)\b/u },
    { category: '04000000', rule: 'financial-results', nominal: true, subject: /\b(?:quarterly|annual|financial|trimestrial\w*|financiar\w*)\b/u,
        development: /\b(?:earnings|profits?|revenue|results|profit\w*|venitur\w*|rezultat\w*)\b/u },
    { category: '05000000', rule: 'education-programme', subject: /\b(?:schools?|universit(?:y|ies)|students?|pupils?|scoal\w*|scoli|elev\w*|student\w*|universitat\w*)\b/u,
        development: /\b(?:(?:receiv\w*|award\w*|ofer\w*|primesc)\b[^.!?;]{0,80}\b(?:scholarships?|burse)|(?:introduc\w*|adopt\w*|launch\w*|teach\w*|inscri\w*)\b[^.!?;]{0,80}\b(?:curriculum|courses?|tuition|exams?|learning|programa|curs(?:ul|uri|urile)?|examene))\b/u,
        exclude: /\b(?:strike|greva|layoffs?|concedier\w*)\b/u },
    { category: '06000000', rule: 'environment-protection', subject: /\b(?:biodiversity|pollution|deforestation|conservation|endangered species|biodiversitate|poluare|defrisari|conservarea naturii|specii protejate)\b/u,
        development: /\b(?:protect\w*|reduc\w*|restore\w*|restaur\w*|ban\w*|interzic\w*)\b/u },
    { category: '07000000', rule: 'care-delivery', subject: /\b(?:doctors?|hospitals?|healthcare|health insurance|asigurari de sanatate|medical|medici\w*|spital\w*)\b/u,
        development: /\b(?:treat(?:s|ed|ing)?|vaccinat(?:e|es|ed|ing)|trateaz\w*|vaccineaz\w*|(?:introduc\w*|launch\w*|expands?|prezint\w*|lanseaz\w*)\b[^.!?;]{0,80}\b(?:treatments?|rehabilitation|therap\w*|vaccin\w*|tratament\w*|recuperar\w*|ingrijir\w*|terapi\w*))\b/u,
        exclude: /\b(?:medical school|medical students?|medical education|facultatea de medicina)\b/u },
    { category: '07000000', rule: 'clinical-subject', subject: /\b(?:clinical|clinic\w*|disease|cancer|diabetes|boala|diabet|scleroza)\b/u,
        development: /\b(?:compar\w*|trial results?|descoper\w*|discover\w*|diagnos\w*|diagnostic\w*|study finds|studies find)\b/u },
    { category: '08000000', rule: 'personal-life', nominal: true, subject: /\b(?:celebrit(?:y|ies)|hollywood|actors?|actresses|vedet\w*|actor\w*|actrit\w*)\b/u,
        development: /\b(?:wedding|engagement|married|divorce|birthday|nunta|logodn\w*|casatori\w*|divort\w*)\b/u },
    { category: '09000000', rule: 'employment-action', subject: /\b(?:workers?|teachers?|staff|unions?|employees?|jobs?|workforce|profesor\w*|angajat\w*|sindicat\w*|personalul|compani\w*)\b/u,
        development: /\b(?:strike|layoffs?|vacancies|hiring|recruitment|salary cuts?|pay cuts?|greva|concedier\w*|posturi vacante|angajar\w*|recrutar\w*|salari\w*)\b/u },
    { category: '10000000', rule: 'leisure-activity', subject: /\b(?:hobbies|hobby|gardening|birdwatching|vacations?|tourism|gradinarit|vacante|turism)\b/u,
        development: /\b(?:becomes?|became|devine|devin)\b/u },
    { category: '11000000', rule: 'government-decision', subject: /\b(?:parliament|government|city council|lawmakers?|guvern\w*|parlament\w*|consiliul local)\b/u,
        development: /\b(?:votes?|voted|adopts?|adopted|approves?|approved|voteaz\w*|adopt\w*|aproba\w*)\b/u },
    { category: '12000000', rule: 'religious-practice', nominal: true, subject: /\b(?:pope|church|worshippers?|pilgrims?|papa|biseric\w*|patriarh\w*|credincios\w*)\b/u,
        development: /\b(?:mass|worship|pilgrimage|prayers?|liturghi\w*|pelerinaj\w*|rugaciun\w*)\b/u },
    { category: '13000000', rule: 'technical-development', subject: /\b(?:software|engineers?|inginer\w*|machine learning|artificial intelligence|inteligenta artificiala|semiconductor\w*|programatori\w*)\b/u,
        development: /\b(?:launch(?:es|ed|ing)?|unveil(?:s|ed|ing)?|develop(?:s|ed|ing)?|predict(?:s|ed|ing)?|simulat(?:e|es|ed|ing)|introduc(?:e|es|ed|ing)|improv(?:e|es|ed|ing)|prevent(?:s|ed|ing)?|lanseaz\w*|dezvolta|dezvoltat|previne|previn|imbunatat\w*|prezic\w*)\b/u },
    { category: '14000000', rule: 'social-support', subject: /\b(?:homeless|homelessness|child protection|social services|persoan(?:e|ele|elor) fara adapost|protectia copilului|asistenta sociala)\b/u,
        development: /\b(?:support|shelter\w*|help|protect\w*|sprijin\w*|adapost\w*|ajutor\w*)\b/u },
    { category: '15000000', rule: 'sporting-development', subject: /\b(?:football|soccer|tennis|rugby|basketball|fotbal|handbal|baschet|tenis|echipa|atacant\w*)\b/u,
        development: /\b(?:wins?|won|defeat(?:s|ed)?|castig\w*|calific\w*|schimba\b[^.!?;]{0,40}\blot(?:ul)?|changes?\b[^.!?;]{0,40}\b(?:squad|lineup))\b/u },
    { category: '16000000', rule: 'armed-hostilities', subject: /\b(?:airstrikes?|air strikes?|armed conflict|troops|soldiers?|conflict armat|trupe|soldat\w*|bombardamente)\b/u,
        development: /\b(?:hit|hits|attack\w*|kill\w*|launch\w*|ceasefire|atac\w*|ucis|impuscat\w*|lovit|armistitiu|incetarea focului)\b/u },
    { category: '17000000', rule: 'weather-forecast', subject: /\b(?:meteorologists?|weather forecast|meteorologi\w*|prognoza meteo|prognoza anm)\b/u,
        development: /\b(?:forecast|predict\w*|warn\w*|rain|snow|temperatures?|anunt\w*|avertiz\w*|ploi|ninsoare|vremea|temperatur\w*)\b/u },
    { category: '01000000', rule: 'creative-work', subject: /\b(?:films?|movies?|cinema|novels?|books?|directors?|regizor\w*|film\w*|serial\w*|roman(?:ul|e)?)\b/u,
        development: /\b(?:premieres|premiered|releases|released|reviews|reviewed|depict(?:s|ed)?|recreat(?:e|es|ed)|recreeaz\w*|portray(?:s|ed)?|explic\w*\b[^.!?;]{0,60}\bfilmarea|are premiera|ecranizeaz\w*)\b/u },
];
const FICTION = /\b(?:scene|scenei|fictional|fictiv\w*|depict\w*|recreat\w*|recreeaz\w*|portray\w*|filmarea|ecranizar\w*)\b/u;
const PREVENTION = /\b(?:prevent\w*|preveni\w*|previn\w*|predict\w*|simulat\w*|risk of|riscul de|risc de)\b/u;
const LEGAL_EVENT = /\b(?:charged with|convicted|sentenced|class action lawsuit|lawsuit filed|files? (?:a )?lawsuit|criminal trial|trimis in judecata|condamnat\w*|arestat\w*)\b/u;
const RELATIONS = [
    // A police response to recovered bodies is an investigative action. The discovery
    // token alone does not establish a scientific subject, and staffing/finance is excluded
    // by requiring this complete actor, response, resource and incident relationship.
    { category: '02000000', rule: 'police-body-discovery-response', incident: true,
        pattern: /\b(?:police|detectives?|saps|south african police service)\s+(?:(?:has|have)\s+)?(?:mobilis(?:e[sd]?|ing)|mobiliz(?:e[sd]?|ing)|deploy(?:s|ed|ing)?|send(?:s|ing)?|sent)\s+(?:(?:additional|extra|more|national|specialist|specialised|specialized|forensic|investigative)\s+){0,4}(?:resources|investigators|detectives|officers|teams)\s+(?:after|following)\s+(?:the\s+)?discovery\s+(?:of\s+)?(?:(?:more than|at least|over)\s+)?(?:\d{1,4}\s+)?(?:bodies|a body|human remains)\b/u },
    // An asserted vehicular impact is an accident; incidental stolen electronics do
    // not turn a road incident into science or technology. Keep the vehicle object
    // and driving actor (or explicitly unlicensed pursuer) in the same relation.
    { category: '03000000', rule: 'road-vehicle-impact-ro', incident: true,
        pattern: /\b(?:(?:(?:sofer(?:ul|ita)?|conducatorul auto|autoturism(?:ul)?|autobuz(?:ul)?|autocar(?:ul)?|masin(?:a|ile)|vehicul(?:ul)?|camion(?:ul)?)(?:\s+fara permis(?: de conducere)?)?)|(?:(?:barbat(?:ul)?|tanar(?:ul)?|femei(?:e|a))\s+fara permis(?: de conducere)?))(?:\s+(?:a|au)\s+(?:fugit|incercat sa fuga)\s+de\s+politi(?:sti|stii|e|a)\s+si)?\s+(?:a|au)\s+(?:lovit|izbit|tamponat)\s+(?:(?:un|o|doua)\s+)?(?:autobuz(?:ul|e|ele)?|autocar(?:ul|e|ele)?|autoturism(?:ul|e|ele)?|masin(?:a|i|ile)|vehicul(?:ul|e|ele)?|camion(?:ul|e|ele)?|tramvai(?:ul|e|ele)?|motociclet(?:a|e|ele)?)\b(?!\s+cu\s+(?:pumnul|piciorul|mana|mainile|o\s+(?:bata|ranga|piatra)|un\s+ciocan|pietre)\b)/u },
    // A targeted strike with human casualties is the reported development. The location
    // may be a shopping mall; neither a country name nor that incidental location classifies it.
    { category: '16000000', rule: 'targeted-strike-casualties', incident: true,
        pattern: /\bstrikes?\s+(?:on|against)\s+(?:(?!(?:and|but|while|after|following|because|that|who|kills?|killed|injures?|injured|wounds?|wounded)\b)[\p{L}\p{N}'-]+\s+){1,12}(?:kills?|killed|injures?|injured|wounds?|wounded)\s+(?:(?:at least|more than|over|another)\s+)?(?:\d{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|dozens|scores|hundreds|people|civilians?|residents?|children|adults?)\b(?:\s+(?:people|civilians?|residents?|children|adults?|soldiers?|troops))?(?=\s*(?:$|[,;.!?]|\b(?:as|after|following|in|during|and|while)\b))/u,
        excludePrefix: /\b(?:lightning|thunder|meteor|asteroid|bird|bowling|hunger|labor|labour|industrial|workers'?|teachers'?|union)\s+(?:(?:general|nationwide|national|warning|planned|24-hour)\s+){0,2}$/u },
    // The explicit programme object supplies its subject, independently of its announcer.
    { category: '01000000', rule: 'cultural-institution-programme-ro',
        pattern: /\b(?:program(?:ul)?|calendar(?:ul)?)\s+(?:(?:complet|cultural|artistic)\s+){0,2}(?:al\s+)?instituti(?:i|ile|ilor)\s+de\s+cultura\b/u },
    { category: '01000000', rule: 'festive-event-programme-ro',
        pattern: /\b(?:program(?:ul)?|calendar(?:ul)?)\s+(?:(?:complet|cultural|artistic)\s+){0,2}(?:(?:al|pentru|are)\s+)?targ(?:ul|ului)?\s+de\s+craciun\b/u },
    // An operational appeal must state the action and the people it supports.
    { category: '14000000', rule: 'homeless-assistance-appeal-ro',
        pattern: /\b(?:face|fac|lanseaza)\s+(?:un\s+)?apel\s+(?:la|catre)\s+(?:cetateni|locuitori)\s+(?:sa\s+(?:semnaleze|raporteze)|pentru\s+a\s+(?:semnala|raporta))\s+(?:(?:prezenta|situatia)\s+)?persoan(?:e|ele|elor)\s+fara\s+adapost\b/u },
    // A stated corporal penalty is the reported event even when a concert explains its cause.
    { category: '02000000', rule: 'corporal-punishment-ro',
        pattern: /\b(?:pedepsit[a-z]*\s+(?:cu|la)|(?:a|au)\s+primit)\s+\d{1,4}\s+(?:de\s+)?lovituri\s+de\s+bici\b/u },
    { category: '02000000', rule: 'custody-release-decision',
        pattern: /\b(?:approv(?:e[sd]?|ing)|grant(?:s|ed|ing)?|deny|denies|denied|denying|refus(?:e[sd]?|ing)|reject(?:s|ed|ing)?)\s+(?:for\s+)?(?:(?:conditional|early|temporary)\s+){0,2}(?:(?:jail|prison)\s+release|release\s+from\s+(?:jail|prison))\b/u },
    { category: '09000000', rule: 'employment-announcement-ro',
        pattern: /\b(?:anunta|ofera|publica)\s+(?:(?:noi|noile|mai multe)\s+)?(?:posturi vacante|locuri de munca)\b/u },
    { category: '09000000', rule: 'employment-application',
        pattern: /\b(?:apply|applies|applied|applying|compete|competes|competed|competing)\s+for\s+(?:(?:a|an|the|new)\s+){0,2}jobs?\b/u },
    { category: '04000000', rule: 'financial-reporting',
        pattern: /\b(?:reports?|reported|announces?|announced|posts?|posted|raporteaza|anunta)\s+(?:(?:a|the|new|higher|lower|record|annual|quarterly|net|financial|increased|decreased)\s+){0,4}(?:revenues?|earnings|profits?|venituri|profituri)\b/u },
    { category: '04000000', rule: 'financial-indicator-movement',
        pattern: /\b(?:revenues?|earnings|profits?|share prices?|veniturile|profitul)\s+(?:(?:has|have|had)\s+)?(?:rise|rises|risen|rose|fall|falls|fallen|fell|jump|jumps|jumped|drop|drops|dropped|grow|grows|grown|grew|decline|declines|declined|increase|increases|increased|decrease|decreases|decreased|surge|surges|surged|creste|cresc|scade|scad)\b/u },
    { category: '11000000', rule: 'political-career-status',
        pattern: /\b(?:(?:end|future|survival) of (?:(?:[\p{L}'-]+) ){0,4}political career|political career (?:ends?|is over|is at risk|hangs in the balance)|(?:sfarsitul|viitorul) carierei politice|cariera politica (?:s-a incheiat|se incheie|este in pericol))\b/u },
    { category: '11000000', rule: 'public-leadership-contest',
        pattern: /\b(?:races?|racing|runs?|running|campaigns?|campaigning|competes?|competing|vies?|vying)\s+(?:for|to become)\s+(?:(?:a|the|new|next)\s+){0,2}(?:top\s+(?:un|united nations|nato|eu)\s+(?:job|post)|(?:un|united nations|nato|eu)\s+top\s+(?:job|post)|(?:un|united nations|nato)\s+(?:secretary[- ]general|chief|leader)|prime minister|president of the european commission|mayor)\b/u },
    { category: '11000000', rule: 'public-office-selection',
        pattern: /\b(?:appoints?|appointed|elects?|elected|nominates?|nominated|names?|named|chooses?|chosen)\s+(?:(?:a|the|new|next)\s+){0,2}(?:(?:un|united nations|nato)\s+(?:secretary[- ]general|chief|leader)|prime minister|president of the european commission|mayor)\b/u },
    { category: '11000000', rule: 'public-leadership-contest-ro',
        pattern: /\b(?:candideaza|concureaza|intra in cursa)\s+pentru\s+(?:(?:postul|functia)\s+de\s+)?(?:secretar general al (?:onu|nato)|prim[- ]ministru|primar|presedinte al comisiei europene)\b/u },
    { category: '12000000', rule: 'religious-status-change',
        pattern: /\b(?:(?:deveni|devine|devenit)\s+(?:(?:primul|prima|un|o|noua|noul)\s+)?sfant(?:a)?|(?:become|becomes|became|becoming)\s+(?:(?:a|the|first|new|next|youngest|gen z)\s+){1,3}saint)\b/u },
    { category: '12000000', rule: 'religious-recognition-procedure',
        pattern: /\b(?:canoniz(?:e|es|ed|ing)|canoniza(?:t[aei]?)?|canonizeaza|beatifi(?:ed|es))\b|\b(?:approv(?:e|es|ed)|reject(?:s|ed)?|consider(?:s|ed)?|delays?|begins?|aproba|aprobat|respinge|respins|analizeaza|amana)\s+(?:(?:the|a|an|proposed|new|o|noua|propusa)\s+){0,3}(?:canonization|beatification|canonizarea|beatificarea)\b/u },
    { category: '04000000', rule: 'insurance-programme-proposal',
        pattern: /\b(?:has|have|announc(?:e|es|ed)|unveil(?:s|ed)?|propos(?:e|es|ed)|introduc(?:e|es|ed)|anunta|propune|lanseaza|introduce)\s+(?:(?!(?:and|but|while|after|following|because|that|who|iar|dar|si|dupa|care)\b)[\p{L}\p{N}-]+\s+){0,4}(?:plans?|proposals?|schemes?|plan(?:ul)?|propunere|program(?:ul)?)\s+(?:for|de|pentru)\s+(?:(?!(?:and|but|while|after|following|because|that|who|iar|dar|si|dupa|care)\b)[\p{L}\p{N}-]+\s+){0,4}(?:insurance|coverage|asigurari|asigurare)\b/u },
    { category: '04000000', rule: 'insurance-product-launch',
        pattern: /\b(?:announc(?:e|es|ed)|unveil(?:s|ed)?|propos(?:e|es|ed)|introduc(?:e|es|ed))\s+(?:(?!(?:and|but|while|after|following|because|that|who)\b)[\p{L}\p{N}-]+\s+){0,6}insurance\s+(?:plans?|proposals?|schemes?|products?|programmes?)\b/u },
];
// Causal/history and explicit object complements are eligible for a secondary role only
// when the independent foreground already expresses a supported development.
const CONTEXT_START = /\b(?:after|following|due to|because of|dupa(?: ce)?|in urma|din cauza|involved in|implicat(?:a|i|e)? in|for (?:the )?patients? (?:injured|hurt)|pentru pacienti\w* ranit\w*|on|about|regarding|privind|despre|asupra)\b/u;
const contextual = (value) => {
    const match = CONTEXT_START.exec(value);
    if (!match)
        return value;
    if (match.index === 0) {
        const comma = value.indexOf(',');
        return comma < 0 ? value : value.slice(comma + 1);
    }
    return value.slice(0, match.index);
};
function witnesses(text, left, right) {
    // The non-global /u rules can reject an absent actor or action without
    // allocating two global match iterators. Keep all matches for every hit.
    if (!left.test(text) || !right.test(text))
        return [];
    const subjects = [...text.matchAll(new RegExp(left.source, 'gu'))], actions = [...text.matchAll(new RegExp(right.source, 'gu'))];
    const result = [];
    for (const subject of subjects)
        for (const development of actions) {
            // A term cannot be both its own actor and action (protection/protect, forecast/forecast).
            const a = subject.index ?? 0, b = development.index ?? 0;
            if (Math.abs(a - b) <= 180 && (a + subject[0].length <= b || b + development[0].length <= a))
                result.push({ subject, development });
        }
    return result;
}
const NEGATION = /\b(?:did not|didn't|has not|had not|never|nu s-a|nu a)\b[^,;.!?]{0,35}$/u;
const NEW_CARE = /\b(?:new|novel|experimental|nou|noul|noua)\b[^.!?;]{0,45}\b(?:treatment|protocol|therapy|rehabilitation|tratament\w*|protocol\w*|terapi\w*|recuperar\w*)\b|\b(?:introduc\w*|launch\w*|lanseaz\w*)\b[^.!?;]{0,60}\b(?:treatment|protocol|therapy|rehabilitation|tratament\w*|terapi\w*|recuperar\w*)\b/u;
function scopedPrefix(text, index) {
    // A new coordinated predicate or clause limits negation, prevention and representation.
    return text.slice(0, index).split(/[,;]|\b(?:but|and|while|iar|dar|si)\b/u).at(-1) ?? '';
}
/** Only representation attached to this predicate can demote its subject. */
function creativeRepresentation(prefix, suffix) {
    // An explicitly fictional actor immediately attached to the predicate is representation.
    // A real later actor in the same story must still supply its own development.
    const fictionalActor = /\b(?:fictional (?:character|prisoner|defendant)|personaj(?:ul)? fictiv)\s+(?:(?:is|was|has been|had been|este|a fost)\s+)?$/u.test(prefix);
    return fictionalActor || FICTION.test(prefix) && /\b(?:films?|movies?|cinema|novels?|regizor\w*|film\w*|serial\w*)\b/u.test(prefix)
        || /^\s+(?:simulation|scene|in (?:a|the) (?:film|movie))\b/u.test(suffix)
        || /^\s+(?:(?:is|was|were|are|has been|had been|being|este|a fost)\s+)?(?:simulated|recreated|depicted|portrayed|simulat\w*|reconstituit\w*)\b/u.test(suffix);
}
function witnessRole(text, witness, category, role) {
    if (!['03000000', '02000000', '16000000'].includes(category))
        return role;
    const position = witness.development.index ?? 0, prefix = scopedPrefix(text, position);
    const suffix = text.slice(position + witness.development[0].length);
    // Prevention is separate from creative representation: a rejected religious
    // recognition remains a religious procedure, while a prevented crash did not occur.
    const represented = creativeRepresentation(prefix, suffix)
        || /^\s*[- ]prevention\b/u.test(suffix)
        || /^\s+(?:is|was|were|are|has been|had been|being)\s+prevented\b/u.test(suffix);
    const anticipated = category === '03000000' && (PREVENTION.test(prefix) || NEGATION.test(prefix));
    return represented || anticipated ? 'context' : role;
}
// An incident can have a compound actor or several modifiers. A clause boundary
// or a new reporting predicate cannot be swallowed as an adjective of that incident.
const INCIDENT_MODIFIER_BOUNDARY = /\b(?:as|but|while|after|following|before|because|since|that|when|who|where|if|whether|is|are|was|were|be|been|being|has|have|had|says?|said|say|reports?|reported|claims?|claimed|alleges?|alleged|announces?|announced|confirms?|confirmed|denies|deny|denied|refutes?|refuted|debunks?|debunked|kills?|killed|injures?|injured|wounds?|wounded|deploys?|deployed|mobilises?|mobilised|mobilizes?|mobilized)\b/u;
function incidentModifierPhrase(value) {
    return /^[\p{L}\p{N}' -]*$/u.test(value) && !INCIDENT_MODIFIER_BOUNDARY.test(value);
}
function incidentModifierAfterCue(value, cue) {
    let end = -1;
    for (const match of value.matchAll(new RegExp(cue.source, 'gu')))
        end = (match.index ?? 0) + match[0].length;
    return end >= 0 && incidentModifierPhrase(value.slice(end));
}
// Return only a complement governed by an explicit denial or false-report cue.
// This is attachment evidence, not a judgement of whether a source is truthful.
function unassertedClaimTail(value) {
    let tail = null;
    const complements = /\b(?:claims?|reports?|allegations?)\s+(?:(?:[\p{L}-]+ly)\s+)*(?:(?:alleging|claiming|stating|saying)\s+)?(?:that|of|claims?|claimed|alleges?|alleged|says?|said)\s+(?:that\s+)?/gu;
    for (const match of value.matchAll(complements)) {
        const before = value.slice(0, match.index);
        if (incidentModifierAfterCue(before, /\b(?:deny|denies|denied|refute|refutes|refuted|debunk|debunks|debunked)\b/u)
            || incidentModifierAfterCue(before, /\b(?:false|fabricated|untrue)\b/u)) {
            tail = value.slice((match.index ?? 0) + match[0].length);
        }
    }
    return tail;
}
// These incident relationships require an asserted occurrence. Keep the intact
// prefix so "air and missile" or "police and detectives" retains its governor.
function unassertedIncident(prefix, suffix) {
    const claimTail = unassertedClaimTail(prefix);
    // "and that" repeats the same explicit complement. Ordinary independent "and"
    // clauses remain separated by independentClauses and never inherit this scope.
    if (claimTail !== null && incidentModifierPhrase(claimTail.split(/\band\s+that\s+/u).at(-1) ?? ''))
        return true;
    if (incidentModifierAfterCue(prefix, /\b(?:hypothetical|imagined|fictional|simulated)\b/u)
        || incidentModifierAfterCue(prefix, /\b(?:prevents?|prevented|preventing|predicts?|predicted|predicting|simulates?|simulated|simulating|risk of|what if|could|would|might)\b/u))
        return true;
    if (/^\s+(?:(?:is|was|were|are|has been|had been|being)\s+)?(?:(?:[\p{L}-]+ly)\s+)*(?:prevented|simulated|recreated|depicted|portrayed)\b/u.test(suffix))
        return true;
    if (/^\s+(?:simulation|scene)\b(?=\s*(?:$|[,;.!?]|\b(?:and|but|while|of|about|where|depicting)\b))/u.test(suffix))
        return true;
    // Only reviewed representation modifiers can precede this complement's head.
    // A later film festival or a city hosting a simulation is an asserted location.
    return /^\s+in\s+(?:(?:a|an|the)\s+)?(?:(?:realistic|fictional|hypothetical|imagined|simulated|staged|virtual|digital|computer-generated|computer-based|military|training|historical)\s+)*(?:simulation|fiction|film|movie)\b(?=\s*(?:$|[,;.!?]|\b(?:and|but|while|of|about|where|depicting)\b))/u.test(suffix);
}
// An actual robbery is a crime development, including a victim-first
// headline that elides the passive auxiliary. Do not infer the robbery from
// nationality, publisher, location, a quoted method, or an article's URL.
const ROBBERY_NOMINAL = /^(?:jaf(?:ul|ului|uri|urile|urilor)?|talhari(?:e|a|i|ile|ilor)|robber(?:y|ies))$/u;
const ROBBERY_TERMS = /\b(?:jefuit(?:a|i|e)?|jefuieste|jefuiesc|jefuisera|robbed|robs|robbing|jaf(?:ul|ului|uri|urile|urilor)?|talhari(?:e|a|i|ile|ilor)|robber(?:y|ies))\b/u;
const ROBBERY_NEGATIVE_RO = /\b(?:nu\s+(?:(?:a|au|era|erau|s-a|s-au|este|sunt)\s+){0,2}(?:fost\s+)?|(?:ar\s+fi\s+(?:fost|putut\s+fi)|putea(?:u)?\s+fi|posibil(?:ul|a)?|presupus(?:ul|a)?|ipotetic(?:ul|a)?|fictiv(?:ul|a)?|simulare\s+de|scena\s+de|risc(?:ul)?\s+de|prevenirea|prevenit\w*|neaga|a\s+negat|dezminte|nu\s+exista\s+dovezi\s+(?:de|despre)|niciun|nicio)\s+(?:(?:un|o|ca|ar\s+fi\s+fost)\s+)?)$/u;
const ROBBERY_NEGATIVE_EN = /\b(?:(?:not|never|no|possible|suspected|would-be)\s+(?:(?:been|a|an|the)\s+)?|(?:may|might|could|would)\s+(?:(?:have|be|been)\s+){0,3}|(?:avoid(?:s|ed|ing)?|prevent(?:s|ed|ing)?|risk\s+of|simulat(?:e|es|ed|ion)\s+(?:of\s+)?|scene\s+of|deny|denies|denied|no\s+evidence\s+of)\s+(?:(?:a|an|the)\s+)?)$/u;
const ROBBERY_REPRESENTED_RO = /\b(?:film(?:ul)?|serial(?:ul)?|roman(?:ul)?|povestea fictiva|joc(?:ul)? video)\b[^;.!?]{0,80}\b(?:despre|cu|in care|recreeaza|ilustreaza|simuleaza)\b[^;.!?]{0,40}$/u;
const ROBBERY_REPRESENTED_SUFFIX = /^\s+(?:(?:in|din)\s+(?:(?:un|o|noul|noua|acest|aceasta)\s+)?(?:film(?:ul)?|serial(?:ul)?|roman(?:ul)?|scena|simulare|joc(?:ul)? video)\b|(?:(?:a|au)\s+fost\s+)?(?:simulat\w*|dejucat\w*|prevenit\w*)\b|(?:prevention|prevenire|exercise|training|scene|simulation)\b)/u;
const ROBBERY_FIGURATIVE = /^\s+(?:de\s+(?:(?:o|un|propriile|propriul)\s+)?(?:victorie|titlu|sansa|oportunitat\w*|timp|copilarie|drepturi|vise|taxe|impozite|puncte|goluri|demnitate)\b|fiscal\b|comercial\b|legal\b)/u;
// In English "robbed of" often means deprived figuratively. Only an explicit
// money/property object establishes theft in this construction.
const ROBBERY_MATERIAL_OBJECT = /^\s+of\s+(?:(?:the|his|her|their|our|my|a|an|all|nearly|about|over|at\s+least)\s+)*(?:cash|money|savings|wallets?|purses?|handbags?|phones?|laptops?|jewell?ery|belongings?|possessions?|valuables?|property|goods|vehicles?|cars?|bikes?|\d[\d,.]*\s+(?:dollars?|pounds?|euros?|lei)|[$£€]\s*\d[\d,.]*)\b/u;
const ROBBERY_UNCERTAIN_SUFFIX = /^\s*[^,;.!?]{0,80}\b(?:(?:may|might|could|would)\s+have\s+(?:occurred|happened|taken\s+place)|ar\s+fi\s+(?:avut\s+loc|fost\s+comis)|nu\s+s-a\s+produs)\b/u;
const ROBBERY_RO_PASSIVE = /\b(?:(?:a|au|era|erau|este|sunt)\s+(?:fost\s+)?|(?:a|au)\s+)$/u;
const ROBBERY_HEADLINE_ACTOR = /^[\p{L}\p{N}' -]{2,100},\s*$/u;
const ROBBERY_RO_ACTOR = /^\s*(?:(?:un|o|doi|doua|trei|patru|cinci|sase|sapte|opt|noua|zece|[1-9]\d?)\s+(?:(?!(?:nu|nici|ar|fi|fost|este|sunt|era|erau|poate|putea|risca|sa|aproape|urma)\b)[\p{L}'-]+\s+){1,6}|(?:turist(?:a|i|e)?|barbat(?:ul|i|ii)?|femei(?:a|e)?|tanar(?:ul|a|i|ii)?|persoan(?:a|e)|sofer(?:ul|i|ii)?|pasager(?:ul|i|ii)?)\s+)$/u;
const ROBBERY_EN_ACTOR = /^\s*(?:(?:the|a|an|one|two|three|four|five|six|seven|eight|nine|ten|[1-9]\d?)\s+)?(?:tourists?|visitors?|travell?ers?|men|man|women|woman|people|persons?|famil(?:y|ies)|children|residents?|customers?|drivers?|passengers?|thieves|robbers?|suspects?|gang|shopkeepers?|students?)\s+(?:from\s+(?:[\p{L}'-]+\s+){1,4})?$/u;
function robberyEvidence(text, clause, role, question) {
    if (!ROBBERY_TERMS.test(text))
        return [];
    const found = [];
    for (const match of text.matchAll(new RegExp(ROBBERY_TERMS.source, 'gu'))) {
        const index = match.index ?? 0, term = match[0], prefix = text.slice(0, index), suffix = text.slice(index + term.length);
        const scoped = scopedPrefix(text, index), nominal = ROBBERY_NOMINAL.test(term);
        const represented = question || ROBBERY_NEGATIVE_RO.test(prefix) || ROBBERY_NEGATIVE_EN.test(prefix)
            || ROBBERY_REPRESENTED_RO.test(prefix) || ROBBERY_REPRESENTED_SUFFIX.test(suffix) || ROBBERY_FIGURATIVE.test(suffix)
            || ROBBERY_UNCERTAIN_SUFFIX.test(suffix) || /^robbed$/u.test(term) && /^\s+of\s+/u.test(suffix) && !ROBBERY_MATERIAL_OBJECT.test(suffix)
            || /\b(?:prevent\w*|stop\w*)\b[^,;.!?]{0,80}\bfrom\s+(?:being\s+)?$/u.test(prefix)
            || creativeRepresentation(scoped, suffix) || unassertedIncident(prefix, suffix)
            || /\b(?:robbery|jaf|talharie)\s+(?:prevention|prevenire|prevention training)\b/u.test(term + suffix);
        if (represented) {
            found.push({ category: '02000000', rule: 'robbery-occurrence', clause, predicate: true, role: 'context' });
            continue;
        }
        // Bare crime nouns retain the existing fallback rules. A new predicate
        // needs an actual occurrence assertion in the same clause.
        const location = /^\s+(?:in|at|near|outside|inside|la|langa)\s+\p{L}/u.test(suffix);
        const occurrence = /^\s+(?:(?:a|au)\s+avut\s+loc|s-a\s+produs|occurred|happened|took\s+place|was\s+reported)\b/u.test(suffix)
            || /\b(?:(?:a|au)\s+avut\s+loc|s-a\s+produs|reported|committed)\s+(?:(?:un|o|a|an|the)\s+)?$/u.test(prefix);
        const nominalReport = nominal && (occurrence || location && /^(?:a|an|the|un|o|another|inca un)?$/u.test(prefix.trim()));
        const romanianVerb = /^jefu/u.test(term) && (ROBBERY_RO_PASSIVE.test(prefix) || ROBBERY_HEADLINE_ACTOR.test(prefix) || ROBBERY_RO_ACTOR.test(prefix)
            || /^jefui(?:este|esc|sera)$/u.test(term) && /\p{L}\s*$/u.test(prefix));
        const englishVerb = /^rob(?:bed|s|bing)$/u.test(term) && (/\b(?:(?:is|are|was|were|has|have|had|been|being|is being|are being)\s+)+$/u.test(prefix)
            || ROBBERY_EN_ACTOR.test(prefix) || /^robs$/u.test(term) && /\p{L}\s*$/u.test(prefix));
        if (nominalReport || romanianVerb || englishVerb)
            found.push({ category: '02000000', rule: 'robbery-occurrence', clause, predicate: true, role });
    }
    return found;
}
// Public administration is the action of an identifiable civic service or
// an explicit regulatory property sanction; a sector name alone is not a subject.
const CIVIC_TAX_RO = /\b(?:cladir(?:i|ile)|imobil(?:e|ele)|proprietat(?:i|ile)|teren(?:uri|urile))\s+(?:neingrijite|neintretinute|degradate|abandonate|insalubre)\b(?:\s+(?:din|de pe)\s+(?:(?!(?:nu|ar|daca|pot|vor|sunt|au|fi)\b)[\p{L}\p{N}'-]+\s+){1,7})?\s*(?:vor fi|sunt|au fost)\s+supraimpozitat(?:e|i)\b/u;
const CIVIC_TAX_EN = /\b(?:neglected|abandoned|dilapidated|poorly maintained)\s+(?:buildings?|properties)\b(?:\s+in\s+(?:(?!(?:not|may|might|could|would|will|are|were|face)\b)[\p{L}\p{N}'-]+\s+){1,7})?\s*(?:will face|face|are subject to|will be subject to)\s+(?:(?:an?|the)\s+)?(?:municipal|local council)\s+(?:property\s+)?tax\s+surcharge\b/u;
const CIVIC_OFFICE_RO = /\b(?:biroul cetateanului|ghiseul mobil al primariei|centrul municipal de relatii cu cetatenii)\b(?:\s+(?:din|al|a)\s+(?:(?!(?:nu|ar|daca|poate|ajunge|se|va|primeste|deschide|extinde)\b)[\p{L}\p{N}'-]+\s+){1,7})?\s*(?:ajunge|se deplaseaza|va ajunge|isi muta temporar activitatea)\s+(?:in|la)\s+\p{L}|\b(?:biroul cetateanului|ghiseul mobil al primariei|centrul municipal de relatii cu cetatenii)\s+(?:primeste solicitari|primeste cereri|extinde programul|deschide un nou ghiseu)\b/u;
const CIVIC_OFFICE_EN = /\b(?:municipal|local council)\s+(?:(?:mobile|public)\s+)?(?:citizen services? (?:office|desk|cent(?:er|re))|public service desk)\s+(?:visits?|moves? to|opens? in|extends? (?:its )?hours|accepts? applications)\b/u;
function civicEvidence(text, clause, role, question) {
    const found = [];
    for (const [rule, pattern] of [['civic-property-tax', CIVIC_TAX_RO], ['civic-property-tax', CIVIC_TAX_EN], ['civic-service-delivery', CIVIC_OFFICE_RO], ['civic-service-delivery', CIVIC_OFFICE_EN]]) {
        if (!pattern.test(text))
            continue;
        for (const match of text.matchAll(new RegExp(pattern.source, 'gu'))) {
            const index = match.index ?? 0, prefix = text.slice(0, index), suffix = text.slice(index + match[0].length);
            const contextual = question || creativeRepresentation(scopedPrefix(text, index), suffix) || unassertedIncident(prefix, suffix)
                || /\b(?:film(?:ul)?|serial(?:ul)?|roman(?:ul)?|simulare|scenariu fictiv)\b[^;.!?]{0,80}\b(?:despre|cu|in care|privind)\b[^;.!?]{0,45}$/u.test(prefix)
                || /\b(?:daca|ipotetic|posibil|presupus|nu este adevarat ca|dezminte|neaga)\b[^;.!?]{0,60}$/u.test(prefix)
                || /^\s+(?:in|din)\s+(?:un\s+|noul\s+)?(?:film(?:ul)?|serial(?:ul)?|roman(?:ul)?|simulare)\b/u.test(suffix);
            found.push({ category: '11000000', rule, clause, predicate: true, role: contextual ? 'context' : role });
        }
    }
    return found;
}
function frames(text, clause, role, question = false) {
    const found = [];
    found.push(...robberyEvidence(text, clause, role, question));
    found.push(...civicEvidence(text, clause, role, question));
    for (const frame of FRAMES) {
        if (frame.exclude?.test(text))
            continue;
        for (const witness of witnesses(text, frame.subject, frame.development)) {
            found.push({ category: frame.category, rule: frame.rule, clause, predicate: !frame.nominal,
                role: witnessRole(text, witness, frame.category, role) });
        }
    }
    if (LEGAL_EVENT.test(text))
        for (const match of text.matchAll(new RegExp(LEGAL_EVENT.source, 'gu'))) {
            const prefix = scopedPrefix(text, match.index ?? 0), fiction = FICTION.test(prefix) && /\b(?:films?|movies?|novels?|film\w*)\b/u.test(prefix);
            found.push({ category: '02000000', rule: 'explicit-judicial-event', clause, predicate: true, role: fiction ? 'context' : role });
        }
    for (const relation of RELATIONS)
        if (relation.pattern.test(text))
            for (const match of text.matchAll(new RegExp(relation.pattern.source, 'gu'))) {
                const position = match.index ?? 0, prefix = scopedPrefix(text, position), suffix = text.slice(position + match[0].length);
                if (relation.excludePrefix?.test(prefix))
                    continue;
                const represented = relation.incident === true
                    ? creativeRepresentation(prefix, '') || unassertedIncident(text.slice(0, position), suffix)
                    : creativeRepresentation(prefix, suffix);
                found.push({ category: relation.category, rule: relation.rule, clause, predicate: true, role: represented ? 'context' : role });
            }
    return found;
}
/** Reuse the same actor/action evidence; no separate incomplete verb list decides coordination. */
function independentClauses(clause) {
    for (const match of clause.matchAll(/\b(?:and|but|while|iar|dar|si)\b/gu)) {
        const left = clause.slice(0, match.index).trim(), right = clause.slice(match.index + match[0].length).trim();
        const complement = unassertedClaimTail(left);
        if (complement !== null && (/^that\s+/u.test(right) || incidentModifierPhrase(complement.split(/\band\s+that\s+/u).at(-1) ?? '')))
            continue;
        if (frames(right, 0, 'development').some(item => item.predicate)
            && frames(left, 0, 'development').length) {
            return [left, ...independentClauses(right)];
        }
    }
    return [clause];
}
/**
 * Input is the existing quotation/temporal-safe headline projection, never a body,
 * summary, slug, person lookup or publisher name. Rules describe relationships, not
 * universal language understanding. Unsupported relationships fall back explicitly.
 */
export function analyzeSubjectContext(projectedHeadline) {
    if (!projectedHeadline.trim() || projectedHeadline.length > 4000 || /[\u0000-\u001f\u007f]/u.test(projectedHeadline))
        return resolveSubjectEvidence([]);
    const clauses = [...fold(projectedHeadline).matchAll(/([^.!?;]+)([.!?;]+|$)/gu)].flatMap(match => independentClauses(match[1] ?? '').map(value => ({ value, question: (match[2] ?? '').includes('?') })));
    const evidence = [];
    for (const [index, { value: clause, question }] of clauses.entries()) {
        const all = frames(clause, index, 'development', question), incident = all.some(item => item.category === '03000000' && item.role === 'development');
        const careConsequence = incident && !NEW_CARE.test(clause);
        const contextualizeCare = (items) => items.map(item => careConsequence && item.rule === 'care-delivery' ? { ...item, role: 'context' } : item);
        const trimmed = clause.trim(), foreground = contextual(trimmed);
        // A second pass on an unchanged foreground cannot add evidence.
        const focus = foreground === trimmed ? [] : contextualizeCare(frames(foreground, index, 'development', question));
        // Only a supported independent development makes its complement/history secondary.
        if (focus.some(item => item.role === 'development')) {
            evidence.push(...focus, ...frames(clause, index, 'context', question));
        }
        else
            evidence.push(...contextualizeCare(all));
    }
    return resolveSubjectEvidence(evidence);
}
/** A domain adjective in an ordinary clothing compound is not a sporting event. */
export function withoutIncidentalTopicModifiers(value) {
    return value.replace(/\b(?:pantofi|incaltaminte|echipament) sport\b|\bsports? (?:shoes|footwear|clothing)\b/giu, ' . ');
}
