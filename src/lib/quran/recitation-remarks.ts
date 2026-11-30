// Remarques de récitation, sous une forme sérialisable (dates en ISO) pour
// passer du serveur au client. Partagé par le lecteur, le panneau élève de
// /memorisation et la page de marquage du dashboard.
export type RecitationRemark = {
  id: string;
  chapterId: number;
  // null/null : remarque sur la sourate entière.
  verseStart: number | null;
  verseEnd: number | null;
  // Mot visé (1 = premier mot du verset, marqueur de fin exclu) ; seulement
  // quand la remarque porte sur un seul verset.
  wordPosition: number | null;
  body: string;
  resolvedAt: string | null;
  createdAt: string;
};

// Tri d'affichage : sourate, puis versets (la sourate entière en premier),
// puis la plus récente d'abord.
export function compareRemarks(a: RecitationRemark, b: RecitationRemark) {
  if (a.chapterId !== b.chapterId) return a.chapterId - b.chapterId;
  const aStart = a.verseStart ?? 0;
  const bStart = b.verseStart ?? 0;
  if (aStart !== bStart) return aStart - bStart;
  return b.createdAt.localeCompare(a.createdAt);
}

export function remarkVerseLabel(remark: RecitationRemark): string {
  if (remark.verseStart === null) return "Toute la sourate";
  if (remark.verseEnd === null || remark.verseEnd === remark.verseStart) {
    return remark.wordPosition === null
      ? `Verset ${remark.verseStart}`
      : `Verset ${remark.verseStart}, mot ${remark.wordPosition}`;
  }
  return `Versets ${remark.verseStart} à ${remark.verseEnd}`;
}

// Remarques non réglées qui touchent un verset, indexées par clé "2:255",
// pour que le lecteur souligne le texte concerné en un seul lookup par mot.
// Une remarque sur la sourate entière ne souligne rien (elle couvrirait
// toute la page) : elle reste visible dans le panneau.
export function indexOpenRemarksByVerse(
  remarks: RecitationRemark[]
): Map<string, RecitationRemark[]> {
  const index = new Map<string, RecitationRemark[]>();
  for (const remark of remarks) {
    if (remark.resolvedAt !== null || remark.verseStart === null) continue;
    const end = remark.verseEnd ?? remark.verseStart;
    for (let verse = remark.verseStart; verse <= end; verse++) {
      const key = `${remark.chapterId}:${verse}`;
      const list = index.get(key);
      if (list) list.push(remark);
      else index.set(key, [remark]);
    }
  }
  return index;
}

// Le mot (ou le verset entier, si une remarque ne vise pas de mot précis)
// est-il concerné par une remarque ouverte ?
export function remarksForWord(
  remarksOfVerse: RecitationRemark[] | undefined,
  wordPosition: number | null
): RecitationRemark[] {
  if (!remarksOfVerse) return [];
  return remarksOfVerse.filter(
    (r) =>
      r.wordPosition === null ||
      (wordPosition !== null && r.wordPosition === wordPosition)
  );
}
