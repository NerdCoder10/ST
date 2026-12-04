/* First-year Japanese content: hiragana, numbers, vocabulary, particles and fun facts.
 * Every item gets a stable id so progress (3 correct answers on non-consecutive days) can be tracked.
 * Item shape: { id, cat, prompt, sub?, big?, a, w: [candidate wrong answers], explain? }
 */
(() => {
  "use strict";
  const items = [];
  const add = (it) => items.push(it);

  // ---------------------------------------------------------------- HIRAGANA
  // Romanization follows the chart you supplied (si, ti, tu, hu, zi, di, du; sha/cha/ja for combinations).
  const KANA = {
    basic: [
      ["あ","a"],["い","i"],["う","u"],["え","e"],["お","o"],
      ["か","ka"],["き","ki"],["く","ku"],["け","ke"],["こ","ko"],
      ["さ","sa"],["し","si"],["す","su"],["せ","se"],["そ","so"],
      ["た","ta"],["ち","ti"],["つ","tu"],["て","te"],["と","to"],
      ["な","na"],["に","ni"],["ぬ","nu"],["ね","ne"],["の","no"],
      ["は","ha"],["ひ","hi"],["ふ","hu"],["へ","he"],["ほ","ho"],
      ["ま","ma"],["み","mi"],["む","mu"],["め","me"],["も","mo"],
      ["や","ya"],["ゆ","yu"],["よ","yo"],
      ["ら","ra"],["り","ri"],["る","ru"],["れ","re"],["ろ","ro"],
      ["わ","wa"],["を","wo"],["ん","n"]
    ],
    dakuten: [
      ["が","ga"],["ぎ","gi"],["ぐ","gu"],["げ","ge"],["ご","go"],
      ["ざ","za"],["じ","zi"],["ず","zu"],["ぜ","ze"],["ぞ","zo"],
      ["だ","da"],["ぢ","di"],["づ","du"],["で","de"],["ど","do"],
      ["ば","ba"],["び","bi"],["ぶ","bu"],["べ","be"],["ぼ","bo"],
      ["ぱ","pa"],["ぴ","pi"],["ぷ","pu"],["ぺ","pe"],["ぽ","po"]
    ],
    combo: [
      ["きゃ","kya"],["きゅ","kyu"],["きょ","kyo"],
      ["しゃ","sha"],["しゅ","shu"],["しょ","sho"],
      ["ちゃ","cha"],["ちゅ","chu"],["ちょ","cho"],
      ["にゃ","nya"],["にゅ","nyu"],["にょ","nyo"],
      ["ひゃ","hya"],["ひゅ","hyu"],["ひょ","hyo"],
      ["みゃ","mya"],["みゅ","myu"],["みょ","myo"],
      ["りゃ","rya"],["りゅ","ryu"],["りょ","ryo"],
      ["ぎゃ","gya"],["ぎゅ","gyu"],["ぎょ","gyo"],
      ["じゃ","ja"],["じゅ","ju"],["じょ","jo"],
      ["びゃ","bya"],["びゅ","byu"],["びょ","byo"],
      ["ぴゃ","pya"],["ぴゅ","pyu"],["ぴょ","pyo"]
    ]
  };
  // Look-alike characters make the best wrong answers.
  const LOOKALIKE = {
    "あ":"おめぬ","い":"りこ","う":"つらろ","え":"んるそ","お":"あむす","か":"がやな","き":"さちま","く":"へしつ",
    "け":"はほに","こ":"いにた","さ":"ちきそ","し":"つもく","す":"むおぬ","せ":"さやけ","そ":"ろるて","た":"なこに",
    "ち":"さらろ","つ":"うしそ","て":"そえと","と":"どてや","な":"たはほ","に":"こけた","ぬ":"めねあ","ね":"れわぬ",
    "の":"めあゆ","は":"ほけば","ひ":"びいふ","ふ":"ぶうひ","へ":"くべ","ほ":"はまけ","ま":"もほき","み":"めよむ",
    "む":"すおみ","め":"ぬあの","も":"しまと","や":"かせ","ゆ":"よのる","よ":"ゆまは","ら":"うちろ","り":"いこ",
    "る":"ろえそ","れ":"ねわ","ろ":"るらそ","わ":"れねぬ","を":"おち","ん":"えそ"
  };
  const allKana = [...KANA.basic, ...KANA.dakuten, ...KANA.combo];
  const romajiOf = Object.fromEntries(allKana);
  // Kana word → romaji, using the chart's spellings. っ doubles the next consonant, ー lengthens a vowel,
  // ん before a vowel or y is written n'. Kanji in brackets is dropped; （な） becomes (na).
  function toRomaji(word) {
    let s = word.replace(/（な）/g, " (na)").replace(/（[^）]*）/g, "").replace(/／/g, " / ")
      .replace(/(.)ございます/g, "$1 ございます").replace(/^よろしく/, "よろしく ").replace(/さまでした$/, "さま でした")
      .replace(/こんにちは/g, "こんにちわ").replace(/こんばんは/g, "こんばんわ") // は read as "wa" in greetings
      .replace(/[\u30A1-\u30F6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)); // katakana → hiragana
    let out = "";
    for (let i = 0; i < s.length; i++) {
      const two = s.slice(i, i + 2), c = s[i];
      if (c === "っ") {
        const next = romajiOf[s.slice(i + 1, i + 3)] || romajiOf[s[i + 1]] || "";
        out += next.startsWith("ch") ? "t" : next[0] || "";
      } else if (c === "ー") out += out.slice(-1);
      else if (c === "ん") out += /^[aiueoy]/.test(romajiOf[s.slice(i + 1, i + 3)] || romajiOf[s[i + 1]] || "") ? "n'" : "n";
      else if (two.length === 2 && romajiOf[two]) { out += romajiOf[two]; i++; }
      else if (romajiOf[c]) out += romajiOf[c];
      else if ("ぁぃぅぇぉ".includes(c)) out += "aiueo"["ぁぃぅぇぉ".indexOf(c)]; // small vowels in loanwords
      else out += c;
    }
    return out;
  }

  const DAKU_SWAP = { "ば":"ぱは","ぱ":"ばは","び":"ぴひ","ぴ":"びひ","ぶ":"ぷふ","ぷ":"ぶふ","べ":"ぺへ","ぺ":"べへ","ぼ":"ぽほ","ぽ":"ぼほ",
    "じ":"ぢし","ぢ":"じち","ず":"づす","づ":"ずつ","が":"かざ","ぎ":"きじ","ぐ":"くず","げ":"けぜ","ご":"こぞ","ざ":"さが","ぜ":"せげ","ぞ":"そご","だ":"たざ","で":"てぜ","ど":"とぞ" };

  function kanaLookalikes(k) {
    let out = [];
    if (LOOKALIKE[k]) out.push(...LOOKALIKE[k]);
    if (DAKU_SWAP[k]) out.push(...DAKU_SWAP[k]);
    if (k.length === 2) { // combination: same consonant, other vowels; and look-alike first char
      const base = k[0], small = k[1];
      out.push(...["ゃ","ゅ","ょ"].filter((s) => s !== small).map((s) => base + s));
      (LOOKALIKE[base] || "").split("").forEach((b) => out.push(b + small));
      if (DAKU_SWAP[base]) DAKU_SWAP[base].split("").forEach((b) => out.push(b + small));
      out.push(base); // big vs small confusion
    }
    return [...new Set(out)].filter((x) => x !== k && romajiOf[x]);
  }

  for (const [group, list] of Object.entries(KANA)) {
    const label = { basic: "Hiragana", dakuten: "Hiragana (゛/゜)", combo: "Hiragana combinations" }[group];
    for (const [k, r] of list) {
      const looks = kanaLookalikes(k);
      const sameGroup = list.map(([kk]) => kk).filter((kk) => kk !== k);
      add({
        id: `kana:${k}:read`, cat: "hiragana", label, order: items.length,
        prompt: "How do you read this hiragana?", big: k,
        a: r, w: [...looks.map((x) => romajiOf[x]), ...sameGroup.map((x) => romajiOf[x])]
      });
    }
  }

  // ---------------------------------------------------------------- NUMBERS
  const ONES = ["", "いち", "に", "さん", "よん", "ご", "ろく", "なな", "はち", "きゅう"];
  const HUND = { 1: "ひゃく", 3: "さんびゃく", 6: "ろっぴゃく", 8: "はっぴゃく" };
  const THOU = { 1: "せん", 3: "さんぜん", 8: "はっせん" };
  // Common mistakes (the sound changes students forget).
  const HUND_TRAP = { 1: "いちひゃく", 3: "さんひゃく", 6: "ろくひゃく", 8: "はちひゃく" };
  const THOU_TRAP = { 3: "さんせん", 8: "はちせん" };

  function below100(n) {
    const t = Math.floor(n / 10), o = n % 10;
    return (t > 1 ? ONES[t] : "") + (t ? "じゅう" : "") + ONES[o];
  }
  function reading(n, trap = false) {
    if (n === 10000) return trap ? "じゅうせん" : "いちまん";
    const th = Math.floor(n / 1000), h = Math.floor((n % 1000) / 100), rest = n % 100;
    let s = "";
    if (th) s += (trap && THOU_TRAP[th]) || THOU[th] || ONES[th] + "せん";
    if (h) s += (trap && HUND_TRAP[h]) || HUND[h] || ONES[h] + "ひゃく";
    s += below100(rest);
    return s;
  }
  const ALT = { 4: "し", 7: "しち", 9: "く" };
  const NUMBERS = [];
  for (let n = 1; n <= 30; n++) NUMBERS.push(n);
  for (let n = 100; n <= 2500; n += 100) NUMBERS.push(n);
  for (let n = 3000; n <= 10000; n += 1000) NUMBERS.push(n);
  const fmt = (n) => n.toLocaleString("en-US");

  NUMBERS.forEach((n, i) => {
    const r = reading(n);
    const near = [NUMBERS[i - 1], NUMBERS[i + 1], NUMBERS[i - 2], NUMBERS[i + 2], n * 10, n / 10, n + 10, n - 10]
      .filter((x) => x && NUMBERS.includes(x) && x !== n);
    const trap = reading(n, true);
    const explain = (n <= 10 && ALT[n] ? `${n} can also be read ${ALT[n]}. ` : "") +
      (trap !== r ? `Watch the sound change: ${r}, not ${trap}.` : "");
    add({
      id: `num:${n}:say`, cat: "numbers", order: i,
      prompt: `How do you say ${fmt(n)} in Japanese?`,
      a: r, w: [...(trap !== r ? [trap] : []), ...near.map((x) => reading(x))], explain
    });
    add({
      id: `num:${n}:read`, cat: "numbers", order: i,
      prompt: "What number is this?", big: r,
      a: fmt(n), w: near.map(fmt), explain
    });
  });

  // ---------------------------------------------------------------- VOCABULARY
  // [japanese, english, group]. Kanji is shown in brackets where first-year students usually learn it.
  const VOCAB = `
わたし|I; me|people
あなた|you|people
ともだち|friend|people
せんせい（先生）|teacher|people
がくせい（学生）|student|people
だいがくせい|college student|people
りゅうがくせい|international student|people
にほんじん|Japanese person|people
アメリカじん|American person|people
おとこのひと|man|people
おんなのひと|woman|people
こども|child|people
おかあさん|mother (someone's)|family
おとうさん|father (someone's)|family
はは|my mother|family
ちち|my father|family
おにいさん|older brother|family
おねえさん|older sister|family
いもうと|my younger sister|family
おとうと|my younger brother|family
かぞく|family|family
だいがく|university|school
こうこう|high school|school
じゅぎょう|class; lesson|school
しゅくだい|homework|school
しけん|exam|school
きょうしつ|classroom|school
としょかん|library|school
せんこう|major (field of study)|school
にほんご|Japanese language|school
えいご|English language|school
ほん|book|things
じしょ|dictionary|things
かばん|bag|things
かさ|umbrella|things
とけい|watch; clock|things
くつ|shoes|things
ぼうし|hat; cap|things
えんぴつ|pencil|things
ノート|notebook|things
しんぶん|newspaper|things
でんわ|telephone|things
じてんしゃ|bicycle|things
くるま|car|things
さいふ|wallet|things
しゃしん|photograph|things
てがみ|letter (mail)|things
いえ|house; home|places
うち|home; my place|places
がっこう|school|places
えき|station|places
びょういん|hospital|places
ぎんこう|bank|places
ゆうびんきょく|post office|places
こうえん|park|places
レストラン|restaurant|places
きっさてん|café|places
スーパー|supermarket|places
デパート|department store|places
トイレ|restroom|places
へや|room|places
まち|town; city|places
みず|water|food
おちゃ|green tea|food
こうちゃ|black tea|food
ぎゅうにゅう|milk|food
コーヒー|coffee|food
ごはん|rice; meal|food
あさごはん|breakfast|food
ひるごはん|lunch|food
ばんごはん|dinner|food
さかな|fish|food
にく|meat|food
やさい|vegetable|food
くだもの|fruit|food
たまご|egg|food
パン|bread|food
おかし|snacks; sweets|food
すし|sushi|food
きょう|today|time
あした|tomorrow|time
きのう|yesterday|time
いま|now|time
あさ|morning|time
ひる|noon; daytime|time
ばん|evening; night|time
まいにち|every day|time
しゅうまつ|weekend|time
らいしゅう|next week|time
せんしゅう|last week|time
ことし|this year|time
げつようび|Monday|time
かようび|Tuesday|time
すいようび|Wednesday|time
もくようび|Thursday|time
きんようび|Friday|time
どようび|Saturday|time
にちようび|Sunday|time
いく|to go|verbs
くる|to come|verbs
かえる|to go back; return home|verbs
たべる|to eat|verbs
のむ|to drink|verbs
みる|to see; watch|verbs
きく|to listen; ask|verbs
よむ|to read|verbs
かく|to write|verbs
はなす|to speak|verbs
する|to do|verbs
べんきょうする|to study|verbs
おきる|to get up|verbs
ねる|to sleep; go to bed|verbs
かう|to buy|verbs
まつ|to wait|verbs
あう|to meet|verbs
わかる|to understand|verbs
ある|there is (things)|verbs
いる|there is (people/animals)|verbs
およぐ|to swim|verbs
あそぶ|to play; have fun|verbs
おおきい|big|adjectives
ちいさい|small|adjectives
あたらしい|new|adjectives
ふるい|old (things)|adjectives
たかい|expensive; tall|adjectives
やすい|cheap|adjectives
むずかしい|difficult|adjectives
やさしい|easy; kind|adjectives
おもしろい|interesting; funny|adjectives
いそがしい|busy|adjectives
あつい|hot|adjectives
さむい|cold (weather)|adjectives
おいしい|delicious|adjectives
しずか（な）|quiet|adjectives
きれい（な）|pretty; clean|adjectives
げんき（な）|healthy; energetic|adjectives
すき（な）|to like; favorite|adjectives
きらい（な）|to dislike|adjectives
ひま（な）|free (time)|adjectives
にぎやか（な）|lively|adjectives
おはようございます|Good morning|expressions
こんにちは|Hello; Good afternoon|expressions
こんばんは|Good evening|expressions
さようなら|Goodbye|expressions
ありがとうございます|Thank you|expressions
すみません|Excuse me; I'm sorry|expressions
いただきます|Said before eating|expressions
ごちそうさまでした|Said after eating|expressions
はじめまして|Nice to meet you (first time)|expressions
よろしくおねがいします|Please treat me well|expressions
いってきます|I'll go and come back|expressions
ただいま|I'm home|expressions
おやすみなさい|Good night|expressions
いいえ|No; not at all|expressions
なに／なん|what|questions
だれ|who|questions
どこ|where|questions
いつ|when|questions
いくら|how much (price)|questions
どうして|why|questions
どれ|which one|questions
`.trim().split("\n").map((l) => l.split("|"));

  // Vocabulary is quizzed in romaji (spelled like the hiragana chart: si, ti, tu, hu, zi; sha, cha, ja).
  // Ids still use the kana so progress is kept.
  const rom = (jp) => toRomaji(jp);
  VOCAB.forEach(([jp, en, group], i) => {
    const same = VOCAB.filter((v) => v[2] === group && v[0] !== jp);
    const r = rom(jp);
    add({ id: `voc:${jp}:en`, cat: "vocab", order: i, learn: { jp: r, en }, prompt: "What does this mean?", big: r, a: en, w: same.map((v) => v[1]) });
    add({ id: `voc:${jp}:jp`, cat: "vocab", order: i, learn: { jp: r, en }, prompt: `How do you say “${en}” in Japanese?`, a: r, w: same.map((v) => rom(v[0])) });
  });

  // ---------------------------------------------------------------- PARTICLES
  // [sentence with ＿, English, answer, wrong answers, explanation]
  const PARTICLES = [
    ["わたし＿がくせいです。", "I am a student.", "は", "をにで", "は marks the topic."],
    ["これはわたし＿ほんです。", "This is my book.", "の", "をにへ", "の links nouns: “my book”."],
    ["コーヒー＿のみます。", "I drink coffee.", "を", "にでへ", "を marks the direct object."],
    ["がっこう＿いきます。", "I go to school.", "に", "をでの", "に (or へ) marks a destination."],
    ["としょかん＿べんきょうします。", "I study at the library.", "で", "にをの", "で marks where an action happens."],
    ["しちじ＿おきます。", "I get up at 7.", "に", "でをの", "に marks a specific time."],
    ["ともだち＿えいがをみます。", "I watch a movie with a friend.", "と", "をにへ", "と means “with (someone)”."],
    ["バス＿だいがくにいきます。", "I go to the university by bus.", "で", "にをと", "で marks the means/tool."],
    ["たなかさん＿がくせいです。", "Ms. Tanaka is also a student.", "も", "をにで", "も means “also / too”."],
    ["にほんご＿えいごをはなします。", "I speak Japanese and English.", "と", "をにへ", "と joins nouns: “A and B”."],
    ["つくえのうえにねこ＿います。", "There is a cat on the desk.", "が", "をでへ", "が marks the subject with いる/ある."],
    ["げんきです＿？", "Are you well?", "か", "ねよの", "か at the end makes a question."],
    ["きょうはあついです＿。", "It's hot today, isn't it?", "ね", "かをに", "ね seeks agreement: “isn't it?”."],
    ["このケーキはおいしいです＿！", "This cake is delicious, I tell you!", "よ", "かをに", "よ adds emphasis / new information."],
    ["くじ＿ごじまではたらきます。", "I work from 9 to 5.", "から", "までにで", "から means “from”."],
    ["くじからごじ＿はたらきます。", "I work from 9 to 5.", "まで", "からにで", "まで means “until / up to”."],
    ["だれ＿きましたか。", "Who came?", "が", "はをで", "Question words like だれ take が, not は."],
    ["にほん＿かえります。", "I return to Japan.", "へ", "をでの", "へ marks direction (に also works)."],
    ["ともだち＿てがみをかきます。", "I write a letter to a friend.", "に", "をでが", "に marks the person you do something to."],
    ["わたしはすし＿すきです。", "I like sushi.", "が", "をでに", "すき takes が for the thing liked."],
    ["にほんご＿わかります。", "I understand Japanese.", "が", "をにへ", "わかる takes が."],
    ["こうえん＿さんぽします。", "I take a walk in the park.", "を", "がへか", "を can mark the place you move through."],
    ["にほんごのせんせい＿やまださんです。", "The Japanese teacher is Mr. Yamada.", "は", "をでへ", "は marks the topic."],
    ["きのうデパート＿かいものをしました。", "I went shopping at the department store yesterday.", "で", "をがへ", "で marks where the action happens."],
    ["にちようびに うち＿ねます。", "On Sunday I sleep at home.", "で", "をがか", "で marks where an action happens."],
    ["あした ともだち＿あいます。", "I'll meet my friend tomorrow.", "に", "でへの", "あう uses に for the person you meet."],
    ["これ＿なんですか。", "What is this?", "は", "をにで", "は marks the topic you're asking about."],
    ["にほんご＿せんせい", "a teacher of Japanese", "の", "をがで", "の: “Japanese (language) teacher”."],
    ["えんぴつ＿なまえをかきます。", "I write my name with a pencil.", "で", "をがに", "で marks the tool used."],
    ["いえ＿えきまで あるきます。", "I walk from home to the station.", "から", "までにを", "から means “from”."]
  ];
  PARTICLES.forEach(([s, en, a, w, explain], i) => {
    add({ id: `par:${s}`, cat: "particles", order: i, prompt: "Which particle fills the blank?", big: s, sub: en, a, w: w.match(/から|まで|./g), explain });
  });

  // ---------------------------------------------------------------- FUN FACTS (max 2–3 a day)
  const FACTS = [
    ["When does the Japanese school year start?", "April", ["September", "January", "June"], "The school (and business) year starts in April, when the cherry blossoms bloom."],
    ["How many writing systems are used together in everyday Japanese?", "3 (hiragana, katakana, kanji)", ["1", "2", "4"], "Most sentences mix hiragana, katakana and kanji."],
    ["What is katakana mainly used for?", "Foreign loanwords", ["Verb endings", "Particles", "Names of emperors"], "e.g. コーヒー (coffee), テレビ (TV)."],
    ["Which number is often avoided because one reading sounds like “death”?", "4 (し)", ["7 (なな)", "1 (いち)", "8 (はち)"], "し sounds like 死 (death), so よん is preferred."],
    ["Which number is considered lucky because its kanji widens at the bottom (八)?", "8", ["4", "9", "6"], "八 spreads out like growing prosperity."],
    ["What do you say before eating?", "いただきます", ["ごちそうさま", "ただいま", "おやすみ"], "And ごちそうさまでした when you finish."],
    ["What does “Nihon” / “Nippon” (日本) roughly mean?", "Origin of the sun", ["Land of mountains", "Island country", "Rising wind"], "That's why Japan is called the Land of the Rising Sun."],
    ["What is Golden Week?", "A cluster of holidays in late April–early May", ["A New Year sale", "A school exam week", "The summer festival season"], "Several national holidays fall close together."],
    ["In Japanese name order, which comes first?", "Family name", ["Given name", "Middle name", "Either; it's random"], "e.g. やまだ たろう: Yamada is the family name."],
    ["Is さん used after your own name?", "No, never for yourself", ["Yes, always", "Only in writing", "Only with teachers"], "さん is a title of respect for others."],
    ["What is Japan's currency?", "Yen (えん)", ["Won", "Yuan", "Ringgit"], "100円 = ひゃくえん."],
    ["What is the basic word order of a Japanese sentence?", "Subject–Object–Verb", ["Subject–Verb–Object", "Verb–Subject–Object", "Object–Verb–Subject"], "The verb comes at the end: わたしは すしを たべます。"],
    ["What does the small っ do in a word like がっこう?", "Doubles the next consonant", ["Makes a long vowel", "Adds a “tsu” sound", "Makes it a question"], "がっこう = gakkou."],
    ["When the particle は is used, how is it pronounced?", "wa", ["ha", "ba", "pa"], "Similarly, particle へ is pronounced “e” and を is “o”."],
    ["What is Japan's largest of its four main islands?", "Honshu", ["Hokkaido", "Kyushu", "Shikoku"], "Tokyo, Kyoto and Osaka are all on Honshu."],
    ["What do people take off before entering a Japanese home?", "Their shoes", ["Their hats", "Their coats", "Their watches"], "Shoes are left in the げんかん (entryway)."],
    ["What is the cherry blossom called in Japanese?", "さくら", ["もみじ", "うめ", "きく"], "Hanami (はなみ) is cherry blossom viewing."],
    ["How many hiragana are in the basic chart?", "46", ["26", "50", "71"], "Plus extra sounds with ゛ and ゜ marks."],
    ["What is Japan's highest mountain?", "Mount Fuji (ふじさん)", ["Mount Aso", "Mount Kita", "Mount Takao"], "About 3,776 m tall."],
    ["What is the capital of Japan?", "Tokyo", ["Kyoto", "Osaka", "Nara"], "Kyoto was the capital for over 1,000 years before Tokyo."],
    ["What large unit does Japanese count in, instead of “thousands of thousands”?", "まん (10,000)", ["せん (1,000)", "ひゃく (100)", "おく (1,000,000)"], "10,000 = いちまん; 100,000 = じゅうまん."],
    ["Which polite verb ending do beginners learn first?", "～ます", ["～だろう", "～らしい", "～ちゃう"], "たべます, いきます, のみます…"],
    ["What do you say when you come home?", "ただいま", ["いってきます", "おかえり", "いただきます"], "The family answers おかえりなさい."],
    ["About how many people live in Japan?", "About 120 million", ["About 30 million", "About 300 million", "About 1 billion"], "It's one of the world's most populous countries."],
    ["Bowing is used to…", "Greet, thank and apologize", ["Only apologize", "Only greet the emperor", "Signal you're leaving the table"], "Deeper bows show more respect."]
  ];
  FACTS.forEach(([q, a, w, explain], i) => add({ id: `fact:${i}`, cat: "facts", order: i, prompt: q, a, w, explain }));

  window.JP = {
    items,
    CATEGORIES: [
      { key: "hiragana", name: "Hiragana" },
      { key: "numbers", name: "Numbers" },
      { key: "vocab", name: "Vocabulary" },
      { key: "particles", name: "Particles" },
      { key: "ai", name: "From Claude" },
      { key: "facts", name: "Fun facts" }
    ],
    _reading: reading,
    toRomaji
  };
})();
