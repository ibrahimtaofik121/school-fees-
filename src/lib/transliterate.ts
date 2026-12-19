const ARABIC_RE = /[\u0600-\u06FF]/;
const LATIN_RE = /[A-Za-z]/;

// Curated dictionary of common student first names & surnames (English <-> Arabic)
const NAME_PAIRS: [string, string][] = [
  ['farida', 'فريدة'],
  ['fareeda', 'فريدة'],
  ['faridah', 'فريدة'],
  ['shittu', 'شتو'],
  ['shitu', 'شتو'],
  ['ahmad', 'أحمد'],
  ['ahmed', 'أحمد'],
  ['muhammad', 'محمد'],
  ['mohammed', 'محمد'],
  ['mohammad', 'محمد'],
  ['muhammed', 'محمد'],
  ['mahmoud', 'محمود'],
  ['mahmud', 'محمود'],
  ['ibrahim', 'إبراهيم'],
  ['ismail', 'إسماعيل'],
  ['ishmael', 'إسماعيل'],
  ['ishaq', 'إسحاق'],
  ['isaac', 'إسحاق'],
  ['musa', 'موسى'],
  ['moussa', 'موسى'],
  ['yusuf', 'يوسف'],
  ['yousuf', 'يوسف'],
  ['joseph', 'يوسف'],
  ['yahya', 'يحيى'],
  ['yahaya', 'يحيى'],
  ['zakari', 'زكريا'],
  ['zakariya', 'زكريا'],
  ['umar', 'عمر'],
  ['omar', 'عمر'],
  ['ali', 'علي'],
  ['aliyu', 'علي'],
  ['uthman', 'عثمان'],
  ['usman', 'عثمان'],
  ['osman', 'عثمان'],
  ['abubakar', 'أبو بكر'],
  ['abubakr', 'أبو بكر'],
  ['bakr', 'بكر'],
  ['bakari', 'بكري'],
  ['abdullahi', 'عبد الله'],
  ['abdullah', 'عبد الله'],
  ['abdul', 'عبد'],
  ['abdulrahman', 'عبد الرحمن'],
  ['abdurrahman', 'عبد الرحمن'],
  ['abdulaziz', 'عبد العزيز'],
  ['abdulazeez', 'عبد العزيز'],
  ['abdulmalik', 'عبد الملك'],
  ['abdulkadir', 'عبد القادر'],
  ['abdulqadir', 'عبد القادر'],
  ['abdullateef', 'عبد اللطيف'],
  ['abdullatif', 'عبد اللطيف'],
  ['abdulhamid', 'عبد الحميد'],
  ['abdulhameed', 'عبد الحميد'],
  ['abdulkarim', 'عبد الكريم'],
  ['abdulrasheed', 'عبد الرشيد'],
  ['abdulrashid', 'عبد الرشيد'],
  ['abdulsalam', 'عبد السلام'],
  ['abdulmajid', 'عبد المجيد'],
  ['abdulmajeed', 'عبد المجيد'],
  ['abdulwahab', 'عبد الوهاب'],
  ['abdulrazaq', 'عبد الرزاق'],
  ['abdulrazak', 'عبد الرزاق'],
  ['taofik', 'توفيق'],
  ['tawfiq', 'توفيق'],
  ['taofeek', 'توفيق'],
  ['ridwan', 'رضوان'],
  ['rizwan', 'رضوان'],
  ['quadri', 'قدري'],
  ['qadri', 'قدري'],
  ['kazeem', 'كاظم'],
  ['kazim', 'كاظم'],
  ['azeez', 'عزيز'],
  ['aziz', 'عزيز'],
  ['lateef', 'لطيف'],
  ['latif', 'لطيف'],
  ['rasheed', 'رشيد'],
  ['rashid', 'رشيد'],
  ['hakeem', 'حكيم'],
  ['hakim', 'حكيم'],
  ['saheed', 'سعيد'],
  ['saeed', 'سعيد'],
  ['said', 'سعيد'],
  ['sadiq', 'صادق'],
  ['sadik', 'صادق'],
  ['aminu', 'أمين'],
  ['amin', 'أمين'],
  ['ameen', 'أمين'],
  ['amina', 'أمينة'],
  ['aminat', 'أمينة'],
  ['aminah', 'أمينة'],
  ['aisha', 'عائشة'],
  ['aishat', 'عائشة'],
  ['ayesha', 'عائشة'],
  ['fatima', 'فاطمة'],
  ['fatimah', 'فاطمة'],
  ['fatimat', 'فاطمة'],
  ['zainab', 'زينب'],
  ['zaynab', 'زينب'],
  ['khadija', 'خديجة'],
  ['khadijah', 'خديجة'],
  ['khadijat', 'خديجة'],
  ['maryam', 'مريم'],
  ['mariam', 'مريم'],
  ['mary', 'مريم'],
  ['halima', 'حليمة'],
  ['halimah', 'حليمة'],
  ['halimat', 'حليمة'],
  ['hauwa', 'حواء'],
  ['hawa', 'حواء'],
  ['hafsa', 'حفصة'],
  ['hafsah', 'حفصة'],
  ['hafsat', 'حفصة'],
  ['ruqayyah', 'رقية'],
  ['rukayya', 'رقية'],
  ['rukayat', 'رقية'],
  ['safiya', 'صفية'],
  ['safiyya', 'صفية'],
  ['safiyat', 'صفية'],
  ['sumayyah', 'سمية'],
  ['sumaiya', 'سمية'],
  ['asma', 'أسماء'],
  ['asmau', 'أسماء'],
  ['habiba', 'حبيبة'],
  ['habibah', 'حبيبة'],
  ['habibat', 'حبيبة'],
  ['habib', 'حبيب'],
  ['hassan', 'حسن'],
  ['hasan', 'حسن'],
  ['hussain', 'حسين'],
  ['hussein', 'حسين'],
  ['hussaini', 'حسيني'],
  ['bilal', 'بلال'],
  ['sulaiman', 'سليمان'],
  ['suleiman', 'سليمان'],
  ['solomon', 'سليمان'],
  ['dawud', 'داود'],
  ['dauda', 'داود'],
  ['david', 'داود'],
  ['idris', 'إدريس'],
  ['ilyas', 'إلياس'],
  ['elias', 'إلياس'],
  ['haruna', 'هارون'],
  ['harun', 'هارون'],
  ['aaron', 'هارون'],
  ['nuh', 'نوح'],
  ['noah', 'نوح'],
  ['ayuba', 'أيوب'],
  ['ayyub', 'أيوب'],
  ['yunus', 'يونس'],
  ['jonah', 'يونس'],
  ['adam', 'آدم'],
  ['adamu', 'آدم'],
  ['salihu', 'صالح'],
  ['salih', 'صالح'],
  ['saleh', 'صالح'],
  ['salisu', 'ثالث'],
  ['sani', 'ثاني'],
  ['kabir', 'كبير'],
  ['kabiru', 'كبير'],
  ['kabeer', 'كبير'],
  ['bashir', 'بشير'],
  ['nasir', 'ناصر'],
  ['nuhu', 'نوح'],
  ['nura', 'نور'],
  ['nurudeen', 'نور الدين'],
  ['nur', 'نور'],
  ['mustapha', 'مصطفى'],
  ['mustafa', 'مصطفى'],
  ['jibril', 'جبريل'],
  ['jibrin', 'جبريل'],
  ['gabriel', 'جبريل'],
  ['mikail', 'ميكائيل'],
  ['hamza', 'حمزة'],
  ['hamzah', 'حمزة'],
  ['mujahid', 'مجاهد'],
  ['luqman', 'لقمان'],
  ['lukman', 'لقمان'],
  ['shuayb', 'شعيب'],
  ['shuaibu', 'شعيب'],
  ['shuaib', 'شعيب'],
  ['imran', 'عمران'],
  ['khalid', 'خالد'],
  ['tariq', 'طارق'],
  ['faisal', 'فيصل'],
  ['anas', 'أنس'],
  ['zaid', 'زيد'],
  ['zayd', 'زيد'],
  ['talha', 'طلحة'],
  ['zubair', 'زبير'],
  ['zubairu', 'زبير'],
  ['salman', 'سلمان'],
  ['suhayb', 'صهيب'],
  ['ammar', 'عمار'],
  ['yasir', 'ياسر'],
  ['yusuf', 'يوسف'],
  ['fawaz', 'فواز'],
  ['faruk', 'فاروق'],
  ['farouk', 'فاروق'],
  ['farooq', 'فاروق'],
  ['umaru', 'عمر'],
  ['bello', 'بيلو'],
  ['lawal', 'لوال'],
  ['garba', 'غاربا'],
  ['shehu', 'شيخو'],
  ['danjuma', 'دانجمعة'],
  ['gambo', 'غامبو'],
  ['dahiru', 'طاهر'],
  ['tahir', 'طاهر'],
  ['tahiru', 'طاهر'],
  ['isa', 'عيسى'],
  ['issa', 'عيسى'],
  ['alhassan', 'الحسن'],
  ['alhussaini', 'الحسيني'],
  ['baba', 'بابا'],
  ['bala', 'بالا'],
  ['sanusi', 'سنوسي'],
  ['mukhtar', 'مختار'],
  ['mubarak', 'مبارك'],
  ['mansur', 'منصور'],
  ['muazu', 'معاذ'],
  ['muadh', 'معاذ'],
  ['ibn', 'بن'],
  ['bin', 'بن'],
  ['al', 'ال'],
  ['shakirat', 'شاكرة'],
  ['kafayat', 'كفاية'],
  ['muinat', 'معينة'],
  ['ramat', 'رحمة'],
  ['rahmat', 'رحمة'],
  ['rahmah', 'رحمة'],
  ['modinat', 'مدينة'],
  ['sherifat', 'شريفة'],
  ['basirat', 'بصيرة'],
  ['fasilat', 'فضيلة'],
  ['fadila', 'فضيلة'],
  ['jamila', 'جميلة'],
  ['jamil', 'جميل'],
  ['kamil', 'كامل'],
  ['kamila', 'كاملة'],
  ['nadia', 'نادية'],
  ['naima', 'نعيمة'],
  ['naimah', 'نعيمة'],
  ['salma', 'سلمى'],
  ['latifa', 'لطيفة'],
  ['latifat', 'لطيفة'],
  ['rashida', 'رشيدة'],
  ['rashidat', 'رشيدة'],
  ['shakira', 'شاكرة'],
  ['sadiya', 'سعدية'],
  ['saadiya', 'سعدية'],
  ['zara', 'زهرة'],
  ['zahra', 'زهراء'],
  ['zahrah', 'زهراء'],
  ['humaira', 'حميراء'],
  ['sakinah', 'سكينة'],
  ['sakina', 'سكينة'],
  ['munira', 'منيرة'],
  ['muneerah', 'منيرة'],
  ['hadiza', 'خديجة'],
  ['halimatu', 'حليمة'],
  ['fatimatu', 'فاطمة'],
  ['aishatu', 'عائشة'],
  ['abubakari', 'أبو بكر'],
  ['sule', 'سليمان'],
  ['tijjani', 'تيجاني'],
  ['tijani', 'تيجاني'],
  ['yakubu', 'يعقوب'],
  ['yaqub', 'يعقوب'],
  ['jacob', 'يعقوب'],
  ['samaila', 'إسماعيل'],
  ['smaila', 'إسماعيل'],
  ['buhari', 'بخاري'],
  ['bukhari', 'بخاري'],
  ['mamman', 'محمد'],
  ['audu', 'عبد الله'],
  ['datti', 'دتي'],
  ['sambo', 'سامبو'],
  ['maimuna', 'ميمونة'],
  ['maimunat', 'ميمونة'],
  ['hadijat', 'خديجة'],
  ['mariama', 'مريم'],
  ['saad', 'سعد'],
  ['saadu', 'سعد'],
  ['sadi', 'سعدي'],
  ['shamsudeen', 'شمس الدين'],
  ['kamaludeen', 'كمال الدين'],
  ['badrudeen', 'بدر الدين'],
  ['sirajudeen', 'سراج الدين'],
  ['tajudeen', 'تاج الدين'],
  ['salahudeen', 'صلاح الدين'],
  ['alaudin', 'علاء الدين'],
  ['nasirudeen', 'ناصر الدين'],
  ['misbahu', 'مصباح'],
  ['rayyan', 'ريان'],
  ['mahdi', 'مهدي'],
  ['daniel', 'دانيال'],
  ['samuel', 'صموئيل'],
  ['emmanuel', 'إيمانويل'],
  ['john', 'يوحنا'],
  ['grace', 'غريس'],
  ['peace', 'بيس'],
  ['joy', 'جوي'],
  ['esther', 'إستير'],
  ['michael', 'ميخائيل'],
  ['peter', 'بطرس'],
  ['paul', 'بولس'],
  ['joshua', 'يشوع'],
  ['caleb', 'كالب'],
  ['elizabeth', 'إليزابيث'],
  ['ruth', 'راعوث'],
  ['hannah', 'حنة'],
  ['sarah', 'سارة'],
  ['sara', 'سارة'],
];

