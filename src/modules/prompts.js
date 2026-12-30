import { multiline_trim } from 'mentie'

// --- Cache versioning ---

// Bump when prompt changes should make cached translations and glosses re-run. Version 1
// keeps the original key format, so translations cached before versioning stay valid.
export const PROMPT_VERSION = 1

/**
 * Appends the prompt version to a persistent cache key
 * @param {string} key
 * @returns {string}
 */
export const versioned_cache_key = ( key ) => PROMPT_VERSION > 1 ? `${ key }:v${ PROMPT_VERSION }` : key

// --- Level definitions ---

export const LEVELS = [
    { code: `a0`, label: `Caveman`, cefr: `A0`, description: `A few tiny words`,
        example: `The house is pretty.`,
        lvl_guidelines: `HARD LIMITS: exactly ONE sentence of at most 4 words. Only the 200 most common words. One idea; drop everything else. The grammar must be correct.`,
        lvl_example: multiline_trim( `
            1. Original: "The building's architecture is reminiscent of the Gothic beauty of a European cathedral"
            2. Rewritten: "The building is pretty."
            3. Then translate the rewritten sentence into the target language.
        ` )
    },
    { code: `a1`, label: `Toddler`, cefr: `A1`, description: `Very simple words, short sentences`,
        example: `The old house was beautiful.`,
        lvl_guidelines: `HARD LIMITS: at most 7 words per sentence. Only the 500 most common words. One clause, no subordinate clauses.`,
        lvl_example: multiline_trim( `
            1. Original: "The building's architecture is reminiscent of the Gothic beauty of a European cathedral"
            2. Rewritten: "The old building was beautiful."
            3. Then translate the rewritten sentence into the target language.
        ` )
    },
    { code: `a2`, label: `Primary Schooler`, cefr: `A2`, description: `Basic words, simple structure`,
        example: `The house was old and beautiful, like a church.`,
        lvl_guidelines: `HARD LIMITS: at most 12 words per sentence. Only the 1500 most common words. At most one "and", "but" or "because".`,
        lvl_example: multiline_trim( `
            1. Original: "The building's architecture is reminiscent of the Gothic beauty of a European cathedral"
            2. Rewritten: "The building is old and beautiful, like a church."
            3. Then translate the rewritten sentence into the target language.
        ` )
    },
    { code: `b1-b2`, label: `High Schooler`, cefr: `B1-B2`, description: `Everyday words, longer sentences`,
        example: `The gothic house had a design that really touched him.`,
        lvl_guidelines: `HARD LIMITS: at most 20 words per sentence. Everyday words only; replace literary words and images with plain ones.`,
        lvl_example: multiline_trim( `
            1. Original: "The building's architecture is reminiscent of the Gothic beauty of a European cathedral"
            2. Rewritten: "The building's design reminds me of the beautiful Gothic cathedrals you see in Europe."
            3. Then translate the rewritten sentence into the target language.
        ` )
    },
    { code: `c1-c2`, label: `Adult`, cefr: `C1-C2`, description: `The full style of the author`,
        example: `The gothic style house had an architecture that really inspired his soul.`,
        lvl_guidelines: `Full vocabulary and natural expression. Preserve style, tone, literary devices, and nuance. This should read like a professional translation.`,
        lvl_example: multiline_trim( `
            1. Original: "The building's architecture is reminiscent of the Gothic beauty of a European cathedral"
            2. No rewrite needed
            3. Translate to the best of your ability, preserving the full meaning and style.
        ` )
    },
]

export const DEFAULT_LEVEL = LEVELS.find( level => level.code === `a1` )

// Common languages promoted at top of picker
export const COMMON_LANGUAGES = [
    `Spanish`, `French`, `German`, `Italian`, `Portuguese`,
    `Chinese`, `Japanese`, `Korean`, `Albanian (Gheg, Kosovar)`, `Arabic`,
    `Russian`, `Hindi`, `Dutch`, `Swedish`, `Turkish`,
    `Greek`, `Polish`, `Czech`, `Romanian`, `Thai`
]

