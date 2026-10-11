import type { Language } from './languages.js';

export interface WordOptions {
  readonly language: Language;
  readonly numbers: boolean;
  readonly punctuation: boolean;
}

// Dictionaries shared by the server generator and deterministic domain tests.
export const WORDS: Readonly<Record<Language, readonly string[]>> = {
  en: `the be to of and a in that have it for not on with as you do at this but
    his by from they we say her she or an will my one all would there their what
    so up out if about who get which go me when make can like time no just him
    know take people into year your good some could them see other than then now
    look only come its over think also back after use two how our work first well
    way even new want because any these give day most us find here thing tell
    world life still hand place little home water light long small great change
    write read word help right play move city house night sound open close`.split(/\s+/u),
  ru: `и в не на я быть он с что а по это она этот к но они мы как из у который
    то за свой весь год от так о для ты же все тот мочь вы человек такой его
    сказать только или ещё бы себя один время если уже до когда другой вот
    говорить наш мой знать стать при чтобы дело жизнь кто первый очень два
    день её новый рука даже во со раз где там под можно ну какой после их
    работа без самый потом надо хотеть ли слово идти большой должен место
    иметь ничто сейчас тут лицо каждый друг теперь глаз тоже тогда видеть
    вопрос через да дом ночь мир свет вода город книга путь утро весна море
    земля дорога голос окно ветер лес тепло рядом вместе снова быстро`.split(/\s+/u),
  es: `de la que el en y a los del se las por un para con no una su al lo como
    más pero sus le ya o este sí porque esta entre cuando muy sin sobre también
    me hasta hay donde quien desde todo nos durante todos uno les ni contra
    otros ese eso ante ellos e esto mí antes algunos qué unos yo otro otras
    otra él tanto esa estos mucho quienes nada muchos cual poco ella estar
    estas algunas algo nosotros mi mis tú te ti tu tus ellas nosotras usted
    ser tener hacer poder decir ir ver dar saber querer llegar pasar deber
    poner parecer quedar creer hablar llevar dejar seguir encontrar llamar
    venir pensar salir volver tomar conocer vivir sentir tratar mirar contar
    mundo casa tiempo día agua luz palabra vida mano noche ciudad camino`.split(/\s+/u),
  pt: `de a o que e do da em um para é com não uma os no se na por mais as dos
    como mas ao ele das à seu sua ou quando muito nos já eu também só pelo
    pela até isso ela entre era depois sem mesmo aos ter seus quem nas me esse
    eles você essa num nem suas meu às minha têm numa pelos elas havia seja
    qual será nós tenho lhe deles essas esses pelas este fosse dele tu te
    vocês fazer poder dizer ir ver dar saber querer chegar passar dever
    ficar falar levar deixar seguir encontrar chamar vir pensar sair voltar
    tomar conhecer viver sentir olhar contar mundo casa tempo dia água luz
    palavra vida mão noite cidade caminho trabalho livro janela mar sol céu
    agora sempre hoje amanhã junto novo grande pequeno bom bem tudo outro`.split(/\s+/u),
  'pt-PT': `de a o que e do da em um para é com não uma os no se na por mais as
    dos como mas ao ele das à seu sua ou quando muito nos já eu também só pelo
    pela até isso ela entre era depois sem mesmo aos ter seus quem nas me esse
    eles tu essa num nem suas meu às minha têm numa pelos elas havia seja
    qual será nós tenho lhe deles essas esses pelas este fosse dele te vós
    fazer poder dizer ir ver dar saber querer chegar passar dever ficar
    falar levar deixar seguir encontrar chamar vir pensar sair voltar tomar
    conhecer viver sentir olhar contar mundo casa tempo dia água luz palavra
    vida mão noite cidade caminho trabalho livro janela mar sol céu agora
    sempre hoje amanhã junto novo grande pequeno bom bem tudo outro comboio
    autocarro telemóvel chá pequeno almoço rapariga jardim viagem escola`.split(/\s+/u),
  it: `di a da in con su per tra fra il lo la i gli le un uno una e o ma se
    che non del al dal nel sul alla della dalla nella sulla mi ti si ci vi
    io tu lui lei noi voi loro questo quello come più anche tutto essere
    avere fare dire andare vedere dare sapere volere potere dovere venire
    stare parlare trovare lasciare pensare passare portare credere vivere
    sentire guardare conoscere prendere mettere tornare chiamare capire
    giorno tempo anno uomo donna casa mondo vita mano parte cosa volta modo
    notte acqua luce parola città strada lavoro libro finestra mare sole
    cielo ora sempre oggi domani insieme nuovo grande piccolo bene molto
    poco altro primo ancora qui dove quando perché dopo prima sotto sopra`.split(/\s+/u),
  de: `der die und in den von zu das mit sich des auf für ist im dem nicht ein
    eine als auch es an werden aus er hat dass sie nach wird bei einer um am
    sind noch wie einem über einen so zum war haben nur oder aber vor zur bis
    mehr durch man sein wurde sei prozent hatte kann gegen vom können schon
    wenn habe seine ihre dann unter wir soll ich eines jahr zwei diese dieser
    wieder keine uhr seiner worden will zwischen immer millionen was sagte
    gibt alle seit muss heute zeit menschen tag haus welt leben hand nacht
    wasser licht wort stadt weg arbeit buch fenster meer sonne himmel jetzt
    morgen zusammen neu groß klein gut viel wenig andere erste hier wo warum
    sehen gehen machen kommen wissen finden denken sprechen bleiben spielen`.split(/\s+/u),
  fr: `de la le et les des en un du une que est pour dans qui sur pas au par
    plus ce avec se il ne son sont mais on a comme ou si tout elle nous vous
    leur bien ses être avoir faire dire aller voir donner savoir vouloir
    pouvoir devoir venir parler trouver laisser penser passer porter croire
    vivre sentir regarder connaître prendre mettre revenir appeler comprendre
    jour temps année homme femme maison monde vie main partie chose fois façon
    nuit eau lumière mot ville chemin travail livre fenêtre mer soleil ciel
    maintenant toujours matin demain ensemble nouveau grand petit bon
    beaucoup peu autre premier encore ici où quand pourquoi après avant sous
    entre jamais rien chaque notre votre leurs ces cette celui cela alors
    aussi très sans depuis pendant vers chez même assez ainsi seulement`.split(/\s+/u),
};

