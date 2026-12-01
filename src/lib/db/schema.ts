import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["admin", "contributor", "viewer"]);
export const ressourceTypeEnum = pgEnum("ressource_type", [
  "video",
  "pdf",
  "lien",
  "texte",
]);
export const ressourceStatusEnum = pgEnum("ressource_status", [
  "draft",
  "published",
]);
export const coursStatusEnum = pgEnum("cours_status", [
  "published",
  "coming_soon",
]);
export const questionTypeEnum = pgEnum("question_type", [
  "qcm",
  "vrai_faux",
  // Corrigée par l'admin (copie « à corriger »).
  "reponse_libre",
  // Évaluation orale : critère de la grille de notation.
  "critere_oral",
]);
// `ecrit` (« Contrôle des connaissances ») : passé sur la plateforme.
// `oral` (« Évaluation orale », oral en direct ou vidéo de lecture) : passé
// hors plateforme et noté par l'admin sur une grille.
export const quizFormatEnum = pgEnum("quiz_format", ["ecrit", "oral"]);
export const tentativeStatusEnum = pgEnum("tentative_status", [
  "corrigee",
  "a_corriger",
]);
export const memorizationStatusEnum = pgEnum("memorization_status", [
  "en_cours",
  "a_renforcer",
  "maitrise",
]);
export type MemorizationStatus =
  (typeof memorizationStatusEnum.enumValues)[number];