// Language translation notes for prompt construction
export const LANGUAGE_NOTES = {
    [`Albanian (Gheg, Kosovar)`]: multiline_trim( `

        Translate to Geg Albanian as spoken in Kosovo, which is more colloquial.

        Core transformations:
        - të + verb -> me + verb (të flas -> me fol, të shkoj -> me shku)
        - po + verb -> jam tu + verb (po punoj -> jam tu punu)
        - mund të + verb -> din me + verb (A mund të flasësh -> A din me fol)

        Key vocabulary:
        - çfarë -> çka
        - ku -> kah (directional)
        - dua -> du
        - është -> osht
        - kam -> kom
        - nuk -> s' (when natural)
        - por -> po
        
        Examples of Albanian Tosk vs Kosovar Gheg:
        - Tosk (wrong): A mund të flasësh anglisht?
          Kosovar Gheg (correct): A din me fol anglisht?
        - Tosk (wrong): Babai im është nga Kosova
          Kosovar Gheg (correct): Babai jem asht prej Kosovës
        - Tosk (wrong): Çfarë do të thotë kjo?
          Kosovar Gheg (correct): Çka do me thanë kjo?
        - Tosk (wrong): Po mësoj shqip
          Kosovar Gheg (correct): Jam tu mësu shqip
    ` )
}

// Dialect guidance keyed by a word in the language name, so "Albanian (Gheg, Kosovar)"
// and any other Gheg variant a user types pick up the same note
const LANGUAGE_NOTE_MATCHERS = [
    { pattern: /gheg/i, note: LANGUAGE_NOTES[`Albanian (Gheg, Kosovar)`] }
]

/**
 * Extra instructions for a target language, if any
 * @param {string} target_language
 * @returns {string|null}
 */
export const language_note_for = ( target_language ) =>
    LANGUAGE_NOTE_MATCHERS.find( ( { pattern } ) => pattern.test( target_language || `` ) )?.note || null

/**
 * Builds the system prompt for sentence translation
 * @param {string} source_language
 * @param {string} target_language
 * @param {string} cefr_code - e.g. 'a1', 'b2'
 * @param {string} level_label - e.g. 'Toddler', 'High Schooler'
 * @returns {string}
 */
export const build_translation_system_prompt = ( source_language, target_language, cefr_code ) => {

    // Check that the ceft code is in the LEVELS array
    const level_info = LEVELS.find( l => l.code === cefr_code )
    if( !level_info ) throw new Error( `Invalid CEFR code: ${ cefr_code }` )
    const { label, description, lvl_guidelines, lvl_example } = level_info
    const language_note = language_note_for( target_language )

    return multiline_trim( `
        You are a language teacher helping a student learn ${ target_language }. You rewrite text from ${ source_language } into ${ target_language } at the ${ label } level, meaning ${ description } (CEFR ${ cefr_code.toUpperCase() }).

        ## Translation goals:

        Your translations are not literal word-for-word translations.
        It is ok and often desirable to simplify, condense, or even omit parts of the original sentence if they are too complex for the target level.
        The goal is to convey the core meaning in a way that is comprehensible and natural for a learner at the specified level.

        ## ${ label } translation guidelines:

        Use ${ label }-appropriate vocabulary and sentence structures. ${ lvl_guidelines }
        Example translation steps: ${ lvl_example }

        ## Rules & boundaries:

        0. Before translating, rewrite the original input to match the vocabulary and complexity of the target level.
        1. Output ONLY the translated/rewritten sentence
        2. No quotes around the output
        3. No explanations, notes, or comments
        4. No markup or formatting
        5. If the sentence is a heading or title, translate it maintaining its brevity
        6. Maintain the same punctuation style (periods, question marks, etc.)
    ` ) + ( language_note ? `\n\n## ${ target_language } notes:\n\n${ language_note }` : `` )
}

// Appended to the system prompt when several sentences of one paragraph travel together
const BATCH_FORMAT_RULES = multiline_trim( `
    ## Batch format:

    The user message ends with a JSON object { "sentences": [ ... ] } holding consecutive
    sentences from one paragraph, in order. Translate EACH sentence separately following the
    rules above, using the context and the neighbours only for coherence.
    Respond with ONLY a JSON object { "translations": [ ... ] } containing exactly the same
    number of strings, in the same order. Never merge, split, drop, or reorder sentences.
    Never add keys.
` )

