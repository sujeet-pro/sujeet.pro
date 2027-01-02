// Words in an image scene that image models turn into faces or lettering, which vision QA then rejects.
const RISKS = {
  'people or faces': /(?<!-)\b(people|person|persons|humans?|man|men|woman|women|child|children|family|families|faces?|hands?|fingers?|silhouettes?|crowd|portrait)\b/i,
  emoji: /\bemojis?\b/i,
  'screens or interfaces': /\b(screens?|monitors?|dashboards?|keyboards?|interface)\b/i,
  'numbers or text': /\b(numbers?|numerals?|digits?|text|letters?|lettering|words?|writing|handwritten|handwriting|markings?|calendars?|clocks?|dials?)\b/i,
  'signs or labels': /\b(signs?|signage|signposts?|labels?|labelled|posters?|billboards?|newspapers?|magazines?|books?|chalkboards?|whiteboards?)\b/i,
};

/** "No people and no text" and "unmarked rulers" are instructions to leave things out, not subjects. */
const blankScreens = /\b(?:blank|plain|empty)[ -]screens?\b/gi;
const negated = /\b(?:there (?:is|are) )?(?:no|without|free of|nothing)\b[^.,;]*|\b(?:carr(?:y|ies)|has|have|with) no\b[^.,;]*/gi;

export function sceneProblems(scene) {
  const subject = String(scene ?? '').replace(negated, '').replace(blankScreens, '');
  return Object.entries(RISKS).flatMap(([kind, re]) => {
    const found = re.exec(subject);
    return found ? [`${kind} ("${found[0]}")`] : [];
  });
}
