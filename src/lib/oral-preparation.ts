// Partagé avec l'éditeur (navigateur) : ne dépend pas du SDK Anthropic.

// La préparation d'un oral : « 1. Question » puis « → réponse attendue ».
export function formatOralQuestions(
  questions: { question: string; answer: string }[]
) {
  return questions
    .map(
      (q, i) =>
        `${i + 1}. ${q.question}${q.answer ? `\n→ ${q.answer}` : ""}`
    )
    .join("\n\n");
}