const EN_TO_AR_MAP = new Map<string, string>();
const AR_TO_EN_MAP = new Map<string, string>();

function normalizeArKey(ar: string): string {
  return ar
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

for (const [en, ar] of NAME_PAIRS) {
  if (!EN_TO_AR_MAP.has(en)) EN_TO_AR_MAP.set(en, ar);
  const normAr = normalizeArKey(ar);
  if (!AR_TO_EN_MAP.has(normAr)) {
    AR_TO_EN_MAP.set(normAr, en.charAt(0).toUpperCase() + en.slice(1));
  }
}

function phoneticWordEnToAr(word: string): string {
  const lower = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!lower) return '';

  const exact = EN_TO_AR_MAP.get(lower);
  if (exact) return exact;

  let out = '';
  let i = 0;

  // Initial vowel handling
  if (lower.startsWith('al') && lower.length > 3) {
    out += 'ال';
    i = 2;
  } else if (lower[0] === 'a') {
    out += 'أ';
    i = 1;
  } else if (lower[0] === 'e' || lower[0] === 'i') {
    out += 'إ';
    i = 1;
  } else if (lower[0] === 'o' || lower[0] === 'u') {
    out += 'أو';
    i = 1;
  }

  while (i < lower.length) {
    const rest = lower.slice(i);
    const ch = lower[i];
    const next = lower[i + 1] || '';

    // Collapse duplicate consonant (e.g. tt -> t, bb -> b)
    if (ch === next && !'aeiou'.includes(ch)) {
      i += 1;
      continue;
    }

    // Digraphs
    if (rest.startsWith('sh')) {
      out += 'ش';
      i += 2;
    } else if (rest.startsWith('ch')) {
      out += 'تش';
      i += 2;
    } else if (rest.startsWith('kh')) {
      out += 'خ';
      i += 2;
    } else if (rest.startsWith('gh')) {
      out += 'غ';
      i += 2;
    } else if (rest.startsWith('th')) {
      out += 'ث';
      i += 2;
    } else if (rest.startsWith('dh')) {
      out += 'ذ';
      i += 2;
    } else if (rest.startsWith('ph')) {
      out += 'ف';
      i += 2;
    } else if (rest.startsWith('qu')) {
      out += 'كو';
      i += 2;
    } else if (rest.startsWith('tion')) {
      out += 'شن';
      i += 4;
    } else if (rest.startsWith('ee') || rest.startsWith('ea') || rest.startsWith('ie')) {
      out += 'ي';
      i += 2;
    } else if (rest.startsWith('oo') || rest.startsWith('ou') || rest.startsWith('ow')) {
      out += 'و';
      i += 2;
    } else if (rest.startsWith('aa')) {
      out += 'ا';
      i += 2;
    } else if (rest.startsWith('ai') || rest.startsWith('ay') || rest.startsWith('ei') || rest.startsWith('ey')) {
      out += 'اي';
      i += 2;
    } else if (rest === 'ah' || rest === 'a') {
      out += i === lower.length - 1 || i === lower.length - 2 ? 'ة' : 'ا';
      i += rest.length;
    } else {
      switch (ch) {
        case 'a':
          // Only write long alif mid-word when helpful, otherwise short vowel omitted or light 'ا'
          if (i === lower.length - 1) out += 'ا';
          else if (!'aeiou'.includes(next) && lower.length <= 4) out += 'ا';
          break;
        case 'e':
          if (i === lower.length - 1) {
            if (!out.endsWith('ي')) out += 'ي';
          }
          break;
        case 'i':
          if (i === lower.length - 1 || 'aeiou'.includes(next) || lower.length <= 5) {
            out += 'ي';
          }
          break;
        case 'o':
        case 'u':
          out += 'و';
          break;
        case 'b':
          out += 'ب';
          break;
        case 'c':
          out += 'ei'.includes(next) ? 'س' : 'ك';
          break;
        case 'd':
          out += 'د';
          break;
        case 'f':
          out += 'ف';
          break;
        case 'g':
          out += 'غ';
          break;
        case 'h':
          out += 'ه';
          break;
        case 'j':
          out += 'ج';
          break;
        case 'k':
          out += 'ك';
          break;
        case 'l':
          out += 'ل';
          break;
        case 'm':
          out += 'م';
          break;
        case 'n':
          out += 'ن';
          break;
        case 'p':
          out += 'ب';
          break;
        case 'q':
          out += 'ق';
          break;
        case 'r':
          out += 'ر';
          break;
        case 's':
          out += 'س';
          break;
        case 't':
          out += 'ت';
          break;
        case 'v':
          out += 'ف';
          break;
        case 'w':
          out += 'و';
          break;
        case 'x':
          out += 'كس';
          break;
        case 'y':
          out += 'ي';
          break;
        case 'z':
          out += 'ز';
          break;
        default:
          break;
      }
      i += 1;
    }
  }

  return out.replace(/يي+/g, 'ي').replace(/وو+/g, 'و');
}