const PUNCTUATION = [',', '.', '!', '?', ':', ';', '"', ')', ']'] as const;

export interface GeneratedWords {
  readonly text: string;
  readonly lastWord: string;
}

export function generateWords(
  options: WordOptions,
  count = 40,
  previousWord = '',
  random: () => number = Math.random,
): GeneratedWords {
  const dictionary = WORDS[options.language];
  const words: string[] = [];
  let lastWord = previousWord;
  const numberOffset = Math.floor(random() * Math.min(7, count));
  const punctuationOffset = Math.floor(random() * Math.min(5, count));

  for (let index = 0; index < count; index += 1) {
    let word: string;
    if (options.numbers && index % 7 === numberOffset) {
      word = String(1 + Math.floor(random() * 9_999));
      if (word === lastWord) word = String((Number(word) % 9_999) + 1);
    } else {
      let wordIndex = Math.floor(random() * dictionary.length);
      if (dictionary[wordIndex] === lastWord) wordIndex = (wordIndex + 1) % dictionary.length;
      word = dictionary[wordIndex];
    }
    lastWord = word;
    if (options.punctuation && index % 5 === punctuationOffset) {
      const mark = PUNCTUATION[Math.floor(random() * PUNCTUATION.length)];
      const opening = mark === '"' ? '"' : mark === ')' ? '(' : mark === ']' ? '[' : '';
      word = `${opening}${word}${mark}`;
    }
    words.push(word);
  }

  return { text: words.join(' '), lastWord };
}