// Mirrors auth.users (Supabase-managed). One row per authenticated user.
export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  // Recomposé à partir du prénom et du nom à chaque enregistrement du profil :
  // c'est lui que l'app affiche partout.
  fullName: text("full_name"),
  // Renseignés par l'étudiant à l'inscription (lib/profile-info.ts), visibles
  // par les admins sur sa fiche de classe.
  firstName: text("first_name"),
  lastName: text("last_name"),
  phone: text("phone"),
  address: text("address"),
  birthDate: date("birth_date"),
  role: roleEnum("role").notNull().default("viewer"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const cours = pgTable("cours", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  // Nom du cours en arabe (ex. « العقيدة »), affiché en calligraphie ruq'a
  // sur la carte du cours. Facultatif.
  arabicTitle: text("arabic_title"),
  description: text("description"),
  status: coursStatusEnum("status").notNull().default("published"),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const thematiques = pgTable("thematiques", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  coursId: uuid("cours_id")
    .notNull()
    .references(() => cours.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description"),
  orderIndex: integer("order_index").notNull().default(0),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ressources = pgTable("ressources", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  thematiqueId: uuid("thematique_id")
    .notNull()
    .references(() => thematiques.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull().default(0),
  title: text("title").notNull(),
  type: ressourceTypeEnum("type").notNull(),
  url: text("url"),
  content: text("content"),
  description: text("description"),
  status: ressourceStatusEnum("status").notNull().default("published"),
  addedBy: uuid("added_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ressourceProgress = pgTable(
  "ressource_progress",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    ressourceId: uuid("ressource_id")
      .notNull()
      .references(() => ressources.id, { onDelete: "cascade" }),
    completedAt: timestamp("completed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.ressourceId] })]
);

export const quiz = pgTable("quiz", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  thematiqueId: uuid("thematique_id")
    .notNull()
    .references(() => thematiques.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull().default(0),
  title: text("title").notNull(),
  description: text("description"),
  status: ressourceStatusEnum("status").notNull().default("published"),
  passingScore: integer("passing_score").notNull().default(80),
  format: quizFormatEnum("format").notNull().default("ecrit"),
  // Nombre de tentatives par étudiant ; null = illimité.
  maxAttempts: integer("max_attempts"),
  // Avec une limite : la correction détaillée n'est montrée qu'une fois le
  // quiz réussi ou les tentatives épuisées.
  hideCorrections: boolean("hide_corrections").notNull().default(false),
  addedBy: uuid("added_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const quizQuestions = pgTable("quiz_questions", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  quizId: uuid("quiz_id")
    .notNull()
    .references(() => quiz.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull().default(0),
  prompt: text("prompt").notNull(),
  type: questionTypeEnum("type").notNull(),
  // Pour une réponse libre ou un critère : le corrigé / le descriptif, montré
  // à l'élève une fois noté.
  explanation: text("explanation"),
  // Critère d'oral : les questions que l'admin posera pour ce critère, avec
  // les réponses attendues. Jamais montrées à l'élève.
  preparation: text("preparation"),
  // Barème : 1 pour un QCM ou un Vrai/Faux, au demi-point sinon.
  points: numeric("points", { precision: 5, scale: 1, mode: "number" })
    .notNull()
    .default(1),
});

export const quizChoix = pgTable("quiz_choix", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  questionId: uuid("question_id")
    .notNull()
    .references(() => quizQuestions.id, { onDelete: "cascade" }),
  orderIndex: integer("order_index").notNull().default(0),
  label: text("label").notNull(),
  isCorrect: boolean("is_correct").notNull().default(false),
});

export const quizTentatives = pgTable("quiz_tentatives", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  quizId: uuid("quiz_id")
    .notNull()
    .references(() => quiz.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  // Points obtenus sur `totalPoints` (1 point par question avant les barèmes).
  // Tant que la tentative est `a_corriger`, `score` ne compte que la partie
  // corrigée automatiquement.
  score: numeric("score", { precision: 6, scale: 1, mode: "number" }).notNull(),
  totalPoints: numeric("total_points", {
    precision: 6,
    scale: 1,
    mode: "number",
  }).notNull(),
  status: tentativeStatusEnum("status").notNull().default("corrigee"),
  // Commentaire global de l'admin (copie ou oral).
  comment: text("comment"),
  gradedBy: uuid("graded_by").references(() => profiles.id, {
    onDelete: "set null",
  }),
  gradedAt: timestamp("graded_at", { withTimezone: true }),
  completedAt: timestamp("completed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Tentatives accordées en plus de la limite du quiz, par étudiant.
export const quizExtraAttempts = pgTable(
  "quiz_extra_attempts",
  {
    quizId: uuid("quiz_id")
      .notNull()
      .references(() => quiz.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    extra: integer("extra").notNull().default(0),
    grantedBy: uuid("granted_by").references(() => profiles.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.quizId, table.userId] })]
);

export const quizReponses = pgTable(
  "quiz_reponses",
  {
    tentativeId: uuid("tentative_id")
      .notNull()
      .references(() => quizTentatives.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => quizQuestions.id, { onDelete: "cascade" }),
    choixId: uuid("choix_id")
      .notNull()
      .references(() => quizChoix.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.tentativeId, table.choixId] })]
);

// Ce que l'admin note à la main : réponses libres d'une copie, critères et
// critères d'une évaluation orale.
export const quizReponsesNotees = pgTable(
  "quiz_reponses_notees",
  {
    tentativeId: uuid("tentative_id")
      .notNull()
      .references(() => quizTentatives.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => quizQuestions.id, { onDelete: "cascade" }),
    // Réponse libre de l'élève ; null pour un critère.
    answer: text("answer"),
    // null : pas encore noté (copie en attente).
    points: numeric("points", { precision: 5, scale: 1, mode: "number" }),
    comment: text("comment"),
  },
  (table) => [primaryKey({ columns: [table.tentativeId, table.questionId] })]
);

export const hadiths = pgTable("hadiths", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  thematiqueId: uuid("thematique_id")
    .notNull()
    .references(() => thematiques.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  arabicText: text("arabic_text").notNull(),
  translationFr: text("translation_fr").notNull(),
  translationWolof: text("translation_wolof"),
  source: text("source"),
  addedBy: uuid("added_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// Rapporteurs saisis une seule fois puis réutilisés d'un hadith à l'autre.
// Unicité insensible à la casse pour éviter "Muslim" / "muslim".
export const narrators = pgTable(
  "narrators",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("narrators_name_lower_idx").on(sql`lower(${table.name})`),
  ]
);

export const hadithNarrators = pgTable(
  "hadith_narrators",
  {
    hadithId: uuid("hadith_id")
      .notNull()
      .references(() => hadiths.id, { onDelete: "cascade" }),
    // restrict : un rapporteur encore cité par un hadith ne peut pas être
    // supprimé.
    narratorId: uuid("narrator_id")
      .notNull()
      .references(() => narrators.id, { onDelete: "restrict" }),
    orderIndex: integer("order_index").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.hadithId, table.narratorId] })]
);

export const seances = pgTable("seances", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  sessionDate: date("session_date"),
  summary: text("summary"),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const seanceThematiques = pgTable(
  "seance_thematiques",
  {
    seanceId: uuid("seance_id")
      .notNull()
      .references(() => seances.id, { onDelete: "cascade" }),
    thematiqueId: uuid("thematique_id")
      .notNull()
      .references(() => thematiques.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.seanceId, table.thematiqueId] })]
);

export const seanceRessources = pgTable(
  "seance_ressources",
  {
    seanceId: uuid("seance_id")
      .notNull()
      .references(() => seances.id, { onDelete: "cascade" }),
    ressourceId: uuid("ressource_id")
      .notNull()
      .references(() => ressources.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.seanceId, table.ressourceId] })]
);

export const quranMemorization = pgTable(
  "quran_memorization",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    chapterId: integer("chapter_id").notNull(),
    verseNumber: integer("verse_number").notNull(),
    // Dénormalisé ("2:255") pour un lookup direct côté client sans
    // reconstruire la clé à partir de chapterId+verseNumber.
    verseKey: text("verse_key").notNull(),
    status: memorizationStatusEnum("status").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.verseKey] }),
    index("quran_memorization_user_chapter_idx").on(
      table.userId,
      table.chapterId
    ),
  ]
);