const AR_CHAR_MAP: Record<string, string> = {
  أ: 'a',
  إ: 'i',
  آ: 'a',
  ا: 'a',
  ب: 'b',
  ت: 't',
  ث: 'th',
  ج: 'j',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'dh',
  ر: 'r',
  ز: 'z',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'd',
  ط: 't',
  ظ: 'z',
  ع: 'a',
  غ: 'gh',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  ة: 'a',
  و: 'u',
  ي: 'i',
  ى: 'a',
  ؤ: 'u',
  ئ: 'i',
  ء: '',
};

function phoneticWordArToEn(word: string): string {
  const cleaned = word.trim().replace(/[\u064B-\u065F\u0670]/g, '');
  if (!cleaned) return '';

  const exact = AR_TO_EN_MAP.get(normalizeArKey(cleaned));
  if (exact) return exact;

  let out = '';
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === 'و' && i === 0) {
      out += 'w';
    } else if (ch === 'ي' && i === 0) {
      out += 'y';
    } else {
      out += AR_CHAR_MAP[ch] ?? '';
    }
  }
  out = out.replace(/(.)\1{2,}/g, '$1$1');
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : '';
}

export function transliterateEnglishToArabic(englishName: string): string {
  const trimmed = englishName.trim();
  if (!trimmed) return '';
  if (ARABIC_RE.test(trimmed) && !LATIN_RE.test(trimmed)) return trimmed;

  const words = trimmed.split(/\s+/).filter(Boolean);
  const converted = words
    .map((w) => {
      if (ARABIC_RE.test(w)) return w;
      return phoneticWordEnToAr(w);
    })
    .filter(Boolean);

  return converted.join(' ').trim();
}

