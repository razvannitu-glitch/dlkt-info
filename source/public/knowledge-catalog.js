import { validateKnowledgeCatalog } from './knowledge.js';
// Original DLKT explanations based on linked primary sources. Text-only; no third-party imagery or endorsements.
const reviewed = [
    {
        "id": "venus-rotation",
        "readingEditions": {
            "fr": {
                "topic": "Espace",
                "title": "Sur Vénus, une année s’achève avant un tour complet sur elle-même.",
                "explanation": "Vénus met environ 243 jours terrestres à tourner sur elle-même et 225 à faire le tour du Soleil. Les 243 jours correspondent à sa rotation mesurée par rapport aux étoiles.",
                "connection": "La durée d’une rotation et le temps qui sépare deux levers de soleil se mesurent différemment."
            }
        },
        "category": "13000000",
        "topic": {
            "en": "Space",
            "ro": "Spatiu",
            "it": "Spazio"
        },
        "source": {
            "publisher": "NASA",
            "url": "https://science.nasa.gov/venus/venus-facts/"
        },
        "copy": {
            "en": {
                "title": "Venus completes a year before one full spin.",
                "explanation": "One rotation takes about 243 Earth days; one orbit takes about 225. That is a sidereal day, measured against the stars.",
                "connection": "A rotation and a sunrise-to-sunrise day are different measurements."
            },
            "ro": {
                "title": "Pe Venus, anul trece inaintea unei rotatii complete.",
                "explanation": "O rotatie dureaza aproximativ 243 de zile terestre, iar o orbita circa 225. Aceasta este ziua siderala, masurata fata de stele.",
                "connection": "Rotatia si intervalul dintre doua rasarituri masoara lucruri diferite."
            },
            "it": {
                "title": "Su Venere, un anno precede una rotazione completa.",
                "explanation": "Una rotazione dura circa 243 giorni terrestri; un'orbita circa 225. È il giorno siderale, misurato rispetto alle stelle.",
                "connection": "Una rotazione e l'intervallo tra due albe sono misure diverse."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "web-public-domain",
        "readingEditions": {
            "fr": {
                "topic": "Technologies",
                "title": "En 1993, le CERN a ouvert son logiciel du Web à tous.",
                "explanation": "Le 30 avril, le CERN a placé dans le domaine public son client Web de base, son serveur et leur code commun. Chacun pouvait dès lors les utiliser et les modifier.",
                "connection": "Cette décision portait sur ces logiciels. Les contenus publiés sur le Web conservent leurs propres conditions d’utilisation."
            }
        },
        "category": "13000000",
        "topic": {
            "en": "Technology",
            "ro": "Tehnologie",
            "it": "Tecnologia"
        },
        "source": {
            "publisher": "CERN",
            "url": "https://home.cern/science/computing/the-birth-of-the-web/licensing-web/"
        },
        "copy": {
            "en": {
                "title": "CERN opened its Web software to everyone in 1993.",
                "explanation": "On 30 April, CERN put its basic Web client, server and common code into the public domain, allowing anyone to use and modify them.",
                "connection": "The release concerned software, not ownership of everything on the Web."
            },
            "ro": {
                "title": "CERN a deschis software-ul Web tuturor in 1993.",
                "explanation": "Pe 30 aprilie, CERN a trecut clientul Web de baza, serverul si codul comun in domeniul public, permitand utilizarea si modificarea lor.",
                "connection": "Decizia privea software-ul, nu toate materialele publicate pe Web."
            },
            "it": {
                "title": "Nel 1993 CERN aprì a tutti il software del Web.",
                "explanation": "Il 30 aprile CERN rese di pubblico dominio il client Web di base, il server e il codice comune, permettendone uso e modifica.",
                "connection": "La decisione riguardava il software, non ogni contenuto del Web."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "banana-berry",
        "readingEditions": {
            "fr": {
                "topic": "Botanique",
                "title": "En botanique, la banane est une baie.",
                "explanation": "Les botanistes de Kew classent la banane parmi les baies. Cette catégorie décrit la manière dont le fruit se forme à partir de la fleur.",
                "connection": "En cuisine, on classe souvent les fruits selon leur goût ou leur usage. En botanique, on observe leur développement."
            }
        },
        "category": "10000000",
        "topic": {
            "en": "Food",
            "ro": "Alimentatie",
            "it": "Alimentazione"
        },
        "source": {
            "publisher": "Royal Botanic Gardens, Kew",
            "url": "https://www.kew.org/plants/cavendish-banana"
        },
        "copy": {
            "en": {
                "title": "A banana is a berry, botanically speaking.",
                "explanation": "Kew classifies banana fruits as berries. The botanical category describes how a fruit develops from a flower, not its size or how we eat it.",
                "connection": "Everyday food names and botanical categories do different jobs."
            },
            "ro": {
                "title": "Botanic vorbind, banana este o baca.",
                "explanation": "Kew clasifica fructul bananierului drept baca. Categoria botanica descrie dezvoltarea din floare, nu dimensiunea fructului sau felul in care il mancam.",
                "connection": "Denumirile culinare si categoriile botanice au scopuri diferite."
            },
            "it": {
                "title": "Dal punto di vista botanico, la banana è una bacca.",
                "explanation": "Kew classifica il frutto del banano come bacca. La categoria descrive lo sviluppo dal fiore, non le dimensioni o il modo di consumarlo.",
                "connection": "I nomi culinari e le categorie botaniche hanno scopi diversi."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "ocean-oxygen",
        "readingEditions": {
            "fr": {
                "topic": "Océans",
                "title": "L’océan produit environ la moitié de l’oxygène de la planète.",
                "explanation": "Cette production vient surtout du plancton qui pratique la photosynthèse. Les organismes marins consomment à peu près autant d’oxygène. Celui de l’atmosphère s’est accumulé sur de très longues périodes.",
                "connection": "Pour comprendre le bilan de l’oxygène, il faut tenir compte de sa production et de sa consommation."
            }
        },
        "category": "06000000",
        "topic": {
            "en": "Oceans",
            "ro": "Oceane",
            "it": "Oceani"
        },
        "source": {
            "publisher": "NOAA",
            "url": "https://oceanservice.noaa.gov/facts/ocean-oxygen.html/"
        },
        "copy": {
            "en": {
                "title": "The ocean produces roughly half of Earth's oxygen.",
                "explanation": "Most of this production comes from photosynthesising plankton. Marine life consumes roughly the same amount, while atmospheric oxygen has accumulated over immense timescales.",
                "connection": "Oxygen production and the oxygen remaining available are not the same."
            },
            "ro": {
                "title": "Oceanul produce aproximativ jumatate din oxigenul Terrei.",
                "explanation": "Cea mai mare parte provine din planctonul fotosintetic. Viata marina consuma aproximativ aceeasi cantitate, iar oxigenul atmosferic s-a acumulat pe perioade imense.",
                "connection": "Productia de oxigen si cantitatea ramasa disponibila nu sunt identice."
            },
            "it": {
                "title": "L'oceano produce circa metà dell'ossigeno terrestre.",
                "explanation": "Gran parte deriva dal plancton fotosintetico. La vita marina ne consuma una quantità simile, mentre l'ossigeno atmosferico si è accumulato in tempi lunghissimi.",
                "connection": "La produzione di ossigeno e la quantità disponibile non coincidono."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "snowflake-six",
        "readingEditions": {
            "fr": {
                "topic": "Météo",
                "title": "La symétrie des flocons de neige naît dans la glace.",
                "explanation": "Dans un cristal de glace, les molécules d’eau s’organisent selon une structure hexagonale. Pendant sa croissance, les variations de température et d’humidité façonnent les détails du flocon.",
                "connection": "La forme d’un flocon porte la trace de la structure de la glace et des conditions rencontrées en chemin."
            }
        },
        "category": "17000000",
        "topic": {
            "en": "Weather",
            "ro": "Vreme",
            "it": "Meteo"
        },
        "source": {
            "publisher": "Met Office",
            "url": "https://weather.metoffice.gov.uk/learn-about/weather/types-of-weather/snow/snowflake"
        },
        "copy": {
            "en": {
                "title": "A snowflake's sixfold pattern starts inside the ice.",
                "explanation": "Water molecules arrange into a hexagonal crystal structure. Changes in temperature and humidity shape the intricate details as the crystal grows.",
                "connection": "The pattern reflects the material's structure and its changing surroundings."
            },
            "ro": {
                "title": "Forma in sase directii a fulgului incepe in gheata.",
                "explanation": "Moleculele de apa formeaza o structura cristalina hexagonala. Schimbarile de temperatura si umiditate modeleaza detaliile in timpul cresterii cristalului.",
                "connection": "Forma reflecta structura materialului si mediul prin care trece."
            },
            "it": {
                "title": "La simmetria del fiocco nasce dentro il ghiaccio.",
                "explanation": "Le molecole d'acqua formano una struttura cristallina esagonale. Temperatura e umidità modellano i dettagli durante la crescita del cristallo.",
                "connection": "La forma riflette la struttura del materiale e l'ambiente circostante."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "qr-recovery",
        "readingEditions": {
            "fr": {
                "topic": "Vie numérique",
                "title": "Un code QR peut rester lisible malgré des dégâts.",
                "explanation": "Les codes QR contiennent des données de correction d’erreurs. Quatre niveaux permettent de choisir un compromis entre redondance, capacité et taille du symbole. Un code abîmé peut tout de même devenir illisible.",
                "connection": "Avant d’imprimer un code QR en série, testez-le dans ses conditions réelles d’utilisation."
            }
        },
        "category": "13000000",
        "topic": {
            "en": "Digital life",
            "ro": "Viata digitala",
            "it": "Vita digitale"
        },
        "source": {
            "publisher": "DENSO WAVE",
            "url": "https://www.qrcode.com/en/about/error_correction.html"
        },
        "copy": {
            "en": {
                "title": "A QR code can recover some damaged data.",
                "explanation": "QR codes add error-correction information. Four levels trade extra redundancy for data capacity and symbol size; damaged codes are not guaranteed to scan.",
                "connection": "Design a printed code for its real conditions, then test it."
            },
            "ro": {
                "title": "Un cod QR poate recupera o parte din datele deteriorate.",
                "explanation": "Codurile QR includ informatii pentru corectarea erorilor. Cele patru niveluri echilibreaza redundanta, capacitatea si dimensiunea; scanarea unui cod deteriorat nu este garantata.",
                "connection": "Proiecteaza codul pentru conditiile reale de folosire si testeaza-l."
            },
            "it": {
                "title": "Un codice QR può recuperare parte dei dati danneggiati.",
                "explanation": "I QR includono informazioni per correggere gli errori. Quattro livelli bilanciano ridondanza, capacità e dimensioni; la lettura di un codice danneggiato non è garantita.",
                "connection": "Progetta il codice per l'uso reale e poi provalo."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "liberty-patina",
        "readingEditions": {
            "fr": {
                "topic": "Architecture",
                "title": "La statue de la Liberté était brune à l’origine.",
                "explanation": "Son enveloppe est en cuivre. Au fil du temps, une patine verte s’est formée à sa surface. Cette couche contribue aussi à protéger le cuivre qu’elle recouvre.",
                "connection": "La couleur que l’on associe aujourd’hui à la statue est une trace de son exposition aux éléments."
            }
        },
        "category": "01000000",
        "topic": {
            "en": "Architecture",
            "ro": "Arhitectura",
            "it": "Architettura"
        },
        "source": {
            "publisher": "U.S. National Park Service",
            "url": "https://www.nps.gov/stli/faqs.htm"
        },
        "copy": {
            "en": {
                "title": "The Statue of Liberty was not always green.",
                "explanation": "Its copper exterior was originally brown. Exposure produced the familiar green patina, a coating that also helps protect the copper beneath.",
                "connection": "A material's weathered surface can become part of its identity."
            },
            "ro": {
                "title": "Statuia Libertatii nu a fost mereu verde.",
                "explanation": "Exteriorul de cupru era initial maro. Expunerea la mediu a produs patina verde, strat care ajuta si la protejarea cuprului de dedesubt.",
                "connection": "Imbatranirea unui material poate deveni parte din identitatea sa vizuala."
            },
            "it": {
                "title": "La Statua della Libertà non è sempre stata verde.",
                "explanation": "Il rivestimento di rame era originariamente marrone. L'esposizione ha prodotto la patina verde, che aiuta anche a proteggere il rame sottostante.",
                "connection": "L'invecchiamento di un materiale può diventare parte della sua identità."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "inflation-basket",
        "readingEditions": {
            "fr": {
                "topic": "Économie",
                "title": "Pourquoi certains achats pèsent-ils plus que d’autres dans le calcul de l’inflation ?",
                "explanation": "Un indice des prix combine de nombreux biens et services. Les catégories auxquelles les ménages consacrent le plus d’argent pèsent davantage dans le calcul. Votre panier personnel peut différer du panier moyen.",
                "connection": "Pour comprendre l’évolution générale des prix, il faut regarder au-delà du prix d’un seul produit."
            }
        },
        "category": "04000000",
        "topic": {
            "en": "Economics",
            "ro": "Economie",
            "it": "Economia"
        },
        "source": {
            "publisher": "European Central Bank",
            "url": "https://www.ecb.europa.eu/ecb-and-you/explainers/tell-me-more/html/what_is_inflation.en.html"
        },
        "copy": {
            "en": {
                "title": "Inflation weights purchases by how much households spend.",
                "explanation": "A price index combines many goods and services. Bigger spending categories carry more weight, so a household's personal shopping mix can differ from the average.",
                "connection": "One rising price is only part of the overall picture."
            },
            "ro": {
                "title": "Inflatia tine cont de ponderea cheltuielilor gospodariilor.",
                "explanation": "Indicele combina preturile multor bunuri si servicii. Categoriile cu cheltuieli mai mari cantaresc mai mult, iar cosul unei familii poate diferi de medie.",
                "connection": "Scumpirea unui singur produs arata doar o parte din situatie."
            },
            "it": {
                "title": "L'inflazione pesa gli acquisti in base alla spesa.",
                "explanation": "Un indice combina molti beni e servizi. Le categorie con maggiore spesa pesano di più; il paniere di una famiglia può differire dalla media.",
                "connection": "L'aumento di un solo prezzo è soltanto parte del quadro."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "olympic-rings",
        "readingEditions": {
            "fr": {
                "topic": "Sport",
                "title": "À quoi correspondent les couleurs des anneaux olympiques ?",
                "explanation": "Les cinq anneaux symbolisent l’union des cinq continents et la rencontre des athlètes du monde entier. Le Comité international olympique ne donne à aucune couleur le sens d’un continent précis.",
                "connection": "Une explication souvent répétée peut différer de la signification officielle d’un symbole."
            }
        },
        "category": "15000000",
        "topic": {
            "en": "Sport",
            "ro": "Sport",
            "it": "Sport"
        },
        "source": {
            "publisher": "International Olympic Committee",
            "url": "https://www.olympics.com/ioc/faq/olympic-symbol-and-identity/what-is-the-meaning-of-the-olympic-rings"
        },
        "copy": {
            "en": {
                "title": "An Olympic ring's colour does not name a continent.",
                "explanation": "The five rings represent the union of five continents and a worldwide meeting of athletes. The IOC rejects assigning a particular continent to each colour.",
                "connection": "A familiar explanation can spread without being the official meaning."
            },
            "ro": {
                "title": "Culoarea unui inel olimpic nu desemneaza un continent.",
                "explanation": "Cele cinci inele reprezinta unirea a cinci continente si intalnirea sportivilor lumii. CIO respinge asocierea fiecarui continent cu o anumita culoare.",
                "connection": "O explicatie populara nu este automat si semnificatia oficiala."
            },
            "it": {
                "title": "Il colore di un anello olimpico non indica un continente.",
                "explanation": "I cinque anelli rappresentano l'unione di cinque continenti e l'incontro degli atleti del mondo. Il CIO respinge l'abbinamento di ogni colore a un continente.",
                "connection": "Una spiegazione popolare non coincide necessariamente con il significato ufficiale."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "coral-partnership",
        "readingEditions": {
            "fr": {
                "topic": "Nature",
                "title": "Les coraux sont des animaux, même quand ils ressemblent à des plantes.",
                "explanation": "Beaucoup de coraux vivent en association avec des algues microscopiques. Sous l’effet du stress, ils peuvent les expulser et blanchir. Un corail blanchi peut être encore vivant.",
                "connection": "Le blanchissement est un signe de stress du récif. Il faut le distinguer de la mort du corail."
            }
        },
        "category": "06000000",
        "topic": {
            "en": "Nature",
            "ro": "Natura",
            "it": "Natura"
        },
        "source": {
            "publisher": "NOAA",
            "url": "https://oceanservice.noaa.gov/facts/coral.html"
        },
        "copy": {
            "en": {
                "title": "Corals are animals, even when they look like plants.",
                "explanation": "Many live with microscopic algae. Stress can make corals expel those algae and turn white. A bleached coral is stressed, but not necessarily dead.",
                "connection": "Bleaching and death describe different stages of reef damage."
            },
            "ro": {
                "title": "Coralii sunt animale, chiar daca seamana cu plantele.",
                "explanation": "Multi traiesc impreuna cu alge microscopice. Stresul poate provoca eliminarea algelor si albirea coralului. Un coral albit nu este neaparat mort.",
                "connection": "Albirea si moartea descriu stadii diferite ale afectarii recifului."
            },
            "it": {
                "title": "I coralli sono animali, anche quando sembrano piante.",
                "explanation": "Molti vivono con alghe microscopiche. Lo stress può far espellere le alghe e sbiancare il corallo. Un corallo sbiancato non è necessariamente morto.",
                "connection": "Sbiancamento e morte descrivono fasi diverse del danno alla barriera."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "braille-code",
        "readingEditions": {
            "fr": {
                "topic": "Accessibilité",
                "title": "Le braille permet de lire différentes langues au toucher.",
                "explanation": "Des combinaisons de points en relief représentent des lettres, des chiffres et d’autres signes. La cellule classique compte six positions, réparties en deux colonnes de trois.",
                "connection": "Le choix de la langue et celui du système de lecture sont deux décisions distinctes."
            }
        },
        "category": "05000000",
        "topic": {
            "en": "Accessibility",
            "ro": "Accesibilitate",
            "it": "Accessibilità"
        },
        "source": {
            "publisher": "American Foundation for the Blind",
            "url": "https://www.afb.org/blindness-and-low-vision/braille/what-braille"
        },
        "copy": {
            "en": {
                "title": "Braille is a reading code, not a separate language.",
                "explanation": "Patterns of raised dots represent written language. The familiar six-dot cell has two columns of three positions, with combinations for letters, numbers and other signs.",
                "connection": "Language and accessible reading format are separate choices."
            },
            "ro": {
                "title": "Braille este un sistem de scriere, nu o limba separata.",
                "explanation": "Combinatiile de puncte reliefate reprezinta limbajul scris. Celula obisnuita cu sase puncte are doua coloane de cate trei pozitii, pentru litere, numere si semne.",
                "connection": "Limba si formatul accesibil de lectura sunt alegeri diferite."
            },
            "it": {
                "title": "Il Braille è un codice di scrittura, non una lingua.",
                "explanation": "I punti in rilievo rappresentano il linguaggio scritto. La comune cella a sei punti ha due colonne di tre posizioni, per lettere, numeri e segni.",
                "connection": "La lingua e il formato di lettura accessibile sono scelte diverse."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:10:14.000Z",
        "reviewBy": "2027-05-21T22:10:14.000Z"
    },
    {
        "id": "torino-museo-egizio-1824",
        "readingEditions": {
            "fr": {
                "topic": "Histoire",
                "title": "Le musée égyptien de Turin remonte à 1824.",
                "explanation": "Fondé en 1824, le Museo Egizio se présente comme le plus ancien musée au monde entièrement consacré à la civilisation de l’Égypte ancienne.",
                "connection": "Cette institution turinoise relie le patrimoine culturel de la ville à l’Égypte ancienne.",
                "geographyLabel": "Turin, Italie"
            }
        },
        "category": "01000000",
        "topic": {
            "en": "History",
            "ro": "Istorie",
            "it": "Storia"
        },
        "geography": {
            "countryCode": "IT",
            "cityIds": [
                "3165524"
            ],
            "label": {
                "en": "Turin · Italy",
                "ro": "Torino · Italia",
                "it": "Torino · Italia"
            }
        },
        "source": {
            "publisher": "Museo Egizio",
            "url": "https://www.museoegizio.it/en/discover/story"
        },
        "copy": {
            "en": {
                "title": "Turin's Egyptian museum dates to 1824.",
                "explanation": "Founded in 1824, Museo Egizio describes itself as the world's oldest museum devoted entirely to ancient Egyptian culture.",
                "connection": "A Turin institution connects the city's cultural heritage with ancient Egypt."
            },
            "ro": {
                "title": "Muzeul egiptean din Torino dateaza din 1824.",
                "explanation": "Fondat in 1824, Museo Egizio se prezinta drept cel mai vechi muzeu din lume dedicat integral culturii Egiptului antic.",
                "connection": "O institutie din Torino leaga patrimoniul cultural al orasului de Egiptul antic."
            },
            "it": {
                "title": "Il museo egizio di Torino risale al 1824.",
                "explanation": "Fondato nel 1824, il Museo Egizio si presenta come il più antico museo al mondo dedicato interamente alla cultura dell'antico Egitto.",
                "connection": "Un'istituzione torinese collega il patrimonio culturale della città all'antico Egitto."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:36:16.000Z",
        "reviewBy": "2027-05-21T22:36:16.000Z"
    },
    {
        "id": "bucharest-athenaeum-circular-foundations",
        "readingEditions": {
            "fr": {
                "topic": "Histoire",
                "title": "Pourquoi l’Athénée roumain de Bucarest est-il rond ?",
                "explanation": "L’Athénée roumain a été construit sur des fondations destinées à un manège équestre. Sa forme circulaire vient de ce premier projet.",
                "connection": "Les plans d’un lieu d’équitation ont ainsi donné sa forme à une salle de concert de Bucarest.",
                "geographyLabel": "Bucarest, Roumanie"
            }
        },
        "category": "01000000",
        "topic": {
            "en": "History",
            "ro": "Istorie",
            "it": "Storia"
        },
        "geography": {
            "countryCode": "RO",
            "cityIds": [
                "683506"
            ],
            "label": {
                "en": "Bucharest · Romania",
                "ro": "Bucuresti · Romania",
                "it": "Bucarest · Romania"
            }
        },
        "source": {
            "publisher": "Filarmonica George Enescu",
            "url": "https://www.filarmonicaenescu.ro/ro/istoric-ateneul-roman"
        },
        "copy": {
            "en": {
                "title": "Why Bucharest's Athenaeum is round.",
                "explanation": "The Romanian Athenaeum was built over foundations prepared for a riding school. Its circular shape comes from that earlier project.",
                "connection": "Plans for horse riding helped shape a space for music in Bucharest."
            },
            "ro": {
                "title": "De ce este Ateneul din Bucuresti rotund.",
                "explanation": "Ateneul Roman a fost construit peste fundatiile pregatite pentru o scoala de echitatie. De aici provine forma sa circulara.",
                "connection": "Un proiect pentru echitatie a influentat arhitectura unei sali de concerte din Bucuresti."
            },
            "it": {
                "title": "Perché l'Ateneo di Bucarest è rotondo.",
                "explanation": "L'Ateneo Romeno fu costruito sulle fondamenta predisposte per una scuola di equitazione. La sua forma circolare deriva da quel progetto precedente.",
                "connection": "Un progetto per l'equitazione ha contribuito a dare forma a uno spazio per la musica a Bucarest."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-22T22:36:16.000Z",
        "reviewBy": "2027-05-21T22:36:16.000Z"
    },
    {
        "id": "computer-industry-1992-nov-23",
        "readingEditions": {
            "fr": {
                "topic": "Histoire de l’informatique",
                "title": "Le 23 novembre 1992, la presse décrivait une industrie informatique en crise.",
                "explanation": "Business Week faisait état de fortes pressions sur les constructeurs, de pertes attendues chez IBM et de suppressions d’emplois dans le secteur. Le Computer History Museum revient sur cet épisode dans sa chronologie du 23 novembre.",
                "connection": "Pour relire une prévision ancienne, comparez-la à ce qui s’est passé ensuite."
            }
        },
        "category": "13000000",
        "format": "on-this-day",
        "calendarDay": "11-23",
        "topic": {
            "en": "Technology history",
            "ro": "Istoria tehnologiei",
            "it": "Storia della tecnologia"
        },
        "source": {
            "publisher": "Computer History Museum",
            "url": "https://www.computerhistory.org/tdih/november/23/"
        },
        "copy": {
            "en": {
                "title": "23 November 1992: the computer industry was considered in crisis.",
                "explanation": "Business Week described severe pressure on computer makers, including expected losses at IBM and layoffs across the sector. The Computer History Museum documents the episode in its November 23 timeline.",
                "connection": "A historic forecast is not a verified future. Compare predictions with later outcomes."
            },
            "ro": {
                "title": "23 noiembrie 1992: industria calculatoarelor era considerata in criza.",
                "explanation": "Business Week descria dificultatile industriei, pierderile estimate la IBM si concedierile din sector. Computer History Museum documenteaza episodul in cronologia zilei de 23 noiembrie.",
                "connection": "O prognoza istorica nu este un viitor cert. Merita comparata cu evolutia ulterioara."
            },
            "it": {
                "title": "23 novembre 1992: il settore dei computer era ritenuto in crisi.",
                "explanation": "Business Week descriveva le difficolta dei produttori, perdite previste per IBM e licenziamenti nel settore. Il Computer History Museum documenta questo episodio nella cronologia del 23 novembre.",
                "connection": "Una previsione storica non equivale a un futuro accertato."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T09:00:00.000Z",
        "reviewBy": "2027-05-20T09:00:00.000Z"
    },
    {
        "id": "apple-cinnamon-oats",
        "readingEditions": {
            "fr": {
                "topic": "Cuisine du quotidien",
                "title": "Porridge chaud à la pomme et à la cannelle",
                "explanation": "Faites cuire des flocons d’avoine et des morceaux de pomme dans de l’eau ou du lait. Ajoutez de la cannelle et ajustez le sucre à votre goût. La cuisson dépend du type de flocons. La recette de Food Hero précise les quantités et les étapes testées.",
                "connection": "Pour conserver ce qui reste du petit-déjeuner, placez-le au réfrigérateur dans les deux heures."
            }
        },
        "category": "10000000",
        "format": "recipe",
        "topic": {
            "en": "Everyday cooking",
            "ro": "Gastronomie practica",
            "it": "Cucina quotidiana"
        },
        "source": {
            "publisher": "Food Hero / Oregon State University",
            "url": "https://foodhero.org/recipes/apple-spice-oatmeal"
        },
        "copy": {
            "en": {
                "title": "Warm apple and cinnamon oats.",
                "explanation": "Cook oats with chopped apple and water or milk; finish with cinnamon and adjust the sweetness. Cooking time depends on the type of oats. See the original Food Hero recipe for tested quantities and instructions.",
                "connection": "A simple breakfast idea. Refrigerate leftovers within two hours."
            },
            "ro": {
                "title": "Ovaz cald cu mar si scortisoara.",
                "explanation": "Fierbe ovazul cu mar taiat si apa sau lapte, apoi adauga scortisoara. Timpul depinde de tipul de ovaz. Reteta originala Food Hero include cantitatile si instructiunile verificate.",
                "connection": "O idee practica pentru micul dejun. Pune resturile la frigider in cel mult doua ore."
            },
            "it": {
                "title": "Porridge caldo con mela e cannella.",
                "explanation": "Cuoci avena, mela a pezzi e acqua o latte; completa con cannella. I tempi dipendono dal tipo di avena. La ricetta originale Food Hero contiene dosi e istruzioni.",
                "connection": "Una colazione semplice. Conserva gli avanzi in frigorifero entro due ore."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T09:00:00.000Z",
        "reviewBy": "2027-05-20T09:00:00.000Z"
    },
    {
        "id": "care-breast-cancer-global",
        "readingEditions": {
            "fr": {
                "topic": "Information sur le cancer du sein",
                "title": "Cancer du sein : où trouver des informations fiables ?",
                "explanation": "L’Organisation mondiale de la Santé explique l’importance d’un diagnostic en temps utile et de l’accès au traitement et aux soins. Sa page officielle présente la maladie et les services de santé concernés.",
                "connection": "Pour savoir quel dépistage ou quels soins correspondent à votre situation, adressez-vous à un service de santé qualifié près de chez vous."
            }
        },
        "category": "07000000",
        "format": "care",
        "topic": {
            "en": "Breast cancer awareness",
            "ro": "Constientizare si preventie",
            "it": "Prevenzione e consapevolezza"
        },
        "source": {
            "publisher": "World Health Organization",
            "url": "https://www.who.int/news-room/fact-sheets/detail/breast-cancer"
        },
        "copy": {
            "en": {
                "title": "Breast cancer: informed attention matters.",
                "explanation": "The World Health Organization explains why timely diagnosis, access to treatment and care matter. Learn about the condition and available health services from the official source.",
                "connection": "Information here is not a personal screening recommendation. Consult qualified local services for eligibility and care."
            },
            "ro": {
                "title": "Cancerul de san: informatia corecta conteaza.",
                "explanation": "Organizatia Mondiala a Sanatatii explica importanta diagnosticului la timp, a accesului la tratament si a ingrijirii. Citeste sursa oficiala si verifica serviciile locale.",
                "connection": "Nu este o recomandare individuala de screening. Pentru eligibilitate si ingrijire, consulta serviciile medicale autorizate."
            },
            "it": {
                "title": "Tumore al seno: informarsi conta.",
                "explanation": "L'Organizzazione mondiale della sanita spiega l'importanza della diagnosi tempestiva, dell'accesso ai trattamenti e delle cure. Consulta la fonte ufficiale.",
                "connection": "Non e una raccomandazione personale di screening. Chiedi indicazioni ai servizi sanitari qualificati."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T11:15:00.000Z",
        "reviewBy": "2027-01-22T11:15:00.000Z"
    },
    {
        "id": "care-breast-screening-romania",
        "readingEditions": {
            "fr": {
                "topic": "Dépistage en Roumanie",
                "title": "En Roumanie, le programme DARIA informe sur le dépistage du cancer du sein.",
                "explanation": "La fondation Renașterea participe à ce programme d’information. Les coordonnées et les précisions publiées par l’organisateur permettent de savoir où une aide peut être disponible.",
                "connection": "Les lieux, rendez-vous et critères d’accès peuvent changer. Contactez l’organisateur avant de vous déplacer.",
                "geographyLabel": "Roumanie"
            }
        },
        "category": "07000000",
        "format": "care",
        "topic": {
            "en": "Screening access in Romania",
            "ro": "Acces la screening in Romania",
            "it": "Screening in Romania"
        },
        "geography": {
            "countryCode": "RO",
            "cityIds": [],
            "label": {
                "en": "Romania",
                "ro": "Romania",
                "it": "Romania"
            }
        },
        "source": {
            "publisher": "Fundatia Renasterea",
            "url": "https://fundatiarenasterea.ro/a-fost-lansat-programul-national-de-screening-pentru-cancerul-de-san-daria-depistarea-activa-responsabilitate-informatie-si-acces/"
        },
        "copy": {
            "en": {
                "title": "Closer access to breast cancer screening in Romania.",
                "explanation": "Fundatia Renasterea participates in the DARIA screening information programme. Consult the organiser's official programme details and contacts to understand where assistance may be available.",
                "connection": "Locations, appointments and eligibility can change. Use the organiser's official contacts to confirm before travelling."
            },
            "ro": {
                "title": "Screeningul pentru cancerul de san, mai aproape de comunitati.",
                "explanation": "Fundatia Renasterea participa la programul de informare si screening DARIA. Consulta informatiile oficiale ale organizatorului despre proiect si datele de contact.",
                "connection": "Locurile, programarile si eligibilitatea trebuie confirmate direct cu organizatorii. DLKT nu efectueaza programari."
            },
            "it": {
                "title": "Screening del tumore al seno piu accessibile in Romania.",
                "explanation": "Fundatia Renasterea partecipa al programma DARIA dedicato all'informazione e all'accesso allo screening. Consulta la fonte ufficiale.",
                "connection": "Sedi, disponibilita ed eleggibilita vanno confermate direttamente con gli organizzatori."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T11:15:00.000Z",
        "reviewBy": "2027-01-22T11:15:00.000Z"
    },
    {
        "id": "care-palliative-romania",
        "readingEditions": {
            "fr": {
                "topic": "Soins palliatifs et bénévolat",
                "title": "En Roumanie, des bénévoles peuvent soutenir les personnes gravement malades.",
                "explanation": "HOSPICE Casa Speranței présente des possibilités de bénévolat et d’autres façons de s’engager auprès des patients. Son site officiel indique les possibilités proposées actuellement.",
                "connection": "Les démarches de soutien et les dons éventuels se font directement auprès de l’organisme.",
                "geographyLabel": "Roumanie"
            }
        },
        "category": "07000000",
        "format": "care",
        "topic": {
            "en": "Palliative care and volunteering",
            "ro": "Ingrijire paliativa si voluntariat",
            "it": "Cure palliative e volontariato"
        },
        "geography": {
            "countryCode": "RO",
            "cityIds": [],
            "label": {
                "en": "Romania",
                "ro": "Romania",
                "it": "Romania"
            }
        },
        "source": {
            "publisher": "HOSPICE Casa Sperantei",
            "url": "https://hospice.ro/implica-te"
        },
        "copy": {
            "en": {
                "title": "Help make compassionate care accessible.",
                "explanation": "HOSPICE Casa Sperantei explains opportunities to support patients with serious illnesses through volunteering and other forms of involvement. Check the official organisation's current options.",
                "connection": "Any support or donation takes place directly through the organisation, not through DLKT."
            },
            "ro": {
                "title": "Ajuta ingrijirea celor cu boli grave.",
                "explanation": "HOSPICE Casa Sperantei prezinta modalitati de implicare pentru sustinerea pacientilor cu boli grave, inclusiv voluntariatul. Consulta direct initiativele actuale ale fundatiei.",
                "connection": "Orice sustinere sau donatie are loc direct la organizatie, nu prin DLKT."
            },
            "it": {
                "title": "Aiuta ad assicurare cure con dignita.",
                "explanation": "HOSPICE Casa Sperantei presenta opportunita per aiutare pazienti con malattie gravi, incluso il volontariato. Consulta l'organizzazione ufficiale.",
                "connection": "Qualsiasi sostegno o donazione avviene direttamente presso l'organizzazione, non tramite DLKT."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T11:15:00.000Z",
        "reviewBy": "2027-01-22T11:15:00.000Z"
    },
    {
        "id": "care-blood-donation-global",
        "readingEditions": {
            "fr": {
                "topic": "Don de sang bénévole",
                "title": "Comment se renseigner sur le don de sang ?",
                "explanation": "Pour la Journée mondiale du donneur de sang 2026, l’Organisation mondiale de la Santé explique l’importance du don volontaire. Un service de transfusion reconnu près de chez vous pourra vous informer sur les conditions à remplir.",
                "connection": "Vérifiez votre admissibilité et les possibilités de rendez-vous directement auprès du service local."
            }
        },
        "category": "07000000",
        "format": "care",
        "topic": {
            "en": "Voluntary blood donation",
            "ro": "Donare voluntara de sange",
            "it": "Donazione volontaria di sangue"
        },
        "source": {
            "publisher": "World Health Organization",
            "url": "https://www.who.int/campaigns/world-blood-donor-day/2026"
        },
        "copy": {
            "en": {
                "title": "One simple way to help: learn about blood donation.",
                "explanation": "The World Health Organization's 2026 World Blood Donor Day campaign explains the importance of voluntary blood donation. Look up recognised local services if you want to learn about eligibility.",
                "connection": "Do not assume eligibility or an active appointment from this card. Confirm requirements with your local blood service."
            },
            "ro": {
                "title": "Un gest cu impact: intereseaza-te despre donarea de sange.",
                "explanation": "Campania OMS pentru Ziua Mondiala a Donatorului de Sange 2026 explica de ce conteaza donarea voluntara. Verifica serviciile autorizate din zona ta.",
                "connection": "Eligibilitatea si disponibilitatea se confirma la centrul local de transfuzie. Acesta este un mesaj de informare, nu o programare."
            },
            "it": {
                "title": "Un gesto utile: informati sulla donazione del sangue.",
                "explanation": "La campagna OMS 2026 spiega l'importanza della donazione volontaria. Rivolgiti ai servizi riconosciuti nella tua zona.",
                "connection": "Requisiti e disponibilita vanno confermati presso i servizi locali. Non e una prenotazione."
            }
        },
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-23T11:15:00.000Z",
        "reviewBy": "2027-01-22T11:15:00.000Z"
    },
    {
        "id": "dlkt-useful-offline-map",
        "readingEditions": {
            "fr": {
                "topic": "Navigation hors connexion",
                "title": "Téléchargez votre carte avant de perdre le réseau.",
                "explanation": "Google Maps permet de télécharger certaines zones. La disponibilité varie. Hors connexion, les itinéraires à pied, à vélo et en transports en commun, ainsi que le trafic en temps réel, sont indisponibles.",
                "connection": "Tant que vous êtes en ligne, téléchargez une zone qui couvre tout le trajet."
            }
        },
        "format": "useful",
        "category": "10000000",
        "topic": {
            "en": "Offline navigation",
            "ro": "Navigatie offline",
            "it": "Navigazione offline"
        },
        "source": {
            "publisher": "Google Maps Help",
            "url": "https://support.google.com/maps/answer/6291838/"
        },
        "copy": {
            "ro": {
                "title": "Salveaza harta inainte sa ramai fara semnal",
                "explanation": "Google Maps permite descarcarea unor zone pentru utilizare offline. Disponibilitatea variaza; fara internet nu ai indicatii pentru mers pe jos, bicicleta sau transport public si nici trafic in timp real.",
                "connection": "Descarca zona intregului traseu cat esti conectat."
            },
            "en": {
                "title": "Save the map before losing your signal",
                "explanation": "Google Maps lets you download areas for offline use. Availability varies; without internet, walking, cycling and public transport directions are unavailable, along with live traffic.",
                "connection": "Download the area covering your entire route while connected."
            },
            "it": {
                "title": "Salva la mappa prima di perdere il segnale",
                "explanation": "Google Maps permette di scaricare aree da usare offline. La disponibilità varia; senza internet mancano le indicazioni a piedi, in bici e con mezzi pubblici, oltre al traffico in tempo reale.",
                "connection": "Scarica l'area dell'intero percorso mentre sei connesso."
            }
        },
        "publishAt": "2026-11-25T00:45:05.000Z",
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-useful-email-second-step",
        "readingEditions": {
            "fr": {
                "topic": "Sécurité des comptes",
                "title": "Activez la validation en deux étapes pour votre messagerie.",
                "explanation": "La validation en deux étapes rend l’accès à votre compte plus difficile même si quelqu’un vole votre mot de passe. Vérifiez vos paramètres de sécurité et conservez les codes de secours en lieu sûr si votre service en fournit.",
                "connection": "Commencez par l’adresse qui vous sert à récupérer l’accès à vos autres comptes."
            }
        },
        "format": "useful",
        "category": "13000000",
        "topic": {
            "en": "Account security",
            "ro": "Securitatea conturilor",
            "it": "Sicurezza degli account"
        },
        "source": {
            "publisher": "UK National Cyber Security Centre",
            "url": "https://www.ncsc.gov.uk/guidance/setting-2-step-verification-2sv"
        },
        "copy": {
            "ro": {
                "title": "Adauga un al doilea pas la intrarea in email",
                "explanation": "Verificarea in doi pasi ingreuneaza accesul unui intrus chiar daca parola este furata. Cauta optiunea in setarile de securitate si pastreaza in siguranta codurile de rezerva, daca serviciul le ofera.",
                "connection": "Incepe cu emailul folosit pentru recuperarea celorlalte conturi."
            },
            "en": {
                "title": "Add a second step to your email login",
                "explanation": "Two-step verification makes intrusion harder even if a password is stolen. Check your security settings and store backup codes safely when your service provides them.",
                "connection": "Start with the email used to recover your other accounts."
            },
            "it": {
                "title": "Aggiungi un secondo passaggio all'accesso alla posta",
                "explanation": "La verifica in due passaggi rende più difficile entrare anche con una password rubata. Controlla le impostazioni di sicurezza e conserva al sicuro gli eventuali codici di recupero.",
                "connection": "Inizia dall'email usata per recuperare gli altri account."
            }
        },
        "publishAt": "2026-11-25T00:45:05.000Z",
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-useful-repair-before-replace",
        "readingEditions": {
            "fr": {
                "topic": "Réparation et réemploi",
                "title": "Avant de remplacer un objet, renseignez-vous sur sa réparation.",
                "explanation": "Dans un Repair Café, les visiteurs réparent leurs objets avec l’aide de bénévoles expérimentés. Vérifiez les dates près de chez vous et les objets acceptés. Certaines pannes ne pourront pas être réparées.",
                "connection": "Choisissez un objet en panne et cherchez un atelier à proximité."
            }
        },
        "format": "useful",
        "category": "06000000",
        "topic": {
            "en": "Repair and reuse",
            "ro": "Reparare si reutilizare",
            "it": "Riparazione e riuso"
        },
        "source": {
            "publisher": "Repair Cafe International Foundation",
            "url": "https://www.repaircafe.org/en/about/"
        },
        "copy": {
            "ro": {
                "title": "Inainte sa inlocuiesti un obiect, cauta o reparatie",
                "explanation": "La Repair Cafe, vizitatorii incearca sa repare obiecte impreuna cu voluntari priceputi. Verifica existenta unui eveniment apropiat si ce obiecte accepta; nu orice defect poate fi rezolvat.",
                "connection": "Alege un obiect defect si verifica optiunile locale."
            },
            "en": {
                "title": "Before replacing something, look for a repair",
                "explanation": "At Repair Cafe, visitors work on broken belongings with skilled volunteers. Check for a nearby event and which objects it accepts; not every fault can be fixed.",
                "connection": "Choose one broken item and check local options."
            },
            "it": {
                "title": "Prima di sostituire un oggetto, cerca una riparazione",
                "explanation": "Nei Repair Cafe, i visitatori riparano oggetti insieme a volontari esperti. Verifica gli incontri vicini e gli oggetti accettati; non tutti i guasti possono essere risolti.",
                "connection": "Scegli un oggetto rotto e verifica le possibilità locali."
            }
        },
        "publishAt": "2026-11-26T06:00:00.000Z",
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-elsewhere-helsinki-shared-workshop",
        "readingEditions": {
            "fr": {
                "topic": "Ateliers municipaux",
                "title": "À Helsinki, la bibliothèque Oodi abrite aussi un atelier.",
                "explanation": "On peut y utiliser sur place des machines à coudre et d’autres équipements de création. L’utilisation des machines est gratuite, les fournitures sont payantes et les modalités de réservation varient.",
                "connection": "Votre bibliothèque propose peut-être aussi un espace pour des projets pratiques.",
                "geographyLabel": "Helsinki, Finlande"
            }
        },
        "format": "elsewhere",
        "distribution": "cross-border",
        "geography": {
            "countryCode": "FI",
            "cityIds": [],
            "label": {
                "en": "Helsinki, Finland",
                "ro": "Helsinki, Finlanda",
                "it": "Helsinki, Finlandia"
            }
        },
        "category": "05000000",
        "topic": {
            "en": "Shared city workshops",
            "ro": "Ateliere urbane comune",
            "it": "Laboratori urbani condivisi"
        },
        "source": {
            "publisher": "Oodi Helsinki Central Library",
            "url": "https://oodihelsinki.fi/en/services/urban-workshop/"
        },
        "copy": {
            "ro": {
                "title": "La Helsinki, biblioteca iti ofera si un atelier",
                "explanation": "Biblioteca Oodi pune la dispozitie masini de cusut si alte echipamente creative pentru lucru pe loc. Utilizarea echipamentelor este gratuita, materialele se platesc, iar conditiile de rezervare difera.",
                "connection": "Verifica daca biblioteca ta ofera spatii pentru proiecte practice."
            },
            "en": {
                "title": "In Helsinki, the library also offers a workshop",
                "explanation": "Oodi library provides sewing machines and other creative equipment for use on site. Equipment use is free, materials cost extra, and booking requirements vary.",
                "connection": "Check whether your library offers space for practical projects."
            },
            "it": {
                "title": "A Helsinki, la biblioteca offre anche un laboratorio",
                "explanation": "La biblioteca Oodi mette a disposizione macchine da cucire e attrezzature creative da usare sul posto. L'uso è gratuito, i materiali si pagano e le condizioni di prenotazione variano.",
                "connection": "Verifica se la tua biblioteca offre spazi per progetti pratici."
            }
        },
        "publishAt": "2026-11-25T00:45:05.000Z",
        "kind": "knowledge",
        "revision": 2,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-elsewhere-paris-schoolyard-oasis",
        "readingEditions": {
            "fr": {
                "topic": "Espaces de quartier",
                "title": "À Paris, les cours d’école Oasis s’ouvrent au quartier.",
                "explanation": "Les cours rénovées dans le cadre du programme Oasis intègrent davantage de végétation, d’ombre et une meilleure gestion des eaux de pluie. Certaines accueillent les habitants en dehors des heures de classe, selon les modalités locales.",
                "connection": "Une piste à discuter pour les espaces qui existent déjà dans votre quartier.",
                "geographyLabel": "Paris, France"
            }
        },
        "format": "elsewhere",
        "distribution": "cross-border",
        "geography": {
            "countryCode": "FR",
            "cityIds": [],
            "label": {
                "en": "Paris, France",
                "ro": "Paris, Franta",
                "it": "Parigi, Francia"
            }
        },
        "category": "06000000",
        "topic": {
            "en": "Neighbourhood spaces",
            "ro": "Spatii de cartier",
            "it": "Spazi di quartiere"
        },
        "source": {
            "publisher": "Ville de Paris",
            "url": "https://www.paris.fr/pages/les-cours-oasis-7389"
        },
        "copy": {
            "ro": {
                "title": "Paris transforma curtile scolilor in oaze de cartier",
                "explanation": "Curti scolare renovate prin programul Oasis includ vegetatie, umbra si o gestionare mai buna a apei de ploaie. Unele primesc si locuitori in afara orelor scolare, conform regulilor locale.",
                "connection": "O idee de discutat pentru spatiile deja existente in cartier."
            },
            "en": {
                "title": "Paris turns schoolyards into neighbourhood oases",
                "explanation": "Schoolyards renovated through the Oasis programme include vegetation, shade and improved rainwater management. Some also welcome residents outside school hours, subject to local arrangements.",
                "connection": "An idea to discuss for spaces your neighbourhood already has."
            },
            "it": {
                "title": "Parigi trasforma i cortili scolastici in oasi di quartiere",
                "explanation": "I cortili rinnovati dal programma Oasis includono vegetazione, ombra e una migliore gestione della pioggia. Alcuni accolgono anche gli abitanti fuori dall'orario scolastico, secondo le regole locali.",
                "connection": "Un'idea da discutere per gli spazi già presenti nel quartiere."
            }
        },
        "publishAt": "2026-11-26T06:00:00.000Z",
        "kind": "knowledge",
        "revision": 2,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "id": "dlkt-care-contribute-to-research",
        "readingEditions": {
            "fr": {
                "topic": "Sciences participatives",
                "title": "Vous pouvez participer à la recherche sans être spécialiste.",
                "explanation": "Sur Zooniverse, des bénévoles classent des images, des archives et d’autres données issues de recherches réelles. Aucune expérience spécialisée n’est nécessaire. Chaque projet fournit ses propres consignes.",
                "connection": "Choisissez un projet qui vous intéresse et essayez une première tâche."
            }
        },
        "format": "care",
        "category": "13000000",
        "topic": {
            "en": "Volunteer research",
            "ro": "Voluntariat pentru cercetare",
            "it": "Volontariato per la ricerca"
        },
        "source": {
            "publisher": "Zooniverse",
            "url": "https://www.zooniverse.org/about"
        },
        "copy": {
            "ro": {
                "title": "Poti contribui la cercetare fara sa fii cercetator",
                "explanation": "Pe Zooniverse, voluntarii clasifica imagini, documente si alte date reale pentru proiecte de cercetare. Nu este necesara experienta de specialitate, dar fiecare proiect are propriile instructiuni.",
                "connection": "Alege un proiect care te intereseaza si incearca o sarcina."
            },
            "en": {
                "title": "You can contribute to research without being a researcher",
                "explanation": "On Zooniverse, volunteers classify images, records and other real research data. Specialist experience is not required, but each project has its own instructions.",
                "connection": "Choose a project that interests you and try a task."
            },
            "it": {
                "title": "Puoi contribuire alla ricerca senza essere un ricercatore",
                "explanation": "Su Zooniverse, i volontari classificano immagini, documenti e altri dati reali per la ricerca. Non serve esperienza specialistica, ma ogni progetto ha istruzioni proprie.",
                "connection": "Scegli un progetto che ti interessa e prova un'attività."
            }
        },
        "publishAt": "2026-11-27T06:00:00.000Z",
        "kind": "knowledge",
        "revision": 1,
        "reviewedAt": "2026-11-25T00:45:05.000Z",
        "reviewBy": "2026-12-25T00:45:05.000Z"
    },
    {
        "kind": "knowledge",
        "id": "dlkt-elsewhere-nsw-fuelcheck",
        "revision": 1,
        "category": "04000000",
        "format": "elsewhere",
        "distribution": "cross-border",
        "topic": {
            "en": "Fuel price comparison",
            "ro": "Compararea prețurilor carburanților",
            "it": "Confronto prezzi carburanti"
        },
        "source": {
            "publisher": "NSW Government",
            "url": "https://www.nsw.gov.au/legal-and-justice/consumer-rights-and-protection/advertising-product-packaging-and-pricing-laws/fuel-pricing-discounts-and-signage/check-fuel-prices"
        },
        "geography": {
            "countryCode": "AU",
            "cityIds": [],
            "label": {
                "en": "New South Wales, Australia",
                "ro": "New South Wales, Australia",
                "it": "Nuovo Galles del Sud, Australia"
            }
        },
        "copy": {
            "en": {
                "title": "In New South Wales, drivers can compare fuel prices before choosing a station.",
                "explanation": "The NSW Government's free FuelCheck service displays current fuel prices at different stations, helping drivers compare options before refuelling.",
                "connection": "Look for a reliable local comparison service, compare the same fuel type, and consider distance. Use your phone only when you are not driving."
            },
            "ro": {
                "title": "În New South Wales, șoferii pot compara prețurile carburanților înainte să aleagă o benzinărie.",
                "explanation": "Serviciul gratuit FuelCheck, oferit de autoritățile din NSW, afișează prețurile actuale la diferite benzinării, pentru a facilita compararea opțiunilor înainte de alimentare.",
                "connection": "Verifică dacă există un comparator local de încredere, compară același tip de carburant și ia în calcul distanța. Nu folosi telefonul la volan."
            },
            "it": {
                "title": "Nel Nuovo Galles del Sud, gli automobilisti possono confrontare i prezzi dei carburanti prima di scegliere una stazione.",
                "explanation": "Il servizio gratuito FuelCheck del governo del Nuovo Galles del Sud mostra i prezzi correnti dei carburanti presso diverse stazioni, aiutando a confrontare le opzioni prima del rifornimento.",
                "connection": "Cerca un servizio locale affidabile, confronta lo stesso tipo di carburante e considera la distanza. Non usare il telefono mentre guidi."
            }
        },
        "reviewedAt": "2026-11-26T20:33:43.000Z",
        "reviewBy": "2026-12-26T20:33:43.000Z"
    }
];
export const KNOWLEDGE_CARDS = Object.freeze(validateKnowledgeCatalog(reviewed));