// Remarque laissée par l'administrateur après une récitation, que l'élève lit
// dans son lecteur et sur /memorisation (il ne peut pas y répondre). Elle
// vise la sourate entière (versets null), une plage de versets, ou un mot
// précis d'un verset (wordPosition, même indexation que les mots du lecteur,
// marqueur de fin de verset exclu).
export const recitationRemarks = pgTable(
  "recitation_remarks",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    // Jamais montré à l'élève : on ne lui expose pas qui a quel rôle.
    authorId: uuid("author_id").references(() => profiles.id, {
      onDelete: "set null",
    }),
    chapterId: integer("chapter_id").notNull(),
    verseStart: integer("verse_start"),
    verseEnd: integer("verse_end"),
    wordPosition: integer("word_position"),
    body: text("body").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("recitation_remarks_user_chapter_idx").on(
      table.userId,
      table.chapterId
    ),
    check(
      "recitation_remarks_verse_range",
      sql`(${table.verseStart} is null and ${table.verseEnd} is null and ${table.wordPosition} is null)
        or (${table.verseStart} >= 1 and ${table.verseEnd} >= ${table.verseStart}
          and (${table.wordPosition} is null
            or (${table.wordPosition} >= 1 and ${table.verseEnd} = ${table.verseStart})))`
    ),
  ]
);

// Une classe du programme : un groupe d'étudiants. Le contenu reste dans le
// catalogue (cours/thématiques) ; la classe ne fait que regrouper des membres.
export const classes = pgTable("classes", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  description: text("description"),
  // Code à partager pour rejoindre la classe via /rejoindre/[code]. Unique,
  // régénérable (l'ancien code cesse alors de fonctionner).
  inviteCode: text("invite_code").notNull().unique(),
  inviteEnabled: boolean("invite_enabled").notNull().default(true),
  createdBy: uuid("created_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const classMembers = pgTable(
  "class_members",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Renseignée quand l'étudiant a terminé la classe (ancien élève) : il
    // garde ce qui était débloqué avant cette date, rien de ce qui suit.
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.classId, table.userId] }),
    index("class_members_user_idx").on(table.userId),
  ]
);

// Cours suivis par une classe. Un même cours peut être dans plusieurs
// classes, chacune avec son propre rythme de déblocage (class_*_unlocks).
export const classCours = pgTable(
  "class_cours",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    coursId: uuid("cours_id")
      .notNull()
      .references(() => cours.id, { onDelete: "cascade" }),
    // Ordre des cours dans la feuille de route de la classe.
    orderIndex: integer("order_index").notNull().default(0),
    addedAt: timestamp("added_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.classId, table.coursId] })]
);

// Ressources et quiz ouverts à une classe, un par un au fil des semaines.
// Pas de ligne = verrouillé. Une thématique devient visible pour la classe dès
// qu'un de ses éléments est débloqué (ses hadiths la suivent).
export const classRessourceUnlocks = pgTable(
  "class_ressource_unlocks",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    ressourceId: uuid("ressource_id")
      .notNull()
      .references(() => ressources.id, { onDelete: "cascade" }),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.classId, table.ressourceId] })]
);

