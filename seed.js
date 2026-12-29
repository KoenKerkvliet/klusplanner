// Startgegevens. Alleen gebruikt als het bord lokaal draait en nog leeg is.
// Bedragen zijn grove schattingen; pas ze aan zodra er offertes zijn.
// Materiaal is ruim begroot (incl. marge voor tegenvallers); arbeid is wat een vakman ongeveer kost.
const ROOMS = {"1": ["Meterkast"], "2": ["Hele huis"], "3": ["Hal", "Tussenhal", "Woonkamer", "Eetkamer", "Keuken"], "4": ["Tussenhal", "Eetkamer"], "5": ["Hal", "Tussenhal", "Woonkamer", "Eetkamer", "Keuken"], "6": ["Tussenhal", "Eetkamer"], "7": ["Tussenhal"], "8": ["Zolder – kinderkamer"], "9": ["Hal", "Tussenhal", "Woonkamer", "Eetkamer", "Keuken"], "10": ["Hal", "Tussenhal", "Woonkamer", "Eetkamer", "Keuken"], "11": ["Zolder – kinderkamer"], "12": ["Hal", "Tussenhal", "Woonkamer", "Eetkamer", "Keuken"], "13": ["Overloop", "Slaapkamer 1 (3,9 × 3,8 m)", "Slaapkamer 2 (2,8 × 3,4 m)", "Slaapkamer 3 (3,9 × 4,6 m)"], "14": ["Tussenhal", "Eetkamer"], "15": ["Meterkast"], "16": ["Woonkamer"], "17": ["Overloop"], "18": ["Overloop"], "19": ["Zolder – kinderkamer"], "20": ["Zolder – kinderkamer"], "21": ["Zolder – kinderkamer"], "22": ["Zolder – kinderkamer"], "23": ["Zolder – kinderkamer"], "24": ["Zolder – berging"], "25": ["Zolder – berging"], "26": ["Hele huis"], "27": ["Hele huis"], "28": ["Keuken"], "29": ["Badkamer"], "30": ["Badkamer"], "31": ["Kelder"], "32": ["Bijkeuken (washok)"]};
const SPLIT = {"1": [1000, 0], "2": [450, 0], "3": [150, 2000], "4": [400, 700], "5": [900, 900], "6": [1000, 0], "7": [100, 400], "8": [900, 1200], "9": [500, 400], "10": [2400, 1200], "11": [1300, 1500], "12": [600, 1800], "13": [450, 1400], "14": [100, 300], "15": [900, 900], "16": [50, 150], "17": [300, 2200], "18": [2500, 1000], "19": [600, 700], "20": [300, 500], "21": [600, 400], "22": [900, 800], "23": [1700, 600], "24": [800, 500], "25": [600, 500], "26": [2500, 400], "27": [400, 3200], "28": [12000, 3000], "29": [1300, 1500], "30": [700, 1500], "31": [null, null], "32": [null, null]};
window.KLUS_SEED = [
  ["3 fasen aanvragen bij Enexis", "Meterkast", "voor", "2027-04-01", "2027-04-01", 1000, "Liefst al eerder aanvragen: er zijn wachttijden van weken tot maanden."],
  ["Container bestellen", "Hele huis", "voor", "2027-04-01", "2027-04-02", 400, "Laten leveren rond 5 april, voor het tegelwerk."],
  ["Tegels weghalen", "Benedenverdieping", "voor", "2027-04-05", "2027-04-09", 2000, "Laat staan als je toch laminaat over de tegels legt (eerst vlakheid meten)."],
  ["Binnenmuur plaatsen hal naar eetkamer", "Hal", "voor", "2027-04-12", "2027-04-13", 800, "Betonblokken, opening voor de deur laten."],
  ["Egaliseren", "Benedenverdieping", "voor", "2027-04-14", "2027-04-16", 1500, "Daarna ongeveer een week laten drogen."],
  ["Deur bestellen", "Hal", "voor", "2027-04-14", "2027-04-14", 900, "Glazen deur met kozijn. Bestellen zodra de opening vaststaat; vaak enkele weken levertijd."],
  ["Binnenmuur stucken", "Hal", "voor", "2027-04-15", "2027-04-16", 400, "Stucwerk 1 tot 2 weken laten drogen voor het verven."],
  ["Zolder isoleren", "Zolder – kinderkamer", "voor", "2027-04-19", "2027-04-23", 2000, "Mooi moment terwijl de egaline droogt."],
  ["Vloer isoleren", "Benedenverdieping", "voor", "2027-04-26", "2027-04-27", 800, null],
  ["Laminaat leggen", "Benedenverdieping", "voor", "2027-04-28", "2027-05-05", 2500, "Hal, eetkamer, keuken en zitkuil. Schatting voor ca. 60 m²; nog opmeten."],
  ["Zolder afwerken", "Zolder – kinderkamer", "voor", "2027-05-06", "2027-05-14", 2000, "Aftimmeren en afwerken met mooie platen."],
  ["Verven binnenmuren beneden", "Benedenverdieping", "voor", "2027-05-17", "2027-05-21", 800, null],
  ["Verven binnenmuren boven", "Eerste verdieping", "voor", "2027-05-24", "2027-05-28", 600, null],
  ["Glazen deur plaatsen", "Hal", "voor", null, null, null, null],
  ["Meterkast vervangen", "Meterkast", "voor", null, null, 1800, "Tegelijk met de 3 fasen aansluiting laten doen door een erkend installateur."],
  ["Tapijt zitkuil verwijderen", "Zitkuil", "voor", null, null, 150, null],
  ["Trapgat zagen in betonnen zoldervloer", "Zolder", "voor", null, null, 2500, "Laat een constructeur meekijken."],
  ["Vaste trap naar zolder plaatsen", "Zolder", "voor", null, null, 3500, null],
  ["Wandje met deur boven aan de trap", "Zolder – kinderkamer", "voor", null, null, 1200, "Trap en trapgat blijven achter de deur."],
  ["Leidingen over het dak omleggen", "Zolder – kinderkamer", "voor", null, null, 750, "Waarschijnlijk nodig, nog bevestigen."],
  ["Vloer leggen kinderkamer", "Zolder – kinderkamer", "voor", null, null, 1000, null],
  ["Kasten in de verre hoeken kinderkamer", "Zolder – kinderkamer", "voor", null, null, 1500, null],
  ["Verwarming zolder (airco die kan verwarmen)", "Zolder – kinderkamer", "voor", null, null, 2000, null],
  ["Vloer leggen berging", "Zolder – berging", "voor", null, null, 1200, null],
  ["Opbergkasten onder de dakschuinte", "Zolder – berging", "voor", null, null, 1000, null],
  ["Nieuwe raambekleding", "Hele huis", "voor", null, null, 3000, "Moment nog niet bepaald."],
  ["Kozijnen schuren en verven (antraciet)", "Hele huis", "na", null, null, 3500, null],
  ["Keuken vervangen", "Keuken", "na", null, null, 15000, null],
  ["Ligbad toevoegen", "Badkamer", "na", null, null, 2500, null],
  ["Muurtegels vervangen (helft badkamer)", "Badkamer", "na", null, null, 2000, null],
  ["Kelder oppakken", "Kelder", "na", null, null, null, "Nog bepalen wat er moet gebeuren."],
  ["Washok oppakken", "Washok", "na", null, null, null, "Nog bepalen wat er moet gebeuren."]
].map(([title, room, phase, start, end, budget, notes], i) => ({
  id: "k" + String(i + 1).padStart(3, "0"), title, room: ROOMS[i + 1].join(", "), rooms: ROOMS[i + 1], phase, house: "nieuw", status: "todo",
  start, end, who: "", material: SPLIT[i + 1][0], labor: SPLIT[i + 1][1],
  budget: SPLIT[i + 1][0] === null ? null : SPLIT[i + 1][0] + SPLIT[i + 1][1], notes, order: (i + 1) * 1000
}));
