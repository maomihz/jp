import matricesData from "../../../renshuu-n3-companion/curriculum/synonym_matrices.json";

export interface FormationRule {
	pos: string;
	rule: string;
}

export interface GrammarExample {
	ja_ruby: string;
	en: string;
	structure_note: string;
}

export interface GrammarPoint {
	id: string;
	pattern: string;
	pattern_ruby: string;
	meaning_en: string;
	register: string;
	mental_model: string;
	formation: FormationRule[];
	examples: GrammarExample[];
	pitfalls: string[];
}

export interface QuizQuestion {
	question_id: string;
	question_type: string;
	prompt_ja_ruby: string;
	context_en: string;
	choices: string[];
	correct_index: number;
	explanation: string;
}

export interface CurriculumLesson {
	lesson_id: string;
	lesson_number: number;
	renshuu_title: string;
	summary: string;
	study_tip: string;
	grammar_points: GrammarPoint[];
	practice_quiz: QuizQuestion[];
}

export interface CurriculumUnit {
	unit_number: number;
	unit_slug: string;
	unit_title: string;
	unit_overview: string;
	lessons: CurriculumLesson[];
}

export interface MinimalPairTest {
	pair_title: string;
	sentence_valid: string;
	sentence_contrast: string;
	explanation: string;
}

export interface SynonymMatrix {
	matrix_id: string;
	title: string;
	theme: string;
	decision_heuristic: string;
	columns: string[];
	rows: string[][];
	minimal_pair_test: MinimalPairTest[];
}

const unitModules = import.meta.glob<{ default: CurriculumUnit }>(
	"../../../renshuu-n3-companion/curriculum/unit_*.json",
	{ eager: true },
);

export const CURRICULUM_UNITS: readonly CurriculumUnit[] = Object.values(
	unitModules,
)
	.map((mod) => mod.default)
	.sort((a, b) => a.unit_number - b.unit_number);

export const SYNONYM_MATRICES: readonly SynonymMatrix[] = (
	matricesData as { matrices: SynonymMatrix[] }
).matrices;