export const classQuizUnlocks = pgTable(
  "class_quiz_unlocks",
  {
    classId: uuid("class_id")
      .notNull()
      .references(() => classes.id, { onDelete: "cascade" }),
    quizId: uuid("quiz_id")
      .notNull()
      .references(() => quiz.id, { onDelete: "cascade" }),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.classId, table.quizId] })]
);

// Certificat délivré à un étudiant qui a validé toute une thématique (voir
// docs/domain.md, « Certificats »). Les titres et la liste de ce qui a été
// validé sont figés à l'émission : renommer ou supprimer la thématique ne
// change pas un certificat déjà délivré. Le nom du titulaire, lui, est lu
// dans son profil.
export const certificates = pgTable(
  "certificates",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    // Numéro public (TAA-XXXX-XXXX), tiré au hasard : il sert d'adresse à la
    // page de vérification et ne doit pas se deviner.
    code: text("code").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    thematiqueId: uuid("thematique_id").references(() => thematiques.id, {
      onDelete: "set null",
    }),
    thematiqueTitle: text("thematique_title").notNull(),
    coursTitle: text("cours_title").notNull(),
    // Titres des leçons lues et des quiz réussis, dans l'ordre du cours.
    lessonTitles: text("lesson_titles").array().notNull(),
    quizTitles: text("quiz_titles").array().notNull(),
    issuedAt: timestamp("issued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("certificates_user_thematique_idx").on(
      table.userId,
      table.thematiqueId
    ),
  ]
);

export const certificatesRelations = relations(certificates, ({ one }) => ({
  user: one(profiles, {
    fields: [certificates.userId],
    references: [profiles.id],
  }),
  thematique: one(thematiques, {
    fields: [certificates.thematiqueId],
    references: [thematiques.id],
  }),
}));

export const coursRelations = relations(cours, ({ many }) => ({
  thematiques: many(thematiques),
}));

export const thematiquesRelations = relations(
  thematiques,
  ({ one, many }) => ({
    cours: one(cours, {
      fields: [thematiques.coursId],
      references: [cours.id],
    }),
    ressources: many(ressources),
    hadiths: many(hadiths),
    quiz: many(quiz),
    seanceThematiques: many(seanceThematiques),
  })
);

export const ressourcesRelations = relations(ressources, ({ one, many }) => ({
  thematique: one(thematiques, {
    fields: [ressources.thematiqueId],
    references: [thematiques.id],
  }),
  seanceRessources: many(seanceRessources),
  ressourceProgress: many(ressourceProgress),
}));

export const ressourceProgressRelations = relations(
  ressourceProgress,
  ({ one }) => ({
    user: one(profiles, {
      fields: [ressourceProgress.userId],
      references: [profiles.id],
    }),
    ressource: one(ressources, {
      fields: [ressourceProgress.ressourceId],
      references: [ressources.id],
    }),
  })
);

export const hadithsRelations = relations(hadiths, ({ one, many }) => ({
  thematique: one(thematiques, {
    fields: [hadiths.thematiqueId],
    references: [thematiques.id],
  }),
  hadithNarrators: many(hadithNarrators),
}));

export const narratorsRelations = relations(narrators, ({ many }) => ({
  hadithNarrators: many(hadithNarrators),
}));

export const hadithNarratorsRelations = relations(
  hadithNarrators,
  ({ one }) => ({
    hadith: one(hadiths, {
      fields: [hadithNarrators.hadithId],
      references: [hadiths.id],
    }),
    narrator: one(narrators, {
      fields: [hadithNarrators.narratorId],
      references: [narrators.id],
    }),
  })
);

export const quizRelations = relations(quiz, ({ one, many }) => ({
  thematique: one(thematiques, {
    fields: [quiz.thematiqueId],
    references: [thematiques.id],
  }),
  questions: many(quizQuestions),
  tentatives: many(quizTentatives),
}));

export const quizQuestionsRelations = relations(
  quizQuestions,
  ({ one, many }) => ({
    quiz: one(quiz, {
      fields: [quizQuestions.quizId],
      references: [quiz.id],
    }),
    choix: many(quizChoix),
  })
);