export function transliterateArabicToEnglish(arabicName: string): string {
  const trimmed = arabicName.trim();
  if (!trimmed) return '';
  if (LATIN_RE.test(trimmed) && !ARABIC_RE.test(trimmed)) return trimmed;

  // Handle multi-word compound entries like "أبو بكر" or "عبد الله"
  const normFull = normalizeArKey(trimmed);
  if (AR_TO_EN_MAP.has(normFull)) {
    return AR_TO_EN_MAP.get(normFull)!;
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  const outWords: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (i + 1 < words.length) {
      const pairKey = normalizeArKey(`${words[i]} ${words[i + 1]}`);
      if (AR_TO_EN_MAP.has(pairKey)) {
        outWords.push(AR_TO_EN_MAP.get(pairKey)!);
        i += 1;
        continue;
      }
    }
    if (LATIN_RE.test(words[i])) {
      outWords.push(words[i]);
    } else {
      outWords.push(phoneticWordArToEn(words[i]));
    }
  }
  return outWords.filter(Boolean).join(' ').trim();
}

/**
 * Guarantees ONE unified student record always has matching English & Arabic forms
 * of the same student's name without duplicating or splitting into separate students.
 */
export function ensureBilingualStudentNames(
  englishInput: string,
  arabicInput: string
): { fullName: string; fullNameArabic: string } {
  const rawEn = (englishInput || '').trim();
  const rawAr = (arabicInput || '').trim();

  const enHasLatin = LATIN_RE.test(rawEn);
  const enIsOnlyArabic = Boolean(rawEn) && ARABIC_RE.test(rawEn) && !enHasLatin;

  let en = enIsOnlyArabic ? '' : rawEn;
  let ar = rawAr || (enIsOnlyArabic ? rawEn : '');

  if (en && !ar) {
    ar = transliterateEnglishToArabic(en);
  } else if (ar && !en) {
    en = transliterateArabicToEnglish(ar);
  }

  return {
    fullName: (en || ar).trim(),
    fullNameArabic: ar.trim(),
  };
}