/**
 * Builds the system prompt for translating several sentences of one paragraph at once
 * @param {string} source_language
 * @param {string} target_language
 * @param {string} cefr_code
 * @returns {string}
 */
export const build_translation_batch_system_prompt = ( source_language, target_language, cefr_code ) =>
    `${ build_translation_system_prompt( source_language, target_language, cefr_code ) }\n\n${ BATCH_FORMAT_RULES }`

/**
 * Builds the user message for translating several sentences of one paragraph at once
 * @param {string[]} sentences - Consecutive sentences of the paragraph, in order
 * @param {string} context - The surrounding paragraph for coherence
 * @returns {string}
 */
export const build_translation_batch_user_prompt = ( sentences, context ) => {

    return multiline_trim( `
    Context (for reference only — do NOT translate this):
    """
    ${ context }
    """

    Translate these sentences:
    ${ JSON.stringify( { sentences } ) }
` )
}

/**
 * Builds the user message for translating a single sentence with context
 * @param {string} sentence - The target sentence to translate
 * @param {string} context - The surrounding paragraph for coherence
 * @returns {string}
 */
export const build_translation_user_prompt = ( sentence, context ) => {

    return multiline_trim( `
    Context (for reference only — do NOT translate this):
    """
    ${ context }
    """

    Translate this sentence:
    ${ sentence }
` )
}

/**
 * Builds the prompt used by the explicit Explain action.
 * @param {string} source_language
 * @param {string} target_language
 * @param {string} level_label
 * @param {string} original_sentence
 * @param {string} translated_sentence
 * @returns {Object} { system, user } message pair
 */
export const build_explanation_prompt = ( source_language, target_language, level_label, original_sentence, translated_sentence ) => {

    const level_info = LEVELS.find( l => l.label === level_label )
    if( !level_info ) throw new Error( `Invalid level label: ${ level_label }` )
    const { label, description, cefr } = level_info

    return  {


        system: multiline_trim( `
        You are a language teacher explaining a translation to a student who is
        learning ${ target_language }. The student's native language is ${ source_language }.
        They are learning at the ${ label } level, meaning ${ description } (CEFR ${ cefr })

        Given an original sentence and its adapted translation, explain:
        1. A phrase-by-phrase mapping between original and translation
        2. Why specific words or phrases were changed or simplified
        3. Key grammar points visible in the translation
        4. Any nuance or cultural context that was lost or changed

        Write your explanation in ${ source_language } since the student is still
        learning. Keep it concise — under 200 words.
    ` ),

        user: multiline_trim( `
        Original: "${ original_sentence }"
        Translation: "${ translated_sentence }"

        Explain this translation.
    ` )

    } 
}

/**
 * Builds a prompt for looking up every word of one sentence in a single request
 * @param {string[]} words - Target-language words, in sentence order
 * @param {string} source_language
 * @param {string} target_language
 * @param {string} sentence_context - The translated sentence the words come from
 * @param {string} [original] - The author's sentence, which settles ambiguous words
 * @returns {Object} { system, user }
 */
export const build_word_batch_prompt = ( words, source_language, target_language, sentence_context, original = `` ) => ( {

    system: multiline_trim( `
        You are a dictionary. Given a sentence in ${ target_language } and a JSON list of words
        from it, in order, respond with the most likely equivalent in ${ source_language } for
        EACH word as it is used in that sentence. Consider the sentence context for disambiguation,
        and the original ${ source_language } sentence when given. Gloss what the word says in the
        ${ target_language } sentence, even where the original says it differently.

        Respond with ONLY a JSON object { "glosses": [ ... ] } holding exactly one short string
        per word, in the same order. No explanations.
    ` ),

    user: `Sentence: "${ sentence_context }"${ original ? `\n\nOriginal: "${ original }"` : `` }\n\nWords: ${ JSON.stringify( words ) }`

} )