export const quizChoixRelations = relations(quizChoix, ({ one }) => ({
  question: one(quizQuestions, {
    fields: [quizChoix.questionId],
    references: [quizQuestions.id],
  }),
}));

export const quizTentativesRelations = relations(
  quizTentatives,
  ({ one, many }) => ({
    quiz: one(quiz, {
      fields: [quizTentatives.quizId],
      references: [quiz.id],
    }),
    user: one(profiles, {
      fields: [quizTentatives.userId],
      references: [profiles.id],
    }),
    reponses: many(quizReponses),
    reponsesNotees: many(quizReponsesNotees),
  })
);

export const quizReponsesNoteesRelations = relations(
  quizReponsesNotees,
  ({ one }) => ({
    tentative: one(quizTentatives, {
      fields: [quizReponsesNotees.tentativeId],
      references: [quizTentatives.id],
    }),
    question: one(quizQuestions, {
      fields: [quizReponsesNotees.questionId],
      references: [quizQuestions.id],
    }),
  })
);

export const quizReponsesRelations = relations(quizReponses, ({ one }) => ({
  tentative: one(quizTentatives, {
    fields: [quizReponses.tentativeId],
    references: [quizTentatives.id],
  }),
  question: one(quizQuestions, {
    fields: [quizReponses.questionId],
    references: [quizQuestions.id],
  }),
  choix: one(quizChoix, {
    fields: [quizReponses.choixId],
    references: [quizChoix.id],
  }),
}));

export const seancesRelations = relations(seances, ({ many }) => ({
  seanceThematiques: many(seanceThematiques),
  seanceRessources: many(seanceRessources),
}));

export const seanceThematiquesRelations = relations(
  seanceThematiques,
  ({ one }) => ({
    seance: one(seances, {
      fields: [seanceThematiques.seanceId],
      references: [seances.id],
    }),
    thematique: one(thematiques, {
      fields: [seanceThematiques.thematiqueId],
      references: [thematiques.id],
    }),
  })
);

export const seanceRessourcesRelations = relations(
  seanceRessources,
  ({ one }) => ({
    seance: one(seances, {
      fields: [seanceRessources.seanceId],
      references: [seances.id],
    }),
    ressource: one(ressources, {
      fields: [seanceRessources.ressourceId],
      references: [ressources.id],
    }),
  })
);

export const quranMemorizationRelations = relations(
  quranMemorization,
  ({ one }) => ({
    user: one(profiles, {
      fields: [quranMemorization.userId],
      references: [profiles.id],
    }),
  })
);

export const recitationRemarksRelations = relations(
  recitationRemarks,
  ({ one }) => ({
    user: one(profiles, {
      fields: [recitationRemarks.userId],
      references: [profiles.id],
    }),
  })
);

export const classesRelations = relations(classes, ({ many }) => ({
  members: many(classMembers),
  cours: many(classCours),
  ressourceUnlocks: many(classRessourceUnlocks),
  quizUnlocks: many(classQuizUnlocks),
}));

export const classMembersRelations = relations(classMembers, ({ one }) => ({
  class: one(classes, {
    fields: [classMembers.classId],
    references: [classes.id],
  }),
  user: one(profiles, {
    fields: [classMembers.userId],
    references: [profiles.id],
  }),
}));

export const classCoursRelations = relations(classCours, ({ one }) => ({
  class: one(classes, {
    fields: [classCours.classId],
    references: [classes.id],
  }),
  cours: one(cours, {
    fields: [classCours.coursId],
    references: [cours.id],
  }),
}));

export const classRessourceUnlocksRelations = relations(
  classRessourceUnlocks,
  ({ one }) => ({
    class: one(classes, {
      fields: [classRessourceUnlocks.classId],
      references: [classes.id],
    }),
    ressource: one(ressources, {
      fields: [classRessourceUnlocks.ressourceId],
      references: [ressources.id],
    }),
  })
);

export const classQuizUnlocksRelations = relations(
  classQuizUnlocks,
  ({ one }) => ({
    class: one(classes, {
      fields: [classQuizUnlocks.classId],
      references: [classes.id],
    }),
    quiz: one(quiz, {
      fields: [classQuizUnlocks.quizId],
      references: [quiz.id],
    }),
  })
);