const CLASS_PAIR_LIST: [string, string][] = [
  ['nursery 1', 'الحضانة الأولى'],
  ['nursery 2', 'الحضانة الثانية'],
  ['nursery 3', 'الحضانة الثالثة'],
  ['kindergarten 1', 'الحضانة الأولى'],
  ['kindergarten 2', 'الحضانة الثانية'],
  ['kindergarten 3', 'الحضانة الثالثة'],
  ['kg 1', 'الحضانة الأولى'],
  ['kg 2', 'الحضانة الثانية'],
  ['kg 3', 'الحضانة الثالثة'],
  ['stage 1', 'المستوى الأول'],
  ['stage 2', 'المستوى الثاني'],
  ['stage 3', 'المستوى الثالث'],
  ['primary 1', 'الصف الأول الابتدائي'],
  ['primary 2', 'الصف الثاني الابتدائي'],
  ['primary 3', 'الصف الثالث الابتدائي'],
  ['primary 4', 'الصف الرابع الابتدائي'],
  ['primary 5', 'الصف الخامس الابتدائي'],
  ['primary 6', 'الصف السادس الابتدائي'],
  ['jss 1', 'الصف الأول الإعدادي'],
  ['jss 2', 'الصف الثاني الإعدادي'],
  ['jss 3', 'الصف الثالث الإعدادي'],
  ['ss 1', 'الصف الأول الثانوي'],
  ['ss 2', 'الصف الثاني الثانوي'],
  ['ss 3', 'الصف الثالث الثانوي'],
  ['sss 1', 'الصف الأول الثانوي'],
  ['sss 2', 'الصف الثاني الثانوي'],
  ['sss 3', 'الصف الثالث الثانوي'],
  ['class 1', 'الفصل الأول'],
  ['class 2', 'الفصل الثاني'],
  ['class 3', 'الفصل الثالث'],
  ['class 4', 'الفصل الرابع'],
  ['class 5', 'الفصل الخامس'],
  ['class 6', 'الفصل السادس'],
];

const CLASS_EN_TO_AR = new Map<string, string>(CLASS_PAIR_LIST);
const CLASS_AR_TO_EN = new Map<string, string>(
  CLASS_PAIR_LIST.map(([en, ar]) => [
    normalizeArKey(ar),
    en
      .toUpperCase()
      .replace(/^KINDERGARTEN/, 'Kindergarten')
      .replace(/^NURSERY/, 'Nursery')
      .replace(/^STAGE/, 'Stage')
      .replace(/^PRIMARY/, 'Primary')
      .replace(/^CLASS/, 'Class'),
  ])
);

export function suggestArabicClassName(englishClass: string): string {
  const clean = englishClass.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return '';
  return CLASS_EN_TO_AR.get(clean) || '';
}

export function suggestEnglishClassName(arabicClass: string): string {
  const clean = normalizeArKey(arabicClass.replace(/\s+/g, ' '));
  if (!clean) return '';
  return CLASS_AR_TO_EN.get(clean) || '';
}
